# Accepted development-only advisories

This file records narrowly bounded, temporary exceptions for vulnerabilities that
are absent from the production dependency tree and are not reachable through the
NetworkPilot production runtime. It does not change npm severity data or make the
raw full `npm audit` pass.

## 2026-11-01 production and compatible development remediation

Three newly disclosed Next.js advisories, including two critical remote-code-
execution findings, were remediated before the Cutout Architecture deployment by
updating `next` from 16.3.8 to 16.4.3. The matching `eslint-config-next` package
was updated to 16.4.3. The production dependency audit is empty after the update.

Compatible development-only patches were also applied: Vitest 4.1.12,
Vite 7.3.7, and Zod 4.6.7. Those updates remove the reviewed Vitest mock-server,
Vite launch-editor/file-serving, and Zod resource-exhaustion advisories without
using `npm audit fix --force`, dependency downgrades, or major-version changes.

## GHSA-g3hv-75wg-m249 / CVE-2026-118764

| Field | Reviewed value |
| --- | --- |
| Status | Temporarily accepted for development tooling only |
| Severity | Moderate |
| Affected package | `minimatch` (`<11.0.1` is reported as affected) |
| Weakness | Glob-pattern amplification denial of service (CWE-405) |
| Reviewed | 2026-11-01 |
| Mandatory re-review | 2026-11-15 (the security gate fails on this date) |
| Latest registry release at review | `11.0.3` |

### Exact installed nodes

```text
root devDependency eslint@9.39.5
├─ minimatch@3.1.5
├─ @eslint/config-array@0.21.2 → minimatch@3.1.5
└─ @eslint/eslintrc@3.3.7 → minimatch@3.1.5

root devDependency eslint-config-next@16.4.3
├─ eslint-plugin-import@2.32.0 → minimatch@3.1.5
├─ eslint-plugin-jsx-a11y@6.10.2 → minimatch@3.1.5
├─ eslint-plugin-react@7.37.5 → minimatch@3.1.5
└─ typescript-eslint@8.70.0
   └─ @typescript-eslint/typescript-estree@8.70.0 → minimatch@10.2.6
```

Both installed `minimatch` lockfile nodes are marked `dev: true`.
`npm audit --omit=dev` reports zero vulnerabilities. The full audit propagates
this one advisory through 16 development-tool package findings; the security
gate validates the exact names, causes, severities, remediation compatibility,
versions, dev-only flags, registry version, ESLint configuration digest, and
review expiry.

### Reachability assessment

The advisory describes attacker-controlled glob patterns processed at
`optimizationLevel >= 2`. NetworkPilot does not accept glob patterns from HTTP
requests, provider data, Gmail data, candidate data, environment values, or
other production inputs. ESLint runs only as a local development/CI command
against repository-controlled paths and configuration. Neither ESLint,
`eslint-config-next`, TypeScript ESLint, nor `minimatch` is present in the
production dependency tree or loaded by `next start`.

The upstream description specifically identifies the optimizer implemented in
minimatch 10.2.6. GitHub's advisory range currently also includes 3.1.5, whose
applicability is under public clarification because that older source does not
contain the described optimizer. The gate conservatively treats both installed
nodes as affected until the advisory range changes.

Accordingly, the finding is **not reachable through the NetworkPilot production
runtime**. This is a scoped conclusion about this repository, not a claim that
the upstream vulnerability is harmless in other environments.

### Remediation assessment

The patched minimatch line is 11.x, while the current supported ESLint and
typescript-eslint dependency ranges require older major lines. A global forced
override would change the module API beneath multiple plugins and is not an
approved security repair. npm's current automatic proposals are incompatible
major-version downgrades of ESLint or `eslint-config-next`, not supported updates
for this Next 16 project. The exact downgrade version npm displays can vary with
registry resolution, so the gate requires the remediation to remain major and
incompatible rather than trusting that unstable suggestion. ESLint 10 was evaluated but rejected because the
current import, React, and accessibility plugins declare support only through
ESLint 9.

No forced audit fix, transitive major override, forked replacement, or framework
downgrade is approved. Remediate and remove this exception when any of these
occurs:

- current ESLint/Next tooling publishes compatible minimatch 11 dependency ranges;
- the advisory range is corrected so the installed versions are no longer findings;
- a supported replacement lint stack removes the dependency;
- the mandatory re-review date arrives; or
- any change makes glob patterns user-, network-, provider-, candidate-, Gmail-,
  Apollo-, or environment-controlled.

### Enforcement

Run the repository's standard security validation command:

```bash
npm run check:security-audit
```

The gate passes only when the production audit is empty and the full audit is
exactly the reviewed development-only propagation of GHSA-g3hv-75wg-m249.
Any new advisory, changed dependency path or version, production finding,
compatible remediation, registry release, ESLint configuration change, loss of
a dev-only marker, or expiry fails closed. The expected current result is:

```text
PASS WITH APPROVED DEV-ONLY EXCEPTION: GHSA-g3hv-75wg-m249
```

The raw full `npm audit` remains nonzero with moderate development-tool findings;
it must not be described as zero vulnerabilities.
