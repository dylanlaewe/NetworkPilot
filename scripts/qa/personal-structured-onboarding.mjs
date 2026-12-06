import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { firefox } = await import(process.env.NETWORKPILOT_QA_PLAYWRIGHT
  ? pathToFileURL(process.env.NETWORKPILOT_QA_PLAYWRIGHT).href : "playwright");

const output = resolve(process.env.NETWORKPILOT_QA_OUTPUT ?? "artifacts/structured-onboarding");
mkdirSync(output, { recursive: true });
const hosts = process.env.NETWORKPILOT_QA_ORIGINS?.split(",") ?? [];
assert.equal(hosts.length, 6, "Supply six fresh loopback rehearsal origins");
assert.equal(new Set(hosts).size, 6);
assert(hosts.every(origin => /^http:\/\/np-[a-z0-9-]+\.localhost:\d+$/.test(origin)));
const title = "Product Analyst";
const groupLabels = ["Recruiters", "Peers & practitioners", "Managers & team leaders", "Executives", "CEOs & presidents"];
const cases = [
  ["Early career / New grad", "Find a job"],
  ["Early career / New grad", "Grow my network"],
  ["Career change", "Find a job"],
  ["Career change", "Grow my network"],
  ["Experienced professional", "Find a job"],
  ["Experienced professional", "Grow my network"],
];
const button = (root, name) => root.getByRole("button", { name, exact: true });
const heading = (root, name) => root.getByRole("heading", { name, exact: true });
const field = (root, name) => root.getByRole("textbox", { name, exact: true });
const check = (root, name) => root.getByRole("checkbox", { name, exact: true });
const link = (root, name) => root.getByRole("link", { name, exact: true }).filter({ visible: true });
const text = (root, value) => root.getByText(value, { exact: true });

