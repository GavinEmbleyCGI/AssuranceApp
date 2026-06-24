# 1Password CLI Auth (Desktop App Integration) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add support for 1Password CLI authentication via desktop app integration, as the default auth mode when no Service Account token is configured.

**Architecture:** Dual-backend pattern — `OnePasswordClient.getClient()` returns either the SDK client (Service Account mode) or an `OpCliBackend` adapter (CLI mode). The CLI adapter wraps `op` CLI commands, normalizes output to match SDK format, and supports the same API surface. Services remain unchanged — they already use `any` types.

**Tech Stack:** TypeScript, `node:child_process` (execFile), existing `@1password/sdk ~0.4.0`, `op` CLI (user-installed)

---

## Design Decisions

### Auth Mode Selection
- `OP_SERVICE_ACCOUNT_TOKEN` set → **SDK mode** (current behavior, unchanged)
- `OP_SERVICE_ACCOUNT_TOKEN` NOT set → **CLI mode** (requires `op` CLI installed + desktop app integration enabled)
- No explicit mode toggle env var needed — presence/absence of the token is the switch

### CLI Backend Approach
- Create `OpCliBackend` class with `.vaults`, `.items`, `.secrets` namespaces matching `sdk.Client` interface
- Each method executes `op` CLI commands with `--format json` and parses output
- Vault output normalization: CLI returns `name`, SDK returns `title` — adapter maps `name` → `title`
- Batch operations (getAll, createAll, deleteAll): implemented as sequential CLI calls

### Password Generation
- `Secrets.generatePassword()` is a static SDK method — works without auth
- Keep using it in both modes (SDK dependency is already installed)

### Item Create/Update via CLI
- Create: pipe JSON template to `op item create --vault <id> --format json -` via stdin
- Update (put): use `op item edit <id> --template - --format json` via stdin pipe
- This avoids complex field-by-field argument construction

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `src/op-cli-adapter.ts` | **Create** | CLI backend wrapping `op` commands, matching SDK client interface |
| `src/types.ts` | Modify | Make `serviceAccountToken` optional, add `authMode` field |
| `src/onepassword-client.ts` | Modify | Support both SDK and CLI backends in `getClient()` |
| `src/context-factory.ts` | Modify | Detect auth mode, don't require token for CLI mode |
| `.env.example` | Modify | Document both auth modes |
| `CLAUDE.md` | Modify | Document CLI auth mode |

---

## Chunk 1: CLI Backend Adapter

### Task 1: Create `op-cli-adapter.ts` — exec helper + vault namespace

**Files:**
- Create: `packages/onepassword/src/op-cli-adapter.ts`

- [ ] **Step 1: Create the adapter file with exec helper and vault methods**

The `OpCliBackend` class wraps `op` CLI commands. It has an `execOp()` helper that runs `op` with args, captures JSON output, and throws on errors. The vault namespace normalizes `name` → `title` to match SDK output.

