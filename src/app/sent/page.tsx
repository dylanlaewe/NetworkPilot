import {personalLiveEnabled} from "@/infrastructure/sqlite/personal-live-discovery";
import {sentOutreach} from "@/application/product-workflow";
import {NetworkCommandShell} from "@/app/network-command-shell";
import {loadGmailLifecyclePresentation,loadRelationshipWorkspace} from "@/infrastructure/sqlite/relationship-workspace";
import {RelationshipWorkspace} from "./relationship-workspace";
import {isDemoMode} from "@/demo/mode";
import {DEMO_RELATIONSHIPS} from "@/demo/network-command-c3";
import {fiveBucketEnabled,RECIPIENT_BUCKETS} from "@/domain/recipient-buckets";
import type {BucketSelection,RecipientBucketCounts} from "@/app/recipient-bucket-navigation";
import {migrationRequiredView} from "@/app/migration-required";
import {personalTestbenchEnabled} from "@/infrastructure/sqlite/personal-testbench";
import {demoLoginConfigured} from "@/infrastructure/personal/demo-login";
export const dynamic="force-dynamic";
export const metadata = { title: "Sent" };

async function renderSentPage({searchParams}:{searchParams:Promise<{outcome?:string;relationship?:string;bucket?:string;page?:string}>}){
  const demo=isDemoMode(),params=await searchParams,all=sentOutreach(demo?DEMO_RELATIONSHIPS:loadRelationshipWorkspace()),sync=demo?{enabled:false,authorized:false,historyId:null,status:"never-synced" as const,lastAttemptAt:null,lastSuccessAt:null,lastErrorCategory:null,retryAfter:null}:loadGmailLifecyclePresentation(),byOutcome=params.outcome?all.filter(row=>row.outcome===params.outcome):all,bucketEnabled=fiveBucketEnabled(),requested=params.bucket??"all",selected:BucketSelection=requested==="legacy"||requested==="all"||RECIPIENT_BUCKETS.includes(requested as typeof RECIPIENT_BUCKETS[number])?requested as BucketSelection:"all",filtered=!bucketEnabled||selected==="all"?byOutcome:selected==="legacy"?byOutcome.filter(row=>!row.historicalRecipientBucket?.bucket):byOutcome.filter(row=>row.historicalRecipientBucket?.bucket===selected),pageSize=20,page=Math.min(Math.max(1,Number(params.page)||1),Math.max(1,Math.ceil(filtered.length/pageSize))),rows=filtered.slice((page-1)*pageSize,page*pageSize),bucketCounts=Object.fromEntries(RECIPIENT_BUCKETS.map(bucket=>[bucket,byOutcome.filter(row=>row.historicalRecipientBucket?.bucket===bucket).length])) as RecipientBucketCounts;
  const awaiting=all.filter(row=>row.outcome==="awaiting-response").length,attention=all.filter(row=>row.outcome==="replied"||row.outcome==="meeting-scheduled").length;
  const bucketNavigation=bucketEnabled?{enabled:true as const,current:"sent" as const,selected,counts:bucketCounts,total:byOutcome.length,legacyCount:byOutcome.filter(row=>!row.historicalRecipientBucket?.bucket).length,preservedQuery:{outcome:params.outcome}}:undefined;
  const simulated = personalTestbenchEnabled() || demoLoginConfigured();
  return <NetworkCommandShell current="sent" personalTestbench={simulated || personalLiveEnabled()} status={`${awaiting} awaiting reply · ${attention} active relationships`} bucketNavigation={bucketNavigation}><RelationshipWorkspace rows={rows} total={filtered.length} hasAny={all.length>0} outcome={params.outcome} initialSelectedId={params.relationship} showHistoricalBucket={bucketEnabled} bucket={selected} page={page} pageCount={Math.max(1,Math.ceil(filtered.length/pageSize))} sync={sync} simulated={simulated}/></NetworkCommandShell>;
}
export default async function SentPage(input:{searchParams:Promise<{outcome?:string;relationship?:string;bucket?:string;page?:string}>}){try{return await renderSentPage(input);}catch(error){return migrationRequiredView(error);}}
