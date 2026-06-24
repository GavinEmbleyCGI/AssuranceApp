# 1Password CLI Secret Resolution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hardcoded secrets in `.env` files and `.mcp.json` env blocks with `op://` references that are resolved at runtime via the 1Password CLI, with AES-256-GCM encrypted local caching.

**Architecture:** Port the proven `resolveSecrets()` mechanism from `@assurance/assurance-env-resolver` (assurance) into `@mcp-consultant-tools/core`. The resolver scans `process.env` for `op://` values, resolves them via the 1Password CLI (`op run` or `op read` fallback), and caches results locally with encryption. Both CLI tools and MCP servers integrate via a single `await resolveSecrets()` call after env loading.

**Tech Stack:** Node.js built-in `crypto` (AES-256-GCM), `child_process` (`execFile`), `fs` — zero external dependencies. 1Password CLI (`op`) as runtime dependency.

**Reference implementation:** `/Users/klemensstelk/Repo/Smartimpact/assurance/packages/env-resolver/src/resolve-secrets.ts`

---

## Feasibility: CLI Tools vs MCP Servers

### CLI Tools — Definite

The CLI integration is straightforward. After loading env vars (from `.env` or `--mcp-server`), call `resolveSecrets()` in the Commander `preAction` hook. The `op` CLI triggers a biometric prompt in the 1Password desktop app (not via stdin), so there is no terminal interaction conflict. All 20 CLI binaries benefit from a single core change.

### MCP Servers — Also Works

MCP servers CAN use `op://` resolution. Here's why:

1. **Claude Desktop passes `op://` strings through.** When `.mcp.json` contains `"AZUREDEVOPS_PAT": "op://Vault/Item/field"`, Claude Desktop sets that exact string as the env var value on the spawned MCP server process.

2. **`op` authentication uses the desktop app, not stdin.** The 1Password CLI authenticates via the desktop app's biometric prompt (Touch ID / Windows Hello). This is completely separate from the MCP server's stdio transport. There is no conflict.

3. **The resolver runs before transport connects.** We call `await resolveSecrets()` before `server.connect(transport)`, so all env vars are resolved before any MCP protocol communication begins.

4. **Shared cache minimizes auth prompts.** If 5 MCP servers launch simultaneously, the file lock ensures only one triggers a biometric prompt. The others wait for the cache to be populated, then read from it.

**Only concern:** If the user has never authenticated and 1Password isn't running, the MCP server will start with unresolved secrets. The lazy ServiceContext pattern handles this gracefully — the server starts, and errors only surface when a tool is actually invoked. This matches current behavior for missing env vars.

---

## File Structure

### New Files

| File | Responsibility |
|------|---------------|
| `packages/core/src/helpers/secret-resolver.ts` | `resolveSecrets()` + cache, encryption, file lock, op CLI integration |
| `packages/core/src/__tests__/secret-resolver.test.ts` | Unit tests with mocked `execFile` |

### Modified Files

| File | Change |
|------|--------|
| `packages/core/src/index.ts` | Add export for secret-resolver |
| `packages/core/src/helpers/cli-helpers.ts` | Add `loadEnvAndResolve()` convenience function |
| `packages/core/package.json` | No change needed (zero new dependencies) |
| `packages/*/src/cli.ts` (20 files) | Replace `loadEnvForCli()` with `loadEnvAndResolve()` in preAction hook |
| `packages/*/src/index.ts` (20 files) | Add `await resolveSecrets()` in standalone MCP block |
| `packages/*/.env.example` (all) | Add `op://` reference examples in comments |

---

## Task 1: Create secret-resolver.ts in Core

**Files:**
- Create: `packages/core/src/helpers/secret-resolver.ts`

This is the core module. It's a port from assurance's `resolve-secrets.ts` adapted for mcp-consultant-tools naming.

**Key adaptations from assurance:**
- Cache directory: `~/.mcp-consultant-tools/.cache/` (configurable via `MCT_SECRET_CACHE_DIR`)
- TTL env var: `MCT_CACHE_TTL_MINUTES` (default: 60 minutes)
- All logging via `console.error` (MCP-safe)