```typescript
/**
 * CLI backend for 1Password — wraps `op` CLI commands.
 * Used when OP_SERVICE_ACCOUNT_TOKEN is not set and the user has
 * "Integrate with 1Password CLI" enabled in the 1Password desktop app.
 *
 * Implements the same interface as @1password/sdk Client so services
 * can use either backend transparently.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Find the `op` binary path. Checks common install locations
 * because MCP server subprocesses may not inherit the user's full PATH.
 */
async function findOpBinary(): Promise<string> {
  // Try 'op' on PATH first
  const candidates = [
    'op',
    '/opt/homebrew/bin/op',
    '/usr/local/bin/op',
    '/usr/bin/op',
  ];
  for (const candidate of candidates) {
    try {
      await execFileAsync(candidate, ['--version']);
      return candidate;
    } catch {
      // Not found at this path, try next
    }
  }
  throw new Error(
    '1Password CLI (op) not found. Install it:\n' +
    '  brew install --cask 1password-cli\n' +
    'Then enable "Integrate with 1Password CLI" in 1Password Settings → Developer.'
  );
}

/**
 * Normalize vault objects from CLI format to SDK format.
 * CLI returns { name: "..." }, SDK returns { title: "..." }.
 */
function normalizeVault(vault: any): any {
  if (vault && vault.name !== undefined && vault.title === undefined) {
    vault.title = vault.name;
  }
  return vault;
}

export class OpCliBackend {
  private _opPath: string | null = null;

  private async getOpPath(): Promise<string> {
    if (!this._opPath) {
      this._opPath = await findOpBinary();
    }
    return this._opPath;
  }

  /**
   * Execute an `op` command and return parsed JSON output.
   * Automatically adds --format json when expectJson is true.
   */
  private async execOp(args: string[], options?: { input?: string; expectJson?: boolean }): Promise<any> {
    const opPath = await this.getOpPath();
    const fullArgs = [...args];
    if (options?.expectJson !== false) {
      fullArgs.push('--format', 'json');
    }

    try {
      const { stdout, stderr } = await execFileAsync(opPath, fullArgs, {
        encoding: 'utf-8',
        maxBuffer: 10 * 1024 * 1024, // 10MB
        ...(options?.input ? { input: options.input } : {}),
        env: { ...process.env },
      });

      if (!stdout.trim()) return undefined;
      if (options?.expectJson === false) return stdout.trim();

      try {
        return JSON.parse(stdout);
      } catch {
        return stdout.trim();
      }
    } catch (error: any) {
      const message = error.stderr || error.message || String(error);
      if (message.includes('not signed in') || message.includes('sign in')) {
        throw new Error(
          '1Password CLI is not authenticated. Ensure:\n' +
          '1. 1Password desktop app is running and unlocked\n' +
          '2. "Integrate with 1Password CLI" is enabled in Settings → Developer'
        );
      }
      throw new Error(`op CLI error: ${message}`);
    }
  }

  /** Vaults namespace — matches sdk.Client.vaults interface */
  readonly vaults = {
    list: async (): Promise<any[]> => {
      const result = await this.execOp(['vault', 'list']);
      return (result || []).map(normalizeVault);
    },

    get: async (vaultId: string, params?: { accessors?: boolean }): Promise<any> => {
      const result = await this.execOp(['vault', 'get', vaultId]);
      return normalizeVault(result);
      // Note: CLI doesn't have a direct --accessors flag.
      // Accessor info requires separate `op vault group list <id>` calls.
      // For now, return vault without accessor details in CLI mode.
    },

    create: async (params: { title: string; description?: string }): Promise<any> => {
      const args = ['vault', 'create', params.title];
      if (params.description) args.push('--description', params.description);
      const result = await this.execOp(args);
      return normalizeVault(result);
    },

    update: async (vaultId: string, params: { title?: string; description?: string }): Promise<any> => {
      const args = ['vault', 'edit', vaultId];
      if (params.title) args.push('--name', params.title);
      if (params.description) args.push('--description', params.description);
      // vault edit doesn't return JSON, just succeeds or errors
      await this.execOp(args, { expectJson: false });
      // Fetch and return the updated vault
      return this.vaults.get(vaultId);
    },

    delete: async (vaultId: string): Promise<void> => {
      await this.execOp(['vault', 'delete', vaultId, '--force'], { expectJson: false });
    },

    grantGroupPermissions: async (vaultId: string, grants: Array<{ groupId: string; permissions: number }>): Promise<void> => {
      for (const grant of grants) {
        const permNames = bitmaskToPermissionNames(grant.permissions);
        await this.execOp(
          ['vault', 'group', 'grant', '--vault', vaultId, '--group', grant.groupId, '--permissions', permNames.join(',')],
          { expectJson: false }
        );
      }
    },

    updateGroupPermissions: async (updates: Array<{ vaultId: string; groupId: string; permissions: number }>): Promise<void> => {
      // CLI uses grant to set permissions (overwrites existing)
      for (const update of updates) {
        const permNames = bitmaskToPermissionNames(update.permissions);
        await this.execOp(
          ['vault', 'group', 'grant', '--vault', update.vaultId, '--group', update.groupId, '--permissions', permNames.join(',')],
          { expectJson: false }
        );
      }
    },

    revokeGroupPermissions: async (vaultId: string, groupId: string): Promise<void> => {
      await this.execOp(
        ['vault', 'group', 'revoke', '--vault', vaultId, '--group', groupId],
        { expectJson: false }
      );
    },
  };

  /** Items namespace — matches sdk.Client.items interface */
  readonly items = {
    list: async (vaultId: string): Promise<any[]> => {
      return (await this.execOp(['item', 'list', '--vault', vaultId])) || [];
    },

    get: async (vaultId: string, itemId: string): Promise<any> => {
      return this.execOp(['item', 'get', itemId, '--vault', vaultId]);
    },

    getAll: async (vaultId: string, itemIds: string[]): Promise<any> => {
      // CLI doesn't have batch get — run sequentially
      const results: any[] = [];
      const errors: any[] = [];
      for (const id of itemIds) {
        try {
          const item = await this.items.get(vaultId, id);
          results.push(item);
        } catch (error: any) {
          errors.push({ itemId: id, error: error.message });
        }
      }
      return { items: results, errors };
    },

    create: async (params: any): Promise<any> => {
      // Use JSON template via stdin for full field support
      const template = JSON.stringify(params);
      const args = ['item', 'create', '-'];
      if (params.vaultId) {
        args.push('--vault', params.vaultId);
      }
      return this.execOp(args, { input: template });
    },

    put: async (item: any): Promise<any> => {
      // "put" = update full item. Use op item edit with template via stdin.
      const vaultId = item.vault?.id || item.vaultId;
      const itemId = item.id;
      if (!itemId) throw new Error('Item must have an id for put()');

      const template = JSON.stringify(item);
      const args = ['item', 'edit', itemId];
      if (vaultId) args.push('--vault', vaultId);
      // Pipe template via stdin
      return this.execOp(args, { input: template });
    },

    delete: async (vaultId: string, itemId: string): Promise<void> => {
      await this.execOp(
        ['item', 'delete', itemId, '--vault', vaultId, '--force'],
        { expectJson: false }
      );
    },

    deleteAll: async (vaultId: string, itemIds: string[]): Promise<void> => {
      // CLI doesn't have batch delete — run sequentially
      for (const id of itemIds) {
        await this.items.delete(vaultId, id);
      }
    },

    archive: async (vaultId: string, itemId: string): Promise<void> => {
      await this.execOp(
        ['item', 'delete', itemId, '--vault', vaultId, '--archive'],
        { expectJson: false }
      );
    },

    createAll: async (vaultId: string, items: any[]): Promise<any> => {
      // CLI doesn't have batch create — run sequentially
      const results: any[] = [];
      const errors: any[] = [];
      for (const item of items) {
        try {
          const created = await this.items.create({ ...item, vaultId });
          results.push(created);
        } catch (error: any) {
          errors.push({ item: item.title || 'unknown', error: error.message });
        }
      }
      return { items: results, errors };
    },
  };

  /** Secrets namespace — matches sdk.Client.secrets interface */
  readonly secrets = {
    resolve: async (reference: string): Promise<string> => {
      // op read returns the raw secret value (not JSON)
      return this.execOp(['read', reference], { expectJson: false }) as Promise<string>;
    },
  };
}

/**
 * Reverse-map bitmask to CLI permission names.
 * CLI uses: read_items, create_items, update_items, delete_items, etc.
 */
function bitmaskToPermissionNames(bitmask: number): string[] {
  const names: string[] = [];
  if (bitmask & 1) names.push('read_items');
  if (bitmask & 2) names.push('create_items');
  if (bitmask & 4) names.push('update_items');
  if (bitmask & 8) names.push('delete_items');
  if (bitmask & 16) names.push('share_items');
  if (bitmask & 32) names.push('manage_vault');
  return names;
}
```

