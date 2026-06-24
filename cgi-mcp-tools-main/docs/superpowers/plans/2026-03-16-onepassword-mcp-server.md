# 1Password MCP Server Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@mcp-consultant-tools/onepassword` — an MCP server for 1Password vault and item management using the official `@1password/sdk`.

**Architecture:** SDK-based client wrapping `@1password/sdk` with Service Account auth. Three service classes (items, vaults, secrets) behind a lazy ServiceContext. Tiered feature flags (read/write/delete/vault-admin) with vault-level scope filtering via `OP_ALLOWED_VAULTS`.

**Tech Stack:** TypeScript, `@1password/sdk ~0.4.0`, `@modelcontextprotocol/sdk ^1.0.4`, `commander ^14.0.3`, `zod ^3.24.1`

**Spec:** `docs/superpowers/specs/2026-03-15-onepassword-mcp-server-design.md`

**Reference package:** `packages/powerplatform-data/` (closest pattern — feature flags, simple service, CRUD tools)

---

## File Map

All files live under `packages/onepassword/`:

| File | Responsibility |
|------|---------------|
| `package.json` | Package manifest, bin entries, dependencies |
| `tsconfig.json` | TypeScript config extending base |
| `.env.example` | Documented env var template |
| `src/types.ts` | `OnePasswordConfig` + `ServiceContext` interfaces |
| `src/models/api-types.ts` | Permission constants, PasswordRecipe type, helper types |
| `src/models/index.ts` | Barrel export |
| `src/onepassword-client.ts` | SDK wrapper: lazy init, vault filtering, name→ID cache |
| `src/services/secret-service.ts` | Secret resolution + password generation |
| `src/services/item-service.ts` | Item CRUD, batch, search |
| `src/services/vault-service.ts` | Vault CRUD + permission management |
| `src/services/index.ts` | Barrel export |
| `src/tool-examples.ts` | `descWithExamples` + domain examples |
| `src/tools/secret-tools.ts` | 3 read tools: resolve-secret, resolve-secrets, generate-password |
| `src/tools/item-tools.ts` | Read + write + delete item tools |
| `src/tools/vault-tools.ts` | Vault tools + admin tools |
| `src/tools/index.ts` | `registerAllTools()` aggregator |
| `src/context-factory.ts` | Shared `createServiceContext()` for MCP + CLI |
| `src/index.ts` | MCP server entry point + `registerOnePasswordTools()` export |
| `src/cli.ts` | CLI entry point (Commander.js) |
| `src/cli/output.ts` | Cache dir config (`.mcp-op-cache`) |
| `src/cli/commands/secret-commands.ts` | Secret CLI commands |
| `src/cli/commands/item-commands.ts` | Item CLI commands |
| `src/cli/commands/vault-commands.ts` | Vault CLI commands |
| `src/cli/commands/index.ts` | `registerAllCommands()` aggregator |

**Documentation files (Task 10):**

| File | Content |
|------|---------|
| `packages/onepassword/CLAUDE.md` | Package guidance |
| `docs/documentation/onepassword.md` | User-facing config guide |
| `docs/technical/ONEPASSWORD_TECHNICAL.md` | Full tool reference |

---

## Chunk 1: Package Foundation

### Task 1: Package Scaffolding

**Files:**
- Create: `packages/onepassword/package.json`
- Create: `packages/onepassword/tsconfig.json`
- Create: `packages/onepassword/.env.example`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "@mcp-consultant-tools/onepassword",
  "version": "29.0.0-beta.1",
  "description": "MCP server for 1Password vault and item management",
  "type": "module",
  "main": "./build/index.js",
  "types": "./build/index.d.ts",
  "exports": {
    ".": {
      "import": "./build/index.js",
      "types": "./build/index.d.ts"
    }
  },
  "files": [
    "build",
    "README.md"
  ],
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf build *.tsbuildinfo",
    "prepublishOnly": "npm run build"
  },
  "keywords": [
    "mcp",
    "model-context-protocol",
    "1password",
    "onepassword",
    "secrets",
    "vault"
  ],
  "author": "Klemens Stelk",
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/klemensms/mcp-consultant-tools.git",
    "directory": "packages/onepassword"
  },
  "engines": {
    "node": ">=18.0.0"
  },
  "dependencies": {
    "@1password/sdk": "~0.4.0",
    "@mcp-consultant-tools/core": "28.0.0",
    "@modelcontextprotocol/sdk": "^1.0.4",
    "commander": "^14.0.3",
    "zod": "^3.24.1"
  },
  "devDependencies": {
    "@types/node": "^22.10.5",
    "typescript": "^5.8.2"
  },
  "bin": {
    "mcp-op": "build/index.js",
    "mcp-op-cli": "build/cli.js"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./build",
    "rootDir": "./src"
  },
  "include": [
    "src/**/*"
  ],
  "exclude": [
    "node_modules",
    "build"
  ],
  "references": [
    {
      "path": "../core"
    }
  ]
}
```

- [ ] **Step 3: Create .env.example**

```bash
# 1Password MCP Server Configuration
# Required: Service Account token (create at https://my.1password.com/developer-tools/infrastructure-secrets/serviceaccount/)
OP_SERVICE_ACCOUNT_TOKEN=

# Optional: Restrict access to specific vaults (comma-separated names or UUIDs)
# Default: * (all vaults accessible to the service account)
OP_ALLOWED_VAULTS=*

# Feature flags (all default to false for safety)
OP_ENABLE_WRITE=false       # Enable create/update/archive operations
OP_ENABLE_DELETE=false      # Enable delete operations
OP_ENABLE_VAULT_ADMIN=false # Enable vault permission management
```

- [ ] **Step 4: Install dependencies**

Run: `npm install`
Expected: Clean install, `@1password/sdk` resolved in node_modules

- [ ] **Step 5: Commit**

```bash
git add packages/onepassword/package.json packages/onepassword/tsconfig.json packages/onepassword/.env.example
git commit -m "chore(onepassword): scaffold package with dependencies"
```

---

### Task 2: Types & Models

**Files:**
- Create: `packages/onepassword/src/types.ts`
- Create: `packages/onepassword/src/models/api-types.ts`
- Create: `packages/onepassword/src/models/index.ts`

- [ ] **Step 1: Create types.ts**

```typescript
/**
 * Service context shared between MCP server and CLI entry points.
 */
import type { OnePasswordClient } from './onepassword-client.js';
import type { ItemService } from './services/item-service.js';
import type { VaultService } from './services/vault-service.js';
import type { SecretService } from './services/secret-service.js';

export interface OnePasswordConfig {
  serviceAccountToken: string;
  allowedVaults: string[];  // parsed from OP_ALLOWED_VAULTS, ['*'] = all
  enableWrite: boolean;
  enableDelete: boolean;
  enableVaultAdmin: boolean;
}

export interface ServiceContext {
  readonly client: OnePasswordClient;
  readonly items: ItemService;
  readonly vaults: VaultService;
  readonly secrets: SecretService;
  checkWriteEnabled(): void;
  checkDeleteEnabled(): void;
  checkVaultAdminEnabled(): void;
}
```

- [ ] **Step 2: Create models/api-types.ts**

Map human-readable permission names to SDK bitmask values. The exact constant names come from `@1password/sdk` — verify during implementation by checking `sdk.VaultPermission` or similar exports. If the SDK doesn't export named constants, define them locally based on the SDK docs.

```typescript
/**
 * 1Password permission mapping and shared types.
 */

/** Human-readable permission names accepted by vault admin tools */
export type PermissionName = 'read' | 'create' | 'update' | 'delete' | 'share' | 'manage';

/**
 * Map human-readable permission names to SDK bitmask values.
 * NOTE: Actual values must be verified against @1password/sdk exports.
 * The SDK may export these as constants on the Vaults module.
 */
export const PERMISSION_MAP: Record<PermissionName, number> = {
  read: 1,      // READ_ITEMS - verify against SDK
  create: 2,    // CREATE_ITEMS
  update: 4,    // UPDATE_ITEMS
  delete: 8,    // DELETE_ITEMS
  share: 16,    // SHARE_ITEMS
  manage: 32,   // MANAGE_VAULT
};

/**
 * Convert human-readable permission strings to bitmask.
 */
export function permissionsToBitmask(permissions: PermissionName[]): number {
  return permissions.reduce((mask, p) => {
    const val = PERMISSION_MAP[p];
    if (val === undefined) {
      throw new Error(`Unknown permission: '${p}'. Valid values: ${Object.keys(PERMISSION_MAP).join(', ')}`);
    }
    return mask | val;
  }, 0);
}

/** Password recipe types — discriminated union */
export type PasswordRecipe =
  | { type: 'random'; length?: number; includeDigits?: boolean; includeSymbols?: boolean; includeUppercase?: boolean; includeLowercase?: boolean }
  | { type: 'memorable'; wordCount?: number; separator?: string; capitalize?: boolean }
  | { type: 'pin'; length?: number };
