import type {GmailDraftOperation,GmailDraftOperationRepository,GmailDraftSender} from "./types";
import {assertFiveBucketEnabled} from "@/domain/recipient-buckets";
export async function sendApprovedGmailDraft(input:{snapshotId:string;repository:GmailDraftOperationRepository;sender:GmailDraftSender;now:()=>Date}):Promise<GmailDraftOperation>{
  const operation=input.repository.findGmailDraftOperation(input.snapshotId);
  if(!operation||operation.state!=="gmail-draft-created"||!operation.gmailDraftId)throw new Error("gmail-send-draft-unavailable");
  if(operation.snapshot.recipientBucket)assertFiveBucketEnabled();
  if(operation.sendState==="sent")return operation;
  if(operation.sendState==="sending"||operation.sendState==="send-status-uncertain")throw new Error("gmail-send-reconciliation-required");
  if(operation.snapshot.recipientBucket?.reviewState==="review-required")throw new Error("recipient-bucket-review-required");
  input.repository.beginGmailSend(operation.operationId,input.now());
  try{const result=await input.sender.sendDraft(operation.gmailDraftId);input.repository.completeGmailSend(operation.operationId,result.messageId,input.now(),result.threadId);}
  catch(error){input.repository.markGmailSendUncertain(operation.operationId,input.now());throw error;}
  const sent=input.repository.findGmailDraftOperation(input.snapshotId);if(!sent)throw new Error("gmail-send-persistence-failed");return sent;
}