- [ ] **Step 2: Verify the file compiles**

Run: `cd packages/onepassword && npx tsc --noEmit src/op-cli-adapter.ts`
Expected: No errors (or only errors about missing imports that will be resolved in later tasks)

- [ ] **Step 3: Commit**

```bash
git add packages/onepassword/src/op-cli-adapter.ts
git commit -m "feat(onepassword): add CLI backend adapter for op CLI integration"
```

---

### Task 2: Update `types.ts` — make serviceAccountToken optional

**Files:**
- Modify: `packages/onepassword/src/types.ts`

- [ ] **Step 1: Make serviceAccountToken optional and add authMode**

```typescript
// In types.ts, update OnePasswordConfig:
export interface OnePasswordConfig {
  serviceAccountToken?: string;        // ← was required, now optional
  authMode: 'sdk' | 'cli';            // ← NEW: which backend is active
  allowedVaults: string[];
  enableWrite: boolean;
  enableDelete: boolean;
  enableVaultAdmin: boolean;
}
```

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/src/types.ts
git commit -m "feat(onepassword): make service account token optional in config"
```

---

### Task 3: Update `onepassword-client.ts` — dual backend support

**Files:**
- Modify: `packages/onepassword/src/onepassword-client.ts`

The client's `getClient()` method currently returns `sdk.Client`. In CLI mode, it returns `OpCliBackend` instead. Since services use `any` types, this is transparent.

- [ ] **Step 1: Modify `getClient()` to support both backends**

```typescript
/**
 * 1Password Client Wrapper
 *
 * Supports two authentication backends:
 * - SDK mode: Uses @1password/sdk with Service Account token (OP_SERVICE_ACCOUNT_TOKEN)
 * - CLI mode: Uses `op` CLI integrated with 1Password desktop app (default)
 */