- [ ] **Step 1: Create the secret-resolver.ts file**

```typescript
// packages/core/src/helpers/secret-resolver.ts

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  createCipheriv, createDecipheriv, randomBytes,
} from 'node:crypto';
import {
  readFileSync, writeFileSync, mkdirSync, existsSync,
  openSync, closeSync, unlinkSync, statSync,
} from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const execFileAsync = promisify(execFile);

// ---------------------------------------------------------------------------
// Cache configuration
// ---------------------------------------------------------------------------

function getCacheDir(): string {
  return process.env.MCT_SECRET_CACHE_DIR || join(homedir(), '.mcp-consultant-tools', '.cache');
}

const ALGORITHM = 'aes-256-gcm';
const IV_LEN = 16;
const AUTH_TAG_LEN = 16;
const DEFAULT_TTL_MINUTES = 60;
const NEGATIVE_TTL_MS = 10 * 60_000;
const LOCK_STALE_MS = 60_000;
const LOCK_POLL_MS = 200;
const LOCK_TIMEOUT_MS = 45_000;

function getTtlMs(): number {
  const custom = process.env.MCT_CACHE_TTL_MINUTES;
  const minutes = custom ? parseInt(custom, 10) : DEFAULT_TTL_MINUTES;
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_TTL_MINUTES) * 60_000;
}

// ---------------------------------------------------------------------------
// File lock — serializes op calls across concurrent processes
// ---------------------------------------------------------------------------

function ensureCacheDir(): void {
  mkdirSync(getCacheDir(), { recursive: true, mode: 0o700 });
}

function lockFile(): string {
  return join(getCacheDir(), 'secrets.lock');
}

function isLockStale(): boolean {
  try {
    const stat = statSync(lockFile());
    return (Date.now() - stat.mtimeMs) > LOCK_STALE_MS;
  } catch {
    return true;
  }
}

function tryAcquireLock(): boolean {
  try {
    ensureCacheDir();
    const fd = openSync(lockFile(), 'wx');
    closeSync(fd);
    return true;
  } catch {
    if (isLockStale()) {
      try {
        unlinkSync(lockFile());
        const fd = openSync(lockFile(), 'wx');
        closeSync(fd);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

function releaseLock(): void {
  try { unlinkSync(lockFile()); } catch { /* already removed */ }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForLock(): Promise<void> {
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (existsSync(lockFile()) && !isLockStale()) {
    if (Date.now() > deadline) return;
    await sleep(LOCK_POLL_MS);
  }
}

// ---------------------------------------------------------------------------
// Encryption key
// ---------------------------------------------------------------------------

function keyFile(): string {
  return join(getCacheDir(), 'secrets.key');
}

function getOrCreateKey(): Buffer {
  if (existsSync(keyFile())) {
    const key = readFileSync(keyFile());
    if (key.length === 32) return key;
  }
  ensureCacheDir();
  const key = randomBytes(32);
  writeFileSync(keyFile(), key, { mode: 0o600 });
  return key;
}

// ---------------------------------------------------------------------------
// Encrypted cache
// ---------------------------------------------------------------------------

interface CacheEntry {
  v: string;
  ts: number;
  failed?: true;
}

interface CachePool {
  entries: Record<string, CacheEntry>;
}

function cacheFile(): string {
  return join(getCacheDir(), 'secrets.enc');
}

function decrypt(raw: Buffer): CachePool | null {
  try {
    const key = getOrCreateKey();
    if (raw.length < IV_LEN + AUTH_TAG_LEN + 1) return null;

    const iv = raw.subarray(0, IV_LEN);
    const authTag = raw.subarray(IV_LEN, IV_LEN + AUTH_TAG_LEN);
    const ciphertext = raw.subarray(IV_LEN + AUTH_TAG_LEN);

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

    return JSON.parse(decrypted.toString('utf8')) as CachePool;
  } catch {
    return null;
  }
}

function encrypt(pool: CachePool): Buffer {
  const key = getOrCreateKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(pool), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

function readCachePool(): CachePool {
  if (!existsSync(cacheFile())) return { entries: {} };
  const raw = readFileSync(cacheFile());
  return decrypt(raw) ?? { entries: {} };
}

function writeCachePool(pool: CachePool): void {
  try {
    ensureCacheDir();
    writeFileSync(cacheFile(), encrypt(pool), { mode: 0o600 });
  } catch {
    // Cache write failure is non-fatal
  }
}

function lookupCache(
  opEntries: [string, string][],
  pool: CachePool,
): { resolved: Record<string, string>; missing: [string, string][]; skippedFailed: string[] } {
  const ttl = getTtlMs();
  const now = Date.now();
  const resolved: Record<string, string> = {};
  const missing: [string, string][] = [];
  const skippedFailed: string[] = [];

  for (const [key, ref] of opEntries) {
    const cached = pool.entries[ref];
    if (!cached) {
      missing.push([key, ref]);
      continue;
    }

    if (cached.failed) {
      if ((now - cached.ts) <= NEGATIVE_TTL_MS) {
        skippedFailed.push(ref);
        continue;
      }
      missing.push([key, ref]);
    } else if ((now - cached.ts) <= ttl) {
      resolved[key] = cached.v;
    } else {
      missing.push([key, ref]);
    }
  }

  return { resolved, missing, skippedFailed };
}

function mergeIntoPool(
  pool: CachePool,
  newEntries: Map<string, string>,
  failedRefs?: Set<string>,
): CachePool {
  const now = Date.now();
  const ttl = getTtlMs();

  const pruned: CachePool['entries'] = {};
  for (const [ref, entry] of Object.entries(pool.entries)) {
    const entryTtl = entry.failed ? NEGATIVE_TTL_MS : ttl;
    if ((now - entry.ts) <= entryTtl) {
      pruned[ref] = entry;
    }
  }

  for (const [ref, value] of newEntries) {
    pruned[ref] = { v: value, ts: now };
  }

  if (failedRefs) {
    for (const ref of failedRefs) {
      pruned[ref] = { v: '', ts: now, failed: true };
    }
  }

  return { entries: pruned };
}

// ---------------------------------------------------------------------------
// Resolution via op CLI
// ---------------------------------------------------------------------------

async function resolveViaOpRun(
  entries: [string, string][],
): Promise<Map<string, string>> {
  const { stdout } = await execFileAsync(
    'op',
    ['run', '--no-masking', '--', 'node', '-e', 'process.stdout.write(JSON.stringify(process.env))'],
    { env: process.env, maxBuffer: 10 * 1024 * 1024 },
  );

  const env: Record<string, string> = JSON.parse(stdout);
  const resolved = new Map<string, string>();

  for (const [key, ref] of entries) {
    if (key in env && !env[key].startsWith('op://')) {
      resolved.set(ref, env[key]);
    }
  }

  return resolved;
}

async function resolveViaOpRead(
  entries: [string, string][],
): Promise<{ resolved: Map<string, string>; failedRefs: Set<string> }> {
  const resolved = new Map<string, string>();
  const failedRefs = new Set<string>();
  const seen = new Set<string>();

  for (const [, ref] of entries) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    try {
      const { stdout } = await execFileAsync('op', ['read', ref, '--no-newline']);
      resolved.set(ref, stdout);
    } catch {
      failedRefs.add(ref);
    }
  }

  if (failedRefs.size > 0) {
    console.error(
      `Warning: Failed to resolve ${failedRefs.size} 1Password secret(s):`,
    );
    for (const ref of failedRefs) {
      console.error(`  - ${ref}`);
    }
    console.error(
      'Ensure the 1Password CLI (op) is installed and you are signed in. ' +
      'Failed refs are cached for 10 minutes to avoid repeated auth prompts.',
    );
  }

  return { resolved, failedRefs };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function resolveAndCache(
  opEntries: [string, string][],
  missing: [string, string][],
  pool: CachePool,
): Promise<void> {
  let resolved: Map<string, string>;
  let failedRefs = new Set<string>();

  try {
    resolved = await resolveViaOpRun(missing);
  } catch {
    const result = await resolveViaOpRead(missing);
    resolved = result.resolved;
    failedRefs = result.failedRefs;
  }

  for (const [key, ref] of missing) {
    const value = resolved.get(ref);
    if (value !== undefined) {
      process.env[key] = value;
    }
  }

  if (resolved.size > 0 || failedRefs.size > 0) {
    const freshPool = readCachePool();
    const updated = mergeIntoPool(freshPool, resolved, failedRefs);
    writeCachePool(updated);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Scan process.env for op:// references and resolve them via the 1Password CLI.
 *
 * Resolution strategy:
 * 1. Encrypted cache — shared pool of op:// ref -> value pairs. If all references
 *    are cached and non-expired, no `op` process is spawned (zero overhead).
 * 2. File lock — concurrent processes serialize op calls so only one triggers
 *    a biometric prompt.
 * 3. `op run` — batch resolution in a single process spawn.
 * 4. `op read` — sequential fallback if `op run` fails.
 *
 * If no op:// references exist in process.env, returns immediately (zero overhead).
 * Resolution failures are logged to stderr but do not crash the process.
 */
export async function resolveSecrets(): Promise<void> {
  const opEntries = Object.entries(process.env)
    .filter((entry): entry is [string, string] => entry[1]?.startsWith('op://') === true);

  if (opEntries.length === 0) return;

  // 1. Try cache
  const pool = readCachePool();
  const { resolved: cached, missing } = lookupCache(opEntries, pool);

  for (const [key, value] of Object.entries(cached)) {
    process.env[key] = value;
  }

  if (missing.length === 0) return;

  // 2. Try to acquire lock — only one process calls op
  if (tryAcquireLock()) {
    try {
      await resolveAndCache(opEntries, missing, pool);
    } finally {
      releaseLock();
    }
    return;
  }

  // 3. Lock held by another process — wait for it to finish
  await waitForLock();

  // 4. Re-read cache — the winner should have populated it
  const freshPool = readCachePool();
  const { resolved: nowCached, missing: stillMissing } = lookupCache(opEntries, freshPool);

  for (const [key, value] of Object.entries(nowCached)) {
    process.env[key] = value;
  }

  if (stillMissing.length === 0) return;

  // 5. Still missing (different refs) — resolve ourselves
  await resolveAndCache(opEntries, stillMissing, freshPool);
}

/**
 * Check if the 1Password CLI is available on the system.
 * Returns true if `op --version` succeeds, false otherwise.
 */
export async function isOpCliAvailable(): Promise<boolean> {
  try {
    await execFileAsync('op', ['--version']);
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 2: Verify the file compiles**

Run: `cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools && npm run build --workspace=packages/core`
Expected: Build succeeds with no errors.

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/helpers/secret-resolver.ts
git commit -m "feat(core): add 1Password CLI secret resolver

Port resolveSecrets() from assurance env-resolver.
Resolves op:// references in process.env via 1Password CLI with
AES-256-GCM encrypted caching, file locking, and negative caching."
```

