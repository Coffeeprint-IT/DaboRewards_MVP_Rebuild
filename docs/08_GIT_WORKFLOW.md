# Git Workflow — DaboRewards MVP

> **Rule zero:** Nothing goes directly into `main`. Everything goes through a branch.

---

## Branch Hierarchy

```
main          ← production only; protected; PR required to merge
  └─ develop  ← integration branch; all feature/fix branches merge here
       ├─ feature/*   new features
       ├─ fix/*       bug fixes
       └─ docs/*      documentation changes
```

| Branch | Purpose | Who merges |
|---|---|---|
| `main` | Live production. Must always be deployable. | Admin only, via PR from `develop` after QA. |
| `develop` | Integration. Running sum of all merged work. | Anyone, via PR from feature/fix branch after local test. |
| `feature/*` | One feature per branch. | Author, after local build passes. |
| `fix/*` | One bug fix per branch. | Author, after fix verified. |
| `docs/*` | Documentation only — no SQL or TS. | Author. |
| `hotfix/*` | Critical production bug (bypasses develop). | Admin only — see Hotfix procedure below. |

---

## Daily Workflow

### Starting new work

```bash
# Always start from develop, not main
git checkout develop
git pull origin develop

# Create your branch
git checkout -b feature/my-feature
# or
git checkout -b fix/bug-name
# or
git checkout -b docs/update-name
```

### During development

```bash
# Work on the branch — small, focused commits
git add <specific-files>
git commit -m "feat: describe what changed"

# Keep it current with develop (rebasing preferred over merging)
git fetch origin develop
git rebase origin/develop
```

### Before merging to develop

**Build check — both apps must build clean:**

```bash
pnpm --filter consumer-web build
pnpm --filter admin-dashboard build
```

**Migration check (if SQL changed):**

```bash
npx supabase db push --linked
```

**Then push and open a PR:**

```bash
git push origin feature/my-feature
# Open PR: feature/my-feature → develop
```

### Merging develop → main (release)

Only after full QA on the `develop` deployment:

```bash
git checkout main
git pull origin main
git merge --no-ff develop -m "release: v1.x — <summary>"
git push origin main
git tag release/v1.x
git push origin release/v1.x
```

---

## Merge Flow (visual)

```
feature/xxx ──► develop ──► [QA + validate] ──► main ──► Vercel production
fix/xxx     ──►         ──►                 ──►
```

**Never:**
```
feature/xxx ──► main    ✗ blocked by branch protection
fix/xxx     ──► main    ✗ blocked
direct push ──► main    ✗ blocked
direct push ──► develop ✗ bad practice — always use PR
```

---

## Deployment Flow

### Consumer web
```bash
cd apps/consumer-web
pnpm build
rm -rf .vercel/output/static && mkdir -p .vercel/output/static && cp -r dist/* .vercel/output/static/
npx vercel deploy --prebuilt --prod
```

### Admin dashboard
```bash
cd apps/admin-dashboard
pnpm build
rm -rf .vercel/output/static && mkdir -p .vercel/output/static && cp -r dist/* .vercel/output/static/
npx vercel deploy --prebuilt --prod
```

### Supabase migrations
```bash
# From monorepo root
npx supabase db push --linked
```

**Deployment only happens from `main` or a designated release branch.** Feature branches are never deployed to production directly.

---

## Commit Message Convention

```
<type>(<scope>): <short description>

Types:
  feat     new feature
  fix      bug fix
  refactor code restructure, no behaviour change
  docs     documentation only
  chore    build system, deps, tooling
  test     adding/updating tests
  sql      Supabase migration only

Examples:
  feat(consumer): add reward redemption modal
  fix(admin): campaign banner_url not persisted on edit
  sql: add reward_redeem to analytics event_type constraint
  docs: update git workflow with hotfix procedure
```

---

## Rollback Process

### Roll back a Vercel deployment (consumer or admin)

```bash
# List recent deployments
npx vercel ls

# Promote a previous deployment to production
npx vercel promote <deployment-url> --scope farraatiqa97-5905s-projects
```

### Roll back a Supabase migration

Supabase does not auto-roll back applied migrations. Manual steps:

1. Write a new `YYYYMMDDXXXXXX_rollback_<name>.sql` migration that reverses the bad change
2. Push: `npx supabase db push --linked`
3. Commit the rollback migration to the branch and merge

**Never delete or edit an already-pushed migration file.** Always add a new one.

### Roll back Git to a previous release

```bash
# Find the tag
git tag -l "release/*"

# Create a hotfix branch from the last good tag
git checkout -b hotfix/rollback-to-v1.x release/v1.x
# Fix or just redeploy from this state
git push origin hotfix/rollback-to-v1.x
# PR hotfix → main
```

---

## Hotfix Procedure

A hotfix is a **critical production bug** that cannot wait for the normal develop → main cycle.

```bash
# Branch from main (not develop)
git checkout main
git pull origin main
git checkout -b hotfix/describe-the-fix

# Make the minimal fix
# Build and test locally
pnpm --filter consumer-web build
pnpm --filter admin-dashboard build

# Push and open PR directly to main
git push origin hotfix/describe-the-fix
# PR: hotfix/describe-the-fix → main

# After merging to main, ALSO merge back into develop
git checkout develop
git merge --no-ff main -m "chore: sync hotfix back to develop"
git push origin develop
```

**Hotfixes must be backported to `develop` immediately** to prevent regression on the next release.

---

## Branch Naming Reference

| Prefix | Example | Use |
|---|---|---|
| `feature/` | `feature/ag-demo` | New capability |
| `fix/` | `fix/claim-qr-pin-bypass` | Bug fix |
| `docs/` | `docs/update-api-reference` | Docs only |
| `hotfix/` | `hotfix/campaign-draw-crash` | Critical prod fix |
| `release/` | `release/v1.1` | (tag, not branch) |
| `chore/` | `chore/upgrade-supabase-cli` | Tooling / deps |

---

## Protected Branches

| Branch | Protection | Notes |
|---|---|---|
| `main` | PR required, no direct push, no force push, no deletion | **Convention-enforced now; enable GitHub branch protection when repo is made public or account upgraded to Pro** |
| `develop` | At least 1 review before merge | Enforced by team convention |

### Enabling GitHub Branch Protection (when available)

Go to **Settings → Branches → Add branch protection rule** for `main`:
- ✅ Require a pull request before merging
- ✅ Require approvals: 1
- ✅ Dismiss stale pull request approvals when new commits are pushed
- ✅ Do not allow bypassing the above settings
- ✅ Restrict who can push to matching branches (admins only)

Until then: **team commitment** is the enforcement. Never push directly to `main`.

---

## Current Release State

| Tag | Commit | Date | Notes |
|---|---|---|---|
| `release/v1-baseline` | `d2462b4` | 2026-05-27 | Initial production release with all Phase 1–7 features |

---

## Quick Reference Card

```
New feature:   git checkout develop && git checkout -b feature/xxx
New fix:       git checkout develop && git checkout -b fix/xxx
Done, push:    git push origin <branch-name>
Open PR to:    develop  (never main)
Release:       develop → main (PR, after QA)
Emergency:     git checkout main && git checkout -b hotfix/xxx → PR to main → backport develop
```