import * as sdk from '@1password/sdk';
import { OpCliBackend } from './op-cli-adapter.js';
import type { OnePasswordConfig } from './types.js';

export class OnePasswordClient {
  private _client: sdk.Client | OpCliBackend | null = null;
  private readonly _config: OnePasswordConfig;
  private _vaultNameMap: Map<string, string> | null = null;

  constructor(config: OnePasswordConfig) {
    this._config = config;
  }

  async getClient(): Promise<sdk.Client | OpCliBackend> {
    if (!this._client) {
      if (this._config.authMode === 'sdk') {
        this._client = await sdk.createClient({
          auth: this._config.serviceAccountToken!,
          integrationName: 'mcp-consultant-tools-onepassword',
          integrationVersion: '29.0.0',
        });
      } else {
        this._client = new OpCliBackend();
      }
    }
    return this._client;
  }

  // ... rest of file (buildVaultCache, resolveVaultId, validateVault, invalidateVaultCache, config getter) stays the same
}
```

- [ ] **Step 2: Build to verify compilation**

Run: `npm run build --workspace=packages/onepassword`
Expected: Builds successfully

- [ ] **Step 3: Commit**

```bash
git add packages/onepassword/src/onepassword-client.ts
git commit -m "feat(onepassword): support SDK and CLI backends in client"
```

---

## Chunk 2: Context Factory + Config + Docs

### Task 4: Update `context-factory.ts` — auto-detect auth mode

**Files:**
- Modify: `packages/onepassword/src/context-factory.ts`

- [ ] **Step 1: Update getClient() to auto-detect auth mode**

The key change: if `OP_SERVICE_ACCOUNT_TOKEN` is set → SDK mode. Otherwise → CLI mode. No error thrown for missing token.

```typescript
function getClient(): OnePasswordClient {
  if (!client) {
    const token = process.env.OP_SERVICE_ACCOUNT_TOKEN;
    const authMode = token ? 'sdk' : 'cli';

    if (authMode === 'cli') {
      console.error('1Password: Using CLI mode (desktop app integration)');
    } else {
      console.error('1Password: Using SDK mode (service account)');
    }

    const config: OnePasswordConfig = {
      serviceAccountToken: token,
      authMode,
      allowedVaults: (process.env.OP_ALLOWED_VAULTS || '*')
        .split(',')
        .map(v => v.trim())
        .filter(v => v),
      enableWrite: process.env.OP_ENABLE_WRITE === 'true',
      enableDelete: process.env.OP_ENABLE_DELETE === 'true',
      enableVaultAdmin: process.env.OP_ENABLE_VAULT_ADMIN === 'true',
    };

    client = new OnePasswordClient(config);
  }
  return client;
}
```

- [ ] **Step 2: Build to verify**

Run: `npm run build --workspace=packages/onepassword`
Expected: Builds successfully

- [ ] **Step 3: Commit**

```bash
git add packages/onepassword/src/context-factory.ts
git commit -m "feat(onepassword): auto-detect auth mode (SDK vs CLI)"
```

---

### Task 5: Update `.env.example` — document both auth modes

**Files:**
- Modify: `packages/onepassword/.env.example`

- [ ] **Step 1: Update .env.example**

Add documentation explaining both modes, with CLI mode as default.

```env
# 1Password MCP Server Configuration
#
# AUTH MODE (auto-detected):
# - If OP_SERVICE_ACCOUNT_TOKEN is set → SDK mode (Service Account)
# - If OP_SERVICE_ACCOUNT_TOKEN is NOT set → CLI mode (desktop app integration)
#
# CLI mode requires:
#   1. 1Password CLI installed: brew install --cask 1password-cli
#   2. 1Password desktop app running and unlocked
#   3. "Integrate with 1Password CLI" enabled in Settings → Developer
#
# CLI mode advantages:
#   - No Service Account setup needed
#   - Uses existing user session (biometric auth)
#   - Full access to all vaults the user can see
#   - No API limits (runs locally)

