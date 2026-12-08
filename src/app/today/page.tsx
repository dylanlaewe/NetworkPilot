import {personalLiveEnabled} from "@/infrastructure/sqlite/personal-live-discovery";
import Link from "next/link";
import {activeDrafts} from "@/application/product-workflow";
import {humanDraftError} from "@/application/command-center-drafts";
import {NetworkCommandShell} from "@/app/network-command-shell";
import {isDemoMode} from "@/demo/mode";
import {loadDailyCommandCenter} from "@/infrastructure/sqlite/daily-command-center";
import {loadCommandCenterDraftReviews} from "@/infrastructure/sqlite/command-center-drafts";
import {DemoToday} from "./demo-today";
import styles from "./today-command.module.css";
import {migrationRequiredView} from "@/app/migration-required";
import {fiveBucketEnabled,RECIPIENT_BUCKETS} from "@/domain/recipient-buckets";
import {loadBucketReserveMetricsForScopes} from "@/infrastructure/sqlite/bucket-reserve";
import {openRuntimeRepository} from "@/infrastructure/sqlite/runtime";
import {resolveManualOutreachDatabaseSelection} from "@/infrastructure/sqlite/manual-outreach-operator";
import {readApolloConfig} from "@/infrastructure/providers/apollo/config";
import {loadSourcingUsage} from "@/infrastructure/sqlite/sourcing-limits";
import {Icon} from "@/app/ui/glyph";
import {BrandMark} from "@/app/brand-mark";
import {personalTestbenchEnabled} from "@/infrastructure/sqlite/personal-testbench";

export const dynamic="force-dynamic";
export const metadata = { title: "Today" };

