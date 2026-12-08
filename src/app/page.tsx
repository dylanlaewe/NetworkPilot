import { demoLoginConfigured } from "@/infrastructure/personal/demo-login";
import Link from "next/link";
import { privateWorkspaceEnabled } from "@/infrastructure/personal/owner-store";
import { personalModelMode, personalOpenAIModel } from "@/infrastructure/personal/openai-model";
import {getDashboardData} from "@/application/simulation/dashboard";
import {NetworkCommandShell} from "@/app/network-command-shell";
import {Icon} from "@/app/ui/glyph";
import {APOLLO_ADAPTER_VERSION,readApolloConfig} from "@/infrastructure/providers/apollo";
import {loadDailyCommandCenter} from "@/infrastructure/sqlite/daily-command-center";
import {openRuntimeRepository} from "@/infrastructure/sqlite/runtime";
import {runTodaySimulation} from "./actions";
import {ReadySimulationControl,SimulationUnavailableControl} from "./simulation-control";
import styles from "./system-command.module.css";
import {isDemoMode} from "@/demo/mode";

export const metadata = { title: "Settings — NetworkPilot" };
import {DEMO_RELATIONSHIPS} from "@/demo/network-command-c3";
import {buildDailyCommandCenter} from "@/application/daily-command-center";
import {explicitMigrationCommand,isDatabaseMigrationRequired,type DatabaseMigrationRequiredError} from "@/infrastructure/sqlite/schema-contract";
import {loadCommandCenterDraftReviews} from "@/infrastructure/sqlite/command-center-drafts";
import {humanDraftError} from "@/application/command-center-drafts";
import {resolveManualOutreachDatabaseSelection} from "@/infrastructure/sqlite/manual-outreach-operator";
import {loadSourcingUsage,type SourcingUsage} from "@/infrastructure/sqlite/sourcing-limits";
import {SourcingLimitsForm} from "./sourcing-limits-form";
import {personalTestbenchEnabled} from "@/infrastructure/sqlite/personal-testbench";
import {personalLiveEnabled,personalLiveUsage} from "@/infrastructure/sqlite/personal-live-discovery";
import {personalGmailCheckState} from "@/infrastructure/sqlite/personal-gmail";
import {PersonalApolloUsage} from "./personal-apollo-usage";
export const dynamic="force-dynamic";

