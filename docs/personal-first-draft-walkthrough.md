# Personal first-draft walkthrough

December 6, 2026. All 25 independent fresh accounts passed from the visible demo signup screen through a saved draft reopened from the Drafts queue. Headless Firefox 159 on macOS. The contacts, employers, PDF files, model suggestions and email verification were fictional. Zero calls reached live providers. No drafts were sent.

- 15 manual, five fictional PDF, five pasted-text setups. All four career stages were tested.
- 19 searches began from the saved role. Six used editable pasted job-posting details. One deliberately unsupported link recovered through the visible pasted-detail option.
- 18 peer, four manager and three recruiter drafts. Each result matched the requested role or relevant hiring/management lane and included a fictional employer-domain work email.
- 1440×900, 1280×800, 390×844 and 360×800. All 25 draft views fit horizontally. Reduced motion was confirmed at 360 px. On mobile, the editor’s Drafts arrow returns to the queue and restores the navigation bar.

## Steps and outcomes

Every row used a separate local workspace and browser session. The only address entered was the signup page. The walkthrough used visible actions to move through setup, Today, Candidates and Drafts. Actions count clicks, checkbox or selector choices, and role submission through the first editable draft. Text entry, scrolling and subsequent saving and reopening are excluded. The median was 21 actions, with a range of 20–25. Every reopened draft retained its recipient and edited subject. Two also had body edits.

| Target role | Returned contact title | Setup | Search entry | Width | Signup | Onboarding | Search | Save/reopen | Actions |
| --- | --- | --- | --- | ---: | --- | --- | --- | --- | ---: |
| Clinical Trials Assistant | Clinical Research Recruiter | PDF | Saved role | 1440 | PASS | PASS | PASS | PASS | 23 |
| Business Intelligence Analyst | Business Intelligence Manager | manual | Saved role | 390 | PASS | PASS | PASS | PASS | 21 |
| Occupational Therapist | Occupational Therapist | manual | Pasted posting | 1280 | PASS | PASS | PASS | PASS | 23 |
| Pharmacy Technician | Pharmacy Technician | AI text | Saved role | 360 | PASS | PASS | PASS | PASS | 21 |
| Diagnostic Medical Sonographer | Diagnostic Medical Sonographer | manual | Saved role | 1440 | PASS | PASS | PASS | PASS | 20 |
| Clinical Trial Coordinator | Clinical Research Manager | PDF | Pasted posting | 390 | PASS | PASS | PASS | PASS | 25 |
| Credit Analyst | Credit Analyst | manual | Saved role | 1280 | PASS | PASS | PASS | PASS | 20 |
| Accountant | Accountant | manual | Saved role | 360 | PASS | PASS | PASS | PASS | 20 |
| Finance Recruiter | Finance Recruiter | AI text | Pasted posting | 1440 | PASS | PASS | PASS | PASS | 23 |
| Mechanical Engineer | Mechanical Engineer | manual | Saved role | 390 | PASS | PASS | PASS | PASS | 20 |
| CNC Machinist | CNC Machinist | PDF | Saved role | 1280 | PASS | PASS | PASS | PASS | 23 |
| Maintenance Supervisor | Maintenance Supervisor | manual | Saved role | 360 | PASS | PASS | PASS | PASS | 21 |
| Special Education Teacher | Special Education Teacher | manual | Saved role | 1440 | PASS | PASS | PASS | PASS | 20 |
| Admissions Counselor | Admissions Counselor | AI text | Pasted posting | 390 | PASS | PASS | PASS | PASS | 23 |
| Curriculum Specialist | Curriculum Specialist | manual | Saved role | 1280 | PASS | PASS | PASS | PASS | 20 |
| Energy Auditor | Energy Auditor | PDF | Saved role | 360 | PASS | PASS | PASS | PASS | 23 |
| Environmental Scientist | Environmental Scientist | manual | Saved role | 1440 | PASS | PASS | PASS | PASS | 20 |
| Application Security Engineer | Application Security Engineer | manual | Saved role | 390 | PASS | PASS | PASS | PASS | 20 |
| Front End Developer | Software Recruiter | AI text | Saved role | 1280 | PASS | PASS | PASS | PASS | 21 |
| UX Designer | UX Designer | manual | Pasted posting | 360 | PASS | PASS | PASS | PASS | 22 |
| Customs Broker | Customs Broker | manual | Saved role | 1440 | PASS | PASS | PASS | PASS | 20 |
| Transportation Planner | Transportation Planner | PDF | Saved role | 390 | PASS | PASS | PASS | PASS | 23 |
| Food Safety Specialist | Food Safety Specialist | manual | Pasted posting | 1280 | PASS | PASS | PASS | PASS | 22 |
| Quality Assurance Manager | Quality Assurance Manager | manual | Saved role | 360 | PASS | PASS | PASS | PASS | 21 |
| Historic Preservation Specialist | Historic Preservation Specialist | AI text | Saved role | 1440 | PASS | PASS | PASS | PASS | 21 |