---

## Task 2: Export secret-resolver from Core

**Files:**
- Modify: `packages/core/src/index.ts`

- [ ] **Step 1: Add export**

Add this line to `packages/core/src/index.ts` after the existing exports:

```typescript
// Export secret resolver
export * from './helpers/secret-resolver.js';
```

- [ ] **Step 2: Build and verify**

Run: `npm run build --workspace=packages/core`
Expected: Build succeeds. `resolveSecrets` and `isOpCliAvailable` are exported.

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/index.ts
git commit -m "feat(core): export resolveSecrets from core package"
```

---

## Task 3: Add loadEnvAndResolve() convenience function

**Files:**
- Modify: `packages/core/src/helpers/cli-helpers.ts`

This function combines env loading and secret resolution into one call, making CLI integration a one-line change per package.

- [ ] **Step 1: Add import and function**

At the top of `cli-helpers.ts`, add the import:

```typescript
import { resolveSecrets } from './secret-resolver.js';
```

After the existing `loadEnvForCli()` function (around line 134), add:

```typescript
/**
 * Load environment variables from a .env file and resolve any op:// references
 * via the 1Password CLI. Convenience wrapper for CLI tools.
 *
 * @param envFilePath Optional path to .env file. Defaults to '.env' in cwd.
 */
export async function loadEnvAndResolve(envFilePath?: string): Promise<void> {
  loadEnvForCli(envFilePath);
  await resolveSecrets();
}
```

- [ ] **Step 2: Build and verify**

Run: `npm run build --workspace=packages/core`
Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/helpers/cli-helpers.ts
git commit -m "feat(core): add loadEnvAndResolve() for CLI secret resolution"
```

