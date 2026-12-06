import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
const { firefox } = await import(process.env.NETWORKPILOT_QA_PLAYWRIGHT
  ? pathToFileURL(process.env.NETWORKPILOT_QA_PLAYWRIGHT).href : "playwright");

const original = process.env.NETWORKPILOT_QA_ORIGIN ?? "http://np-workflow-qa.localhost:3381";
const manual = process.env.NETWORKPILOT_QA_MANUAL_ORIGIN ?? "http://np-workflow-manual-qa.localhost:3383";
for (const origin of [original, manual]) {
  assert.match(origin, /^http:\/\/np-[a-z0-9-]+\.localhost:\d+$/);
}
const matrix = [
  ["Clinical Research Coordinator", "peers", "healthcare", "Clinical Research Coordinator"],
  ["Registered Nurse", "peers", "healthcare", "Registered Nurse", "harbor-clinic.example"],
  ["Medical Laboratory Scientist", "peers", "healthcare", "Medical Laboratory Scientist"],
  ["Financial Analyst", "peers", "finance", "Financial Analyst", "", "Financial Services"],
  ["Actuary", "peers", "finance", "Actuary"],
  ["Internal Auditor", "peers", "finance", "Internal Auditor"],
  ["Manufacturing Engineer", "peers", "manufacturing", "Manufacturing Engineer", "", "Industrial Automation"],
  ["Robotics Technician", "peers", "manufacturing", "Robotics Technician"],
  ["Industrial Hygienist", "peers", "manufacturing", "Industrial Hygienist"],
  ["Academic Librarian", "peers", "education", "Academic Librarian", "Fictional Cedar College"],
  ["Instructional Designer", "peers", "education", "Instructional Designer"],
  ["Solar Photovoltaic Installer", "peers", "energy", "Solar Photovoltaic Installer", "", "Renewables & Environment"],
  ["Wind Turbine Technician", "peers", "energy", "Wind Turbine Technician"],
  ["Software Engineer", "peers", "software", "Software Engineer", "", "", 3, ["Software Engineer", "Backend Engineer"]],
  ["Backend Engineer", "peers", "software", "Backend Engineer"],
  ["Data Engineer", "peers", "software", "Data Engineer"],
  ["Analytics Engineer", "peers", "software", "Analytics Engineer"],
  ["Supply Chain Analyst", "peers", "logistics", "Supply Chain Analyst", "Fictional Canal Logistics"],
  ["Freight Dispatcher", "peers", "logistics", "Freight Dispatcher"],
  ["Food Scientist", "peers", "food", "Food Scientist", "", "Food Production"],
  ["Urban Planner", "peers", "public services", "Urban Planner"],
  ["Clinical Research Recruiter", "recruiters", "healthcare", "Clinical Research Recruiter"],
  ["Plant Operations Manager", "managers", "manufacturing", "Plant Operations Manager"],
  ["Director of Finance", "executives", "finance", "Director of Finance", "", "", 3, ["Director of Finance"]],
  ["President", "ceos", "food", "President", "Fictional Orchard Foods"],
];

function fictionalPdf() {
  const stream = "BT /F1 12 Tf 40 700 Td (Product Analyst) Tj 0 -20 Td (Built SQL dashboards for a fictional archive.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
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

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const field = (page, name) => page.getByRole("textbox", { name, exact: true });
const resultRegion = page => page.getByRole("region", { name: "Apollo search results", exact: true });

async function newDemo(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [], external = [];
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.hostname);
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/owner-sign-in");
  const user = "fictional-workflow";
  const password = randomBytes(24).toString("hex");
  await page.getByLabel("Demo username", { exact: true }).fill(user);
  await page.locator('input[name="password"]').fill(password);
  await page.getByLabel("Confirm demo password", { exact: true }).fill(password);
  await button(page, "Create demo login").click();
  await heading(page, "Personal Info").waitFor();
  assert(!(await page.content()).includes(password));
  return { page, context, errors, external, user, password };
}

