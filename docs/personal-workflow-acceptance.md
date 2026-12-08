# Personal workflow acceptance

December 6, 2026. Headless Firefox 159 on macOS, using isolated demo databases and synthetic providers.

## Workflow matrix

| Workflow | Result | Evidence |
| --- | --- | --- |
| Demo account | PASS | Create credentials, sign out, protected route redirects, wrong password rejected, sign back in |
| Résumé-based profile | PASS | First sign-in opens focused setup. Generated PDF selected by mouse and extracted. Generated TXT selected by keyboard at 390 px. Consent resets when text changes, and individually approved facts survive reload and save |
| Manual profile | PASS | Separate 360 px workspace. Entered two goals, career stage, two catalog roles, industry, current role and an approved project. Resumed after a new sign-in and edited from review |
| AI and posting entry | PASS | AI proposal requires a separate apply click. Imported fictional Greenhouse details and unsupported-link paste fallback both feed the same form |
| Candidate search | PASS | 25 role searches across nine sectors and five groups. Partial, zero, unverified and 429 recovery verified separately |
| Draft review | PASS | Prepared two drafts and reused both on replay. Next and Skip preserve the recipient and unsaved or saved edits. Single and batch drafts keep one editor and one collapsed wording disclosure. AI edit requires preview and apply |
| Attachment and Sent | PASS | New recruiter draft preselected the sole active résumé and retained explicit removal after reload. With an attached fictional PDF, saved and reopened the attachment, cancelled once, then confirmed one local simulated send and inspected mobile Sent |

## Candidate search results

| Job type | Sector | Group | Result | Verified rows |
| --- | --- | --- | --- | ---: |
| Clinical Research Coordinator | healthcare | peers | PASS | 1 |
| Registered Nurse | healthcare | peers | PASS | 1 |
| Medical Laboratory Scientist | healthcare | peers | PASS | 1 |
| Financial Analyst | finance | peers | PASS | 1 |
| Actuary | finance | peers | PASS | 1 |
| Internal Auditor | finance | peers | PASS | 1 |
| Manufacturing Engineer | manufacturing | peers | PASS | 1 |
| Robotics Technician | manufacturing | peers | PASS | 1 |
| Industrial Hygienist | manufacturing | peers | PASS | 1 |
| Academic Librarian | education | peers | PASS | 1 |
| Instructional Designer | education | peers | PASS | 1 |
| Solar Photovoltaic Installer | energy | peers | PASS | 1 |
| Wind Turbine Technician | energy | peers | PASS | 1 |
| Software Engineer | software | peers | PASS | 2 |
| Backend Engineer | software | peers | PASS | 1 |
| Data Engineer | software | peers | PASS | 1 |
| Analytics Engineer | software | peers | PASS | 1 |
| Supply Chain Analyst | logistics | peers | PASS | 1 |
| Freight Dispatcher | logistics | peers | PASS | 1 |
| Food Scientist | food | peers | PASS | 1 |
| Urban Planner | public services | peers | PASS | 1 |
| Clinical Research Recruiter | healthcare | recruiters | PASS | 1 |
| Plant Operations Manager | manufacturing | managers | PASS | 1 |
| Director of Finance | finance | executives | PASS | 1 |
| President | food | ceos | PASS | 1 |

The software search returned the exact title before the adjacent Backend Engineer title. A duplicate provider row and an intern were excluded. Director of Finance produced only the finance contact with a verified employer-domain address. Company domains, exact employer names, provider industry labels, a partial result, zero matches, no verified addresses, and a rate-limit recovery were exercised.

The workflow suite runs through the actual browser forms. Profile progress is checkpointed on navigation. Unsaved current-step input and career source text can survive a reload in the same tab. The source text is cleared after saving and does not enter the résumé attachment library. It generates its own PDF and text files and keeps the file-based and manual profiles in separate workspaces. The send step uses the existing fictional transport and checks the mobile Sent detail and its attachment. The harness source is [scripts/qa/personal-workflows.mjs](../scripts/qa/personal-workflows.mjs).

To reproduce, create fresh loopback rehearsal workspaces with the documented Personal launcher. Set `NETWORKPILOT_QA_COPY_ORIGIN` to a third fresh workspace to capture actual recruiter, peer and manager drafts and verify wording and attachment behavior. Run the harness with Playwright Firefox available. Set `NETWORKPILOT_QA_ORIGIN` and `NETWORKPILOT_QA_MANUAL_ORIGIN` to their exact origins and optionally set `NETWORKPILOT_QA_REPORT` to a local JSON output path. If Playwright is installed separately, set `NETWORKPILOT_QA_PLAYWRIGHT` to its absolute `index.mjs` path. Set `NETWORKPILOT_QA_SKIP_SIMULATED_SEND=1` to stop after opening and cancelling the confirmation. For the current recording path, see [the recording runbook](personal-demo-runbook.md).

Live Apollo coverage, paid enrichment, real Gmail delivery and live model behavior are outside this offline acceptance run.
