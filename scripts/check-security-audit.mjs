import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

export const APPROVED_EXCEPTION = Object.freeze({
  advisory: "GHSA-g3hv-75wg-m249",
  cve: "CVE-2026-118764",
  package: "minimatch",
  affectedRange: "<11.0.1",
  latestPublishedVersion: "11.0.3",
  reviewedOn: "2026-11-01",
  expiresOn: "2026-11-15",
  eslintConfigSha256: "623ea10cc7307c6519dfdd769cb390219c876181eeb832256f345527a7a5a630",
  rootDevDependencies: Object.freeze({
    eslint: "9.39.5",
    "eslint-config-next": "16.4.3",
  }),
  vulnerableNodes: Object.freeze([
    Object.freeze({ lockKey: "node_modules/minimatch", version: "3.1.5" }),
    Object.freeze({
      lockKey: "node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch",
      version: "10.2.6",
    }),
  ]),
});

const ESLINT_DOWNGRADE = Object.freeze({
  name: "eslint",
  version: "4.0.0",
  isSemVerMajor: true,
});

const NEXT_CONFIG_DOWNGRADE = Object.freeze({
  name: "eslint-config-next",
  version: "12.0.4",
  isSemVerMajor: true,
});

export const EXPECTED_VULNERABILITIES = Object.freeze({
  "@eslint-community/eslint-utils": {
    severity: "moderate",
    via: ["eslint"],
    effects: ["@next/eslint-plugin-next", "@typescript-eslint/utils", "eslint"],
    fixAvailable: ESLINT_DOWNGRADE,
  },
  "@eslint/config-array": {
    severity: "moderate",
    via: ["minimatch"],
    effects: ["eslint"],
    fixAvailable: ESLINT_DOWNGRADE,
  },
  "@eslint/eslintrc": {
    severity: "moderate",
    via: ["minimatch"],
    effects: ["eslint"],
    fixAvailable: ESLINT_DOWNGRADE,
  },
  "@next/eslint-plugin-next": {
    severity: "moderate",
    via: ["@eslint-community/eslint-utils"],
    effects: ["eslint-config-next"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  "@typescript-eslint/eslint-plugin": {
    severity: "moderate",
    via: ["@typescript-eslint/parser", "@typescript-eslint/type-utils", "@typescript-eslint/utils", "eslint"],
    effects: [],
    fixAvailable: true,
  },
  "@typescript-eslint/parser": {
    severity: "moderate",
    via: ["@typescript-eslint/typescript-estree", "eslint"],
    effects: ["@typescript-eslint/eslint-plugin", "typescript-eslint"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  "@typescript-eslint/type-utils": {
    severity: "moderate",
    via: ["@typescript-eslint/typescript-estree", "@typescript-eslint/utils", "eslint"],
    effects: ["@typescript-eslint/eslint-plugin"],
    fixAvailable: true,
  },
  "@typescript-eslint/typescript-estree": {
    severity: "moderate",
    via: ["minimatch"],
    effects: ["@typescript-eslint/parser", "@typescript-eslint/type-utils", "@typescript-eslint/utils", "typescript-eslint"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  "@typescript-eslint/utils": {
    severity: "moderate",
    via: ["@eslint-community/eslint-utils", "@typescript-eslint/typescript-estree", "eslint"],
    effects: ["@typescript-eslint/eslint-plugin", "@typescript-eslint/type-utils", "typescript-eslint"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  eslint: {
    severity: "moderate",
    via: ["@eslint-community/eslint-utils", "@eslint/config-array", "@eslint/eslintrc", "minimatch"],
    effects: ["@eslint-community/eslint-utils", "@typescript-eslint/eslint-plugin", "@typescript-eslint/parser", "@typescript-eslint/type-utils", "@typescript-eslint/utils", "eslint-config-next", "typescript-eslint"],
    fixAvailable: ESLINT_DOWNGRADE,
  },
  "eslint-config-next": {
    severity: "moderate",
    via: ["@next/eslint-plugin-next", "eslint", "eslint-plugin-import", "eslint-plugin-jsx-a11y", "eslint-plugin-react", "typescript-eslint"],
    effects: [],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  "eslint-plugin-import": {
    severity: "moderate",
    via: ["minimatch"],
    effects: [],
    fixAvailable: true,
  },
  "eslint-plugin-jsx-a11y": {
    severity: "moderate",
    via: ["minimatch"],
    effects: ["eslint-config-next"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
  "eslint-plugin-react": {
    severity: "moderate",
    via: ["minimatch"],
    effects: [],
    fixAvailable: true,
  },
  minimatch: {
    severity: "moderate",
    via: [APPROVED_EXCEPTION.advisory],
    effects: ["@eslint/config-array", "@eslint/eslintrc", "@typescript-eslint/typescript-estree", "eslint", "eslint-plugin-import", "eslint-plugin-jsx-a11y", "eslint-plugin-react"],
    fixAvailable: ESLINT_DOWNGRADE,
  },
  "typescript-eslint": {
    severity: "moderate",
    via: ["@typescript-eslint/eslint-plugin", "@typescript-eslint/parser", "@typescript-eslint/typescript-estree", "@typescript-eslint/utils", "eslint"],
    effects: ["eslint-config-next"],
    fixAvailable: NEXT_CONFIG_DOWNGRADE,
  },
});

function sorted(values) {
  return [...values].sort();
}

function sameStrings(actual, expected) {
  return JSON.stringify(sorted(actual)) === JSON.stringify(sorted(expected));
}

function sameRemediation(actual, expected) {
  if (actual === true) return true;
  if (!actual || typeof actual !== "object") return false;
  return (
    actual.isSemVerMajor === true &&
    ["eslint", "eslint-config-next"].includes(actual.name) &&
    (expected === true || actual.name === expected.name)
  );
}

function viaIdentifiers(via) {
  return via.map((item) => {
    if (typeof item === "string") return item;
    const match = item?.url?.match(/GHSA-[a-z0-9-]+/i);
    return match?.[0] ?? `unrecognized-advisory:${item?.source ?? "unknown"}`;
  });
}

function validateProductionAudit(productionAudit) {
  const vulnerabilities = productionAudit?.vulnerabilities ?? {};
  const total = productionAudit?.metadata?.vulnerabilities?.total;
  if (Object.keys(vulnerabilities).length !== 0 || total !== 0) {
    throw new Error("production audit contains a vulnerability");
  }
}

function validateFullAudit(fullAudit) {
  const vulnerabilities = fullAudit?.vulnerabilities ?? {};
  const actualNames = Object.keys(vulnerabilities);
  const expectedNames = Object.keys(EXPECTED_VULNERABILITIES);

  if (!sameStrings(actualNames, expectedNames)) {
    throw new Error(
      `full audit findings changed (expected ${expectedNames.join(", ")}; received ${actualNames.join(", ") || "none"})`,
    );
  }

  for (const [name, expected] of Object.entries(EXPECTED_VULNERABILITIES)) {
    const actual = vulnerabilities[name];
    if (actual?.severity !== expected.severity) {
      throw new Error(`${name} severity changed from the reviewed ${expected.severity} finding`);
    }
    if (!sameStrings(viaIdentifiers(actual.via ?? []), expected.via)) {
      throw new Error(`${name} advisory/dependency cause changed`);
    }
    if (!sameRemediation(actual.fixAvailable, expected.fixAvailable)) {
      throw new Error(`${name} remediation changed from the reviewed incompatible option`);
    }
  }

  const minimatchFinding = vulnerabilities.minimatch;
  const advisory = minimatchFinding.via.find((item) => typeof item === "object");
  if (
    advisory?.name !== APPROVED_EXCEPTION.package ||
    advisory?.dependency !== APPROVED_EXCEPTION.package ||
    advisory?.range !== APPROVED_EXCEPTION.affectedRange
  ) {
    throw new Error("minimatch advisory identity or affected range changed");
  }
}

function validateLockfilePath(lockfile) {
  const packages = lockfile?.packages ?? {};
  const root = packages[""]?.devDependencies ?? {};

  for (const [name, version] of Object.entries(APPROVED_EXCEPTION.rootDevDependencies)) {
    if (root[name] !== version) {
      throw new Error(`${name} changed from the reviewed root devDependency version`);
    }
  }

  for (const node of APPROVED_EXCEPTION.vulnerableNodes) {
    const entry = packages[node.lockKey];
    if (!entry || entry.version !== node.version || entry.dev !== true) {
      throw new Error(`${node.lockKey} is missing, changed version, or is no longer dev-only`);
    }
  }
}

function validateLatestPublishedVersion(latestPublishedVersion) {
  if (latestPublishedVersion !== APPROVED_EXCEPTION.latestPublishedVersion) {
    throw new Error(
      `minimatch registry version changed from ${APPROVED_EXCEPTION.latestPublishedVersion} to ${latestPublishedVersion}; re-review is required`,
    );
  }
}

function validateEslintReachability(eslintConfigSource) {
  const digest = createHash("sha256").update(eslintConfigSource).digest("hex");
  if (digest !== APPROVED_EXCEPTION.eslintConfigSha256) {
    throw new Error(
      "eslint.config.mjs changed from the reviewed configuration; re-review minimatch reachability",
    );
  }
}

function validateReviewWindow(today) {
  if (today >= APPROVED_EXCEPTION.expiresOn) {
    throw new Error(
      `approved exception expired on ${APPROVED_EXCEPTION.expiresOn}; re-review is required`,
    );
  }
}

export function evaluateSecurityAudit({
  productionAudit,
  fullAudit,
  lockfile,
  latestPublishedVersion,
  eslintConfigSource,
  today,
}) {
  validateProductionAudit(productionAudit);
  validateFullAudit(fullAudit);
  validateLockfilePath(lockfile);
  validateLatestPublishedVersion(latestPublishedVersion);
  validateEslintReachability(eslintConfigSource);
  validateReviewWindow(today);
  return `PASS WITH APPROVED DEV-ONLY EXCEPTION: ${APPROVED_EXCEPTION.advisory}`;
}

function runNpmAudit(args) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npm, ["audit", ...args, "--json"], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (!result.stdout) {
    throw new Error(`npm audit did not return JSON: ${result.stderr.trim()}`);
  }

  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`npm audit returned invalid JSON: ${result.stderr.trim()}`);
  }
}

function runNpmViewVersion(packageName) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npm, ["view", packageName, "version", "--json"], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (result.status !== 0 || !result.stdout) {
    throw new Error(`npm view did not return registry metadata: ${result.stderr.trim()}`);
  }

  try {
    const version = JSON.parse(result.stdout);
    if (typeof version !== "string") throw new Error("version is not a string");
    return version;
  } catch {
    throw new Error(`npm view returned invalid version JSON: ${result.stdout.trim()}`);
  }
}

function main() {
  try {
    const productionAudit = runNpmAudit(["--omit=dev"]);
    const fullAudit = runNpmAudit([]);
    const lockfile = JSON.parse(readFileSync("package-lock.json", "utf8"));
    const latestPublishedVersion = runNpmViewVersion(APPROVED_EXCEPTION.package);
    const eslintConfigSource = readFileSync("eslint.config.mjs", "utf8");
    const today = new Date().toISOString().slice(0, 10);
    console.log(
      evaluateSecurityAudit({
        productionAudit,
        fullAudit,
        lockfile,
        latestPublishedVersion,
        eslintConfigSource,
        today,
      }),
    );
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