---

## Task 4: Update CLI entry points (pattern — azure-devops)

**Files:**
- Modify: `packages/azure-devops/src/cli.ts`

This task shows the exact pattern for updating one CLI. All 20 CLIs follow the same pattern (Task 5 applies it to the rest).

**Current code** (`packages/azure-devops/src/cli.ts` lines 10-24):

```typescript
import { createCliProgram, loadEnvForCli } from '@mcp-consultant-tools/core';
import { createServiceContext } from './context-factory.js';
import { registerAllCommands } from './cli/commands/index.js';

const program = createCliProgram({
  name: 'mcp-ado-cli',
  description: 'Azure DevOps CLI - wikis, work items, pull requests, builds, sync',
  version: '28.0.0-beta.8',
});

// Load env before parsing (--env-file handled by commander hook)
program.hook('preAction', (thisCommand: any) => {
  const opts = thisCommand.opts();
  loadEnvForCli(opts.envFile);
});
```

- [ ] **Step 1: Update the import**

Change the import from:
```typescript
import { createCliProgram, loadEnvForCli } from '@mcp-consultant-tools/core';
```
to:
```typescript
import { createCliProgram, loadEnvAndResolve } from '@mcp-consultant-tools/core';
```

- [ ] **Step 2: Update the preAction hook**

