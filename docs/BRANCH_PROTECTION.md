# Branch protection for `main`

Owner decision (Stage 02 authorization): the WebKit E2E job is a required merge check together with the other four CI jobs.

## Status

**Not configured yet.** This environment cannot change repository settings: the GitHub API call `PUT /repos/veryhappyman84/sanskrit-guru/branches/main/protection` was refused by the proxy with HTTP 403 ("Write access to this GitHub API path is not permitted through this proxy"). No workaround was attempted. The owner needs to apply the settings below.

## Required settings

Branch name pattern: `main`

| Setting | Value |
| --- | --- |
| Require a pull request before merging | on (required approvals: 0, because the owner merges; dismiss stale approvals: on) |
| Require status checks to pass before merging | on |
| Require branches to be up to date before merging | on |
| Required checks (exact names) | `Lint, typecheck, unit tests, build` · `E2E smoke (Playwright)` · `E2E WebKit (iPhone profile)` · `SQL migrations + RLS checks (PostgreSQL 16)` · `Secret scan (gitleaks)` |
| Allow force pushes | off |
| Allow deletions | off |
| Do not allow bypassing the above settings | owner's choice (recommended: on) |

## Steps (GitHub web)

1. Open https://github.com/veryhappyman84/sanskrit-guru/settings/branches
2. **Add branch ruleset** (or "Add classic branch protection rule") for `main`.
3. Turn on the settings in the table. In "Require status checks", search for each of the five check names and add it. A check only appears after it has run at least once on the repository (all five have run).
4. Save.

## Steps (GitHub CLI, run by the owner)

```bash
cat > protection.json <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      {"context": "Lint, typecheck, unit tests, build"},
      {"context": "E2E smoke (Playwright)"},
      {"context": "E2E WebKit (iPhone profile)"},
      {"context": "SQL migrations + RLS checks (PostgreSQL 16)"},
      {"context": "Secret scan (gitleaks)"}
    ]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": {"required_approving_review_count": 0, "dismiss_stale_reviews": true},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
gh api -X PUT repos/veryhappyman84/sanskrit-guru/branches/main/protection --input protection.json
```

Check: `gh api repos/veryhappyman84/sanskrit-guru/branches/main/protection --jq '.required_status_checks.checks[].context'` should list the five names.

If a CI job is renamed, update the required check name at the same time, or merges will wait for a check that never reports.