async function fileProfile(page) {
  const file = page.locator('input[name="resume"][type="file"]');
  const source = page.locator('textarea[placeholder="Paste experience, education, skills, or projects"]');
  const pdf = { name: "fictional-workflow.pdf", mimeType: "application/pdf", buffer: fictionalPdf() };
  const dialog = page.waitForEvent("filechooser");
  await file.click();
  await (await dialog).setFiles(pdf);
  await text(page, pdf.name).waitFor();
  await button(page, "Read file locally").click();
  await text(page, "Text is ready to review.").waitFor();
  assert.match(await source.inputValue(), /Built SQL dashboards for a fictional archive/);

  await page.setViewportSize({width:390,height:844});
  await source.focus();
  await page.keyboard.press("Tab");
  assert(await file.evaluate(element => element === document.activeElement));
  const keyboardDialog = page.waitForEvent("filechooser");
  await page.keyboard.press("Space");
  await (await keyboardDialog).setFiles({ name: "fictional-workflow.txt", mimeType: "text/plain",
    buffer: Buffer.from("Product Analyst\nBuilt SQL dashboards for a public library.\nTarget roles: Product Analyst\nGoal: Find a job") });
  await button(page, "Read file locally").click();
  await text(page, "Text is ready to review.").waitFor();
  assert.match(await source.inputValue(), /public library/);
  const consent = page.getByRole("checkbox", { name: /Use the displayed fictional career text/ });
  assert.equal(await button(page, "Generate suggestions").isEnabled(), false);
  const generate = async () => {
    await consent.check();
    await button(page, "Generate suggestions").click();
    await text(page, "Suggestions are ready. Review and edit them before saving.").waitFor();
  };
  await generate();
  const fact = page.getByRole("checkbox", { name: "I built SQL dashboards for a public library.", exact: true });
  await fact.waitFor();
  const originalSource = await source.inputValue();
  await source.fill("Unrelated fictional source.");
  assert.equal(await fact.count(), 0);
  await page.getByText(/Career text changed/).waitFor();
  await source.fill(originalSource);
  await fact.check();
  await button(page, "Use these preferences").click();
  await field(page, "Name").fill("Casey Fictional");
  await page.getByRole("combobox",{name:/Career stage/}).selectOption("early-career");
  await button(page, "Save profile").click();
  await text(page, "Profile saved on this Mac.").waitFor();
  await page.reload();
  assert(await fact.isChecked());
  assert.equal(await page.getByLabel(/^Target roles/).inputValue(),"Product Analyst");
  return pdf;
}

async function manualProfile(page) {
  await field(page, "Name").fill("Taylor Fictional");
  await field(page, "Professional headline").fill("Operations Analyst");
  await field(page, "Background").fill("I practiced scheduling and inventory reporting in a fictional classroom.");
  await page.getByRole("checkbox", {name:"Find a job",exact:true}).check();
  await page.getByRole("checkbox", {name:"Grow my network",exact:true}).check();
  await page.getByRole("combobox", {name:/Career stage/}).selectOption("career-change");
  await page.getByLabel(/^Target roles/).fill("Supply Chain Analyst, Financial Analyst");
  await page.getByLabel(/^Another goal/).fill("Understand logistics planning");
  await button(page,"Save profile").click();
  await text(page,"Profile saved on this Mac.").waitFor();
  await page.reload();
  assert.equal(await field(page,"Name").inputValue(),"Taylor Fictional");
  assert.equal(await page.getByLabel(/^Target roles/).inputValue(),"Supply Chain Analyst, Financial Analyst");
  assert(await page.getByRole("checkbox",{name:"Grow my network",exact:true}).isChecked());
}

async function logoutAndBack(page, origin, demo) {
  await page.goto(origin + "/");
  await button(page, "Sign out").click();
  await heading(page, "Sign in to the demo").waitFor();
  await page.goto(origin+"/drafts");
  await heading(page,"Sign in to the demo").waitFor();
  const signIn = async password => {
    await page.getByLabel("Demo username",{exact:true}).fill(demo.user);
    await page.locator('input[name="password"]').fill(password);
    await button(page,"Sign in").click();
  };
  await signIn("intentionally-invalid-fictional-password");
  await page.getByRole("alert").filter({hasText:/username or password didn’t match/}).waitFor();
  await signIn(demo.password);
  await heading(page,"Drafts").waitFor();
}