Change the hook from:
```typescript
program.hook('preAction', (thisCommand: any) => {
  const opts = thisCommand.opts();
  loadEnvForCli(opts.envFile);
});
```
to:
```typescript
program.hook('preAction', async (thisCommand: any) => {
  const opts = thisCommand.opts();
  await loadEnvAndResolve(opts.envFile);
});
```

- [ ] **Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Build succeeds.

Run: `node packages/azure-devops/build/cli.js --help`
Expected: Help output displays normally (resolveSecrets returns immediately when no op:// refs exist).

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/cli.ts
git commit -m "feat(azure-devops): integrate 1Password secret resolution in CLI"
```

---

## Task 5: Update all remaining CLI entry points

**Files (19 remaining):**
- Modify: `packages/1password/src/cli.ts`
- Modify: `packages/application-insights/src/cli.ts`
- Modify: `packages/azure-b2c/src/cli.ts`
- Modify: `packages/azure-data-factory/src/cli.ts`
- Modify: `packages/azure-devops-admin/src/cli.ts`
- Modify: `packages/azure-management/src/cli.ts`
- Modify: `packages/azure-sql/src/cli.ts`
- Modify: `packages/azure-storage/src/cli.ts`
- Modify: `packages/figma/src/cli.ts`
- Modify: `packages/github-enterprise/src/cli.ts`
- Modify: `packages/log-analytics/src/cli.ts`
- Modify: `packages/meta/src/cli.ts`
- Modify: `packages/powerplatform/src/cli.ts`
- Modify: `packages/powerplatform-customization/src/cli.ts`
- Modify: `packages/powerplatform-data/src/cli.ts`
- Modify: `packages/rest-api/src/cli.ts`
- Modify: `packages/service-bus/src/cli.ts`
- Modify: `packages/sharepoint/src/cli.ts`
- Modify: `packages/teams/src/cli.ts`

Apply the exact same two changes as Task 4 to each file:

1. **Import change:** Replace `loadEnvForCli` with `loadEnvAndResolve` in the import from `@mcp-consultant-tools/core`
2. **Hook change:** Make the `preAction` hook async, replace `loadEnvForCli(opts.envFile)` with `await loadEnvAndResolve(opts.envFile)`

Some CLI files may have slightly different hook patterns (e.g., additional logic in the hook). Preserve any existing logic — only replace the `loadEnvForCli` call.

- [ ] **Step 1: Apply changes to all 19 remaining CLIs**

For each file, make the same two changes shown in Task 4. Verify each file still has valid syntax.

- [ ] **Step 2: Build all packages**

Run: `npm run build`
Expected: Full build succeeds with no errors.

- [ ] **Step 3: Verify all CLIs still work**

Run:
```bash
for pkg in 1password application-insights azure-b2c azure-data-factory azure-devops-admin azure-management azure-sql azure-storage figma github-enterprise log-analytics meta powerplatform powerplatform-customization powerplatform-data rest-api service-bus sharepoint teams; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```
Expected: All 19 print "OK".

- [ ] **Step 4: Commit**

```bash
git add packages/*/src/cli.ts
git commit -m "feat: integrate 1Password secret resolution in all CLI tools

Replace loadEnvForCli with loadEnvAndResolve in preAction hooks
across all 19 remaining CLI entry points."
```

---

## Task 6: Update MCP server entry points (pattern — azure-devops)

**Files:**
- Modify: `packages/azure-devops/src/index.ts`

This shows the pattern for updating one MCP server standalone block. The change adds `await resolveSecrets()` after `loadEnv()` and before server creation.

**Current code** (`packages/azure-devops/src/index.ts` lines 78-101):

```typescript
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const loadEnv = createEnvLoader();
  loadEnv();

  const server = createMcpServer({
    // ...
  });
  // ...
}
```

- [ ] **Step 1: Add import**

Add to the imports at the top of the file:

```typescript
import { resolveSecrets } from '@mcp-consultant-tools/core';
```

Note: `createMcpServer` and `createEnvLoader` are already imported from core. Just add `resolveSecrets` to the existing import:

```typescript
import { createMcpServer, createEnvLoader, resolveSecrets } from "@mcp-consultant-tools/core";
```

- [ ] **Step 2: Add resolveSecrets call in standalone block**

After `loadEnv()`, add the await call:

```typescript
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const loadEnv = createEnvLoader();
  loadEnv();
  await resolveSecrets();

  const server = createMcpServer({
    // ... rest stays exactly the same
```

The `await` works because the file uses ES modules with top-level await support (target: ES2022, module: Node16).

- [ ] **Step 3: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Build succeeds.

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/index.ts
git commit -m "feat(azure-devops): integrate 1Password secret resolution in MCP server"
```

---

## Task 7: Update all remaining MCP server entry points

**Files (19 remaining):**
- Modify: `packages/1password/src/index.ts`
- Modify: `packages/application-insights/src/index.ts`
- Modify: `packages/azure-b2c/src/index.ts`
- Modify: `packages/azure-data-factory/src/index.ts`
- Modify: `packages/azure-devops-admin/src/index.ts`
- Modify: `packages/azure-management/src/index.ts`
- Modify: `packages/azure-sql/src/index.ts`
- Modify: `packages/azure-storage/src/index.ts`
- Modify: `packages/figma/src/index.ts`
- Modify: `packages/github-enterprise/src/index.ts`
- Modify: `packages/log-analytics/src/index.ts`
- Modify: `packages/meta/src/index.ts`
- Modify: `packages/powerplatform/src/index.ts`
- Modify: `packages/powerplatform-customization/src/index.ts`
- Modify: `packages/powerplatform-data/src/index.ts`
- Modify: `packages/rest-api/src/index.ts`
- Modify: `packages/service-bus/src/index.ts`
- Modify: `packages/sharepoint/src/index.ts`
- Modify: `packages/teams/src/index.ts`

Apply the same two changes as Task 6 to each file:

1. **Import change:** Add `resolveSecrets` to the existing `@mcp-consultant-tools/core` import
2. **Standalone block change:** Add `await resolveSecrets();` after `loadEnv()` and before `createMcpServer()`

- [ ] **Step 1: Apply changes to all 19 remaining MCP servers**

For each file, locate the `if (import.meta.url === ...)` standalone block and add `await resolveSecrets()` after `loadEnv()`.

- [ ] **Step 2: Build all packages**

Run: `npm run build`
Expected: Full build succeeds.

- [ ] **Step 3: Commit**

```bash
git add packages/*/src/index.ts
git commit -m "feat: integrate 1Password secret resolution in all MCP servers

Add await resolveSecrets() to standalone startup blocks in all 19
remaining MCP server entry points."
```

---

## Task 8: Update .env.example files

**Files:** All `packages/*/.env.example` files

Add comments showing the `op://` reference format alongside existing plain-value examples.

- [ ] **Step 1: Update azure-devops .env.example as reference**

Add a header section to each `.env.example` explaining the op:// format:

```bash
# ------------------------------------------------------------------
# 1Password Secret References (optional)
# ------------------------------------------------------------------
# Instead of hardcoding secrets, use 1Password references:
#   AZUREDEVOPS_PAT=op://VaultName/ItemName/field
#   AZUREDEVOPS_CLIENT_SECRET=op://VaultName/ItemName/field
#
# Prerequisites:
#   - 1Password CLI installed: https://1password.com/downloads/command-line
#   - 1Password desktop app with CLI integration enabled
#   - Signed in to 1Password
#
# When the CLI or MCP server starts, op:// references are resolved
# automatically via biometric authentication. Resolved values are
# cached (encrypted) for 60 minutes.
# ------------------------------------------------------------------
```

- [ ] **Step 2: Apply similar header to all other .env.example files**

The header is the same for all packages. Only the example env var names differ.

- [ ] **Step 3: Commit**

```bash
git add packages/*/.env.example
git commit -m "docs: add 1Password op:// reference format to .env.example files"
```

---

## Task 9: Update documentation

**Files:**
- Modify: `CLAUDE.md` (root)
- Modify: `README.md` (root)
- Modify: `packages/core/CLAUDE.md`

- [ ] **Step 1: Add 1Password section to root CLAUDE.md**

Add a new section after "## Security: Preventing Secret Leaks":

```markdown
## 1Password CLI Secret Resolution

### Overview

All CLI tools and MCP servers support `op://` references in environment variables. Instead of hardcoding secrets in `.env` files or `.mcp.json`, use 1Password references:

```bash
# Before (hardcoded secret)
AZUREDEVOPS_PAT=actual-secret-value-here

# After (1Password reference)
AZUREDEVOPS_PAT=op://MyVault/AzureDevOps-PAT/credential
```

### How It Works

1. CLI or MCP server starts and loads env vars (from `.env`, `--mcp-server`, or Claude Desktop config)
2. `resolveSecrets()` scans `process.env` for `op://` values
3. If found, checks encrypted local cache (`~/.mcp-consultant-tools/.cache/`)
4. On cache miss, calls 1Password CLI (`op run` or `op read`) — triggers biometric prompt
5. Resolved values replace `op://` references in `process.env`
6. Values cached (AES-256-GCM encrypted) for 60 minutes

### Prerequisites

- [1Password CLI](https://1password.com/downloads/command-line) installed
- 1Password desktop app with CLI integration enabled
- Signed in to 1Password

### Configuration

| Env Var | Default | Description |
|---------|---------|-------------|
| `MCT_SECRET_CACHE_DIR` | `~/.mcp-consultant-tools/.cache/` | Cache directory location |
| `MCT_CACHE_TTL_MINUTES` | `60` | Cache TTL for resolved secrets |

### MCP Server Usage

In `.mcp.json`, use `op://` references instead of real secrets:

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-devops@beta", "mcp-ado"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "my-org",
        "AZUREDEVOPS_PAT": "op://Work/AzureDevOps-PAT/credential",
        "AZUREDEVOPS_PROJECTS": "MyProject"
      }
    }
  }
}
```

### CLI Usage

In `.env` files, use `op://` references:

