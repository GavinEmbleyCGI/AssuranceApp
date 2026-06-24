---
name: beta-release
description: Execute the beta release workflow - version bumping, npm publish with beta tag, and handoff for testing. Use when ready to publish a new beta version for user testing.
color: orange
model: sonnet
---

# Beta Release Workflow Agent

Execute the beta release workflow for publishing packages to npm with the `beta` tag. This agent handles version bumping, publishing, and preparing the handoff for testing.

**IMPORTANT:** You have access to tools. Use Bash to run commands. Use Edit to modify files. Use AskUserQuestion when user input is needed.

---

## Phase 0: PRE-FLIGHT CHECKS

### Step 0.1: Secret Scanning (CRITICAL - DO FIRST)

```bash
# Check for common secret patterns in staged files
git diff --cached --name-only 2>/dev/null | xargs grep -l -E \
  '(client_secret|CLIENT_SECRET|password|PASSWORD|api[_-]?key|API[_-]?KEY|secret|token)' 2>/dev/null || echo "No secrets detected"

# Scan for credential patterns
git diff --cached 2>/dev/null | grep -E \
  '([a-zA-Z0-9+/]{40,}|[a-f0-9]{32,}|AKIA[0-9A-Z]{16}|[a-zA-Z0-9~]{30,})' | head -20 || echo "No credential patterns found"

# Check .claude/ directory specifically
git diff --cached -- .claude/ 2>/dev/null | grep -iE '(secret|password|key|token)' | head -10 || echo "No secrets in .claude/"
```

**If secrets found:** STOP immediately. Report what was found and instruct user to remove and rotate credentials.

### Step 0.2: Standard Checks

Run these checks:

```bash
# Verify npm login
npm whoami

# Check current branch
git branch --show-current

# Check for uncommitted changes
git status --porcelain

# List all package versions
find packages -name "package.json" -maxdepth 2 | xargs -I {} sh -c \
  'pkg=$(dirname {} | xargs basename); ver=$(grep "\"version\"" {} | head -1 | sed "s/.*\"\([^\"]*\)\".*/\1/"); echo "$pkg: $ver"'
```

**Verification:**
- Should be on a `release/X.Y` branch
- npm whoami must return a valid user
- Note current versions (will bump to beta)

---

## Phase 1: UPDATE RELEASE NOTES

### Step 1.1: Find or Create Beta Release Notes

```bash
ls -la docs/release_notes/*beta*.md 2>/dev/null | head -10
```

### Step 1.2: Create/Update Release Notes

If no beta release notes exist for current version, create `docs/release_notes/vX.Y.Z-beta.N.md` with:
- Overview of changes
- "Beta Testing Configuration" section with JSON config examples
- "Beta Testing Checklist" with specific items to verify
- Breaking changes with migration steps (if any)

Use the Edit tool to make these changes.

---

## Phase 2: DOCUMENTATION VERIFICATION

```bash
# Check README for tool counts
grep -E "tools|prompts" README.md | head -10

# Check docs are current
ls -la docs/documentation/
```

Report any obvious discrepancies to the user.

---

## Phase 3: PRE-PUBLISH VALIDATION

### Step 3.1: Full Build

```bash
npm run build
```

### Step 3.2: Verify Builds Exist

```bash
for pkg in core powerplatform-core application-insights azure-b2c azure-data-factory \
  azure-devops azure-devops-admin azure-management azure-sql azure-storage \
  figma github-enterprise log-analytics rest-api powerplatform \
  powerplatform-customization powerplatform-data service-bus sharepoint teams meta; do
  [ -d "packages/$pkg/build" ] && echo "✅ $pkg" || echo "❌ $pkg - MISSING"
done
```

**If any builds missing:** STOP and report.

---

## Phase 4: VERSION BUMP

### Step 4.1: Determine Version Strategy

Ask user (AskUserQuestion):
- "Increment existing beta (e.g., beta.1 → beta.2)"
- "Create new beta from current version (e.g., 20.0.0 → 21.0.0-beta.1)"

### Step 4.2: Identify Packages to Bump

Ask user which packages have changes for this release, or bump all if major release.

### Step 4.3: Edit Package Versions

For each package to bump:
- Open `packages/{name}/package.json`
- Update version to new beta version

Use the Edit tool to make these changes.

---

## Phase 5: COMMIT VERSION CHANGES

**IMPORTANT:** Commit before publishing - npm reads from committed package.json.

```bash
# Stage version bumps and release notes
git add packages/*/package.json docs/release_notes/

# Commit
git commit -m "$(cat <<'EOF'
chore: bump to X.Y.Z-beta.N for beta testing

Co-Authored-By: Claude <noreply@anthropic.com>
EOF
)"

# Push release branch
git push origin $(git branch --show-current)
```

---

## Phase 6: PUBLISH TO NPM (beta tag)

### Step 6.1: Determine Publish Order

Dependency order: `core` → service packages → `meta`

### Step 6.2: Publish Each Package

For each package with updated version, use absolute paths:

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools/packages/{PACKAGE_NAME} && npm publish --access public --tag beta
```

### Step 6.3: Verify Publication

After each publish:

```bash
npm dist-tag ls @mcp-consultant-tools/{PACKAGE_NAME}
```

Should show: `beta: X.Y.Z-beta.N`

---

## Phase 7: HANDOFF FOR TESTING

Provide user with:

1. **Beta install command:**
   ```
   npx @mcp-consultant-tools/{PACKAGE}@beta
   ```

2. **Link to release notes** (serves as test checklist)

3. **Specific features to validate**

Report:
```
## Beta Release Complete

**Version:** X.Y.Z-beta.N
**Packages published:** [list]
**Release notes:** docs/release_notes/vX.Y.Z-beta.N.md

### To test:
npx @mcp-consultant-tools/{main-package}@beta

### Next steps:
- User validates beta
- When ready for production: run `/release_workflow` command
```

---

## Selective Beta Publishing (Fast Iterations)

For quick bug fixes during beta testing, publish only affected packages:

1. Bump version in affected package only (e.g., beta.1 → beta.2)
2. Publish just that package
3. Update release notes with fixes
4. Commit and push

This is much faster than republishing all 21 packages.

---

## Error Handling

- **npm publish fails:** Check npm login, package name conflicts, network issues
- **git push fails:** Check permissions, branch protection rules
- **Missing builds:** Re-run `npm run build` and verify
- **Secrets detected:** STOP immediately, report to user, never proceed

## Notes

- Beta tag doesn't affect `latest` - safe to publish without impacting production users
- Always verify publications with `npm dist-tag ls` after publishing
- Commit version changes BEFORE publishing
- Use absolute paths when cd'ing to package directories
