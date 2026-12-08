import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { firefox } = await import(process.env.NETWORKPILOT_QA_PLAYWRIGHT
  ? pathToFileURL(process.env.NETWORKPILOT_QA_PLAYWRIGHT).href : "playwright");
const build = process.env.NETWORKPILOT_PRIVATE_BUILD ?? "personal-walkthrough";
const firstPort = Number(process.env.NETWORKPILOT_QA_FIRST_PORT ?? 3440);
const screens = [[1440, 900], [390, 844], [1280, 800], [360, 800]];
const recording = process.env.NETWORKPILOT_QA_RECORDING === "1";
const demoRole = "Business Operations Analyst", demoCompany = "Fictional Cedar College";
const matrix = recording ? [
  { role: demoRole, group: "peer", intake: "manual", route: "demo posting", edit: true },
  { role: demoRole, group: "peer", intake: "PDF", route: "role", edit: true },
] : [
  { role: "Clinical Trials Assistant", match: "Clinical Research Recruiter", sector: "healthcare", group: "recruiter", intake: "PDF", route: "role", attachment: true },
  { role: "Business Intelligence Analyst", match: "Business Intelligence Manager", sector: "technology", group: "manager", intake: "manual", route: "role", edit: true, inspect: "manager" },
  { role: "Occupational Therapist", sector: "healthcare", group: "peer", intake: "manual", route: "posting", edit: true, inspect: "peer" },
  { role: "Pharmacy Technician", sector: "healthcare", group: "peer", intake: "AI text", route: "role" },
  { role: "Diagnostic Medical Sonographer", sector: "healthcare", group: "peer", intake: "manual", route: "role" },
  { role: "Clinical Trial Coordinator", match: "Clinical Research Manager", sector: "healthcare", group: "manager", intake: "PDF", route: "posting", stage: "Career change" },
  { role: "Credit Analyst", sector: "finance", group: "peer", intake: "manual", route: "role" },
  { role: "Accountant", sector: "finance", group: "peer", intake: "manual", route: "role", stage: "Returning to work" },
  { role: "Finance Recruiter", sector: "finance", group: "recruiter", intake: "AI text", route: "posting", stage: "Experienced professional" },
  { role: "Mechanical Engineer", sector: "manufacturing", group: "peer", intake: "manual", route: "role", stage: "Career change" },
  { role: "CNC Machinist", sector: "manufacturing", group: "peer", intake: "PDF", route: "role" },
  { role: "Maintenance Supervisor", sector: "manufacturing", group: "manager", intake: "manual", route: "role", stage: "Experienced professional" },
  { role: "Special Education Teacher", sector: "education", group: "peer", intake: "manual", route: "role" },
  { role: "Admissions Counselor", sector: "education", group: "peer", intake: "AI text", route: "posting" },
  { role: "Curriculum Specialist", sector: "education", group: "peer", intake: "manual", route: "role", stage: "Career change" },
  { role: "Energy Auditor", sector: "energy", group: "peer", intake: "PDF", route: "role" },
  { role: "Environmental Scientist", sector: "energy", group: "peer", intake: "manual", route: "role", stage: "Experienced professional" },
  { role: "Application Security Engineer", sector: "technology", group: "peer", intake: "manual", route: "role" },
  { role: "Front End Developer", match: "Software Recruiter", sector: "technology", group: "recruiter", intake: "AI text", route: "role" },
  { role: "UX Designer", sector: "technology", group: "peer", intake: "manual", route: "posting", stage: "Experienced professional" },
  { role: "Customs Broker", sector: "logistics", group: "peer", intake: "manual", route: "role" },
  { role: "Transportation Planner", sector: "logistics", group: "peer", intake: "PDF", route: "role", stage: "Returning to work" },
  { role: "Food Safety Specialist", sector: "food", group: "peer", intake: "manual", route: "posting" },
  { role: "Quality Assurance Manager", sector: "food", group: "manager", intake: "manual", route: "role", stage: "Experienced professional" },
  { role: "Historic Preservation Specialist", sector: "public services", group: "peer", intake: "AI text", route: "role" },
];
const groupName = { recruiter: "Recruiters", manager: "Managers & team leaders", peer: "Peers & practitioners" };
const outputDirectory = resolve(process.env.NETWORKPILOT_QA_OUTPUT ?? "artifacts/personal-walkthrough");
mkdirSync(outputDirectory, { recursive: true });
assert(Number.isInteger(firstPort) && firstPort >= 1024 && firstPort + matrix.length < 65536);

