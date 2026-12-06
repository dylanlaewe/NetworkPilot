import {approvedSnapshot,gmailDraftReadiness,gmailSendBlockReason,prepareEditedDraft} from "@/application/command-center-drafts";
import {approveForGmailDraft,createApprovedGmailDraft,reconcileGmailSend,sendApprovedGmailDraft,GMAIL_COMPOSE_SCOPE,type GmailSendReconciliationOutcome} from "@/application/email-drafts";
import {confirmOperatorManualSend} from "@/application/manual-outreach";
import {SqliteSimulationRepository} from "./database";
import {resolveManualOutreachDatabaseSelection} from "./manual-outreach-operator";
import {DeterministicPlainTextMimeBuilder,FetchGmailTransport,FetchGoogleOAuthTransport,GmailDraftAdapter,GMAIL_ADAPTER_VERSION,GoogleOAuthSession,MacOsKeychainGoogleTokenStore,readGmailConfig,validStoredGmailScopes} from "@/infrastructure/providers/gmail";
import {loadQueueReviews} from "./draft-queue";
import {attachmentSnapshot} from "@/application/resumes";
import {LocalResumeStore} from "@/infrastructure/resumes/local-store";
import {personalCandidateId, personalLiveEnabled, personalLocalDraftReviews} from "./personal-live-discovery";
import {loadPersonalGmailCredential,personalGmailAdapter,personalGmailMetadata} from "./personal-gmail";
import {personalTestbenchEnabled} from "./personal-testbench";
import {assertDemoLoginEnabled, demoLoginConfigured} from "../personal/demo-login";
const redactedEmail=(value:string|null)=>value?`${value[0]}***@${value.split("@")[1]}`:"not connected";
export async function loadCommandCenterDraftReviews(){
 const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path,{readonly:true,fileMustExist:true});
 try{
    repository.assertRuntimeSchema();
    const personal=personalLiveEnabled(),metadata=personal?personalGmailMetadata(repository):repository.getGmailConnectionMetadata(),config=readGmailConfig(process.env),connected=metadata?.state==="connected"&&Boolean(metadata.accountEmail),scopeValid=validStoredGmailScopes(metadata?.grantedScopes??[])&&(metadata?.grantedScopes.includes(GMAIL_COMPOSE_SCOPE)??false),providerConfigured=Boolean(config.clientId&&config.redirectUri),tokens=config.enabled?await (personal?loadPersonalGmailCredential(repository):new MacOsKeychainGoogleTokenStore().load()).catch(()=>null):null,credentialAvailable=Boolean(tokens),credentialScopeValid=validStoredGmailScopes(tokens?.grantedScopes??[])&&(tokens?.grantedScopes.includes(GMAIL_COMPOSE_SCOPE)??false),accountPinned=Boolean(tokens?.accountEmail&&metadata?.accountEmail&&tokens.accountEmail===metadata.accountEmail),input={featureEnabled:config.enabled,connected,scopeValid,providerConfigured,credentialAvailable,credentialScopeValid,accountPinned};
    return{items:loadQueueReviews(repository),resumes:repository.listResumes(),recruiterDefaultResumeId:repository.getRecruiterDefaultResumeId(),gmail:{connectionState:metadata?.state??"disconnected",account:redactedEmail(metadata?.accountEmail??null),...input,readiness:gmailDraftReadiness(input)}};
 }finally{repository.close();}
}

export async function findCommandCenterGmailDraftOperation(snapshotId:string){const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path,{readonly:true,fileMustExist:true});try{repository.assertRuntimeSchema();return repository.findGmailDraftOperation(snapshotId);}finally{repository.close();}}