# Service Account token (OPTIONAL — only for SDK mode)
# Get from: https://my.1password.com/developer-tools/infrastructure-secrets/serviceaccount/
# OP_SERVICE_ACCOUNT_TOKEN=

# Vault access control (works in both modes)
# Comma-separated vault names or IDs. Use * for all accessible vaults.
OP_ALLOWED_VAULTS=*

# Feature flags (works in both modes)
OP_ENABLE_WRITE=false
OP_ENABLE_DELETE=false
OP_ENABLE_VAULT_ADMIN=false
```

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/.env.example
git commit -m "docs(onepassword): document CLI auth mode in .env.example"
```

---

### Task 6: Update package `CLAUDE.md` — document CLI auth

**Files:**
- Modify: `packages/onepassword/CLAUDE.md`

- [ ] **Step 1: Update CLAUDE.md environment variables table and add auth mode section**

Update the package notes, env vars table, and add a new "Authentication Modes" section after "Environment Variables".

Key changes:
- Change `OP_SERVICE_ACCOUNT_TOKEN` from Required=Yes to Required=No
- Add note about auto-detection
- Add "Authentication Modes" section explaining both modes

```markdown
## Authentication Modes

### CLI Mode (Default)
When `OP_SERVICE_ACCOUNT_TOKEN` is NOT set, the server uses the `op` CLI integrated with the 1Password desktop app.

**Requirements:**
1. 1Password CLI installed (`brew install --cask 1password-cli`)
2. 1Password desktop app running and unlocked
3. "Integrate with 1Password CLI" enabled in Settings → Developer

**Advantages:** No service account setup, uses existing user session, biometric auth, no API limits.

### SDK Mode (Service Account)
When `OP_SERVICE_ACCOUNT_TOKEN` is set, the server uses the `@1password/sdk` with a Service Account token.

**When to use:** Automated/unattended scenarios, CI/CD, shared MCP servers where biometric auth isn't possible.
```

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/CLAUDE.md
git commit -m "docs(onepassword): document CLI and SDK auth modes"
```

---

### Task 7: Build and manual verification

- [ ] **Step 1: Full build**

Run: `npm run build --workspace=packages/onepassword`
Expected: Builds successfully with no errors

- [ ] **Step 2: Verify CLI help still works**

Run: `node packages/onepassword/build/cli.js --help`
Expected: Shows help output

- [ ] **Step 3: Test CLI mode detection (without token)**

Run: `unset OP_SERVICE_ACCOUNT_TOKEN && node -e "const { createServiceContext } = require('./packages/onepassword/build/context-factory.js'); const ctx = createServiceContext(); console.log('Context created');"`
Expected: Context created without errors (client is lazy, so no op check yet)

- [ ] **Step 4: Commit any fixes if needed**

---

## Notes

### What's NOT Changed
- **Services**: `item-service.ts`, `vault-service.ts`, `secret-service.ts` — unchanged. They use `any` types and `getClient()` returns either backend.
- **Tools**: All tool registrations — unchanged.
- **CLI commands**: All CLI commands — unchanged.
- **Password generation**: Still uses `Secrets.generatePassword()` static method from SDK in both modes.

### Known Limitations (CLI Mode)
1. **Batch operations**: Implemented as sequential calls (no native batch in CLI). Slower for large batches.
2. **Vault accessors**: `op vault get` doesn't return accessor/group info by default. The `includeAccessors` parameter is ignored in CLI mode.
3. **Optimistic concurrency**: SDK's version-based concurrency for item updates isn't available in CLI mode. Last write wins.
4. **Biometric prompt**: First `op` command after desktop app lock may trigger a biometric prompt on the user's machine.

### `execFile` Security
- Using `execFile` (not `exec`) to avoid shell injection
- Arguments passed as array, never concatenated into a string
- Input piped via stdin for item templates (not via command-line args)