async function renderTodayPage(){
  if(isDemoMode())return <DemoToday/>;
  const personalLive=personalLiveEnabled(),rehearsal=personalLive&&process.env.NETWORKPILOT_PERSONAL_MOCK==="true";
  const workflowPromise=loadCommandCenterDraftReviews(),data=loadDailyCommandCenter(),workflow=await workflowPromise;
  const drafts=activeDrafts(workflow.items,data.drafts),uncertain=drafts.filter((item)=>item.state==="needs-send-verification").length;
  const reviewable=drafts.filter((item)=>item.state==="ready").length,o=data.outreach.outcomes,relationships=o.replied+o["no-response"];
  const bucketEnabled=fiveBucketEnabled(),reserveMetrics=bucketEnabled?loadBucketReserveMetricsForScopes(RECIPIENT_BUCKETS.map((bucket)=>({bucket}))):null,available=reserveMetrics?.actionableCapacity??data.pipeline.available;
  const operational=openRuntimeRepository(resolveManualOutreachDatabaseSelection().path,{readonly:true});let sourcing;try{sourcing=loadSourcingUsage(operational,readApolloConfig(process.env));}finally{operational.close();}
  const gmailReady=workflow.gmail.readiness.available,apolloEnabled=data.safety.apolloEnabled,apolloReady=data.safety.apolloReady,apolloExhausted=sourcing.remainingAllowance===0,apolloStatus=!apolloEnabled?"Apollo disabled":!apolloReady?"Apollo unavailable":apolloExhausted?"Local sourcing allowance reached":`${sourcing.remainingAllowance} local sourcing credits available`,lowSupply=available<10;
  const gmailReason=workflow.gmail.readiness.reason?humanDraftError(workflow.gmail.readiness.reason):"Gmail is ready.";
  const date=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",weekday:"long",month:"long",day:"numeric"}).format(new Date());
  const health=rehearsal?"Fictional workspace":personalLive?"Personal live · Apollo discovery":`${gmailReady?"Gmail ready":"Gmail needs attention"} · ${apolloStatus}`;
  const tasks:Array<{href:string;title:string;detail:string;count:string|number;attention?:boolean;actionLabel?:string}>=[];
  if(uncertain>0)tasks.push({href:"/drafts",title:`Resolve ${uncertain} uncertain ${uncertain===1?"send":"sends"}`,detail:"Confirm the existing result before any retry.",count:uncertain});
  if(reviewable>0)tasks.push({href:"/drafts",title:`Review ${reviewable} prepared ${reviewable===1?"draft":"drafts"}`,detail:"The next message is ready with intent, evidence, and safety checks.",count:reviewable});
  const gmailBlockedWork=drafts.some((item)=>item.state==="approved"||item.state==="gmail-draft-created");
  if(!rehearsal&&!gmailReady&&gmailBlockedWork)tasks.push({href:workflow.gmail.connectionState==="reauthorization-required"?"/gmail/reconnect":"/",title:workflow.gmail.connectionState==="reauthorization-required"?"Reconnect Gmail":"Gmail needs attention",detail:gmailReason,count:"!",actionLabel:workflow.gmail.connectionState==="reauthorization-required"?"Reconnect Gmail":"Open Settings"});
  if(drafts.length>reviewable+uncertain&&!gmailBlockedWork)tasks.push({href:"/drafts",title:`Continue ${drafts.length} active ${drafts.length===1?"draft":"drafts"}`,detail:"Continue from the next unfinished message.",count:drafts.length});
  if(relationships>0)tasks.push({href:"/sent",title:`${relationships} ${relationships===1?"relationship needs":"relationships need"} attention`,detail:"Review replies and follow-up decisions in Sent.",count:relationships});
  if (personalLive) tasks.push({href:"/candidates", title:"Find people to contact",
    detail:"Search by role to find people, then choose whom to draft a message for.", count:available, actionLabel:"Find people"});
  else if(lowSupply)tasks.push({href:"/candidates",title:"Candidate supply needs attention",detail:`${available} actionable ${available===1?"person is":"people are"} available across the reviewed recipient groups.`,count:available,attention:true});
  const hasWork=tasks.length>0;
  const primary=tasks[0];
  const later=tasks.slice(1);
  const lifecycle=["Candidate","Draft","Sent","Reply"] as const;
  const lifecycleIndex=!primary?3:primary.href==="/candidates"?0:primary.href==="/drafts"?1:primary.href==="/sent"?3:1;
  return <NetworkCommandShell current="today" status={health} personalTestbench={personalTestbenchEnabled() || personalLive}>
    <div className={styles.today} data-personal={personalLive ? "true" : undefined}>
      <header className={styles.topbar}><strong>Today</strong><span>{date}</span></header>
      <section className={styles.conversation}>
        <header className={styles.welcome}>
          <BrandMark className={styles.assistantMark} size={32} />
          <div><h1>{hasWork?"Ready when you are, Dylan":"You’re all caught up"}</h1><p>{hasWork?"One clear next step. Chosen from your networking workflow.":"There’s no prepared work waiting for your attention."}</p></div>
        </header>
        {primary?<article className={styles.primaryTask}>
          <div className={styles.taskCopy}><span className={styles.taskLabel}>Recommended next</span><h2>{primary.title}</h2><p>{primary.detail}</p></div>
          <div className={styles.taskMeta}>{!(personalLive && primary.href === "/candidates") && <span><b>{primary.count}</b> waiting</span>}<ol className={styles.journey} aria-label="Relationship lifecycle">{lifecycle.map((label,index)=><li key={label} data-state={index<lifecycleIndex?"complete":index===lifecycleIndex?"active":"upcoming"}><i aria-hidden="true"/><span>{label}</span></li>)}</ol></div>
          <Link className={styles.continueAction} href={primary.href}><span>{primary.actionLabel??"Continue"}</span><Icon name="chevron" /></Link>
        </article>:<div className={styles.clearState}><Icon name="check"/><span>Nothing needs a decision right now.</span></div>}
        {later.length?<section className={styles.later}><div className={styles.sectionHeading}><h2>Also on your radar</h2><span>{later.length} {later.length===1?"item":"items"}</span></div>{later.map(task=><Link key={`${task.href}-${task.title}`} href={task.href}><b>{task.count}</b><span><strong>{task.title}</strong><small>{task.detail}</small></span><Icon name="chevron" /></Link>)}</section>:null}
      </section>
      {uncertain>0||(!rehearsal&&!gmailReady)?<details className={styles.live}>
        <summary>System attention required</summary>
        <header><h2>Operational state</h2><span>{rehearsal?"Fictional workspace":personalLive?"Personal live":"Local production"}</span></header>
        <dl>
          <div className={uncertain>0?styles.alert:undefined}><dt>Queue</dt><dd>{drafts.length} active</dd></div>
          <div className={relationships>0?styles.attentionState:undefined}><dt>Relationships</dt><dd>{data.outreach.replyEligible} awaiting</dd></div>
          <div className={lowSupply?styles.attentionState:undefined}><dt>Supply</dt><dd>{available} actionable</dd></div>
          <div className={!gmailReady&&!personalLive?styles.alert:undefined}><dt>Gmail</dt><dd>{personalLive?"Disabled in this preview":gmailReady?"Ready":"Action required"}</dd></div>
          <div className={!personalLive&&(!apolloReady||apolloExhausted)?styles.attentionState:undefined}><dt>Apollo</dt><dd>{rehearsal?"Disconnected in this demo":personalLive?<Link href="/#apollo-usage">Connection and credit usage</Link>:!apolloEnabled?"Disabled":!apolloReady?"Unavailable":apolloExhausted?"Local allowance reached":`${sourcing.accountedOrHeldExposure} of ${sourcing.dailyAllowance} accounted or held`}</dd></div>
        </dl>
        <p>{rehearsal?"Use Candidates for fictional discovery and Drafts for local review.":personalLive?"Use Candidates for live discovery and Drafts for local review.":apolloExhausted?"The local sourcing allowance is fully accounted or held. Drafts, Gmail, and relationship work remain available.":!gmailReady?"Review remains available. Gmail actions stay safely blocked until the connection is ready.":"Healthy systems recede until they need attention."}</p>
      </details>:null}
    </div>
  </NetworkCommandShell>;
}
export default async function TodayPage(){try{return await renderTodayPage();}catch(error){return migrationRequiredView(error);}}
