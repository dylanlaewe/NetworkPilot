import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  APPROVED_EXCEPTION,
  EXPECTED_VULNERABILITIES,
  evaluateSecurityAudit,
} from "./check-security-audit.mjs";

const reviewedEslintConfigSource = readFileSync(
  new URL("../eslint.config.mjs", import.meta.url),
  "utf8",
);

function reviewedProductionAudit() {
  return {
    vulnerabilities: {},
    metadata: { vulnerabilities: { total: 0 } },
  };
}

function reviewedFullAudit() {
  const vulnerabilities = structuredClone(EXPECTED_VULNERABILITIES);
  vulnerabilities.minimatch.via = [
    {
      name: APPROVED_EXCEPTION.package,
      dependency: APPROVED_EXCEPTION.package,
      range: APPROVED_EXCEPTION.affectedRange,
      url: `https://github.com/advisories/${APPROVED_EXCEPTION.advisory}`,
    },
  ];
  return { vulnerabilities };
}

function reviewedLockfile() {
  const packages = {
    "": {
      devDependencies: { ...APPROVED_EXCEPTION.rootDevDependencies },
    },
  };

  for (const node of APPROVED_EXCEPTION.vulnerableNodes) {
    packages[node.lockKey] = {
      version: node.version,
      dev: true,
    };
  }

  return { packages };
}

function reviewedInput() {
  return {
    productionAudit: reviewedProductionAudit(),
    fullAudit: reviewedFullAudit(),
    lockfile: reviewedLockfile(),
    latestPublishedVersion: APPROVED_EXCEPTION.latestPublishedVersion,
    eslintConfigSource: reviewedEslintConfigSource,
    today: APPROVED_EXCEPTION.reviewedOn,
  };
}

test("recognizes only the exact reviewed dev-only advisory", () => {
  assert.equal(
    evaluateSecurityAudit(reviewedInput()),
    `PASS WITH APPROVED DEV-ONLY EXCEPTION: ${APPROVED_EXCEPTION.advisory}`,
  );
});

test("fails for an unrelated dev advisory", () => {
  const input = reviewedInput();
  input.fullAudit.vulnerabilities.unrelated = {
    severity: "moderate",
    via: [],
    effects: [],
  };
  assert.throws(() => evaluateSecurityAudit(input), /full audit findings changed/);
});

test("fails for any production vulnerability", () => {
  const input = reviewedInput();
  input.productionAudit.vulnerabilities.runtime = { severity: "low" };
  input.productionAudit.metadata.vulnerabilities.total = 1;
  assert.throws(() => evaluateSecurityAudit(input), /production audit contains/);
});

test("fails when an approved dependency version changes", () => {
  const input = reviewedInput();
  input.lockfile.packages["node_modules/minimatch"].version = "11.0.3";
  assert.throws(() => evaluateSecurityAudit(input), /changed version/);
});

test("fails when an approved dependency is no longer dev-only", () => {
  const input = reviewedInput();
  input.lockfile.packages["node_modules/minimatch"].dev = false;
  assert.throws(() => evaluateSecurityAudit(input), /no longer dev-only/);
});

test("fails when the latest published minimatch version changes", () => {
  const input = reviewedInput();
  input.latestPublishedVersion = "11.0.4";
  assert.throws(() => evaluateSecurityAudit(input), /registry version changed/);
});

test("fails when npm offers a different remediation", () => {
  const input = reviewedInput();
  input.fullAudit.vulnerabilities.minimatch.fixAvailable = {
    name: "eslint",
    version: "9.40.0",
    isSemVerMajor: false,
  };
  assert.throws(() => evaluateSecurityAudit(input), /remediation changed/);
});

test("fails when the reviewed ESLint reachability premise can change", () => {
  const input = reviewedInput();
  input.eslintConfigSource += "\n// configuration changed\n";
  assert.throws(() => evaluateSecurityAudit(input), /re-review minimatch reachability/);
});

test("fails on the mandatory re-review date", () => {
  const input = reviewedInput();
  input.today = APPROVED_EXCEPTION.expiresOn;
  assert.throws(() => evaluateSecurityAudit(input), /exception expired/);
});