function selectedAttachment(repository:SqliteSimulationRepository,resumeId:string|undefined){if(!resumeId)return undefined;const resume=repository.findResume(resumeId);if(!resume)throw new Error("resume-not-found");return attachmentSnapshot(resume);}
export async function approveCommandCenterDraft(snapshotId:string,resumeId?:string,resumeDecision?:string){const view=await loadCommandCenterDraftReviews(),review=view.items.find((item)=>item.snapshotId===snapshotId);if(!review)throw new Error("draft-unavailable");if(review.blockedReason)throw new Error(review.blockedReason);const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);try{repository.assertRuntimeSchema();return approveForGmailDraft(repository,approvedSnapshot(review,new Date(),selectedAttachment(repository,resumeId),resumeDecision),GMAIL_ADAPTER_VERSION,review.outreachTrack);}finally{repository.close();}}
export async function approveEditedCommandCenterDraft(input:{snapshotId:string;candidateId:string;subject:string;body:string;recipientEmail?:string;resumeId?:string;resumeDecision?:string}){const view=await loadCommandCenterDraftReviews(),review=view.items.find((item)=>item.candidateId===input.candidateId);if(!review)throw new Error("draft-unavailable");if(review.snapshotId!==input.snapshotId || (input.recipientEmail !== undefined && input.recipientEmail !== review.recipientEmail))throw new Error("draft-stale");if(review.operation&&review.operation.state!=="failed")throw new Error("draft-already-approved");if(review.blockedReason)throw new Error(review.blockedReason);const edited=prepareEditedDraft(review,input),repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);try{repository.assertRuntimeSchema();return approveForGmailDraft(repository,approvedSnapshot(edited,new Date(),selectedAttachment(repository,input.resumeId),input.resumeDecision),GMAIL_ADAPTER_VERSION,edited.outreachTrack);}finally{repository.close();}}
export async function createCommandCenterGmailDraft(snapshotId:string){const view=await loadCommandCenterDraftReviews(),review=view.items.find((item)=>item.snapshotId===snapshotId);if(!review)throw new Error("draft-unavailable");if(review.blockedReason&&review.blockedReason!=="existing-gmail-draft")throw new Error(review.blockedReason);if(view.gmail.readiness.reason)throw new Error(view.gmail.readiness.reason);const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);try{repository.assertRuntimeSchema();if(!repository.findGmailDraftOperation(snapshotId))throw new Error("draft-not-approved");const config=readGmailConfig(process.env),session=new GoogleOAuthSession(config,new FetchGoogleOAuthTransport(),new MacOsKeychainGoogleTokenStore(),()=>new Date(),repository),adapter=personalLiveEnabled()?personalGmailAdapter(repository):new GmailDraftAdapter(config,new FetchGmailTransport(),session);return await createApprovedGmailDraft({snapshotId,repository,creator:adapter,mime:new DeterministicPlainTextMimeBuilder(new LocalResumeStore()),now:()=>new Date()});}finally{repository.close();}}
export async function sendAndRecordCommandCenterDraft(input:{snapshotId:string;repository:SqliteSimulationRepository;sender:import("@/application/email-drafts").GmailDraftSender;now:()=>Date}){const existing=input.repository.findGmailDraftOperation(input.snapshotId),sent=existing?.sendState==="sent"?existing:await sendApprovedGmailDraft(input),sentAt=new Date(sent.sentAt??input.now().toISOString());confirmOperatorManualSend({snapshotId:input.snapshotId,effectiveSentAt:sentAt,now:()=>sentAt,repository:input.repository,confirmationSource:"networkpilot-gmail-send"});return input.repository.findGmailDraftOperation(input.snapshotId)!;}
export async function withOpenCommandCenterRepository<T>(repository:SqliteSimulationRepository,operation:()=>Promise<T>):Promise<T>{try{return await operation();}finally{repository.close();}}
function requireSimulatedSendWorkspace(repository: SqliteSimulationRepository) {
  if (personalTestbenchEnabled()) return;
  if (!demoLoginConfigured()) throw new Error("personal-testbench-required");
  assertDemoLoginEnabled(repository.native);
}