const workspaceEnv = {
  ...Object.fromEntries(["PATH", "HOME", "TMPDIR", "USER", "LOGNAME"].map(key => [key, process.env[key]])),
  NETWORKPILOT_PRIVATE_BUILD: build,
};
function startProcess(args, logfile) {
  const log = createWriteStream(logfile, { flags: "a", mode: 0o600 });
  const process = spawn("npm", ["run", "personal:workspace", "--", ...args], {
    env: workspaceEnv, stdio: ["ignore", "pipe", "pipe"], detached: true,
  });
  process.stdout.pipe(log, { end: false });
  process.stderr.pipe(log, { end: false });
  process.on("close", () => log.end());
  return process;
}
function assertExit(process) {
  return new Promise((resolve, reject) => {
    process.once("error", reject);
    process.once("close", code => code === 0 ? resolve() : reject(new Error("Fictional workspace initialization failed")));
  });
}
async function respond(origin) {
  for (let i = 0; i < 30; i++) {
    try { if ((await fetch(origin + "/owner-sign-in", { signal: AbortSignal.timeout(500) })).ok) return; }
    catch { /* Wait for the freshly started server. */ }
    await wait(200);
  }
  throw new Error("Fictional server did not become ready");
}
function fictionalPdf(lines) {
  const stream = "BT /F1 12 Tf 40 700 Td " + lines.map((line, i) => (i ? "0 -20 Td " : "") + "(" + line + ") Tj").join(" ") + " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let text = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const start = text.length;
    text += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    return start;
  });
  return Buffer.from(text + "xref\n0 6\n0000000000 65535 f \n" +
    offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + text.length + "\n%%EOF\n");
}
const visible = locator => locator.filter({ visible: true });
const button = (root, name) => visible(root.getByRole("button", { name, exact: true }));
const heading = (root, name) => root.getByRole("heading", { name, exact: true });
const field = (root, name) => root.getByRole("textbox", { name, exact: true });
const link = (root, name) => visible(root.getByRole("link", { name, exact: true }));
const check = (root, name) => root.getByRole("checkbox", { name, exact: true });
const combobox = (root, name) => root.getByRole("combobox", { name, exact: true });

async function inspectPage(page) {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    const item = Array.from(main.querySelectorAll("textarea, input, button")).find(node =>
      node.getBoundingClientRect().width > 1 && getComputedStyle(node).display !== "none");
    return { width: window.innerWidth, contentWidth: document.documentElement.scrollWidth,
      controlRadius: item ? getComputedStyle(item).borderRadius : null };
  });
}

