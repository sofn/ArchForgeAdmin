#!/usr/bin/env node
// Print the merged protection payload by default. Only --apply writes to GitHub.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import console from "node:console";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const repoIndex = args.indexOf("--repo");
const repository = repoIndex >= 0 ? args[repoIndex + 1] : "sofn/ArchForgeAdmin";
const recognized = new Set(["--apply", "--repo"]);
for (let i = 0; i < args.length; i++) {
  if (!recognized.has(args[i])) {
    throw new Error(
      "Usage: node scripts/protect-main.mjs [--repo owner/repo] [--apply]"
    );
  }
  if (args[i] === "--repo") i++;
}
if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) {
  throw new Error("--repo must be owner/repository");
}

const endpoint = `repos/${repository}/branches/main/protection`;
const current = spawnSync("/usr/bin/gh", ["api", endpoint], {
  encoding: "utf8"
});
if (current.error) throw current.error;
if (current.status !== 0 && !current.stderr.includes("HTTP 404")) {
  throw new Error(`Cannot read existing protection: ${current.stderr.trim()}`);
}
const existing = current.status === 0 ? JSON.parse(current.stdout) : {};
const policy = JSON.parse(
  readFileSync(
    new URL("../.github/main-protection.json", import.meta.url),
    "utf8"
  )
);

const checks = new Map();
for (const check of existing.required_status_checks?.checks ?? []) {
  checks.set(check.context, { context: check.context, app_id: check.app_id });
}
for (const context of [
  ...(existing.required_status_checks?.contexts ?? []),
  ...policy.required_status_checks.contexts
]) {
  if (!checks.has(context)) checks.set(context, { context });
}

const reviews = existing.required_pull_request_reviews ?? {};
const restrictions = existing.restrictions
  ? {
      users: existing.restrictions.users.map(user => user.login),
      teams: existing.restrictions.teams.map(team => team.slug),
      apps: existing.restrictions.apps.map(app => app.slug)
    }
  : null;
const payload = {
  ...policy,
  required_status_checks: { strict: true, checks: [...checks.values()] },
  required_pull_request_reviews: {
    ...policy.required_pull_request_reviews,
    ...(reviews.require_last_push_approval !== undefined
      ? { require_last_push_approval: reviews.require_last_push_approval }
      : {}),
    require_code_owner_reviews: reviews.require_code_owner_reviews ?? false,
    required_approving_review_count: Math.max(
      reviews.required_approving_review_count ?? 0,
      1
    )
  },
  restrictions
};
// Preserve pre-existing restrictions beyond the minimum policy.
for (const name of [
  "dismissal_restrictions",
  "bypass_pull_request_allowances"
]) {
  if (reviews[name]) {
    payload.required_pull_request_reviews[name] = {
      users: reviews[name].users.map(user => user.login),
      teams: reviews[name].teams.map(team => team.slug),
      apps: (reviews[name].apps ?? []).map(app => app.slug)
    };
  }
}
for (const name of [
  "required_linear_history",
  "block_creations",
  "lock_branch",
  "allow_fork_syncing"
]) {
  if (existing[name] !== undefined) payload[name] = existing[name].enabled;
}

if (!apply) {
  console.log(
    JSON.stringify(
      { mode: "dry-run", repository, branch: "main", payload },
      null,
      2
    )
  );
} else {
  const result = spawnSync(
    "/usr/bin/gh",
    ["api", "--method", "PUT", endpoint, "--input", "-"],
    {
      encoding: "utf8",
      input: JSON.stringify(payload)
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Cannot apply protection: ${result.stderr.trim()}`);
  console.log(`Applied main protection to ${repository}`);
}