```bash
AZUREDEVOPS_ORGANIZATION=my-org
AZUREDEVOPS_PAT=op://Work/AzureDevOps-PAT/credential
AZUREDEVOPS_PROJECTS=MyProject
```

Then run CLI tools normally — secrets resolve transparently:
```bash
mcp-ado-cli --mcp-server azure-devops work-item get MyProject 12345
```

### Zero Overhead When Not Using 1Password

If no `op://` references exist in env vars, `resolveSecrets()` returns immediately with zero overhead. Existing setups with plain env vars continue to work unchanged.
```

- [ ] **Step 2: Add to core CLAUDE.md**

Add a section after the `createEnvLoader()` section:

```markdown
### resolveSecrets()

Resolves `op://` references in `process.env` via the 1Password CLI. Used by both MCP servers and CLI tools.

```typescript
import { resolveSecrets } from '@mcp-consultant-tools/core';

// In MCP server standalone block:
await resolveSecrets();

// In CLI preAction hook (via convenience wrapper):
import { loadEnvAndResolve } from '@mcp-consultant-tools/core';
await loadEnvAndResolve(opts.envFile);
```

Zero overhead when no `op://` references exist. Failures are non-fatal (logged to stderr).
```

- [ ] **Step 3: Add to README.md**

Add a brief section in the Setup / Configuration area mentioning 1Password support.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md README.md packages/core/CLAUDE.md
git commit -m "docs: document 1Password CLI secret resolution"
```

