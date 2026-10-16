import Database from "better-sqlite3";
import {assertRuntimeSchema} from "./schema-contract";
import {bucketProjection,type RecipientBucketClassification} from "@/domain/recipient-buckets";
import type {ApprovedEmailDraftSnapshot} from "@/application/email-drafts";
import type {ManualDraftOperatorEntry} from "@/application/manual-outreach";
import {listManualDraftOperatorEntries,resolveManualOutreachDatabaseSelection} from "./manual-outreach-operator";
import {GMAIL_READONLY_SCOPE,type GmailLifecycleSyncState} from "@/application/gmail-lifecycle";
import {readGmailConfig} from "@/infrastructure/providers/gmail";

export interface RelationshipTimelineEvent {label:string;at:string;detail?:string;}
export interface RelationshipWorkspaceEntry extends ManualDraftOperatorEntry {
  recipientBucket?:RecipientBucketClassification|null;
  historicalRecipientBucket?:RecipientBucketClassification|null;
  currentRecipientBucket?:RecipientBucketClassification|null;
  bucketLabel?:string;
  body:string;
  approvedAt:string;
  gmailDraftCreatedAt:string|null;
  timeline:RelationshipTimelineEvent[];
  gmailLifecycleState:"sent"|"replied"|"bounced"|"uncertain"|null;
}

export interface GmailLifecyclePresentation extends GmailLifecycleSyncState {
  enabled:boolean;
  authorized:boolean;
}

const auditLabel=(event:string,outcome:string|null)=>{
  if(event==="hard-bounce-reported")return "Delivery failure recorded";
  if(event==="outcome-reported")return outcome==="meeting-scheduled"?"Meeting recorded":outcome==="replied"?"Reply recorded":outcome==="declined"?"Decline recorded":outcome==="opt-out"?"Opt-out recorded":"Outcome updated";
  return null;
};

const lifecycleLabel=(event:string)=>event==="sent-observed"?"Confirmed in Gmail":event==="reply-observed"?"Reply received":event==="bounce-observed"?"Permanent delivery failure":event==="uncertain-observed"?"Message needs review":null;

/** Read-only relationship projection. Provider identifiers never leave this boundary. */
export function loadRelationshipWorkspace():RelationshipWorkspaceEntry[]{
  const path=resolveManualOutreachDatabaseSelection().path,entries=listManualDraftOperatorEntries(path),database=new Database(path,{readonly:true,fileMustExist:true});
  try{assertRuntimeSchema(database);const lifecycleAvailable=Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='gmail_lifecycle_events'").get());return entries.map(entry=>{
    const operation=database.prepare("SELECT approved_snapshot_json,completed_at_utc FROM gmail_draft_operations WHERE draft_snapshot_id=?").get(entry.snapshotId) as {approved_snapshot_json:string;completed_at_utc:string|null};
    const snapshot=JSON.parse(operation.approved_snapshot_json) as ApprovedEmailDraftSnapshot;
    const audits=entry.manualSendConfirmed?database.prepare("SELECT a.event_type,a.outcome,a.occurred_at_utc FROM manual_outreach_audit a JOIN manual_outreach_records r ON r.id=a.manual_outreach_id WHERE r.draft_snapshot_id=? ORDER BY a.occurred_at_utc,a.id").all(entry.snapshotId) as Array<{event_type:string;outcome:string|null;occurred_at_utc:string}>:[];
    const lifecycle=lifecycleAvailable?database.prepare("SELECT l.lifecycle_state,e.event_type,e.occurred_at_utc FROM gmail_draft_operations g LEFT JOIN gmail_relationship_links l ON l.operation_id=g.operation_id LEFT JOIN gmail_lifecycle_events e ON e.operation_id=g.operation_id WHERE g.draft_snapshot_id=? ORDER BY e.occurred_at_utc,e.id").all(entry.snapshotId) as Array<{lifecycle_state:RelationshipWorkspaceEntry["gmailLifecycleState"];event_type:string|null;occurred_at_utc:string|null}>:[];
    const timeline:RelationshipTimelineEvent[]=[{label:"Draft approved",at:snapshot.approvedAt},...operation.completed_at_utc?[{label:"Gmail draft created",at:operation.completed_at_utc}]:[],...entry.effectiveSentAt?[{label:"Sent",at:entry.effectiveSentAt,detail:entry.confirmationSource==="networkpilot-gmail-send"?"Sent through NetworkPilot Gmail":"Operator-confirmed manual send"}]:[]];
    for(const audit of audits){const label=auditLabel(audit.event_type,audit.outcome);if(label)timeline.push({label,at:audit.occurred_at_utc});}
    for(const item of lifecycle){const label=item.event_type?lifecycleLabel(item.event_type):null;if(label&&item.occurred_at_utc)timeline.push({label,at:item.occurred_at_utc,detail:item.event_type==="sent-observed"?"Gmail shows the exact NetworkPilot message in Sent. This is not a delivery receipt.":undefined});}
    timeline.sort((a,b)=>a.at.localeCompare(b.at));
    const currentRow=database.prepare("SELECT normalized_snapshot_json FROM imported_candidates WHERE id=?").get(snapshot.candidateId??"") as {normalized_snapshot_json:string}|undefined;
    const currentRecipientBucket=currentRow?(JSON.parse(currentRow.normalized_snapshot_json) as {recipientBucket?:RecipientBucketClassification|null}).recipientBucket??null:null;
    return{...entry,...bucketProjection(snapshot.recipientBucket),historicalRecipientBucket:snapshot.recipientBucket??null,currentRecipientBucket,body:snapshot.body,approvedAt:snapshot.approvedAt,gmailDraftCreatedAt:operation.completed_at_utc,timeline,gmailLifecycleState:lifecycle[0]?.lifecycle_state??null};
  });}finally{database.close();}
}

export function loadGmailLifecyclePresentation(environment:Readonly<Record<string,string|undefined>>=process.env):GmailLifecyclePresentation{
  const config=readGmailConfig({...process.env,...environment} as Record<string,string|undefined>),enabled=Boolean(config.enabled&&config.lifecycleSyncEnabled);
  if(!enabled)return{enabled:false,authorized:false,historyId:null,status:"never-synced",lastAttemptAt:null,lastSuccessAt:null,lastErrorCategory:null,retryAfter:null};
  const path=resolveManualOutreachDatabaseSelection(environment).path,database=new Database(path,{readonly:true,fileMustExist:true});
  try{assertRuntimeSchema(database,{...environment,NETWORKPILOT_FIVE_BUCKET_ENABLED:"true"});const metadata=database.prepare("SELECT granted_scopes_json,connection_state FROM gmail_connection_metadata WHERE provider='gmail'").get() as {granted_scopes_json:string;connection_state:string}|undefined,row=database.prepare("SELECT history_id,status,last_attempt_at_utc,last_success_at_utc,last_error_category,retry_after_utc FROM gmail_lifecycle_sync_state WHERE provider='gmail'").get() as {history_id:string|null;status:GmailLifecycleSyncState["status"];last_attempt_at_utc:string|null;last_success_at_utc:string|null;last_error_category:string|null;retry_after_utc:string|null},scopes=metadata?JSON.parse(metadata.granted_scopes_json) as string[]:[];return{enabled:true,authorized:metadata?.connection_state==="connected"&&scopes.includes(GMAIL_READONLY_SCOPE),historyId:row.history_id,status:row.status,lastAttemptAt:row.last_attempt_at_utc,lastSuccessAt:row.last_success_at_utc,lastErrorCategory:row.last_error_category,retryAfter:row.retry_after_utc};}finally{database.close();}
}