## What the walkthrough surfaced

1. **Selecting a role could block Continue.** The list reopened on the default suggestions and covered the button. This was reproduced after regular keyboard selection at desktop and mobile widths. The picker now closes after applying a selection. Typing again still opens further suggestions.
2. **The handoff from Today gave the wrong impression.** “Candidate supply needs attention” and “0 actionable people” looked like an error, and the dark backing layer reduced text contrast. Some private workspaces also opened with the seeded Product Analyst filter instead of the chosen onboarding role. Today now gives a clear Find people action, the card text stays on the light surface, and the first search starts from the saved profile roles. Explicit search and prior search choices still take precedence.
3. **A résumé picked during signup looked like an attachment.** Setup now explains that files are read locally for profile suggestions and are not saved as attachments. The recruiter draft links to the Resumes library if no résumé is available. The walkthrough created the recruiter draft before any library upload, saw None and an empty library, then explicitly added the fictional PDF there, selected it on the same draft, and saved and reopened it.

Visually, the charcoal rail, Cutout mark, cobalt and square controls feel consistent. The desktop draft makes the message easy to find and the mobile action bar stays visible. On a narrow screen, a long subject can be partially hidden inside its single-line field. The result reason “Group inferred” can also sound technical, and starting with all five audiences checked adds four toggles when a user wants just one. Those are the next small usability improvements worth evaluating. This pass retains the existing layouts and workflow.

Initial harness errors were separate from product defects. Mobile Drafts uses its back arrow before Today. A parallel rebuild briefly removed test-server build files. The final 25-account run used the fixed UI and stable build throughout.

## Generated first drafts

### Recruiter

**Clinical Trials Assistant roles at Fictional Harbor Clinic**

Hi Lane,

I’m early in my career and exploring Clinical Trials Assistant roles at Fictional Harbor Clinic.

Would you have 10 minutes sometime to talk about what you look for in candidates?

Thanks,
Casey Fixture

### Manager

**Getting started as a Business Intelligence Analyst**

Hi Charlie,

I saw you’re a Business Intelligence Manager at Fictional Orbit Studio. I’m looking for my first Business Intelligence Analyst role. I built a reporting dashboard with SQL.

Could you share what you’d look for in a new grad applying for a Business Intelligence Analyst role and which skill you’d recommend sharpening first?

Thanks,
Casey Fixture

### Peer

**Your work as an Occupational Therapist**

Hi Harper,

I saw you’re an Occupational Therapist at Fictional Harbor Clinic. I’m early in my career and exploring similar work.

Could you share how you landed your first role and which skill from your day-to-day work you’d learn first?

Thanks,
Casey Fixture

## Reproduction

From the Personal checkout, run `NETWORKPILOT_PRIVATE_BUILD=personal-walkthrough npm run build`, then run `node scripts/qa/personal-first-draft-walkthrough.mjs` with headless Playwright Firefox available. When Playwright lives outside the project, set `NETWORKPILOT_QA_PLAYWRIGHT` to its absolute entry point. The harness starts one fictional database per case on ports 3440–3464 and closes its servers afterward. Optionally set `NETWORKPILOT_QA_FIRST_PORT` and `NETWORKPILOT_QA_OUTPUT` for different ports and a local evidence directory.

The live results, address quality and native Safari or personal Firefox behavior were not tested. Repository tests, typecheck, lint, build, font, send and migration guards passed. The production dependency audit showed zero vulnerabilities. The full development audit is still blocked by the previously recorded advisory-list changes involving cross-spawn and minimatch.