```

- [ ] **Step 3: Create models/index.ts**

```typescript
export * from './api-types.js';
```

Note: `PasswordRecipe` type is defined in `api-types.ts` (not in the service) because it's shared between the service, tools, and CLI.

- [ ] **Step 4: Verify types compile**

Run: `cd packages/onepassword && npx tsc --noEmit src/types.ts`

This will fail initially because services don't exist yet. That's expected — we're creating the type contracts first. Move on.

- [ ] **Step 5: Commit**

```bash
git add packages/onepassword/src/types.ts packages/onepassword/src/models/
git commit -m "feat(onepassword): add types and permission model"
```

---

### Task 3: Client — SDK Wrapper with Vault Filtering

**Files:**
- Create: `packages/onepassword/src/onepassword-client.ts`

The client wraps `@1password/sdk` with two key additions: vault allowlist validation and vault name→ID resolution cache.

- [ ] **Step 1: Create onepassword-client.ts**

```typescript
/**
 * 1Password SDK Client Wrapper
 *
 * Wraps @1password/sdk with:
 * - Lazy client initialization
 * - Vault allowlist validation (OP_ALLOWED_VAULTS)
 * - Vault name-to-ID resolution cache
 */
import * as sdk from '@1password/sdk';
import type { OnePasswordConfig } from './types.js';

export class OnePasswordClient {
  private _client: sdk.Client | null = null;
  private readonly _config: OnePasswordConfig;
  /** Cache: vault name (lowercase) → vault ID */
  private _vaultNameMap: Map<string, string> | null = null;

  constructor(config: OnePasswordConfig) {
    this._config = config;
  }

  /**
   * Get or create the SDK client (lazy initialization).
   */
  async getClient(): Promise<sdk.Client> {
    if (!this._client) {
      this._client = await sdk.createClient({
        auth: this._config.serviceAccountToken,
        integrationName: 'mcp-consultant-tools-onepassword',
        integrationVersion: '29.0.0',
      });
    }
    return this._client;
  }

  /**
   * Build the vault name→ID cache by listing all accessible vaults.
   */
  private async buildVaultCache(): Promise<Map<string, string>> {
    if (this._vaultNameMap) return this._vaultNameMap;

    const client = await this.getClient();
    const vaults = await client.vaults.list();
    this._vaultNameMap = new Map<string, string>();

    for await (const vault of vaults) {
      this._vaultNameMap.set(vault.title.toLowerCase(), vault.id);
      // Also map ID→ID for when UUIDs are used directly
      this._vaultNameMap.set(vault.id.toLowerCase(), vault.id);
    }

    return this._vaultNameMap;
  }

  /**
   * Resolve a vault name or ID to a vault ID.
   * Throws if the vault doesn't exist.
   */
  async resolveVaultId(nameOrId: string): Promise<string> {
    const cache = await this.buildVaultCache();
    const resolved = cache.get(nameOrId.toLowerCase());
    if (!resolved) {
      const available = [...cache.entries()]
        .filter(([key, val]) => key !== val.toLowerCase()) // show names, not IDs
        .map(([key]) => key);
      throw new Error(
        `Vault '${nameOrId}' not found. Available vaults: ${available.join(', ')}`
      );
    }
    return resolved;
  }

  /**
   * Validate that a vault is in the allowed list.
   * Call this before any vault/item operation.
   */
  async validateVault(vaultId: string): Promise<void> {
    if (this._config.allowedVaults.includes('*')) return;

    // Resolve each allowed vault name/ID to an ID for comparison
    const cache = await this.buildVaultCache();
    const allowedIds = this._config.allowedVaults.map(v => {
      const resolved = cache.get(v.toLowerCase());
      return resolved || v; // fall back to raw value if not in cache
    });

    if (!allowedIds.includes(vaultId)) {
      throw new Error(
        `Vault '${vaultId}' is not in the allowed vaults list. ` +
        `Allowed: ${this._config.allowedVaults.join(', ')}`
      );
    }
  }

  /** Invalidate the vault name cache (call after vault create/delete). */
  invalidateVaultCache(): void {
    this._vaultNameMap = null;
  }

  /** Config accessor */
  get config(): OnePasswordConfig {
    return this._config;
  }
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npm run build --workspace=packages/onepassword 2>&1 | tail -20`

Expected: May have errors from missing service imports in types.ts — that's fine at this stage. The client itself should have no errors.

- [ ] **Step 3: Commit**

```bash
git add packages/onepassword/src/onepassword-client.ts
git commit -m "feat(onepassword): add SDK client wrapper with vault filtering"
```

---

## Chunk 2: Services

### Task 4: Secret Service

**Files:**
- Create: `packages/onepassword/src/services/secret-service.ts`

Simplest service — start here to establish the pattern.

- [ ] **Step 1: Create secret-service.ts**

```typescript
/**
 * Secret Service — secret resolution and password generation.
 *
 * resolveSecret/resolveSecrets use the authenticated client.
 * generatePassword is a static SDK method (no client needed).
 */
import * as sdk from '@1password/sdk';
import type { OnePasswordClient } from '../onepassword-client.js';
import type { PasswordRecipe } from '../models/api-types.js';

export class SecretService {
  private readonly _client: OnePasswordClient;

  constructor(client: OnePasswordClient) {
    this._client = client;
  }

  /**
   * Resolve a single secret reference URI.
   * @param reference e.g. "op://vault-name/item-name/field-name"
   */
  async resolveSecret(reference: string): Promise<string> {
    const client = await this._client.getClient();
    return client.secrets.resolve(reference);
  }

  /**
   * Resolve multiple secret references in one call.
   * Returns per-reference results (success or error).
   */
  async resolveSecrets(references: string[]): Promise<Array<{ reference: string; value?: string; error?: string }>> {
    const client = await this._client.getClient();
    const results: Array<{ reference: string; value?: string; error?: string }> = [];

    // SDK may have resolveAll — try it, fall back to individual resolution
    for (const ref of references) {
      try {
        const value = await client.secrets.resolve(ref);
        results.push({ reference: ref, value });
      } catch (error: any) {
        results.push({ reference: ref, error: error.message });
      }
    }

    return results;
  }

