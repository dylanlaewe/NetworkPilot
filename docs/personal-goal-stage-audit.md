# Personal onboarding and goal behavior

December 6, 2026. The paired browser journeys use the same fictional Product Analyst target, the same company and the same three recipient groups in fresh local workspaces. The experienced profiles use Director of Analytics as their headline, so the comparison also tests a leadership background. The app has no distinct leadership career-stage option. All six journeys returned the same three people in the same order: Alex Example (recruiter), Riley Example (peer) and Nico Example (manager). Each journey opened all three draft types, edited a draft, saved it and reopened it.

## How the controls work today

| Stage | Find a job | Grow my network |
| --- | --- | --- |
| Early career / New grad | AI suggests peers and recruiters. A new draft to a manager asks what they look for in a new grad and which skill to sharpen first. | AI suggests peers and managers. The manager draft asks which skill helps someone do the work well. |
| Career change | AI suggests peers and recruiters. The manager draft asks what helps someone new to a Product Analyst role contribute early. | AI suggests peers and managers. The manager draft uses the general skill question. |
| Experienced professional, Director of Analytics headline | AI suggests peers and recruiters. The manager draft uses the general skill question. | AI suggests peers and managers. The manager draft uses the same general question. |

- **Manual defaults.** A fresh Candidates view starts with saved role titles and all five audience checkboxes. A previous search can supply the current filters. A leadership headline does not replace a recognized saved target role.
- **Manual query and rank.** The request uses submitted titles, groups, companies, industries, and requested number. The scoped adapter derives provider titles and seniority from the role and audience. Ranking uses the actual contact title and role match, and the result also has to satisfy employer, identity, verified address, suppression, and duplicate rules. The saved goal and stage never enter that search request or ranking. Selecting a different audience can change the query and people returned. A stage change alone will not.
- **AI proposal.** Search with AI can propose recognized saved roles and a restricted audience. Find a job adds recruiters to peers. Grow my network adds managers to peers. Both goals allow all three. The stage is disclosed to the model when Find a job is selected. Executives and CEOs can still be chosen manually. A rehearsal includes every eligible group. A configured live model can choose a subset, which this audit did not test. Applying a proposal prepares the form and Find people still requires a separate click.
- **Copy.** The recruiter asks for ten minutes about candidate criteria. The peer asks how the recipient got started and which skill to learn first. Within each paired stage those drafts stay the same across goals. Early-career language can appear in both goals, unless a relevant approved fact takes its place. Managers use the first-role ask for job seekers at early-career, career-change or returning-to-work stages. Executive and CEO defaults are set by the recipient group. Their specific word choices do not reflect a separate leadership stage.
- **Scope.** Education and work details are stored on the profile and editable in Personal Info. They do not independently enter search or outbound copy. A compatible project can appear in copy after explicit draft-fact approval.

## Examples from the fictional manager drafts

- **Early career, Find a job:** “Could you share what you’d look for in a new grad applying for a Product Analyst role and which skill you’d recommend sharpening first?”
- **Career change, Find a job:** “Could you share what helps someone new to a Product Analyst role contribute early?”
- **Grow my network, or either experienced profile:** “Could you share one skill that helps someone do this work well?”

## Possible next improvement

If the goal should steer who comes back without AI, offer goal-based starting group selections and leave them editable. Treat leadership as a separate product decision if it needs its own stage or default audience. A saved goal by itself does not currently change manual discovery.

## Browser acceptance

The manual path covered school and degree, work experience, a locally read fictional PDF, and the external reply. It rejected a non-JSON paste, restored pasted text on refresh, and required an unchecked review choice before adding a missing credential. A conflicting job title and employer and a conflicting project were ignored. The previously entered school and role and the PDF-derived project survived review and save. Other accounts exercised no degree, not applicable, no work and both optional skips.

At 1440×900 and 390×844, keyboard focus was visible on the three AI controls, with a continuous hover or focus accent under normal motion settings. The 390×844 reduced-motion check retained the focus state with the animation disabled. The wizard’s transition and ambient background also stopped under reduced motion. The approved sign-in animation remained the existing implementation.

## Reproduction

Run the application build with the existing Personal launcher in six fresh fictional demo workspaces. Set `NETWORKPILOT_QA_ORIGINS` to their comma-separated loopback origins and run `node scripts/qa/personal-structured-onboarding.mjs` with Playwright Firefox available. Set `NETWORKPILOT_QA_PLAYWRIGHT` if Playwright lives elsewhere. The optional `NETWORKPILOT_QA_OUTPUT` points to a local artifact directory. The existing `scripts/qa/personal-workflows.mjs` exercises the separate built-in assisted path and the 25-role regression.