function simulatedSendIdentity(repository: SqliteSimulationRepository, snapshotId: string) {
  const operation = repository.findGmailDraftOperation(snapshotId);
  if (!operation?.snapshot.recipientProfessionalEmail.endsWith(".example"))
    throw new Error("personal-testbench-fictional-recipient-required");
  if (!demoLoginConfigured()) return;
  const review = personalLocalDraftReviews(repository).find(({ review }) => review.candidateId === operation.snapshot.candidateId);
  if (!review || !review.review.candidateId.startsWith(personalCandidateId("personal-mock-")) ||
      review.review.companyId !== operation.snapshot.companyId ||
      review.review.recipientEmail !== operation.snapshot.recipientProfessionalEmail)
    throw new Error("personal-testbench-fictional-recipient-required");
  return { operation, candidateId: review.review.candidateId, companyId: review.review.companyId,
    identitySource: "imported-candidate" as const };
}

export async function createPersonalTestbenchDraft(snapshotId: string) {
  const repository = new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);
  return withOpenCommandCenterRepository(repository, async () => {
    requireSimulatedSendWorkspace(repository);
    simulatedSendIdentity(repository, snapshotId);
    return createApprovedGmailDraft({
      snapshotId,
      repository,
      creator: { createDraft: async () => ({ draftId: `fixture-draft:${snapshotId}`, messageId: `fixture-message:${snapshotId}` }) },
      mime: new DeterministicPlainTextMimeBuilder(new LocalResumeStore()),
      now: () => new Date(),
    });
  });
}

export async function sendPersonalTestbenchDraft(snapshotId: string) {
  const repository = new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);
  return withOpenCommandCenterRepository(repository, async () => {
    requireSimulatedSendWorkspace(repository);
    const identity = simulatedSendIdentity(repository, snapshotId);
    const dispatch = {
      snapshotId,
      repository,
      sender: { sendDraft: async () => ({ messageId: `fixture-sent:${snapshotId}` }) },
      now: () => new Date(),
    };
    if (!identity) return sendAndRecordCommandCenterDraft(dispatch);
    const operation = identity.operation.sendState === "sent" ? identity.operation : await sendApprovedGmailDraft(dispatch);
    const sentAt = new Date(operation.sentAt ?? Date.now());
    confirmOperatorManualSend({
      snapshotId, effectiveSentAt: sentAt, now: () => sentAt, confirmationSource: "networkpilot-gmail-send",
      repository: {
        transaction: repository.transaction.bind(repository),
        findManualOutreach: repository.findManualOutreach.bind(repository),
        createManualOutreach: repository.createManualOutreach.bind(repository),
        getManualOutreachMetrics: repository.getManualOutreachMetrics.bind(repository),
        updateManualOutcome: repository.updateManualOutcome.bind(repository),
        resolveManualDraft: id => id === snapshotId ? { ...identity, operation } : null,
      },
    });
    return operation;
  });
}
export async function sendCommandCenterGmailDraft(snapshotId:string){const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);return withOpenCommandCenterRepository(repository,async()=>{repository.assertRuntimeSchema();const existing=repository.findGmailDraftOperation(snapshotId);if(existing?.sendState==="sent")return await sendAndRecordCommandCenterDraft({snapshotId,repository,sender:{sendDraft:async()=>{throw new Error("gmail-send-idempotency-violation");}},now:()=>new Date()});const view=await loadCommandCenterDraftReviews(),review=view.items.find((item)=>item.snapshotId===snapshotId);if(!review)throw new Error("draft-unavailable");const blocked=gmailSendBlockReason(review,view.gmail.readiness);if(blocked)throw new Error(blocked);const config=readGmailConfig(process.env),session=new GoogleOAuthSession(config,new FetchGoogleOAuthTransport(),new MacOsKeychainGoogleTokenStore(),()=>new Date(),repository),adapter=personalLiveEnabled()?personalGmailAdapter(repository):new GmailDraftAdapter(config,new FetchGmailTransport(),session);return await sendAndRecordCommandCenterDraft({snapshotId,repository,sender:adapter,now:()=>new Date()});});}
export function reconcileCommandCenterGmailSend(input:{snapshotId:string;outcome:GmailSendReconciliationOutcome;effectiveSentAt?:Date}){const repository=new SqliteSimulationRepository(resolveManualOutreachDatabaseSelection().path);try{repository.assertRuntimeSchema();return reconcileGmailSend({...input,now:()=>new Date(),repository});}finally{repository.close();}}