async function formFor(page, origin, group) {
  await page.goto(origin + "/candidates?bucket=" + group + "&findMore=true");
  const form = page.locator("form").filter({ has:page.getByRole("combobox",{name:"Target roles",exact:true}) });
  await form.getByRole("combobox",{name:"Target roles",exact:true}).waitFor();
  // Wait for React to attach the filter controls before clearing initial chips.
  await form.getByRole("combobox",{name:"Target roles",exact:true}).focus();
  await form.getByRole("listbox",{name:"Target roles",exact:true}).waitFor();
  await page.keyboard.press("Escape");
  const chips = form.getByRole("button",{name:/^Remove /});
  for (let attempt=0; await chips.count() && attempt<15; attempt++) {
    const count = await chips.count();
    await chips.last().click();
    await page.waitForFunction(previous => document.querySelectorAll("form input[type=hidden][name=title], form input[type=hidden][name=company], form input[type=hidden][name=industry]").length < previous, count);
    await page.keyboard.press("Escape");
  }
  assert.equal(await chips.count(),0);
  if(group==="all") for(const box of await form.locator('input[name="groups"]').all()) await box.uncheck();
  return form;
}

async function addFilter(form, label, value) {
  const box = form.getByRole("combobox",{name:label,exact:true});
  await box.fill(value);
  const options = form.getByRole("listbox",{name:label,exact:true}).getByRole("option");
  const matcher = new RegExp(value.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&"),"i");
  await options.filter({hasText:matcher}).first().waitFor();
  const exact = options.filter({hasText:new RegExp(`^${matcher.source}(?:$|Add)`,"i")});
  if (await exact.count()) await exact.first().click();
  else await box.press("Enter");
  await box.press("Escape");
}
async function find(page, form, target) {
  await form.getByLabel(/^People to find/).selectOption(String(target));
  const start = page.url();
  await button(form,"Find people").click();
  await page.waitForURL(url => url.href !== start && url.searchParams.has("findRun"));
  await resultRegion(page).waitFor();
}
async function roleSearch(page, origin, role, group, company, industry, target=1) {
  const form = await formFor(page,origin,group);
  await addFilter(form,"Target roles",role);
  if(company) await addFilter(form,"Companies (optional)",company);
  if(industry) await addFilter(form,"Industries (optional)",industry);
  const titles = await form.locator('input[type=hidden][name="title"]').evaluateAll(inputs=>inputs.map(input=>input.value));
  assert.deepEqual(titles.map(title=>title.toLowerCase()),[role.toLowerCase()],JSON.stringify(titles));
  await find(page,form,target);
  return resultRegion(page);
}
async function runRoleMatrix(page, origin) {
  const results=[];
  for(const [role,group,sector,first,company,industry,target,titles] of matrix) {
    try {
      const surface = await roleSearch(page,origin,role,group,company,industry,target ?? 1);
      const rows = await surface.getByRole("listitem").allTextContents();
      const expected = titles ?? [first];
      assert.equal(rows.length,expected.length,JSON.stringify(rows));
      rows.forEach((row,index)=>{
        assert(row.includes(expected[index]),row);
        assert.match(row,/@[a-z0-9-]+\.example/);
        assert.match(row,/Reported|Grouped|Group inferred/);
        assert(!row.includes("elsewhere.example"));
      });
      const emails = rows.map(row=>row.match(/[a-z]+@[a-z0-9-]+\.example/)[0]);
      assert.equal(new Set(emails).size,rows.length);
      results.push({role,group,sector,status:"PASS",count:rows.length,titles:expected.join(", "), ...(company ? {company} : {}), ...(industry ? {industry} : {})});
    } catch(error) { results.push({role,group,sector,status:"FAIL",detail:error.message.split("\n")[0]}); }
    console.log(JSON.stringify(results.at(-1)));
  }
  return results;
}

async function assistedAndDrafts(page, origin, pdf) {
  const form = await formFor(page,origin,"all");
  await button(page,"Search with AI").click();
  await button(page,"Generate rehearsal proposal").click();
  await text(page,"Suggested filters").waitFor();
  assert.equal(await button(page,"Remove Product Analyst").count(),0);
  await button(page,"Search with AI").click();
  assert.equal(await button(page,"Remove Product Analyst").count(),0);
  await button(page,"Search with AI").click();
  await button(page,"Use these filters").click();
  await button(page,"Remove Product Analyst").waitFor();
  await page.getByText("Start from a job posting",{exact:true}).click();
  await page.getByLabel("Public Greenhouse or Lever job link").fill("https://example.com/position");
  await button(page,"Load posting").click();
  await page.getByRole("alert").filter({hasText:"Use a public Greenhouse or Lever job link"}).waitFor();
  await page.getByLabel("Posting title",{exact:true}).fill("Product Analyst");
  await page.getByLabel("Posting company (optional)",{exact:true}).fill("Fictional Research Lab");
  await button(page,"Use posting filters").click();
  await button(page,"Remove Fictional Research Lab").waitFor();
  await button(page,"Use example link").click();
  await button(page,"Load posting").click();
  await text(page,"Posting loaded. Review the details before using them.").waitFor();
  await button(page,"Use posting filters").click();
  for(const box of await form.locator('input[name="groups"]').all())
    await box.setChecked(["peers","recruiters","managers"].includes(await box.getAttribute("value")));
  await find(page,form,3);
  const surface = resultRegion(page);
  assert.equal(await surface.getByRole("listitem").count(),3);
  const run = page.url();
  const picks = surface.getByRole("checkbox",{name:/Select .* for review/});
  for(const checkbox of (await picks.all()).slice(0,2)) await checkbox.check();
  await button(page,"Prepare selected drafts").click();
  await text(page,"Reviewing 2 selected drafts").waitFor();
  const body = page.locator('textarea[name="body"]');
  await body.waitFor();
  const initial = await body.inputValue();
  assert.match(initial,/Product Analyst|Product Analytics/);
  const recipient = () => page.getByText(/Verified work email/).innerText();
  const before = await recipient();
  assert.match(before,/@research\.example/);
  await body.fill(initial + "\n\nFictional unsaved review note.");
  await button(page,"Next draft").click();
  assert.notEqual(await recipient(), before);
  await button(page,"Next draft").click();
  assert.equal(await recipient(),before);
  assert.match(await body.inputValue(),/unsaved review note/);
  await body.fill(initial);
  await text(page,"Edit with AI").click();
  await field(page,"Wording instruction").fill("Make the closing warmer");
  await button(page,"Preview AI edit").click();
  await button(page,"Apply wording to editor").waitFor();
  assert.equal(await body.inputValue(),initial);
  await button(page,"Apply wording to editor").click();
  assert.match(await body.inputValue(),/Thank you,/);
  await button(page,"Save draft").click();
  await text(page,"Draft saved").waitFor();
  const edited=await body.inputValue();
  await page.reload();
  assert.equal(await body.inputValue(),edited);
  assert.equal(await recipient(),before);
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
  await button(page,"Skip for now").click();
  await text(page,"Reviewing 1 selected draft").waitFor();
  await page.goto(run);
  for(const checkbox of (await picks.all()).slice(0,2)) await checkbox.check();
  await button(page,"Prepare selected drafts").click();
  await text(page,"0 new drafts prepared.").waitFor();
  assert.equal(await body.inputValue(),edited);
  const draftUrl = page.url();
  await page.goto(origin + "/resumes?add=true");
  await page.locator('input[name="resume"]').setInputFiles(pdf);
  await field(page,"Display label").fill("Fictional Profile Resume");
  await button(page,"Upload resume").click();
  await text(page,"Resume uploaded and ready for explicit review-time selection.").waitFor();
  await page.goto(draftUrl);
  const attachment = page.getByRole("combobox",{name:"Resume attachment"});
  const option = attachment.locator("option").filter({hasText:"Fictional Profile Resume"});
  await option.waitFor({state:"attached"});
  const attachmentId = await option.getAttribute("value");
  await attachment.selectOption(attachmentId);
  await button(page,"Save draft").click();
  await text(page,"Draft saved").waitFor();
  await page.reload();
  assert.equal(await attachment.inputValue(), attachmentId);
  assert.equal(await recipient(),before);

  const primary = page.getByRole("button",{name:/^Simulate send/});
  await primary.click();
  const confirmation = page.getByRole("dialog",{name:"Confirm simulated send",exact:true});
  await confirmation.getByText(before.replace("Verified work email · ", ""),{exact:true}).first().waitFor();
  assert.match(await confirmation.innerText(),/Fictional Profile Resume/);
  assert.match(await confirmation.innerText(),/Thank you,/);
  await button(confirmation,"Cancel").click();
  await confirmation.waitFor({state:"hidden"});
  await primary.click();
  await button(confirmation,"Simulate send").click();
  await text(page,"Simulated send recorded in Sent.").waitFor();
  await page.goto(origin + "/sent");
  const relationships = page.getByRole("region",{name:"Relationships",exact:true}).getByRole("button");
  assert.equal(await relationships.count(), 1);
  await relationships.first().click();
  await page.getByText("Simulated message",{exact:true}).waitFor();
  await page.getByText("Relationship details",{exact:true}).click();
  await page.getByText("Local simulated send",{exact:true}).waitFor({state:"attached"});
  assert.equal(await page.getByText("Fictional Profile Resume",{exact:true}).textContent(),"Fictional Profile Resume");
  return { drafted:2, replayAdded:0, preservedRecipient:true, preservedUnsavedEdits:true, savedAndReopened:true,
    mobile360:true, attachmentPersisted:true, cancelledConfirmation:true, simulatedSent:true };
}

(async()=>{
  const browser=await firefox.launch({headless:true});
  let roleResults=[];
  const workflows={};
  let step="create account";
  try {
    const demo = await newDemo(browser,original);
    const page=demo.page;
    step="PDF/TXT profile";
    const pdf = await fileProfile(page);
    workflows.fileProfile="PASS";
    step="manual profile";
    const manualDemo=await newDemo(browser,manual);
    await manualProfile(manualDemo.page);
    workflows.manualProfile="PASS";
    step="sign out and sign back in";
    await logoutAndBack(page,original,demo);
    workflows.account="PASS";
    step="25 candidate searches";
    roleResults=await runRoleMatrix(page,original);
    step="posting, AI and draft queue";
    workflows.assistedReview=await assistedAndDrafts(page,original,pdf);
    step="zero and unverified";
    for(const role of ["Fictional Underwater Cartographer","Wildlife Biologist"]){
      const results=await roleSearch(page,original,role,"peers","","",3);
      assert.equal(await results.getByRole("listitem").count(),0);
      await page.getByText(/Could not find any candidates/).waitFor();
    }
    step="rate limit and recovery";
    const rate = await roleSearch(page,original,"Rehearsal Rate Limit","peers","","",3);
    await rate.getByText(/Apollo rate-limited/).waitFor();
    await page.waitForTimeout(1200);
    const recovered = await roleSearch(page,original,"Urban Planner","peers","","",1);
    assert.equal(await recovered.getByRole("listitem").count(),1);
    workflows.emptyUnverified429Recovery="PASS";
    assert.deepEqual([...demo.external,...manualDemo.external],[]);
    assert.deepEqual([...demo.errors,...manualDemo.errors],[]);
    assert.equal(roleResults.filter(result=>result.status==="PASS").length,25);
  } catch(error) {
    workflows.failure={step,error:error.message.slice(0,1000)};
    process.exitCode=1;
  } finally {
    const evidence={roleResults,workflows,firefox:browser.version()};
    if(process.env.NETWORKPILOT_QA_REPORT)writeFileSync(resolve(process.env.NETWORKPILOT_QA_REPORT),JSON.stringify(evidence,null,2));
    console.log(JSON.stringify({workflows,rolesPassed:roleResults.filter(result=>result.status==="PASS").length}));
    await browser.close();
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