function resumePdf() {
  const stream = "BT /F1 12 Tf 40 700 Td (Product Analyst) Tj 0 -20 Td (Built SQL dashboards for a public library.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let result = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = result.length;
    result += `${i+1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return Buffer.from(result + "xref\n0 6\n0000000000 65535 f \n" +
    offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + result.length + "\n%%EOF\n");
}
async function phase(page, destination, action = "Continue") {
  await button(page,action).click();
  await heading(page,destination).waitFor();
}
async function accent(page, locator, reduced) {
  await page.keyboard.press("Tab");
  for (let i = 0; i < 60 && !await locator.evaluate(element => document.activeElement === element); i++)
    await page.keyboard.press("Tab");
  assert.equal(await locator.evaluate(element => element.matches(":focus-visible")),true, "AI control is keyboard reachable");
  const state = () => locator.evaluate(element => {
    const style = getComputedStyle(element, "::after");
    return { name:style.animationName, iteration:style.animationIterationCount, outline:getComputedStyle(element).outlineWidth };
  });
  const keyboard = await state();
  assert.equal(keyboard.name === "none",reduced);
  assert.equal(keyboard.outline,"3px");
  await heading(page,/Set up your profile|Find people|Drafts|Candidates/).filter({visible:true}).first().hover();
  await locator.hover();
  const hovered = await state();
  if (!reduced) assert.equal(hovered.iteration,"infinite");
  return { keyboard, hovered };
}

async function run(browser, [stage, goal], index) {
  const origin = hosts[index];
  const detailed = index === 0;
  const reduced = index === 1;
  const viewport = { width:index % 2 ? 390 : 1440, height:index % 2 ? 844 : 900 };
  const context = await browser.newContext({ viewport, reducedMotion: reduced ? "reduce" : "no-preference" });
  const errors = [];
  await context.route("**/*", route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push("External browser request");
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
  page.on("pageerror", error => errors.push(error.message));
  let current = "sign-up";
  const result = { stage, goal, viewport };
  async function reportDraft(row) {
    const selected = await row.locator("b, strong").first().innerText();
    await button(row,"Create draft").click();
    await page.waitForURL(url => url.pathname === "/drafts");
    const body = field(page,"Message body");
    const subject = field(page,"Subject");
    await body.waitFor();
    return { selected, subject:await subject.inputValue(), body:await body.inputValue() };
  }
  try {
    await page.goto(origin+"/owner-sign-in");
    const signIn = randomBytes(22).toString("hex");
    await page.getByLabel("Demo username",{exact:true}).fill("casey-fixture");
    await page.getByLabel(/^Demo password/).fill(signIn);
    await page.getByLabel("Confirm demo password",{exact:true}).fill(signIn);
    await button(page,"Create demo login").click();
    await heading(page,"Set up your profile").waitFor();
    if (index <= 1) result.signUpAccent = await accent(page,button(page,"Get context with AI"),reduced);
    current = "manual steps";
    await phase(page,"What would you like to do?","Fill it out manually");
    if (index <= 1) {
      const names = await heading(page,"What would you like to do?").evaluate(el => {
        const panel=el.closest("section");
        return [getComputedStyle(panel).animationName, getComputedStyle(panel,"::after").animationName,
          getComputedStyle(panel.previousElementSibling,"::before").animationName];
      });
      assert(names.every(name => (name==="none")===reduced));
      result.wizardAnimations=names;
    }
    await check(page,goal).check();
    await phase(page,"Where are you in your career?");
    await page.getByRole("radio",{name:stage,exact:true}).check();
    await phase(page,"What roles interest you?");
    const roles = page.getByRole("combobox",{name:"Target roles",exact:true});
    await roles.fill(title);
    await roles.press("Enter");
    await button(page,"Remove "+title).waitFor();
    await phase(page,"Which industries interest you?");
    await phase(page,"What are you doing now?");
    await field(page,"Name").fill("Casey Fixture");
    if (stage === "Experienced professional") await field(page,"Profile headline (optional)").fill("Director of Analytics");
    await phase(page,"School and degree");
    const education = page.getByLabel("Education status",{exact:true});
    if (detailed) {
      await education.selectOption("completed");
      await field(page,"School or training provider").fill("Cedar College");
      await page.reload();
      assert.equal(await field(page,"School or training provider").inputValue(),"Cedar College");
    } else if (index===1) await education.selectOption("no-degree");
    else if (index===2) await education.selectOption("not-applicable");
    await phase(page,"Work experience");
    const employment = page.getByRole("combobox",{name:"Work experience",exact:true});
    if (detailed) {
      await employment.selectOption("has-work");
      await field(page,"Current or most recent job title").fill("Data Analyst Intern");
      await phase(page,"School and degree","Back");
      assert.equal(await field(page,"School or training provider").inputValue(),"Cedar College");
      await phase(page,"Work experience");
      assert.equal(await field(page,"Current or most recent job title").inputValue(),"Data Analyst Intern");
    } else if(index===1) await employment.selectOption("no-work");
    await phase(page,"Add a résumé");
    if (detailed) {
      const picker=page.getByLabel("Choose a résumé (PDF or TXT)",{exact:true});
      const choose=page.waitForEvent("filechooser");
      await picker.click();
      await (await choose).setFiles({name:"fictional-education.pdf",mimeType:"application/pdf",buffer:resumePdf()});
      await button(page,"Read file locally").click();
      await text(page,"Text is ready to review.").waitFor();
      await page.reload();
      const source=field(page,"Text read from résumé");
      await source.waitFor();
      assert.match(await source.inputValue(),/Built SQL dashboards/);
      await button(page,"Built SQL dashboards for a public library.").click();
      await text(page,"Project on your profile: Built SQL dashboards for a public library.").waitFor();
      await phase(page,"Get information from ChatGPT or Claude");
    } else await phase(page,"Get information from ChatGPT or Claude","Skip for now");
    current="external import";
    if (detailed) {
      await button(page,"Copy prompt").click();
      await page.getByRole("status").filter({hasText:/Prompt copied|Prompt selected/}).waitFor();
      await field(page,"Paste the AI reply").fill("Unsupported pasted text");
      await button(page,"Review pasted details").click();
      await page.getByRole("alert").filter({hasText:/Paste the JSON reply/}).waitFor();
      const sample=JSON.stringify({education:{status:"completed",school:"cedar college",credential:"Computer Science"},
        work:{status:"has-work",role:"Chief Executive Officer",organization:"Wrong employer"},project:"Built an unrelated sales dashboard."});
      await field(page,"Paste the AI reply").fill(sample);
      await page.reload();
      assert.equal(await field(page,"Paste the AI reply").inputValue(),sample);
      await button(page,"Review pasted details").click();
      const review=page.getByRole("region",{name:"Review imported details"});
      await review.waitFor();
      assert.equal(await review.getByRole("checkbox").count(),1);
      assert(await button(review,"Add selected details").isDisabled());
      await review.getByRole("checkbox",{name:/Education.*Computer Science/}).check();
      await button(review,"Add selected details").click();
      await text(page,"Selected details added. Review them before saving your profile.").waitFor();
      await page.screenshot({path:resolve(output,"external-review.png")});
      await phase(page,"Review your profile");
      await page.getByText(/Computer Science · Cedar College/).waitFor();
      await page.getByText(/Data Analyst Intern · Built SQL dashboards/).waitFor();
      assert.equal(await page.getByText(/Wrong employer|unrelated sales dashboard/).count(),0);
      assert.equal(await page.getByRole("checkbox",{name:/Allow drafts to use this project/}).isChecked(),false);
      // Leave the optional project unapproved in this account so the paired draft test compares the goals alone.
    } else {
      await phase(page,"Review your profile","Skip for now");
      if(index===1) {
        await text(page,"No degree or credential").waitFor();
        await text(page,"No work experience yet").waitFor();
      }
    }
    await button(page,"Save profile").click();
    await page.waitForURL(origin+"/today");
    if(detailed) {
      await link(page,"Settings").click();
      await link(page,"Open Personal Info").click();
      await text(page,"Education and work experience").click();
      assert.equal(await field(page,"Degree, field of study, or credential").inputValue(),"Computer Science");
      assert.equal(await field(page,"Current or most recent job title").inputValue(),"Data Analyst Intern");
      assert.equal(await field(page,"Employer or organization (optional)").inputValue(),"");
      await link(page,"Today").click();
    }

    current="AI proposal and manual search";
    await link(page,"Find people").click();
    await heading(page,"Candidates").waitFor();
    await button(page,"Remove "+title).waitFor();
    const group=page.getByRole("group",{name:"Who do you want to meet?"});
    const selected = async () => {
      const checked=[];
      for (const label of groupLabels) if (await check(group,label).isChecked()) checked.push(label);
      return checked;
    };
    result.defaultGroups=await selected();
    assert.deepEqual(result.defaultGroups,groupLabels);
    if(index<=1) result.searchAccent=await accent(page,button(page,"Search with AI"),reduced);
    await button(page,"Search with AI").click();
    result.disclosedStage = await text(page,stage).count()>0;
    assert.equal(result.disclosedStage,goal==="Find a job");
    await button(page,"Generate rehearsal proposal").click();
    const suggested=page.getByText(/^Groups suggested:/);
    await suggested.waitFor();
    result.proposalGroups=(await suggested.innerText()).replace(/^Groups suggested: /,"").replace(/\.$/,"").split(", ");
    assert.deepEqual(result.proposalGroups,goal==="Find a job" ? groupLabels.slice(0,2).reverse() : groupLabels.slice(1,3));
    result.rationale=await page.getByText(/Start with Product Analyst from your saved Personal Info/).innerText();
    assert.deepEqual(await selected(),groupLabels);
    await button(page,"Search with AI").click();
    // Use an identical role, company, recipient scope, and count across the six accounts.
    const company = page.getByRole("combobox",{name:"Companies (optional)",exact:true});
    await company.fill("Fictional Research Lab");
    await company.press("Enter");
    await button(page,"Remove Fictional Research Lab").waitFor();
    for(const label of groupLabels.slice(3)) await check(group,label).uncheck();
    await page.getByLabel(/^People to find/).selectOption("3");
    await button(page,"Find people").click();
    const results=page.getByRole("region",{name:"Apollo search results",exact:true});
    const rows=results.getByRole("listitem");
    await rows.first().waitFor();
    assert.equal(await rows.count(),3);
    result.results=await rows.allTextContents();
    assert(result.results.some(row=>row.includes("Riley Example")));
    assert(result.results.some(row=>row.includes("Alex Example")));
    assert(result.results.some(row=>row.includes("Nico Example")));
    current="draft and reopen";
    result.drafts={};
    for(const [name, expected] of [["manager","Nico Example"],["peer","Riley Example"],["recruiter","Alex Example"]]) {
      if(name!=="manager") {
        if(viewport.width <= 760) await page.getByRole("button",{name:/^Drafts/}).filter({visible:true}).click();
        await link(page,"Candidates").click();
        await rows.first().waitFor();
      }
      const row=rows.filter({ hasText:expected });
      result.drafts[name]=await reportDraft(row);
      if(name==="manager" && index<=1) {
        const toggle=text(page,"Edit with AI");
        if(viewport.width<=760) await toggle.scrollIntoViewIfNeeded();
        const subject = field(page,"Subject");
        await subject.focus();
        await page.keyboard.press("Shift+Tab");
        assert.equal(await toggle.evaluate(el=>el.matches(":focus-visible")),true);
        assert.equal(await toggle.evaluate(el=>getComputedStyle(el,"::after").animationName==="none"),reduced);
        await toggle.hover();
        assert.equal(await toggle.evaluate(el=>getComputedStyle(el,"::after").animationName==="none"),reduced);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width);
        await page.screenshot({path:resolve(output,index===0?"manager-draft-desktop.png":"manager-draft-mobile.png")});
      }
    }
    const draftBody=field(page,"Message body");
    const original=await draftBody.inputValue();
    await draftBody.fill(original.replace("Thanks,","Thank you,"));
    await button(page,"Save draft").click();
    await text(page,"Draft saved").waitFor();
    await page.reload();
    assert.equal(await draftBody.inputValue(),original.replace("Thanks,","Thank you,"));
    assert.deepEqual(errors,[]);
    result.status="PASS";
  } catch(error) {
    result.status="FAIL";
    result.failure={current,message:error.message.slice(0,1700), where:error.stack?.split("\n").find(line=>line.includes("run ("))};
    await page.screenshot({path:resolve(output,"failure-"+index+".png")}).catch(()=>{});
  } finally {
    await context.close();
  }
  return result;
}

const browser=await firefox.launch({headless:true});
try {
  const rows = await Promise.all(cases.map(async (item, index) => {
    const result=await run(browser,item,index);
    console.log(JSON.stringify({ index, stage:result.stage, goal:result.goal,status:result.status,failure:result.failure }));
    return result;
  }));
  writeFileSync(resolve(output,"goal-matrix.json"),JSON.stringify(rows,null,2));
  assert(rows.every(row=>row.status==="PASS"));
  assert(rows.every(row=>JSON.stringify(row.results)===JSON.stringify(rows[0].results)));
  for(let i=0;i<rows.length;i+=2) {
    assert.equal(rows[i].drafts.recruiter.body,rows[i+1].drafts.recruiter.body);
    assert.equal(rows[i].drafts.peer.body,rows[i+1].drafts.peer.body);
    assert.equal(rows[i].drafts.manager.body===rows[i+1].drafts.manager.body,i===4);
  }
} finally {
  await browser.close();
}