  /**
   * Generate a password using the SDK's static method.
   * @param recipe Discriminated by 'type' field: random | memorable | pin
   */
  async generatePassword(recipe: PasswordRecipe): Promise<string> {
    // SDK Secrets.generatePassword is a static method
    // Exact API depends on SDK version — adapt during implementation
    const client = await this._client.getClient();

    // Build SDK recipe based on type
    // NOTE: Actual SDK recipe type must be verified. This is the expected shape.
    if (recipe.type === 'random') {
      return client.secrets.generatePassword({
        length: recipe.length ?? 32,
        includeDigits: recipe.includeDigits ?? true,
        includeSymbols: recipe.includeSymbols ?? true,
        includeUppercase: recipe.includeUppercase ?? true,
        includeLowercase: recipe.includeLowercase ?? true,
      } as any);
    } else if (recipe.type === 'memorable') {
      return client.secrets.generatePassword({
        wordCount: recipe.wordCount ?? 4,
        separator: recipe.separator ?? 'digits',
        capitalize: recipe.capitalize ?? true,
      } as any);
    } else {
      // pin
      return client.secrets.generatePassword({
        length: recipe.length ?? 6,
      } as any);
    }
  }
}

/** Password recipe types — discriminated union */
export type PasswordRecipe =
  | { type: 'random'; length?: number; includeDigits?: boolean; includeSymbols?: boolean; includeUppercase?: boolean; includeLowercase?: boolean }
  | { type: 'memorable'; wordCount?: number; separator?: string; capitalize?: boolean }
  | { type: 'pin'; length?: number };
```

Remove the `PasswordRecipe` type that was at the bottom of this file in earlier drafts — it now lives in `models/api-types.ts`.

**Implementation note:** The exact `generatePassword` API must be verified against the actual `@1password/sdk` exports. The SDK may use different parameter names or a different method signature. During implementation, check the TypeScript definitions in `node_modules/@1password/sdk/dist/`.

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/src/services/secret-service.ts
git commit -m "feat(onepassword): add secret service (resolve + generate)"
```

---

### Task 5: Item Service

**Files:**
- Create: `packages/onepassword/src/services/item-service.ts`

- [ ] **Step 1: Create item-service.ts**

```typescript
/**
 * Item Service — CRUD, batch, search operations on 1Password items.
 *
 * Key implementation notes:
 * - list-items filtering is CLIENT-SIDE (SDK only supports ByState filter)
 * - update-item uses get-merge-put pattern (SDK requires full Item object)
 * - search-items iterates across all allowed vaults
 */
import type { OnePasswordClient } from '../onepassword-client.js';

export class ItemService {
  private readonly _client: OnePasswordClient;

  constructor(client: OnePasswordClient) {
    this._client = client;
  }

  /**
   * List items in a vault with optional client-side filtering.
   * SDK only supports ByState filter natively — title/tag are filtered in-memory.
   */
  async listItems(
    vaultId: string,
    filter?: { title?: string; tag?: string; state?: 'active' | 'archived' }
  ): Promise<any[]> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    const items: any[] = [];

    for await (const item of client.items.list(vaultId)) {
      items.push(item);
    }

    // Client-side filtering
    let filtered = items;
    if (filter?.title) {
      const search = filter.title.toLowerCase();
      filtered = filtered.filter((i: any) => i.title?.toLowerCase().includes(search));
    }
    if (filter?.tag) {
      filtered = filtered.filter((i: any) =>
        i.tags?.some((t: string) => t.toLowerCase() === filter.tag!.toLowerCase())
      );
    }

    return filtered;
  }

  /**
   * Get a single item with all field values.
   */
  async getItem(vaultId: string, itemId: string): Promise<any> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    return client.items.get(vaultId, itemId);
  }

  /**
   * Get multiple items at once (up to 50).
   */
  async batchGetItems(vaultId: string, itemIds: string[]): Promise<any[]> {
    await this._client.validateVault(vaultId);
    if (itemIds.length > 50) {
      throw new Error('Batch get supports up to 50 items. Received: ' + itemIds.length);
    }
    const client = await this._client.getClient();
    return client.items.getAll(vaultId, itemIds);
  }

  /**
   * Create a single item.
   */
  async createItem(vaultId: string, item: any): Promise<any> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    return client.items.create(vaultId, item);
  }

  /**
   * Update an item using get-merge-put pattern.
   * Fetches current item, merges changes, puts full object back.
   * Uses version field for optimistic concurrency.
   */
  async updateItem(vaultId: string, itemId: string, changes: any): Promise<any> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();

    // GET current item
    const current = await client.items.get(vaultId, itemId);

    // MERGE changes onto current
    if (changes.title !== undefined) current.title = changes.title;
    if (changes.notes !== undefined) current.notes = changes.notes;
    if (changes.tags !== undefined) current.tags = changes.tags;
    if (changes.fields !== undefined) {
      // Replace matching fields, keep others
      for (const newField of changes.fields) {
        const idx = current.fields?.findIndex(
          (f: any) => f.id === newField.id || f.title === newField.title
        );
        if (idx !== undefined && idx >= 0) {
          current.fields[idx] = { ...current.fields[idx], ...newField };
        } else {
          current.fields = current.fields || [];
          current.fields.push(newField);
        }
      }
    }
    if (changes.websites !== undefined) current.websites = changes.websites;

    // PUT full object back (SDK uses version for concurrency check)
    return client.items.put(current);
  }

  /**
   * Delete an item permanently.
   */
  async deleteItem(vaultId: string, itemId: string): Promise<void> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    await client.items.delete(vaultId, itemId);
  }

  /**
   * Delete multiple items at once.
   */
  async batchDeleteItems(vaultId: string, itemIds: string[]): Promise<void> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    await client.items.deleteAll(vaultId, itemIds);
  }

  /**
   * Archive an item (soft removal).
   */
  async archiveItem(vaultId: string, itemId: string): Promise<void> {
    await this._client.validateVault(vaultId);
    const client = await this._client.getClient();
    await client.items.archive(vaultId, itemId);
  }

  /**
   * Create multiple items at once (up to 100).
   */
  async batchCreateItems(vaultId: string, items: any[]): Promise<any[]> {
    await this._client.validateVault(vaultId);
    if (items.length > 100) {
      throw new Error('Batch create supports up to 100 items. Received: ' + items.length);
    }
    const client = await this._client.getClient();
    return client.items.createAll(vaultId, items);
  }

  /**
   * Search items across all allowed vaults.
   * Iterates vaults and aggregates matching items.
   */
  async searchItems(
    filter?: { title?: string; tag?: string }
  ): Promise<Array<any & { vaultId: string; vaultName: string }>> {
    const client = await this._client.getClient();
    const results: Array<any & { vaultId: string; vaultName: string }> = [];

    // Get all accessible vaults (respecting allowlist)
    const vaults: any[] = [];
    for await (const vault of client.vaults.list()) {
      vaults.push(vault);
    }

    // Filter to allowed vaults
    const allowedVaults = this._client.config.allowedVaults;
    const filteredVaults = allowedVaults.includes('*')
      ? vaults
      : vaults.filter(v =>
          allowedVaults.some(a =>
            a.toLowerCase() === v.title.toLowerCase() || a.toLowerCase() === v.id.toLowerCase()
          )
        );

    // Search each vault
    for (const vault of filteredVaults) {
      const items = await this.listItems(vault.id, filter);
      for (const item of items) {
        results.push({ ...item, vaultId: vault.id, vaultName: vault.title });
      }
    }

    return results;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/src/services/item-service.ts
git commit -m "feat(onepassword): add item service (CRUD, batch, search)"
```

---

### Task 6: Vault Service

**Files:**
- Create: `packages/onepassword/src/services/vault-service.ts`
- Create: `packages/onepassword/src/services/index.ts`

- [ ] **Step 1: Create vault-service.ts**

```typescript
/**
 * Vault Service — vault CRUD and permission management.
 */
import type { OnePasswordClient } from '../onepassword-client.js';
import { permissionsToBitmask, type PermissionName } from '../models/api-types.js';

export class VaultService {
  private readonly _client: OnePasswordClient;

  constructor(client: OnePasswordClient) {
    this._client = client;
  }

  /**
   * List all accessible vaults, filtered by OP_ALLOWED_VAULTS.
   */
  async listVaults(): Promise<any[]> {
    const client = await this._client.getClient();
    const allVaults: any[] = [];

    for await (const vault of client.vaults.list()) {
      allVaults.push(vault);
    }

    // Apply allowlist filter
    const allowed = this._client.config.allowedVaults;
    if (allowed.includes('*')) return allVaults;

    return allVaults.filter(v =>
      allowed.some(a =>
        a.toLowerCase() === v.title.toLowerCase() || a.toLowerCase() === v.id.toLowerCase()
      )
    );
  }

  /**
   * Get vault details.
   */
  async getVault(vaultId: string, includeAccessors?: boolean): Promise<any> {
    const resolvedId = await this._client.resolveVaultId(vaultId);
    await this._client.validateVault(resolvedId);
    const client = await this._client.getClient();
    return client.vaults.get(resolvedId, includeAccessors ? { accessors: true } : undefined);
  }

  /**
   * Create a new vault. Invalidates vault name cache after creation.
   */
  async createVault(name: string, description?: string): Promise<any> {
    const client = await this._client.getClient();
    const result = await client.vaults.create({ name, description: description || '' });
    this._client.invalidateVaultCache();
    return result;
  }

  /**
   * Update vault name/description.
   */
  async updateVault(vaultId: string, changes: { name?: string; description?: string }): Promise<any> {
    const resolvedId = await this._client.resolveVaultId(vaultId);
    await this._client.validateVault(resolvedId);
    const client = await this._client.getClient();
    return client.vaults.update({ id: resolvedId, ...changes });
  }

  /**
   * Delete a vault permanently. Invalidates vault name cache after deletion.
   */
  async deleteVault(vaultId: string): Promise<void> {
    const resolvedId = await this._client.resolveVaultId(vaultId);
    await this._client.validateVault(resolvedId);
    const client = await this._client.getClient();
    await client.vaults.delete(resolvedId);
    this._client.invalidateVaultCache();
  }

  /**
   * Grant group permissions on a vault.
   * Accepts human-readable permission names, converts to bitmask.
   */
  async grantPermissions(
    vaultId: string,
    groupPermissions: Array<{ groupId: string; permissions: PermissionName[] }>
  ): Promise<void> {
    const resolvedId = await this._client.resolveVaultId(vaultId);
    await this._client.validateVault(resolvedId);
    const client = await this._client.getClient();

    const grants = groupPermissions.map(gp => ({
      groupId: gp.groupId,
      permissions: permissionsToBitmask(gp.permissions),
    }));

    await client.vaults.grantGroupPermissions(resolvedId, grants);
  }

  /**
   * Update group vault permissions.
   * SDK signature accepts entries that each include their own vaultId.
   */
  async updatePermissions(
    groupPermissions: Array<{ vaultId: string; groupId: string; permissions: PermissionName[] }>
  ): Promise<void> {
    const client = await this._client.getClient();

    const updates = [];
    for (const gp of groupPermissions) {
      const resolvedVaultId = await this._client.resolveVaultId(gp.vaultId);
      await this._client.validateVault(resolvedVaultId);
      updates.push({
        vaultId: resolvedVaultId,
        groupId: gp.groupId,
        permissions: permissionsToBitmask(gp.permissions),
      });
    }

    await client.vaults.updateGroupPermissions(updates);
  }

  /**
   * Revoke group access from a vault.
   */
  async revokePermissions(vaultId: string, groupIds: string[]): Promise<void> {
    const resolvedId = await this._client.resolveVaultId(vaultId);
    await this._client.validateVault(resolvedId);
    const client = await this._client.getClient();

    // SDK may have a dedicated revoke method or require setting permissions to 0
    // Verify against SDK — this is the expected pattern:
    for (const groupId of groupIds) {
      await client.vaults.revokeGroupPermissions(resolvedId, groupId);
    }
  }
}
```

- [ ] **Step 2: Create services/index.ts**

```typescript
export { ItemService } from './item-service.js';
export { VaultService } from './vault-service.js';
export { SecretService } from './secret-service.js';
```

- [ ] **Step 3: Commit**

```bash
git add packages/onepassword/src/services/
git commit -m "feat(onepassword): add vault service with permission management"
```

---

## Chunk 3: Tools & Entry Points

### Task 7: Tool Examples

**Files:**
- Create: `packages/onepassword/src/tool-examples.ts`

- [ ] **Step 1: Create tool-examples.ts**

```typescript
/**
 * Tool description examples for onepassword package.
 * Improves LLM accuracy when calling tools (72% -> 90% per Anthropic research).
 */

export { descWithExamples } from '@mcp-consultant-tools/core';

export const SECRET_REFERENCE_EXAMPLES = [
  { label: "Login password", value: "op://VaultName/ItemTitle/password" },
  { label: "API credentials", value: "op://Client ABC/Azure App Registration/client_secret" },
  { label: "Database password", value: "op://DevOps/SQL Server Prod/password" },
];

export const ITEM_CATEGORY_EXAMPLES = [
  { label: "Login credentials", value: "Login" },
  { label: "API key pair", value: "ApiCredentials" },
  { label: "Secure note", value: "SecureNote" },
  { label: "Database connection", value: "Database" },
  { label: "SSH key", value: "SshKey" },
  { label: "Server/host", value: "Server" },
];

export const ITEM_FIELDS_EXAMPLES = [
  { label: "Login fields", value: '[{"title":"username","value":"admin","fieldType":"Text"},{"title":"password","value":"secret123","fieldType":"Concealed"}]' },
  { label: "API credentials", value: '[{"title":"client_id","value":"abc-123","fieldType":"Text"},{"title":"client_secret","value":"secret","fieldType":"Concealed"}]' },
];

export const PERMISSION_EXAMPLES = [
  { label: "Read-only", value: '["read"]' },
  { label: "Read + write", value: '["read","create","update"]' },
  { label: "Full access", value: '["read","create","update","delete","share"]' },
];

export const PASSWORD_RECIPE_EXAMPLES = [
  { label: "Strong random (32 chars)", value: '{"type":"random","length":32}' },
  { label: "Memorable passphrase", value: '{"type":"memorable","wordCount":4,"separator":"digits"}' },
  { label: "PIN code", value: '{"type":"pin","length":6}' },
];

export const VAULT_NAME_EXAMPLES = [
  { label: "By name", value: "Client ABC" },
  { label: "By UUID", value: "abc12345-def6-7890-abcd-ef1234567890" },
];
```

- [ ] **Step 2: Commit**

```bash
git add packages/onepassword/src/tool-examples.ts
git commit -m "feat(onepassword): add tool examples for LLM accuracy"
```

---

### Task 8: MCP Tools

**Files:**
- Create: `packages/onepassword/src/tools/secret-tools.ts`
- Create: `packages/onepassword/src/tools/item-tools.ts`
- Create: `packages/onepassword/src/tools/vault-tools.ts`
- Create: `packages/onepassword/src/tools/index.ts`

- [ ] **Step 1: Create secret-tools.ts**

```typescript
/**
 * Secret tools — 3 read-only tools (always enabled)
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  SECRET_REFERENCE_EXAMPLES,
  PASSWORD_RECIPE_EXAMPLES,
} from '../tool-examples.js';

export function registerSecretTools(server: any, ctx: ServiceContext): void {

  server.tool(
    "resolve-secret",
    "Resolve a 1Password secret reference URI (op://vault/item/field) to its value. Always enabled.",
    {
      reference: z.string().describe(
        descWithExamples("Secret reference in op:// format", SECRET_REFERENCE_EXAMPLES)
      ),
    },
    async ({ reference }: { reference: string }) => {
      try {
        const value = await ctx.secrets.resolveSecret(reference);
        return {
          content: [{ type: "text", text: value }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error resolving secret: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "resolve-secrets",
    "Resolve multiple 1Password secret references in one call. Returns per-reference results (success or error).",
    {
      references: z.array(z.string()).describe(
        descWithExamples("Array of secret references in op:// format", SECRET_REFERENCE_EXAMPLES)
      ),
    },
    async ({ references }: { references: string[] }) => {
      try {
        const results = await ctx.secrets.resolveSecrets(references);
        return {
          content: [{ type: "text", text: JSON.stringify(results, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error resolving secrets: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "generate-password",
    "Generate a password or passphrase using 1Password's generator.",
    {
      type: z.enum(["random", "memorable", "pin"]).describe("Password type"),
      length: z.number().optional().describe("Length (random: default 32, pin: default 6)"),
      includeDigits: z.boolean().optional().describe("Include digits (random only, default true)"),
      includeSymbols: z.boolean().optional().describe("Include symbols (random only, default true)"),
      includeUppercase: z.boolean().optional().describe("Include uppercase (random only, default true)"),
      includeLowercase: z.boolean().optional().describe("Include lowercase (random only, default true)"),
      wordCount: z.number().optional().describe("Number of words (memorable only, default 4)"),
      separator: z.string().optional().describe("Word separator type (memorable only: digits/symbols/spaces/none)"),
      capitalize: z.boolean().optional().describe("Capitalize words (memorable only, default true)"),
    },
    async (args: any) => {
      try {
        const recipe = { type: args.type, ...args };
        const password = await ctx.secrets.generatePassword(recipe);
        return {
          content: [{ type: "text", text: password }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error generating password: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

- [ ] **Step 2: Create item-tools.ts**

```typescript
/**
 * Item tools — 10 tools (4 read, 4 write, 2 delete)
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  ITEM_CATEGORY_EXAMPLES,
  ITEM_FIELDS_EXAMPLES,
  VAULT_NAME_EXAMPLES,
} from '../tool-examples.js';

export function registerItemTools(server: any, ctx: ServiceContext): void {

  // ── Read tools (always enabled) ────────────────────────────────

  server.tool(
    "list-items",
    "List items in a 1Password vault. Supports title/tag filtering (client-side). Always enabled.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      title: z.string().optional().describe("Filter by title (substring match, case-insensitive)"),
      tag: z.string().optional().describe("Filter by tag (exact match, case-insensitive)"),
      state: z.enum(["active", "archived"]).optional().describe("Filter by item state (default: all)"),
    },
    async ({ vaultId, title, tag, state }: any) => {
      try {
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const items = await ctx.items.listItems(resolvedVaultId, { title, tag, state });
        return {
          content: [{ type: "text", text: JSON.stringify(items, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error listing items: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "get-item",
    "Get full item details including all field values (including concealed fields). Always enabled.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemId: z.string().describe("Item UUID"),
    },
    async ({ vaultId, itemId }: any) => {
      try {
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const item = await ctx.items.getItem(resolvedVaultId, itemId);
        return {
          content: [{ type: "text", text: JSON.stringify(item, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error getting item: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "batch-get-items",
    "Get up to 50 items at once from a vault. Always enabled.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemIds: z.array(z.string()).describe("Array of item UUIDs (max 50)"),
    },
    async ({ vaultId, itemIds }: any) => {
      try {
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const items = await ctx.items.batchGetItems(resolvedVaultId, itemIds);
        return {
          content: [{ type: "text", text: JSON.stringify(items, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error batch getting items: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "search-items",
    "Search items across all allowed vaults by title and/or tag. Always enabled.",
    {
      title: z.string().optional().describe("Filter by title (substring match, case-insensitive)"),
      tag: z.string().optional().describe("Filter by tag (exact match, case-insensitive)"),
    },
    async ({ title, tag }: any) => {
      try {
        const items = await ctx.items.searchItems({ title, tag });
        return {
          content: [{ type: "text", text: JSON.stringify(items, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error searching items: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  // ── Write tools (require OP_ENABLE_WRITE=true) ─────────────────

  server.tool(
    "create-item",
    "Create a new item in a 1Password vault. Requires OP_ENABLE_WRITE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      category: z.string().describe(descWithExamples("Item category", ITEM_CATEGORY_EXAMPLES)),
      title: z.string().describe("Item title"),
      fields: z.array(z.any()).optional().describe(descWithExamples("Item fields array", ITEM_FIELDS_EXAMPLES)),
      notes: z.string().optional().describe("Item notes (top-level property, not a field)"),
      tags: z.array(z.string()).optional().describe("Item tags for categorization"),
      websites: z.array(z.any()).optional().describe("Websites for autofill (Login/Password items)"),
    },
    async ({ vaultId, category, title, fields, notes, tags, websites }: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const item = { category, title, fields, notes, tags, websites };
        const result = await ctx.items.createItem(resolvedVaultId, item);
        return {
          content: [{ type: "text", text: `Item created: ${result.title} (${result.id})\n\n${JSON.stringify(result, null, 2)}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error creating item: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "update-item",
    "Update an existing item (get-merge-put). Only include fields to change. Requires OP_ENABLE_WRITE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemId: z.string().describe("Item UUID to update"),
      title: z.string().optional().describe("New title"),
      fields: z.array(z.any()).optional().describe("Fields to update (matched by id or title)"),
      notes: z.string().optional().describe("New notes"),
      tags: z.array(z.string()).optional().describe("New tags (replaces existing)"),
    },
    async ({ vaultId, itemId, ...changes }: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const result = await ctx.items.updateItem(resolvedVaultId, itemId, changes);
        return {
          content: [{ type: "text", text: `Item updated: ${result.title} (${result.id})\n\n${JSON.stringify(result, null, 2)}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error updating item: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "archive-item",
    "Archive an item (soft removal). Requires OP_ENABLE_WRITE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemId: z.string().describe("Item UUID to archive"),
    },
    async ({ vaultId, itemId }: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        await ctx.items.archiveItem(resolvedVaultId, itemId);
        return {
          content: [{ type: "text", text: `Item archived: ${itemId}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error archiving item: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "batch-create-items",
    "Create up to 100 items at once. Requires OP_ENABLE_WRITE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      items: z.array(z.any()).describe("Array of item objects to create (max 100)"),
    },
    async ({ vaultId, items }: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        const results = await ctx.items.batchCreateItems(resolvedVaultId, items);
        return {
          content: [{ type: "text", text: `Created ${results.length} items\n\n${JSON.stringify(results, null, 2)}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error batch creating items: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  // ── Delete tools (require OP_ENABLE_DELETE=true) ───────────────

  server.tool(
    "delete-item",
    "Permanently delete an item. This cannot be undone. Requires OP_ENABLE_DELETE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemId: z.string().describe("Item UUID to delete"),
    },
    async ({ vaultId, itemId }: any) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        await ctx.items.deleteItem(resolvedVaultId, itemId);
        return {
          content: [{ type: "text", text: `Item deleted: ${itemId}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error deleting item: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "batch-delete-items",
    "Delete multiple items at once. This cannot be undone. Requires OP_ENABLE_DELETE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or ID", VAULT_NAME_EXAMPLES)),
      itemIds: z.array(z.string()).describe("Array of item UUIDs to delete"),
    },
    async ({ vaultId, itemIds }: any) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedVaultId = await ctx.client.resolveVaultId(vaultId);
        await ctx.items.batchDeleteItems(resolvedVaultId, itemIds);
        return {
          content: [{ type: "text", text: `Deleted ${itemIds.length} items` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error batch deleting items: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

- [ ] **Step 3: Create vault-tools.ts**

```typescript
/**
 * Vault tools — 8 tools (2 read, 2 write, 1 delete, 3 admin)
 */
import { z } from 'zod';
import type { ServiceContext } from '../types.js';
import {
  descWithExamples,
  VAULT_NAME_EXAMPLES,
  PERMISSION_EXAMPLES,
} from '../tool-examples.js';

export function registerVaultTools(server: any, ctx: ServiceContext): void {

  // ── Read tools (always enabled) ────────────────────────────────

  server.tool(
    "list-vaults",
    "List accessible 1Password vaults (filtered by OP_ALLOWED_VAULTS). Always enabled.",
    {},
    async () => {
      try {
        const vaults = await ctx.vaults.listVaults();
        return {
          content: [{ type: "text", text: JSON.stringify(vaults, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error listing vaults: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "get-vault",
    "Get vault details by name or ID. Always enabled.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or UUID", VAULT_NAME_EXAMPLES)),
      includeAccessors: z.boolean().optional().describe("Include accessor details (groups with access)"),
    },
    async ({ vaultId, includeAccessors }: any) => {
      try {
        const vault = await ctx.vaults.getVault(vaultId, includeAccessors);
        return {
          content: [{ type: "text", text: JSON.stringify(vault, null, 2) }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error getting vault: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  // ── Write tools (require OP_ENABLE_WRITE=true) ─────────────────

  server.tool(
    "create-vault",
    "Create a new 1Password vault. Requires OP_ENABLE_WRITE=true.",
    {
      name: z.string().describe("Vault name"),
      description: z.string().optional().describe("Vault description"),
    },
    async ({ name, description }: any) => {
      try {
        ctx.checkWriteEnabled();
        const vault = await ctx.vaults.createVault(name, description);
        return {
          content: [{ type: "text", text: `Vault created: ${vault.name} (${vault.id})\n\n${JSON.stringify(vault, null, 2)}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error creating vault: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "update-vault",
    "Update vault name or description. Requires OP_ENABLE_WRITE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or UUID", VAULT_NAME_EXAMPLES)),
      name: z.string().optional().describe("New vault name"),
      description: z.string().optional().describe("New vault description"),
    },
    async ({ vaultId, name, description }: any) => {
      try {
        ctx.checkWriteEnabled();
        const vault = await ctx.vaults.updateVault(vaultId, { name, description });
        return {
          content: [{ type: "text", text: `Vault updated: ${vault.name}\n\n${JSON.stringify(vault, null, 2)}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error updating vault: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  // ── Delete tools (require OP_ENABLE_DELETE=true) ───────────────

  server.tool(
    "delete-vault",
    "Permanently delete a vault and all its items. This cannot be undone. Requires OP_ENABLE_DELETE=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or UUID", VAULT_NAME_EXAMPLES)),
    },
    async ({ vaultId }: any) => {
      try {
        ctx.checkDeleteEnabled();
        await ctx.vaults.deleteVault(vaultId);
        return {
          content: [{ type: "text", text: `Vault deleted: ${vaultId}` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error deleting vault: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  // ── Admin tools (require OP_ENABLE_VAULT_ADMIN=true) ───────────

  server.tool(
    "grant-vault-permissions",
    "Grant group(s) access to a vault. Requires OP_ENABLE_VAULT_ADMIN=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or UUID", VAULT_NAME_EXAMPLES)),
      groupPermissions: z.array(z.object({
        groupId: z.string().describe("Group UUID"),
        permissions: z.array(z.enum(["read", "create", "update", "delete", "share", "manage"])).describe(
          descWithExamples("Permission names", PERMISSION_EXAMPLES)
        ),
      })).describe("Array of group permission grants"),
    },
    async ({ vaultId, groupPermissions }: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        await ctx.vaults.grantPermissions(vaultId, groupPermissions);
        return {
          content: [{ type: "text", text: `Permissions granted on vault ${vaultId} for ${groupPermissions.length} group(s)` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error granting permissions: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "update-vault-permissions",
    "Update group vault permissions. Each entry includes its own vaultId, allowing cross-vault updates. Requires OP_ENABLE_VAULT_ADMIN=true.",
    {
      groupPermissions: z.array(z.object({
        vaultId: z.string().describe("Vault name or UUID"),
        groupId: z.string().describe("Group UUID"),
        permissions: z.array(z.enum(["read", "create", "update", "delete", "share", "manage"])).describe(
          descWithExamples("Permission names", PERMISSION_EXAMPLES)
        ),
      })).describe("Array of group vault permission updates"),
    },
    async ({ groupPermissions }: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        await ctx.vaults.updatePermissions(groupPermissions);
        return {
          content: [{ type: "text", text: `Permissions updated for ${groupPermissions.length} group-vault pair(s)` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error updating permissions: ${error.message}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "revoke-vault-permissions",
    "Remove group(s) access from a vault. Requires OP_ENABLE_VAULT_ADMIN=true.",
    {
      vaultId: z.string().describe(descWithExamples("Vault name or UUID", VAULT_NAME_EXAMPLES)),
      groupIds: z.array(z.string()).describe("Array of group UUIDs to revoke access for"),
    },
    async ({ vaultId, groupIds }: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        await ctx.vaults.revokePermissions(vaultId, groupIds);
        return {
          content: [{ type: "text", text: `Permissions revoked on vault ${vaultId} for ${groupIds.length} group(s)` }],
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error revoking permissions: ${error.message}` }],
          isError: true,
        };
      }
    }
  );
}
```

- [ ] **Step 4: Create tools/index.ts**

```typescript
/**
 * Tools barrel export + combined registration
 */
import type { ServiceContext } from '../types.js';
import { registerSecretTools } from './secret-tools.js';
import { registerItemTools } from './item-tools.js';
import { registerVaultTools } from './vault-tools.js';

export function registerAllTools(server: any, ctx: ServiceContext): void {
  registerSecretTools(server, ctx);
  registerItemTools(server, ctx);
  registerVaultTools(server, ctx);

  // 3 secret + 10 item + 8 vault = 21 tools
  console.error('onepassword tools registered: 21 tools');
}

export { registerSecretTools } from './secret-tools.js';
export { registerItemTools } from './item-tools.js';
export { registerVaultTools } from './vault-tools.js';
```

- [ ] **Step 5: Commit**

```bash
git add packages/onepassword/src/tools/ packages/onepassword/src/tool-examples.ts
git commit -m "feat(onepassword): add 21 MCP tools (secret, item, vault)"
```

---

### Task 9: Entry Points (index.ts + context-factory.ts)

**Files:**
- Create: `packages/onepassword/src/context-factory.ts`
- Create: `packages/onepassword/src/index.ts`

- [ ] **Step 1: Create context-factory.ts**

```typescript
/**
 * Shared service context factory - used by both MCP server and CLI.
 */
import { OnePasswordClient } from './onepassword-client.js';
import { ItemService } from './services/item-service.js';
import { VaultService } from './services/vault-service.js';
import { SecretService } from './services/secret-service.js';
import type { ServiceContext, OnePasswordConfig } from './types.js';

export type { ServiceContext } from './types.js';

export function createServiceContext(): ServiceContext {
  let client: OnePasswordClient | null = null;
  let items: ItemService | null = null;
  let vaults: VaultService | null = null;
  let secrets: SecretService | null = null;

  function getClient(): OnePasswordClient {
    if (!client) {
      const token = process.env.OP_SERVICE_ACCOUNT_TOKEN;
      if (!token) {
        throw new Error('Missing required configuration: OP_SERVICE_ACCOUNT_TOKEN');
      }

      const config: OnePasswordConfig = {
        serviceAccountToken: token,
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

  return {
    get client() { return getClient(); },
    get items() { return items ??= new ItemService(getClient()); },
    get vaults() { return vaults ??= new VaultService(getClient()); },
    get secrets() { return secrets ??= new SecretService(getClient()); },
    checkWriteEnabled() {
      if (process.env.OP_ENABLE_WRITE !== 'true') {
        throw new Error('Write operations are disabled. Set OP_ENABLE_WRITE=true to enable.');
      }
    },
    checkDeleteEnabled() {
      if (process.env.OP_ENABLE_DELETE !== 'true') {
        throw new Error('Delete operations are disabled. Set OP_ENABLE_DELETE=true to enable.');
      }
    },
    checkVaultAdminEnabled() {
      if (process.env.OP_ENABLE_VAULT_ADMIN !== 'true') {
        throw new Error('Vault admin operations are disabled. Set OP_ENABLE_VAULT_ADMIN=true to enable.');
      }
    },
  };
}
```

- [ ] **Step 2: Create index.ts**

```typescript
#!/usr/bin/env node

/**
 * @mcp-consultant-tools/onepassword
 *
 * MCP server for 1Password vault and item management.
 * Entry point: MCP server startup + backward-compatible registerOnePasswordTools().
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';
import { createMcpServer, createEnvLoader } from '@mcp-consultant-tools/core';
import { registerAllTools } from './tools/index.js';
import { createServiceContext } from './context-factory.js';

/**
 * Register onepassword tools with an MCP server.
 * Backward-compatible API for the meta package.
 */
export function registerOnePasswordTools(server: any): void {
  const ctx = createServiceContext();
  registerAllTools(server, ctx);
}

// Re-exports for consumers
export { OnePasswordClient } from './onepassword-client.js';
export type { ServiceContext, OnePasswordConfig } from './types.js';

/**
 * Standalone MCP server (when run directly)
 */
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const loadEnv = createEnvLoader();
  loadEnv();

  const server = createMcpServer({
    name: '@mcp-consultant-tools/onepassword',
    version: '29.0.0-beta.1',
    capabilities: { tools: {} },
  });

  registerOnePasswordTools(server);

  const transport = new StdioServerTransport();
  server.connect(transport).catch((error: Error) => {
    console.error('Failed to start onepassword MCP server:', error);
    process.exit(1);
  });

  console.error('@mcp-consultant-tools/onepassword server running on stdio');
}
```

- [ ] **Step 3: Build and fix any compilation errors**

Run: `npm run build --workspace=packages/onepassword 2>&1 | tee .claude/.context/terminal/op-build_$(date +%s).log`

Fix any TypeScript errors. Common issues:
- SDK type mismatches (the `any` types in services are intentional escape hatches — refine once SDK types are verified)
- Import paths missing `.js` extension

- [ ] **Step 4: Commit**

```bash
git add packages/onepassword/src/index.ts packages/onepassword/src/context-factory.ts
git commit -m "feat(onepassword): add MCP server entry point and context factory"
```

---

## Chunk 4: CLI

### Task 10: CLI Layer

**Files:**
- Create: `packages/onepassword/src/cli.ts`
- Create: `packages/onepassword/src/cli/output.ts`
- Create: `packages/onepassword/src/cli/commands/secret-commands.ts`
- Create: `packages/onepassword/src/cli/commands/item-commands.ts`
- Create: `packages/onepassword/src/cli/commands/vault-commands.ts`
- Create: `packages/onepassword/src/cli/commands/index.ts`

- [ ] **Step 1: Create cli/output.ts**

```typescript
/**
 * CLI output helper for onepassword package.
 */
import { outputResult as coreOutputResult, type GlobalFlags } from '@mcp-consultant-tools/core';

const CACHE_DIR = '.mcp-op-cache';

export function outputResult(
  opts: { fileName: string; data: unknown; summary: string },
  flags: GlobalFlags
): void {
  coreOutputResult({ ...opts, cacheDir: CACHE_DIR }, flags);
}
```

- [ ] **Step 2: Create cli/commands/secret-commands.ts**

```typescript
/**
 * Secret CLI Commands — resolve secrets and generate passwords
 */
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerSecretCommands(program: Command, ctx: ServiceContext): void {
  const secret = program.command('secret').description('Secret resolution and password generation');

  secret
    .command('resolve <reference>')
    .description('Resolve a secret reference (op://vault/item/field)')
    .action(async (reference: string) => {
      try {
        const value = await ctx.secrets.resolveSecret(reference);
        outputResult(
          { fileName: `resolve-secret`, data: { reference, value }, summary: value },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'resolve secret'); }
    });

  secret
    .command('resolve-all')
    .description('Resolve multiple secret references')
    .argument('<references...>', 'Secret references (op://vault/item/field)')
    .action(async (references: string[]) => {
      try {
        const results = await ctx.secrets.resolveSecrets(references);
        const successCount = results.filter(r => r.value).length;
        outputResult(
          { fileName: `resolve-secrets`, data: results, summary: `Resolved ${successCount}/${results.length} secrets` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'resolve secrets'); }
    });

  secret
    .command('generate-password')
    .description('Generate a password')
    .option('-t, --type <type>', 'Password type (random/memorable/pin)', 'random')
    .option('-l, --length <n>', 'Length (random/pin)', '32')
    .option('--word-count <n>', 'Word count (memorable)', '4')
    .option('--separator <type>', 'Separator (memorable: digits/symbols/spaces/none)', 'digits')
    .option('--no-digits', 'Exclude digits (random)')
    .option('--no-symbols', 'Exclude symbols (random)')
    .action(async (opts: any) => {
      try {
        const recipe: any = { type: opts.type, length: parseInt(opts.length) };
        if (opts.type === 'memorable') {
          recipe.wordCount = parseInt(opts.wordCount);
          recipe.separator = opts.separator;
        }
        const password = await ctx.secrets.generatePassword(recipe);
        outputResult(
          { fileName: `generate-password`, data: { type: opts.type, password }, summary: password },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'generate password'); }
    });
}
```

- [ ] **Step 3: Create cli/commands/item-commands.ts**

```typescript
/**
 * Item CLI Commands — CRUD, batch, search
 */
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerItemCommands(program: Command, ctx: ServiceContext): void {
  const item = program.command('item').description('1Password item operations');

  item
    .command('list <vaultId>')
    .description('List items in a vault')
    .option('-t, --title <search>', 'Filter by title (substring)')
    .option('--tag <tag>', 'Filter by tag (exact)')
    .option('-s, --state <state>', 'Filter by state (active/archived)')
    .action(async (vaultId: string, opts: any) => {
      try {
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const items = await ctx.items.listItems(resolvedId, { title: opts.title, tag: opts.tag, state: opts.state });
        outputResult(
          { fileName: `items-${vaultId}`, data: items, summary: `Found ${items.length} items` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'list items'); }
    });

  item
    .command('get <vaultId> <itemId>')
    .description('Get item details')
    .action(async (vaultId: string, itemId: string) => {
      try {
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const result = await ctx.items.getItem(resolvedId, itemId);
        outputResult(
          { fileName: `item-${itemId}`, data: result, summary: `Item: ${result.title} (${result.id})` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get item'); }
    });

  item
    .command('search')
    .description('Search items across all allowed vaults')
    .option('-t, --title <search>', 'Filter by title (substring)')
    .option('--tag <tag>', 'Filter by tag (exact)')
    .action(async (opts: any) => {
      try {
        const items = await ctx.items.searchItems({ title: opts.title, tag: opts.tag });
        outputResult(
          { fileName: `search-items`, data: items, summary: `Found ${items.length} items across vaults` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'search items'); }
    });

  item
    .command('create <vaultId>')
    .description('Create a new item (requires OP_ENABLE_WRITE=true)')
    .requiredOption('-c, --category <category>', 'Item category (Login, ApiCredentials, SecureNote, etc.)')
    .requiredOption('--title <title>', 'Item title')
    .option('-f, --fields <json>', 'Fields as JSON array')
    .option('-n, --notes <notes>', 'Item notes')
    .option('--tags <tags>', 'Comma-separated tags')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const fields = opts.fields ? JSON.parse(opts.fields) : undefined;
        const tags = opts.tags ? opts.tags.split(',').map((t: string) => t.trim()) : undefined;
        const item = { category: opts.category, title: opts.title, fields, notes: opts.notes, tags };
        const result = await ctx.items.createItem(resolvedId, item);
        outputResult(
          { fileName: `create-item`, data: result, summary: `Created: ${result.title} (${result.id})` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'create item'); }
    });

  item
    .command('update <vaultId> <itemId>')
    .description('Update an item (requires OP_ENABLE_WRITE=true)')
    .option('--title <title>', 'New title')
    .option('-f, --fields <json>', 'Fields to update as JSON array')
    .option('-n, --notes <notes>', 'New notes')
    .option('--tags <tags>', 'Comma-separated tags (replaces existing)')
    .action(async (vaultId: string, itemId: string, opts: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const changes: any = {};
        if (opts.title) changes.title = opts.title;
        if (opts.fields) changes.fields = JSON.parse(opts.fields);
        if (opts.notes) changes.notes = opts.notes;
        if (opts.tags) changes.tags = opts.tags.split(',').map((t: string) => t.trim());
        const result = await ctx.items.updateItem(resolvedId, itemId, changes);
        outputResult(
          { fileName: `update-item`, data: result, summary: `Updated: ${result.title} (${result.id})` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'update item'); }
    });

  item
    .command('archive <vaultId> <itemId>')
    .description('Archive an item (requires OP_ENABLE_WRITE=true)')
    .action(async (vaultId: string, itemId: string) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        await ctx.items.archiveItem(resolvedId, itemId);
        outputResult(
          { fileName: `archive-item`, data: { itemId, archived: true }, summary: `Archived: ${itemId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'archive item'); }
    });

  item
    .command('delete <vaultId> <itemId>')
    .description('Permanently delete an item (requires OP_ENABLE_DELETE=true)')
    .action(async (vaultId: string, itemId: string) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        await ctx.items.deleteItem(resolvedId, itemId);
        outputResult(
          { fileName: `delete-item`, data: { itemId, deleted: true }, summary: `Deleted: ${itemId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'delete item'); }
    });

  item
    .command('batch-create <vaultId>')
    .description('Create multiple items from JSON file (requires OP_ENABLE_WRITE=true)')
    .requiredOption('--file <path>', 'Path to JSON file with items array')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkWriteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const { readFileSync } = await import('node:fs');
        const items = JSON.parse(readFileSync(opts.file, 'utf-8'));
        const results = await ctx.items.batchCreateItems(resolvedId, items);
        outputResult(
          { fileName: `batch-create`, data: results, summary: `Created ${results.length} items` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'batch create items'); }
    });

  item
    .command('batch-get <vaultId>')
    .description('Get multiple items at once (up to 50)')
    .requiredOption('--ids <ids>', 'Comma-separated item UUIDs')
    .action(async (vaultId: string, opts: any) => {
      try {
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const ids = opts.ids.split(',').map((id: string) => id.trim());
        const items = await ctx.items.batchGetItems(resolvedId, ids);
        outputResult(
          { fileName: `batch-get`, data: items, summary: `Retrieved ${items.length} items` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'batch get items'); }
    });

  item
    .command('batch-delete <vaultId>')
    .description('Delete multiple items (requires OP_ENABLE_DELETE=true)')
    .requiredOption('--ids <ids>', 'Comma-separated item UUIDs')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkDeleteEnabled();
        const resolvedId = await ctx.client.resolveVaultId(vaultId);
        const ids = opts.ids.split(',').map((id: string) => id.trim());
        await ctx.items.batchDeleteItems(resolvedId, ids);
        outputResult(
          { fileName: `batch-delete`, data: { deleted: ids }, summary: `Deleted ${ids.length} items` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'batch delete items'); }
    });
}
```

- [ ] **Step 4: Create cli/commands/vault-commands.ts**

```typescript
/**
 * Vault CLI Commands — vault CRUD and permission management
 */
import type { Command } from 'commander';
import { getGlobalFlags, handleCliError } from '@mcp-consultant-tools/core';
import type { ServiceContext } from '../../types.js';
import { outputResult } from '../output.js';

export function registerVaultCommands(program: Command, ctx: ServiceContext): void {
  const vault = program.command('vault').description('1Password vault operations');

  vault
    .command('list')
    .description('List accessible vaults')
    .action(async () => {
      try {
        const vaults = await ctx.vaults.listVaults();
        outputResult(
          { fileName: 'vaults', data: vaults, summary: `Found ${vaults.length} vaults` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'list vaults'); }
    });

  vault
    .command('get <vaultId>')
    .description('Get vault details')
    .option('--include-accessors', 'Include accessor details')
    .action(async (vaultId: string, opts: any) => {
      try {
        const result = await ctx.vaults.getVault(vaultId, opts.includeAccessors);
        outputResult(
          { fileName: `vault-${vaultId}`, data: result, summary: `Vault: ${result.name} (${result.id})` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'get vault'); }
    });

  vault
    .command('create <name>')
    .description('Create a new vault (requires OP_ENABLE_WRITE=true)')
    .option('-d, --description <text>', 'Vault description')
    .action(async (name: string, opts: any) => {
      try {
        ctx.checkWriteEnabled();
        const result = await ctx.vaults.createVault(name, opts.description);
        outputResult(
          { fileName: `create-vault`, data: result, summary: `Created: ${result.name} (${result.id})` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'create vault'); }
    });

  vault
    .command('update <vaultId>')
    .description('Update vault (requires OP_ENABLE_WRITE=true)')
    .option('-n, --name <name>', 'New vault name')
    .option('-d, --description <text>', 'New description')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkWriteEnabled();
        const result = await ctx.vaults.updateVault(vaultId, { name: opts.name, description: opts.description });
        outputResult(
          { fileName: `update-vault`, data: result, summary: `Updated: ${result.name}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'update vault'); }
    });

  vault
    .command('delete <vaultId>')
    .description('Permanently delete a vault (requires OP_ENABLE_DELETE=true)')
    .action(async (vaultId: string) => {
      try {
        ctx.checkDeleteEnabled();
        await ctx.vaults.deleteVault(vaultId);
        outputResult(
          { fileName: `delete-vault`, data: { vaultId, deleted: true }, summary: `Deleted: ${vaultId}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'delete vault'); }
    });

  vault
    .command('grant <vaultId>')
    .description('Grant group access to vault (requires OP_ENABLE_VAULT_ADMIN=true)')
    .requiredOption('-g, --group <groupId>', 'Group UUID')
    .requiredOption('-p, --permissions <perms>', 'Comma-separated: read,create,update,delete,share,manage')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        const permissions = opts.permissions.split(',').map((p: string) => p.trim());
        await ctx.vaults.grantPermissions(vaultId, [{ groupId: opts.group, permissions }]);
        outputResult(
          { fileName: `grant-perms`, data: { vaultId, groupId: opts.group, permissions }, summary: `Granted ${permissions.join(',')} to group ${opts.group}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'grant permissions'); }
    });

  vault
    .command('update-permissions')
    .description('Update group vault permissions (requires OP_ENABLE_VAULT_ADMIN=true)')
    .requiredOption('-g, --group <groupId>', 'Group UUID')
    .requiredOption('-v, --vault <vaultId>', 'Vault name or UUID')
    .requiredOption('-p, --permissions <perms>', 'Comma-separated: read,create,update,delete,share,manage')
    .action(async (opts: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        const permissions = opts.permissions.split(',').map((p: string) => p.trim());
        await ctx.vaults.updatePermissions([{ vaultId: opts.vault, groupId: opts.group, permissions }]);
        outputResult(
          { fileName: `update-perms`, data: { vaultId: opts.vault, groupId: opts.group, permissions }, summary: `Updated permissions for group ${opts.group} on vault ${opts.vault}` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'update permissions'); }
    });

  vault
    .command('revoke <vaultId>')
    .description('Revoke group access from vault (requires OP_ENABLE_VAULT_ADMIN=true)')
    .requiredOption('-g, --groups <groupIds>', 'Comma-separated group UUIDs')
    .action(async (vaultId: string, opts: any) => {
      try {
        ctx.checkVaultAdminEnabled();
        const groupIds = opts.groups.split(',').map((g: string) => g.trim());
        await ctx.vaults.revokePermissions(vaultId, groupIds);
        outputResult(
          { fileName: `revoke-perms`, data: { vaultId, groupIds }, summary: `Revoked access for ${groupIds.length} group(s)` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'revoke permissions'); }
    });
}
```

- [ ] **Step 5: Create cli/commands/index.ts**

```typescript
/**
 * CLI Commands barrel export + combined registration
 */
import type { Command } from 'commander';
import type { ServiceContext } from '../../types.js';
import { registerSecretCommands } from './secret-commands.js';
import { registerItemCommands } from './item-commands.js';
import { registerVaultCommands } from './vault-commands.js';

export function registerAllCommands(program: Command, ctx: ServiceContext): void {
  registerSecretCommands(program, ctx);
  registerItemCommands(program, ctx);
  registerVaultCommands(program, ctx);
}

export { registerSecretCommands } from './secret-commands.js';
export { registerItemCommands } from './item-commands.js';
export { registerVaultCommands } from './vault-commands.js';
```

- [ ] **Step 6: Create cli.ts**

```typescript
#!/usr/bin/env node

/**
 * @mcp-consultant-tools/onepassword CLI
 *
 * Command-line interface for 1Password vault and item management.
 * Reuses the same ServiceContext and services as the MCP server.
 */

import type { Command } from 'commander';
import { createCliProgram, loadEnvForCli } from '@mcp-consultant-tools/core';
import { createServiceContext } from './context-factory.js';
import { registerAllCommands } from './cli/commands/index.js';

const program = createCliProgram({
  name: 'mcp-op-cli',
  description: '1Password CLI - vaults, items, secrets',
  version: '29.0.0-beta.1',
});

program.hook('preAction', (thisCommand: Command) => {
  const opts = thisCommand.opts();
  loadEnvForCli(opts.envFile);
});

const ctx = createServiceContext();
registerAllCommands(program, ctx);

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error('CLI error:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
```

- [ ] **Step 7: Build and fix errors**

Run: `npm run build --workspace=packages/onepassword 2>&1 | tee .claude/.context/terminal/op-build-cli_$(date +%s).log`

Fix any TypeScript errors.

- [ ] **Step 8: Verify CLI help**

Run: `node packages/onepassword/build/cli.js --help`

Expected: Shows program name, version, global options, and subcommands (secret, item, vault).

Run: `node packages/onepassword/build/cli.js item --help`

Expected: Shows item subcommands (list, get, search, create, update, archive, delete, batch-create, batch-delete).

- [ ] **Step 9: Commit**

```bash
git add packages/onepassword/src/cli.ts packages/onepassword/src/cli/
git commit -m "feat(onepassword): add CLI with item, vault, secret commands"
```

---

## Chunk 5: Integration, Documentation & Verification

### Task 11: Root File Updates

**Files:**
- Modify: `CLAUDE.md` (binary mapping table)
- Modify: `README.md` (package table)
- Modify: `scripts/publish-all.sh` (PACKAGES array)
- Modify: `packages/meta/src/index.ts` (import + register)

- [ ] **Step 1: Add to CLAUDE.md binary mapping table**

Add this row to the Package to Binary Mapping table:

```
| `@mcp-consultant-tools/onepassword` | `mcp-op` | `mcp-op-cli` |
```

- [ ] **Step 2: Add to README.md package table**

Add onepassword to the package listing with 21 tools.

- [ ] **Step 3: Add to publish-all.sh PACKAGES array**

Add `"onepassword"` before `"meta"` in the PACKAGES array (meta must always be last).

- [ ] **Step 4: Add to meta package**

In `packages/meta/src/index.ts`, add:
```typescript
import { registerOnePasswordTools } from '@mcp-consultant-tools/onepassword';
```

And in the `registerAllTools` function, add:
```typescript
try {
  registerOnePasswordTools(server);
} catch (error) {
  console.error("⚠️  1Password skipped:", (error as Error).message);
}
```

Also update `packages/meta/package.json` to add the dependency:
```json
"@mcp-consultant-tools/onepassword": "29.0.0-beta.1"
```

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md README.md scripts/publish-all.sh packages/meta/
git commit -m "chore: integrate onepassword package into monorepo"
```

---

### Task 12: Documentation

**Files:**
- Create: `packages/onepassword/CLAUDE.md`
- Create: `docs/documentation/onepassword.md`
- Create: `docs/technical/ONEPASSWORD_TECHNICAL.md`

- [ ] **Step 1: Create packages/onepassword/CLAUDE.md**

Package-specific guidance covering: purpose, tools, env vars, CLI usage, and key patterns. Follow the format of `packages/powerplatform-data/CLAUDE.md`.

- [ ] **Step 2: Create docs/documentation/onepassword.md**

User-facing doc: MCP config example with ALL env vars, prompts table (none — this package has tools only), notable behavior (vault filtering, feature flags, concealed fields).

- [ ] **Step 3: Create docs/technical/ONEPASSWORD_TECHNICAL.md**

Full technical reference with XML tags: all 21 tools with parameters, examples, error handling, CLI architecture, security considerations.

- [ ] **Step 4: Commit**

```bash
git add packages/onepassword/CLAUDE.md docs/documentation/onepassword.md docs/technical/ONEPASSWORD_TECHNICAL.md
git commit -m "docs(onepassword): add package, user, and technical documentation"
```

---

### Task 13: Build Verification & Local Testing

- [ ] **Step 1: Full monorepo build**

Run: `npm run build 2>&1 | tee .claude/.context/terminal/full-build_$(date +%s).log`

Expected: All packages build successfully, including onepassword and meta.

- [ ] **Step 2: Verify all CLIs still work**

Run:
```bash
for pkg in azure-devops azure-devops-admin powerplatform powerplatform-customization powerplatform-data figma application-insights log-analytics azure-sql service-bus sharepoint github-enterprise azure-b2c azure-data-factory azure-management azure-storage rest-api teams onepassword; do
  node packages/$pkg/build/cli.js --help > /dev/null 2>&1 && echo "OK: $pkg" || echo "FAIL: $pkg"
done
```

Expected: All packages show OK, including onepassword.

- [ ] **Step 3: Test MCP server locally**

This requires a valid `OP_SERVICE_ACCOUNT_TOKEN`. Use the MCP local tester:

```bash
MCP_TEST_PACKAGE="./packages/onepassword/build/index.js" \
MCP_TEST_TOOL="list-vaults" \
MCP_TEST_ARGS='{}' \
node .claude/templates/mcp-test-runner.mjs
```

If no SA token is available yet, at minimum verify the server starts and registers tools:

```bash
OP_SERVICE_ACCOUNT_TOKEN=test-placeholder node packages/onepassword/build/index.js &
sleep 2
kill %1
```

Expected: Server starts, logs "onepassword tools registered: 21 tools" to stderr, then exits cleanly.

- [ ] **Step 4: Commit any fixes from testing**

```bash
git add -A
git commit -m "fix(onepassword): address build/test issues"
```

---

### Task 14: Update Release Notes

- [ ] **Step 1: Check for existing release notes file**

Look for the current release notes file in `docs/release-notes/`.

- [ ] **Step 2: Add onepassword to release notes**

Add entry under "Changes Implemented":
```
- **New Package: @mcp-consultant-tools/onepassword** — 1Password vault and item management via official SDK. 21 tools across 4 tiers (read/write/delete/vault-admin). Vault-level scope filtering via OP_ALLOWED_VAULTS. MCP binary: mcp-op, CLI binary: mcp-op-cli.
```

- [ ] **Step 3: Commit**

```bash
git add docs/release-notes/
git commit -m "docs: add onepassword to release notes"
```