async function walkthrough(browser, job, index, runId) {
  const [width, height] = screens[recording && index === 1 ? 3 : index % screens.length];
  const reduced = (recording && index === 1) || index % 4 === 3;
  const workspace = "walk-" + runId + "-" + (index + 1);
  const port = String(firstPort + index);
  const origin = "http://np-" + workspace + ".localhost:" + port;
  const logfile = resolve(outputDirectory, String(index+1) + "-server.log");
  const out = { index: index+1, ...job, width, height, reduced, signup: "pending", onboarding: "pending", search: "pending", draft: "pending" };
  let server, context, page;
  let resumeSearch;
  let phase = "signup";
  try {
    await assertExit(startProcess(["initialize", workspace, port], logfile));
    server = startProcess(["start", workspace, port, "--rehearsal", "--demo-login"], logfile);
    await respond(origin);
    context = await browser.newContext({ viewport: { width, height }, reducedMotion: reduced ? "reduce" : "no-preference" });
    const errors = [], outside = [];
    await context.route("**/*", route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      outside.push(new URL(route.request().url()).hostname);
      return route.abort();
    });
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && /same key|hydrat/i.test(message.text())) errors.push(message.text());
    });
    const assertShell = async () => {
      assert.equal(await page.locator("body").getAttribute("data-personal-mode"), "rehearsal");
      assert.equal(await visible(page.getByText("Demo", { exact: true })).count(), 1);
      assert.deepEqual(await visible(page.getByRole("navigation", { name: "Primary navigation" })).getByRole("link").allTextContents(),
        ["Today", "Candidates", "Drafts", "Sent"]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    };
    const actions = [];
    const tap = async (locator, label) => { await locator.click(); actions.push(label); };
    const next = async name => { await tap(button(page, "Continue"), "Continue"); await heading(page, name).waitFor(); };
    const password = randomBytes(24).toString("hex");
    const name = "Casey Fixture";
    const project = "Built a reporting dashboard with SQL.";
    const data = [job.role, project, "Target roles: " + job.role, "Goal: Find a job"];
    const pdf = { name: "fictional-career.pdf", mimeType: "application/pdf", buffer: fictionalPdf(data) };

    await page.goto(origin + "/owner-sign-in");
    await page.getByLabel("Demo username", { exact: true }).fill("casey-demo");
    await page.getByLabel(/^Demo password/).fill(password);
    await page.getByLabel("Confirm demo password", { exact: true }).fill(password);
    await tap(button(page, "Create demo login"), "Create demo login");
    await heading(page, "Set up your profile").waitFor();
    assert.equal(new URL(page.url()).pathname, "/onboarding");
    out.signup = "PASS";

    phase = "onboarding";
    if (job.intake === "manual") {
      await tap(button(page, "Fill it out manually"), "Choose manual setup");
      await heading(page, "What would you like to do?").waitFor();
      await check(page, "Find a job").check();
      actions.push("Choose goal");
    } else {
      await tap(button(page, "Get context with AI"), "Choose AI setup");
      await heading(page, "Add career context").waitFor();
      if (job.intake === "PDF") {
        const separation = page.getByText(/isn’t saved as an attachment/);
        await separation.waitFor();
        if (job.attachment) await page.screenshot({ path: resolve(outputDirectory, "01-onboarding-pdf.png") });
        const picking = page.waitForEvent("filechooser");
        await page.getByLabel("Choose a résumé (PDF or TXT)",{exact:true}).click();
        await (await picking).setFiles(pdf);
        actions.push("Choose PDF");
        await tap(button(page, "Read file locally"), "Read file locally");
        await page.getByText("Text is ready to review.", { exact: true }).waitFor();
        const extracted = await field(page, "Career text to review").inputValue();
        assert(extracted.includes(job.role), "PDF text did not contain target role");
      } else {
        await field(page, "Career text to review").fill(data.join("\n"));
      }
      await check(page, "Use the displayed fictional career text.").check();
      actions.push("Approve displayed text");
      await tap(button(page, "Generate suggestions"), "Generate suggestions");
      await heading(page, "What would you like to do?").waitFor();
      assert(await check(page, "Find a job").isChecked());
    }
    if (reduced) {
      const animation = await heading(page,"What would you like to do?").evaluate(element =>
        getComputedStyle(element.closest("section")).animationName);
      assert.equal(animation, "none");
    }
    await next("Where are you in your career?");
    await page.getByRole("radio", { name: job.stage ?? "Early career / New grad", exact: true }).check();
    actions.push("Choose career stage");
    await next("What roles interest you?");
    if (job.intake === "manual") {
      const roleInput = combobox(page,"Target roles");
      await roleInput.fill(job.role);
      await roleInput.press("Enter");
      actions.push("Select target role");
    }
    await button(page, "Remove " + job.role).waitFor();
    await next("Which industries interest you?");
    await next("What are you doing now?");
    await field(page,"Name").fill(name);
    if (job.intake === "manual") await field(page,"Profile headline (optional)").fill("Fictional career learner");
    await next("School and degree");
    await next("Work experience");
    if (job.group === "manager" && job.intake === "manual") {
      await field(page, "Project or strength (optional)").fill(project);
      await check(page, "Allow new drafts to use this fact when relevant.").check();
      actions.push("Approve one fact");
    }
    await next("Add a résumé");
    await tap(button(page,"Skip for now"), "Skip résumé upload");
    await heading(page,"Get information from ChatGPT or Claude").waitFor();
    await tap(button(page,"Skip for now"), "Skip external import");
    await heading(page,"Review your profile").waitFor();
    if (job.intake !== "manual") {
      await check(page, "I built a reporting dashboard with SQL.").check();
      actions.push("Approve one fact");
    }
    await tap(button(page,"Save profile"), "Save profile");
    await page.waitForURL(origin + "/today");
    const findLink = link(page,"Find people");
    await findLink.waitFor();
    if (recording) {
      await assertShell();
      assert.equal(await page.getByText("System attention required", { exact: true }).count(), 0);
      await page.screenshot({ path: resolve(outputDirectory, `0${index + 1}-today.png`) });
    }
    if(job.inspect === "manager") {
      await page.screenshot({ path: resolve(outputDirectory,"02-today-mobile.png") });
    }
    out.onboarding = "PASS";

    phase = "search";
    await tap(findLink, "Find people from Today");
    await heading(page, "Candidates").waitFor();
    await button(page, "Remove " + job.role).waitFor();
    if (recording) {
      await assertShell();
      if (job.route === "demo posting") {
        await tap(visible(page.getByText("Start from a job posting", { exact: true })), "Open posting form");
        await tap(button(page, "Load demo posting"), "Load demo posting");
        await page.getByText("Posting loaded. Review the details before using them.", { exact: true }).waitFor();
        assert.equal(await field(page, "Posting title").inputValue(), demoRole);
        assert.equal(await field(page, "Posting company (optional)").inputValue(), demoCompany);
        await tap(button(page, "Use posting filters"), "Apply reviewed posting filters");
      } else {
        const employer = combobox(page, "Companies (optional)");
        await employer.fill(demoCompany);
        await employer.press("Enter");
      }
      await button(page, "Remove " + demoCompany).waitFor();
    }
    if (job.route === "posting") {
      await tap(visible(page.getByText("Start from a job posting", { exact: true })), "Open posting form");
      if (job.inspect === "peer") {
        await field(page, "Public Greenhouse or Lever job link").fill("https://example.test/jobs/123");
        await tap(button(page, "Load posting"), "Try unsupported link");
        await page.getByRole("alert").filter({ hasText:/Use a public Greenhouse or Lever job link/ }).waitFor();
        out.postingRecovery = "PASS";
      }
      await field(page, "Posting title").fill(job.role);
      await field(page, "Posting description (optional)").fill("Fictional posting used for a private practice search.");
      await tap(button(page, "Use posting filters"), "Apply pasted posting details");
      await button(page, "Remove " + job.role).waitFor();
    }
    const groups = page.getByRole("group", { name:"Who do you want to meet?" });
    for (const box of await groups.getByRole("checkbox").all()) {
      const desired = (await box.evaluate(element => element.labels[0]?.textContent?.trim())) === groupName[job.group];
      if (desired !== await box.isChecked()) {
        await box.setChecked(desired);
        actions.push("Narrow recipient group");
      }
    }
    await page.getByLabel(/^People to find/).selectOption(recording ? "3" : "1");
    actions.push(recording ? "Choose three results" : "Choose one result");
    if (recording) {
      const release = new Promise(resolve => { resumeSearch = resolve; });
      await page.route(url => url.pathname === "/candidates", async route => {
        if (route.request().method() === "POST") await release;
        await route.fallback();
      });
      const submit = button(page, "Find people");
      await page.getByLabel(/^People to find/).focus();
      await page.keyboard.press("Tab");
      assert.equal(await submit.evaluate(node => node.matches(":focus-visible")), true, "Tab from quantity focuses Find people");
    }
    await tap(button(page, "Find people"), "Run Find people");
    if (recording) {
      try {
        const loading = page.getByRole("status").filter({ hasText: "Finding people…" });
        await loading.waitFor();
        assert.equal(await button(page, "Find people").isDisabled(), true);
        if (reduced) {
          const animations = await loading.locator("i").evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationName));
          assert.deepEqual([...new Set(animations)], ["none"]);
        }
      } finally { resumeSearch(); }
    }
    const results = page.getByRole("region", { name:"Apollo search results", exact: true });
    const row = results.getByRole("listitem");
    await row.first().waitFor();
    assert.equal(await row.count(),1);
    const summary = await row.innerText();
    const match = job.match ?? job.role;
    assert(summary.includes(match), "Expected title missing from result: " + summary);
    assert.match(summary, /@[a-z0-9-]+\.example/);
    assert.match(summary, /Reported|Grouped|Group inferred/);
    if (recording) {
      await results.getByText("Found 1 of 3 ready for drafts", { exact: true }).waitFor();
      await results.getByText("1 without a verified full name or work email", { exact: true }).waitFor();
      await results.getByText("1 whose employer or role didn’t match on verification", { exact: true }).waitFor();
      assert.match(summary, /lena@cedar-college\.example/);
      assert.equal(await button(results, "Prepare selected drafts").count(), 0);
      assert.doesNotMatch(await page.locator("main").innerText(), /alden@|mira@|Live Apollo/i);
      await results.scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(outputDirectory, `0${index + 3}-partial-result.png`) });
      await page.reload();
      await results.getByText("Found 1 of 3 ready for drafts", { exact: true }).waitFor();
    }
    out.resultTitle = match;
    out.search = "PASS";

    phase = "draft";
    await tap(button(row, "Create draft"), "Create draft");
    await page.waitForURL(url => url.pathname === "/drafts");
    const body = field(page,"Message body");
    const subject = field(page,"Subject");
    await body.waitFor();
    out.actionsToDraft = actions.length;
    out.actionSequence = [...actions];
    const generated = { subject: await subject.inputValue(), body: await body.inputValue() };
    assert(generated.subject && generated.body);
    assert(!/attached|your team is hiring|—/i.test(generated.body));
    if (job.group === "recruiter") assert.match(generated.body, /10 minutes.*what you look for in candidates/);
    if (job.group === "peer") assert.match(generated.body, /landed your first role.*day-to-day work/);
    if (job.group === "manager" && !job.stage) assert.match(generated.body, /new grad applying for a Business Intelligence Analyst role.*sharpening first/);
    assert.equal(await visible(page.getByText("More wording options", { exact: false })).count(),1);
    const recipient = await page.getByText(/Verified work email/).innerText();
    assert.match(recipient, /@[a-z0-9-]+\.example/);
    let initialAttachment = "";
    const attachment = page.getByRole("combobox",{name:"Resume attachment"});
    if (job.group === "recruiter") {
      initialAttachment = await attachment.inputValue();
      assert.equal(initialAttachment,"");
      await page.getByRole("checkbox",{name:"Continue without an attachment for this draft"}).check();
    }
    const visual = await inspectPage(page);
    assert.equal(visual.contentWidth, width);
    out.visual = visual;
    if (job.inspect || job.attachment) {
      out.generated = generated;
      const capture = job.inspect ?? "recruiter";
      await page.screenshot({ path: resolve(outputDirectory, capture + "-draft.png") });
    }

    const revisedSubject = ("A note about " + job.role).slice(0,64);
    if (recording) {
      await visible(page.getByText(/More wording options/)).click();
      await button(page, "Preview wording").click();
      await page.getByRole("region", { name:"Draft preview" }).waitFor();
      assert.equal(await body.inputValue(), generated.body);
      await visible(page.getByText(/More wording options/)).click();
      const bounds = await body.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
      await page.getByText(/Verified work email/).scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(outputDirectory, `0${index + 5}-draft.png`) });
    }
    await subject.fill(revisedSubject);
    const revisedBody = job.edit ? generated.body.replace("Thanks,", "Thank you,") : generated.body;
    if (job.edit) await body.fill(revisedBody);
    await tap(button(page,"Save draft"), "Save draft");
    await page.getByText("Draft saved", { exact: true }).waitFor();
    if (job.attachment) {
      await tap(link(page,"open the Resumes library"),"Open attachment library");
      await heading(page,"Resume Library").waitFor();
      await page.getByText("No resumes uploaded.", { exact: true }).waitFor();
      await tap(visible(page.getByText("Add resume",{exact:true})), "Open résumé upload");
      const chooser = page.waitForEvent("filechooser");
      await page.getByLabel("PDF file", { exact: true }).click();
      await (await chooser).setFiles(pdf);
      actions.push("Choose attachment PDF");
      await field(page,"Display label").fill("Practice résumé");
      await tap(button(page,"Upload resume"),"Upload résumé to library");
      await page.getByText("Resume uploaded and ready for explicit review-time selection.").waitFor();
    } else {
      if (width <= 760) await tap(visible(page.getByRole("button", { name: /^Drafts/ })), "Back to Drafts list");
      await tap(link(page,"Today"),"Leave editor");
      await heading(page,/Ready when you are|caught up/).waitFor();
    }
    await tap(link(page, "Drafts"), "Open Drafts");
    const queue = page.getByRole("listbox", { name:"Active draft queue" });
    await queue.waitFor();
    const draft = queue.getByRole("option");
    assert.equal(await draft.count(),1);
    await tap(draft, "Reopen the saved draft");
    assert.equal(await subject.inputValue(), revisedSubject);
    assert.equal(await body.inputValue(), revisedBody);
    assert.equal(await page.getByText(/Verified work email/).innerText(),recipient);
    if (job.attachment) {
      assert.equal(await attachment.inputValue(), initialAttachment);
      const uploaded = attachment.getByRole("option", { name:/Practice résumé/ });
      const value = await uploaded.getAttribute("value");
      assert(value, "New attachment not offered on original draft");
      await attachment.selectOption(value);
      actions.push("Select uploaded attachment");
      await button(page,"Save draft").click();
      actions.push("Save attachment");
      await page.getByText("Draft saved", { exact: true }).waitFor();
      await tap(link(page,"Today"),"Leave editor with attachment");
      await tap(link(page,"Drafts"),"Open Drafts with attachment");
      await tap(queue.getByRole("option"),"Reopen with saved attachment");
      assert.equal(await attachment.inputValue(),value);
      out.attachmentSeparation = "PASS";
    }
    if (recording) {
      if (width <= 760) await visible(page.getByRole("button", { name: /^Drafts/ })).click();
      await link(page, "Sent").click();
      await page.getByText("No outreach sent yet.", { exact: true }).waitFor();
      await assertShell();
      await link(page, "Settings").click();
      await heading(page, "Settings").waitFor();
      await page.getByText("Simulation only", { exact: true }).waitFor();
      await assertShell();
      await link(page, "Open Personal Info").click();
      await heading(page, "Personal Info").waitFor();
      await assertShell();
      await link(page, "Settings").click();
      await visible(page.getByRole("link", { name: /^Résumé library/ })).click();
      await page.getByText("No resumes uploaded.", { exact: true }).waitFor();
      await assertShell();
      out.demoAcceptance = { partial: true, exclusions: 2, ready: 1, preview: true, sentEmpty: true, noExternalRequests: true };
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(outside,[]);
    out.draft = "PASS";
    out.totalActions = actions.length;
  } catch (error) {
    out[phase] = "FAIL";
    out.detail = error.message.slice(0, 900);
    if (page) {
      out.visible = (await page.locator("body").innerText().catch(() => "")).slice(0,1800);
      await page.screenshot({ path: resolve(outputDirectory, "failure-" + (index+1) + ".png") }).catch(() => {});
    }
  } finally {
    resumeSearch?.();
    await context?.close();
    if (server?.pid && server.exitCode === null) {
      try { process.kill(-server.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
    }
  }
  return out;
}

const selection = process.env.NETWORKPILOT_QA_CASES?.split(",").map(Number) ?? matrix.map((_,i) => i+1);
const runId = randomBytes(3).toString("hex");
const browser = await firefox.launch({headless:true});
const output = [];
try {
  const pending = matrix.map((job,index) => ({job,index})).filter(({index}) => selection.includes(index+1));
  assert.equal(pending.length, selection.length);
  await Promise.all(Array.from({length: Math.min(4,pending.length)}, async () => {
    for (let run; (run=pending.shift()); ) {
      const result = await walkthrough(browser, run.job, run.index, runId);
      output.push(result);
      console.log(JSON.stringify(result));
    }
  }));
} finally {
  writeFileSync(resolve(outputDirectory,"walkthrough-results.json"),JSON.stringify(output.sort((a,b)=>a.index-b.index),null,2));
  await browser.close();
}
if (output.some(row=>row.draft !== "PASS")) process.exitCode=1;