const tone=(healthy:boolean)=>healthy?styles.healthy:styles.attention;
export default async function Home({searchParams}:{searchParams?:Promise<{fixture?:string;apolloStatus?:string;gmailStatus?:string}>}){
  const params:{fixture?:string;apolloStatus?:string;gmailStatus?:string}=await(searchParams??Promise.resolve({})),demo=isDemoMode(),fixture=demo?params.fixture:undefined;
  const apollo=readApolloConfig(process.env), simulated=personalTestbenchEnabled(), live=personalLiveEnabled();
  let gmailCheck: ReturnType<typeof personalGmailCheckState> = null;
  let liveUsage:ReturnType<typeof personalLiveUsage>|undefined;
  let migrationRequired:DatabaseMigrationRequiredError|null=null,simulation:{today:string;timezone:string;prospectCount:number;suppressionCount:number;simulationReady:boolean;latestRun:ReturnType<typeof getDashboardData>["latestRun"]},daily,gmailReadiness:{available:boolean;reason:string|null},sourcing:SourcingUsage;
  if(demo){simulation={today:"2026-09-21",timezone:"America/New_York",prospectCount:120,suppressionCount:2,simulationReady:true,latestRun:null};daily=buildDailyCommandCenter({drafts:DEMO_RELATIONSHIPS,reserve:[],gmailState:fixture==="gmail"?"reauthorization-required":"connected",apolloEnabled:true,apolloReady:true,apolloExposure:fixture==="apollo"?10:7,apolloObserved:fixture==="apollo"?10:7,cooldownCompanies:3});gmailReadiness=fixture==="gmail"?{available:false,reason:"gmail-connection-invalid"}:{available:true,reason:null};sourcing={dailyAllowance:10,maximumPerRun:5,timezone:"America/New_York",localDate:"2026-09-21",accountedOrHeldExposure:daily.safety.apolloExposure,confirmedConsumption:daily.safety.apolloObserved??0,hasUnknownConsumption:false,remainingAllowance:Math.max(0,10-daily.safety.apolloExposure),nextResetLabel:"Sep 22, 2026 at 12:00 AM (America/New_York)"};}
  else try{const repository=openRuntimeRepository(undefined,{readonly:true});try{simulation=getDashboardData(repository,new Date());}finally{repository.close();}const operational=openRuntimeRepository(resolveManualOutreachDatabaseSelection().path,{readonly:true});try{sourcing=loadSourcingUsage(operational,apollo);if(live){liveUsage=personalLiveUsage(operational);gmailCheck=personalGmailCheckState(operational);}}finally{operational.close();}daily=loadDailyCommandCenter();gmailReadiness=(await loadCommandCenterDraftReviews()).gmail.readiness;}catch(error){if(!isDatabaseMigrationRequired(error))throw error;migrationRequired=error;simulation={today:new Date().toISOString().slice(0,10),timezone:"America/New_York",prospectCount:0,suppressionCount:0,simulationReady:false,latestRun:null};daily=buildDailyCommandCenter({drafts:[],reserve:[],gmailState:"not-configured",apolloEnabled:false,apolloExposure:0,apolloObserved:null,cooldownCompanies:0});gmailReadiness={available:false,reason:"gmail-feature-disabled"};sourcing={dailyAllowance:apollo.maxEnrichmentsPerDay,maximumPerRun:apollo.maxEnrichmentsPerBatch,timezone:"America/New_York",localDate:new Date().toISOString().slice(0,10),accountedOrHeldExposure:0,confirmedConsumption:0,hasUnknownConsumption:false,remainingAllowance:apollo.maxEnrichmentsPerDay,nextResetLabel:"Next local midnight"};}
  const gmailReady=gmailReadiness.available,gmailDisabled=gmailReadiness.reason==="gmail-feature-disabled",gmailStatus=gmailReady?"Ready":gmailDisabled?"Disabled":"Connection needs attention",gmailDetail=gmailReady?"Compose access is connected.":gmailDisabled?"Gmail draft creation is disabled in this runtime.":humanDraftError(gmailReadiness.reason??"gmail-connection-invalid"),apolloEnabled=daily.safety.apolloEnabled,apolloReady=daily.safety.apolloReady,apolloExhausted=sourcing.remainingAllowance===0,apolloAvailable=apolloReady&&!apolloExhausted,apolloStatus=!apolloEnabled?"Disabled":!apolloReady?"Configuration needed":apolloExhausted?"Local allowance reached":`${sourcing.remainingAllowance} local credits available`,apolloDetail=!apolloEnabled?"Live Apollo sourcing is disabled in this runtime.":!apolloReady?"Apollo is enabled but its local credential is unavailable.":apolloExhausted?"Candidate sourcing is paused until the local allowance resets or is deliberately changed.":"Bounded sourcing is available when explicitly requested.",databaseReady=simulation.simulationReady;
  const privateWorkspace = privateWorkspaceEnabled();
  const modelMode = privateWorkspace ? personalModelMode() : "unavailable";
  const rehearsal = live && process.env.NETWORKPILOT_PERSONAL_MOCK === "true";
  const overall=gmailReady&&apolloReady&&databaseReady&&!migrationRequired?"Operational":"Action required";
  return <NetworkCommandShell current="system" status={rehearsal ? "Fictional workspace" : privateWorkspace ? "Settings · Private workspace" : live ? "Settings · Personal live" : `Settings · ${overall}`} personalTestbench={simulated || live}><div className={styles.page}>
    <header className={styles.header}><div><h1>Settings</h1><span>{rehearsal ? "Profile, résumés, and demo account." : "Manage your mailbox, résumés, and Apollo usage."}</span></div></header>
    <section className={styles.groups} aria-labelledby="settings-services"><h2 id="settings-services">Daily setup</h2>
      {privateWorkspace && <details open><summary><span>Personal Info</span><strong>{modelMode === "openai"
        ? `OpenAI · ${personalOpenAIModel()}` : modelMode === "rehearsal" ? "Fictional model rehearsal" : "Model setup needed"}</strong></summary>
        <div><p>Review your career profile, goals, and model setup.</p><Link href="/personal-info"><strong>Open Personal Info</strong></Link></div>
      </details>}
      <details id="sending-mailbox" open={live || undefined}><summary><span>Sending mailbox</span><strong>{rehearsal ? "Simulation only" : live && gmailCheck?.healthy === false ? "Verification failed" : gmailStatus}</strong></summary><div><p>{rehearsal ? "Gmail is disconnected. A simulated send stays in this demo." : gmailDetail}</p>
      {live ? <>
        {params.gmailStatus === "verified" ? <p role="status">Gmail verified the approved account.</p> : params.gmailStatus ? <p role="status">Gmail could not complete that step. Confirm the approved account and try Connect Gmail.</p> : null}
        {gmailCheck ? <p>Last account check {gmailCheck.healthy ? "succeeded" : "failed"} at {new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"}).format(new Date(gmailCheck.at))} ET.</p> : null}
        {gmailDisabled ? null : <form action="/gmail/connect" method="post">
          <button name="operation" value="connect">{gmailReady ? "Reconnect Gmail" : "Connect Gmail"}</button>
          {gmailReady ? <button name="operation" value="verify">Verify connection</button> : null}
        </form>}
      </> : <>{!gmailReady&&!gmailDisabled?<a href="/gmail/reconnect">Reconnect Gmail</a>:null}</>}
      </div></details>
      {rehearsal ? <details><summary><span>Candidate search</span><strong>Fictional contacts</strong></summary><div><p>Search and work-email verification run locally in this demo. Apollo is disconnected.</p></div></details>
        : simulated || live && (!privateWorkspace || process.env.NETWORKPILOT_PERSONAL_APOLLO_ENABLED === "true") ? <PersonalApolloUsage live={live} summary={liveUsage} status={params.apolloStatus} /> : null}
      {!live ? <details><summary><span>Sourcing limits</span><strong>{sourcing.remainingAllowance} {simulated ? "simulated credits left" : "remaining today"}</strong></summary><div><dl><div><dt>Accounted or held</dt><dd>{sourcing.accountedOrHeldExposure}</dd></div><div><dt>Confirmed usage</dt><dd>{sourcing.confirmedConsumption}{sourcing.hasUnknownConsumption?" + unknown attempted usage":""}</dd></div><div><dt>Remaining local allowance</dt><dd>{sourcing.remainingAllowance}</dd></div><div><dt>Next reset</dt><dd>{sourcing.nextResetLabel}</dd></div></dl><p>{simulated ? "These figures apply to fictional searches in this test bench." : "These limits control NetworkPilot usage. They do not add credits to Apollo."}</p>{demo?<p>Limit editing is disabled in demo mode.</p>:<SourcingLimitsForm dailyAllowance={sourcing.dailyAllowance} maximumPerRun={sourcing.maximumPerRun}/>}</div></details> : null}
      <a className={styles.settingsLink} href="/resumes"><span><strong>Résumé library</strong><small>Manage versions and the recruiter default</small></span><Icon name="chevron" /></a>
    </section>
    {demoLoginConfigured() && (
      <section className={styles.groups} aria-labelledby="settings-demo-login">
        <h2 id="settings-demo-login">Demo account</h2>
        <Link className={styles.settingsLink} href="/drafts/samples"><span><strong>Outreach examples</strong><small>Review and edit fictional messages</small></span><Icon name="chevron" /></Link>
        <form action="/owner-sign-in/logout" method="post" className={styles.accountActions}>
          <button type="submit">Sign out</button>
        </form>
      </section>
    )}
    <details className={styles.operations} open={Boolean(migrationRequired)}>
      <summary><span><strong>Operator tools</strong><small>Health, data, and simulation</small></span><Icon name="chevron" /></summary>
    <details className={styles.summary} open={Boolean(migrationRequired)}><summary><span>Operational health</span><strong className={tone(!migrationRequired&&databaseReady)}>{migrationRequired?"Migration required":databaseReady?"Data ready":"Check data"}</strong></summary><dl>
      <div className={tone(gmailReady)}><dt><i/>Gmail</dt><dd><strong>{gmailStatus}</strong><span>{gmailDetail}</span></dd></div>
      {live && !privateWorkspace || privateWorkspace && process.env.NETWORKPILOT_PERSONAL_APOLLO_ENABLED === "true" ? <div className={tone(liveUsage?.searchConnection?.status === "completed")}><dt><i/>Apollo</dt><dd><strong>Personal discovery</strong><a href="#apollo-usage">View connection and credit evidence</a></dd></div> : <div className={tone(apolloAvailable)}><dt><i/>Apollo</dt><dd><strong>{apolloStatus}</strong><span>{apolloDetail}</span></dd></div>}
      <div className={tone(databaseReady&&!migrationRequired)}><dt><i/>Data</dt><dd><strong>{migrationRequired?"Migration required":databaseReady?"Healthy":"Fictional dataset unavailable"}</strong><span>{migrationRequired?<>Review the target, then run <code>{explicitMigrationCommand(migrationRequired.databasePath)}</code> ({migrationRequired.requiredVersion}).</>:`${simulation.prospectCount} fictional simulation prospects · persistent local storage`}</span></dd></div>
      <div className={styles.healthy}><dt><i/>Safety</dt><dd><strong>Guards active</strong><span>{daily.safety.suppressed} suppressed · {daily.safety.cooldownCompanies} companies cooling down</span></dd></div>
    </dl></details>
    <section className={styles.groups} aria-label="Diagnostics">
      {!live ? <details><summary><span>Apollo</span><strong>{apolloStatus}</strong></summary><div><dl><div><dt>Adapter</dt><dd>{APOLLO_ADAPTER_VERSION}</dd></div><div><dt>Accounted or held today</dt><dd>{sourcing.accountedOrHeldExposure}</dd></div><div><dt>Confirmed consumption</dt><dd>{sourcing.confirmedConsumption}{sourcing.hasUnknownConsumption?"; some attempt consumption is unknown":""}</dd></div><div><dt>Configuration</dt><dd>{apollo.enabled?"Enabled":"Disabled"}</dd></div></dl><p>{apolloDetail} Provider account balance is not shown because no fresh, persisted balance is available.</p></div></details> : null}
      <details><summary><span>Data & migrations</span><strong>{databaseReady?"Healthy":"Review"}</strong></summary><div><dl><div><dt>Campaign date</dt><dd>{simulation.today}</dd></div><div><dt>Timezone</dt><dd>{simulation.timezone}</dd></div><div><dt>Simulation dataset</dt><dd>{simulation.prospectCount} records</dd></div><div><dt>Suppressions</dt><dd>{simulation.suppressionCount}</dd></div></dl></div></details>
      <details><summary><span>Safety boundaries</span><strong>Active</strong></summary><div><p>Provider credentials and tokens are never displayed. Suppression, cooldown, immutable approval, and explicit-send gates remain enforced.</p></div></details>
      <details><summary><span>Simulation utilities</span><strong>Developer</strong></summary><div><p>Fictional campaign simulation is isolated from the private production outreach workspace. Strategy aliases are exercises, not an employment claim.</p>{demo?<p>Demo mode keeps simulation controls read-only.</p>:simulation.simulationReady?<ReadySimulationControl action={runTodaySimulation} existing={Boolean(simulation.latestRun)}/>:<SimulationUnavailableControl/>}</div></details>
    </section>
    </details>
  </div></NetworkCommandShell>;
}