---

## Task 10: Manual integration test

This task is not automated — it requires a real 1Password setup.

- [ ] **Step 1: Create a test secret in 1Password**

In the 1Password app, create a test item:
- Vault: `Private` (or any vault)
- Item name: `mcp-tools-test`
- Field: `test-value` with value `hello-from-1password`

- [ ] **Step 2: Create a test .env file**

```bash
echo 'TEST_SECRET=op://Private/mcp-tools-test/test-value' > /tmp/test-op.env
```

- [ ] **Step 3: Test CLI resolution**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
node -e "
  import { loadEnvAndResolve } from './packages/core/build/helpers/cli-helpers.js';
  process.env.TEST_SECRET = 'op://Private/mcp-tools-test/test-value';
  await loadEnvAndResolve();
  console.error('Resolved:', process.env.TEST_SECRET);
"
```

Expected: After biometric prompt, prints `Resolved: hello-from-1password` to stderr.

- [ ] **Step 4: Verify caching**

Run the same command again. Expected: resolves instantly without biometric prompt (cached).

- [ ] **Step 5: Test MCP server resolution**

Set up a minimal `.mcp.json` with an `op://` reference and start the azure-devops MCP server:

```bash
MCP_TEST_PACKAGE="./packages/azure-devops/build/index.js" \
MCP_TEST_TOOL="get-configuration" \
MCP_TEST_ARGS='{}' \
AZUREDEVOPS_ORGANIZATION=smartimpactuk \
AZUREDEVOPS_PAT='op://Private/mcp-tools-test/test-value' \
AZUREDEVOPS_PROJECTS=Devops \
node .claude/templates/mcp-test-runner.mjs
```

Expected: The tool call succeeds (or fails with an auth error from ADO, which confirms the secret WAS resolved — it just isn't a valid PAT).

---

## Summary of Changes

| Area | Files Changed | Nature |
|------|--------------|--------|
| Core: secret resolver | 1 new file | Port from assurance |
| Core: exports | 1 modified | Add barrel export |
| Core: CLI helpers | 1 modified | Add `loadEnvAndResolve()` |
| CLI entry points | 20 modified | Replace `loadEnvForCli` → `loadEnvAndResolve` |
| MCP server entry points | 20 modified | Add `await resolveSecrets()` |
| .env.example files | ~20 modified | Add op:// documentation |
| Documentation | 3 modified | CLAUDE.md, README, core CLAUDE.md |

**Total: ~65 files, 1 new module (~280 lines), ~40 mechanical one-line changes**

**Zero new dependencies.** Uses only Node.js built-in modules (crypto, child_process, fs).

**Fully backward compatible.** If no `op://` references exist, the resolver is a no-op. Existing setups with plain env vars continue to work unchanged.
