# 1Password MCP Server — Design Spec

**Date:** 2026-03-15
**Status:** Draft
**Package:** `@mcp-consultant-tools/onepassword`

## Overview

MCP server providing full CRUD access to 1Password vaults and items via the official `@1password/sdk`. Follows the monorepo's Service-Tool-Prompt architecture with tiered feature flags for read/write/delete/admin operations and vault-level scope filtering.

## Use Cases

1. **Agent self-service** — agent fetches credentials from 1Password to configure its own `.mcp.json`, giving itself access to client environments on-the-fly
2. **IT admin operations** — one-off secret rotation, creating new entries when app registrations are set up
3. **Data cleanup** — naming convention alignment, tagging, cross-referencing Azure AD app registrations against 1Password entries
4. **Batch operations** — bulk cleanup and alignment across entries
5. **Vault permission management** — granting/revoking group access to vaults

## Technology Choice

**`@1password/sdk`** (npm: `@1password/sdk`) with Service Account authentication.

| Factor | Detail |
|--------|--------|
| Auth | Service Account token (`OP_SERVICE_ACCOUNT_TOKEN`) |
| Language | TypeScript (63% of SDK codebase) |
| Infra required | None — SDK talks directly to 1Password cloud |
| CRUD support | Full: items, vaults, secrets, batch operations |
| Rate limits | ~10,000 requests/day per SA, ~50,000/day per account (Business) |
| SDK version | v0.x — pin to specific minor (e.g., `"@1password/sdk": "~0.4.0"`) to avoid unexpected breakage |

**Alternatives considered and rejected:**
- **Connect Server API**: Requires self-hosted Docker containers. Unlimited requests but unnecessary infrastructure overhead for our volume.
- **CLI (`op`) wrapper**: Requires binary installation, process spawning is fragile. Broadest feature set (users, groups) but those aren't needed.

## Environment Variables

| Env Var | Required | Default | Description |
|---------|----------|---------|-------------|
| `OP_SERVICE_ACCOUNT_TOKEN` | Yes | — | Service Account JWT token |
| `OP_ALLOWED_VAULTS` | No | `*` | Comma-separated vault names or IDs. `*` = all accessible to the SA |
| `OP_ENABLE_WRITE` | No | `false` | Enable create/update/archive operations |
| `OP_ENABLE_DELETE` | No | `false` | Enable delete operations (including batch delete) |
| `OP_ENABLE_VAULT_ADMIN` | No | `false` | Enable vault permission management |

**Vault filtering:** `OP_ALLOWED_VAULTS` accepts both vault names and UUIDs. The client resolves names to IDs on first use and caches the mapping. This provides a second layer of access control on top of the Service Account's own vault permissions (which are immutable after SA creation).

**Note on Service Account constraints:** SA vault permissions cannot be modified after creation — you must create a new SA to change vault access. This makes the `OP_ALLOWED_VAULTS` env var valuable as a flexible secondary filter that can be changed without recreating the SA.

**Env var prefix rationale:** This package uses `OP_` instead of the monorepo's typical `{PACKAGE}_` prefix (e.g., `POWERPLATFORM_`, `AZUREDEVOPS_`). This is deliberate: 1Password's own tooling uses `OP_SERVICE_ACCOUNT_TOKEN`, so keeping the `OP_` prefix provides consistency with the 1Password ecosystem and avoids users needing to set `ONEPASSWORD_SERVICE_ACCOUNT_TOKEN` alongside `OP_SERVICE_ACCOUNT_TOKEN`.

**Single write flag rationale:** Unlike powerplatform-data which separates `ENABLE_CREATE` and `ENABLE_UPDATE`, this package uses a single `OP_ENABLE_WRITE` flag. In 1Password, items are self-contained records — granting create access without update makes no practical sense (you'd create an item but never be able to fix a typo in it). The single flag reduces configuration overhead.

## Package Structure

```
packages/onepassword/
  src/
    index.ts                    # MCP server entry point
    onepassword-client.ts       # SDK wrapper (lazy init, vault filtering, name→ID resolution)
    types.ts                    # ServiceContext, OnePasswordConfig interfaces
    tool-examples.ts            # descWithExamples + domain-specific examples
    context-factory.ts          # Shared createServiceContext() for MCP + CLI
    cli.ts                      # CLI entry point (Commander.js)
    models/
      index.ts                  # Barrel export
      api-types.ts              # Item, Vault, Field type definitions, permission constants
    services/
      index.ts                  # Barrel export
      item-service.ts           # Item CRUD + search + batch (~250-350 lines)
      vault-service.ts          # Vault CRUD + permissions (~200-250 lines)
      secret-service.ts         # Secret resolution + password generation (~100-150 lines)
    tools/
      index.ts                  # registerAllTools() aggregator
      item-tools.ts             # Item MCP tool registrations
      vault-tools.ts            # Vault MCP tool registrations
      secret-tools.ts           # Secret + password MCP tool registrations
    cli/
      output.ts                 # Cache dir: .mcp-op-cache
      commands/
        index.ts                # registerAllCommands() aggregator
        item-commands.ts        # Item CLI commands
        vault-commands.ts       # Vault CLI commands
        secret-commands.ts      # Secret CLI commands
```

**Binary names:**
- MCP server: `mcp-op`
- CLI: `mcp-op-cli`

## Tool Surface (21 tools)

### Read Tools (always enabled)

| Tool ID | Description | Key Params |
|---------|-------------|------------|
| `list-vaults` | List accessible vaults (filtered by `OP_ALLOWED_VAULTS`) | — |
| `get-vault` | Get vault details by ID or name | `vaultId`, `includeAccessors?` |
| `list-items` | List items in a vault with optional filtering (client-side) | `vaultId`, `title?`, `tag?`, `state?` (active/archived) |
| `get-item` | Get full item details including all field values. Concealed fields are always returned (SDK behavior) — the caller is responsible for handling sensitive values. | `vaultId`, `itemId` |
| `batch-get-items` | Get up to 50 items at once | `vaultId`, `itemIds[]` |
| `search-items` | Search items across all allowed vaults by title/tag | `title?`, `tag?` |
| `resolve-secret` | Resolve a single secret reference URI to its value | `reference` (e.g. `op://vault/item/field`) |
| `resolve-secrets` | Resolve multiple secret references in one call | `references[]` |
| `generate-password` | Generate a password with configurable recipe | `type` (random/memorable/pin), see recipe params below |

**`generate-password` recipe parameters:**

The SDK's `Secrets.generatePassword(recipe)` is a static method accepting a discriminated union:

| Type | Parameters |
|------|-----------|
| `random` | `length` (default 32), `includeDigits?`, `includeSymbols?`, `includeUppercase?`, `includeLowercase?` |
| `memorable` | `wordCount?`, `separatorType?` (digits/symbols/spaces/none), `wordListType?`, `capitalize?` |
| `pin` | `length` (default 6) |

### Write Tools (require `OP_ENABLE_WRITE=true`)

| Tool ID | Description | Key Params |
|---------|-------------|------------|
| `create-item` | Create a new item in a vault | `vaultId`, `category`, `title`, `fields[]`, `notes?`, `tags?`, `websites?` |
| `update-item` | Update an existing item (get-merge-put) | `vaultId`, `itemId`, `title?`, `fields?`, `notes?`, `tags?` |
| `archive-item` | Archive an item (soft removal) | `vaultId`, `itemId` |
| `create-vault` | Create a new vault | `name`, `description?` |
| `update-vault` | Update vault name/description | `vaultId`, `name?`, `description?` |
| `batch-create-items` | Create up to 100 items at once | `vaultId`, `items[]` |

**`update-item` implementation note:** The SDK's `items.put()` requires a **complete Item object**, not a partial. The service layer must implement a get-merge-put pattern: fetch the current item, merge the caller's changes onto it, then put the full object back. The Item's `version` field should be used for optimistic concurrency detection — if the item was modified between get and put, the SDK will reject the update and the service should return an appropriate error.

### Delete Tools (require `OP_ENABLE_DELETE=true`)

| Tool ID | Description | Key Params |
|---------|-------------|------------|
| `delete-item` | Permanently delete an item | `vaultId`, `itemId` |
| `delete-vault` | Permanently delete a vault | `vaultId` |
| `batch-delete-items` | Delete multiple items at once | `vaultId`, `itemIds[]` |

### Vault Admin Tools (require `OP_ENABLE_VAULT_ADMIN=true`)

| Tool ID | Description | Key Params |
|---------|-------------|------------|
| `grant-vault-permissions` | Grant group(s) access to a vault | `vaultId`, `groupPermissions[]` |
| `update-vault-permissions` | Update group vault permissions. Note: unlike grant/revoke, SDK accepts entries that each include their own vaultId, allowing cross-vault updates in one call. | `groupPermissions[]` (each includes vaultId, groupId, permissions) |
| `revoke-vault-permissions` | Remove group(s) access from a vault | `vaultId`, `groupIds[]` |

**Vault permission model:** The SDK uses a **numeric bitmask** for permissions, composed of constants like `READ_ITEMS`, `CREATE_ITEMS`, `UPDATE_ITEMS`, `DELETE_ITEMS`, etc. The service layer provides a human-readable mapping:

| Human-Readable | SDK Constant | Description |
|----------------|-------------|-------------|
| `read` | `READ_ITEMS` | View items in vault |
| `create` | `CREATE_ITEMS` | Create new items |
| `update` | `UPDATE_ITEMS` | Modify existing items |
| `delete` | `DELETE_ITEMS` | Delete items |
| `share` | `SHARE_ITEMS` | Share items externally |
| `manage` | `MANAGE_VAULT` | Manage vault settings |

Tool accepts human-readable strings (e.g., `["read", "create", "update"]`), service converts to bitmask internally.

### Supported Item Categories

Login, SecureNote, CreditCard, CryptoWallet, Identity, Password, Document, ApiCredentials, BankAccount, Database, DriverLicense, Email, MedicalRecord, Membership, OutdoorLicense, Passport, Rewards, Router, Server, SshKey, SocialSecurityNumber, SoftwareLicense, Person

### Supported Field Types

Address, Concealed, CreditCardNumber, CreditCardType, Date, Email, Menu, MonthYear, Phone, Reference, Text, Totp, Url, SSHKey

**Note on `notes`:** Item notes are a **top-level property** on the Item object (`item.notes: string`), not an `ItemField`. The `create-item` and `update-item` tools accept `notes` as a separate parameter, not as part of `fields[]`.

### Tool Examples (Priority)

Tools that need `descWithExamples()`:
- `create-item`: example `fields[]` for Login (username/password), ApiCredentials (client_id/client_secret), SecureNote
- `resolve-secret` / `resolve-secrets`: example `op://` URI patterns
- `generate-password`: example recipe configs for each type
- `batch-create-items`: example items array structure
- `grant-vault-permissions`: example `groupPermissions[]` with human-readable permissions
- `list-items`: example filter usage (title substring, tag match)

## Service Layer

### `OnePasswordClient` (`onepassword-client.ts`)

Thin wrapper around `@1password/sdk`:

- **Lazy client creation** — `@1password/sdk` `createClient()` called on first use with `integrationName: "mcp-consultant-tools-onepassword"` and `integrationVersion` from package.json
- **Vault allowlist validation** — every operation checks `OP_ALLOWED_VAULTS` before proceeding; throws descriptive error listing allowed vaults if denied
- **Vault name-to-ID resolution** — cached mapping so admins can use human-readable names in `OP_ALLOWED_VAULTS`
- **Integration metadata** — passes `integrationName` and `integrationVersion` to SDK client

### `ItemService` (`services/item-service.ts`, ~250-350 lines)

- `listItems(vaultId, filter?)` — SDK `items.list(vaultId)` returns `ItemOverview[]`, then **client-side filtering** by title (substring match) and tag (exact match). SDK only supports `ByState` filter natively.
- `getItem(vaultId, itemId)` — full item with all fields and notes
- `batchGetItems(vaultId, itemIds[])` — via SDK `items.getAll()`, up to 50 items
- `createItem(vaultId, item)` — single item creation
- `updateItem(vaultId, itemId, changes)` — **get-merge-put pattern**: fetch current item via `items.get()`, merge changes, put full object via `items.put()`. Uses `version` field for optimistic concurrency.
- `deleteItem(vaultId, itemId)` — permanent deletion
- `batchDeleteItems(vaultId, itemIds[])` — via SDK `items.deleteAll()`
- `archiveItem(vaultId, itemId)` — via SDK `items.archive()`. This is a dedicated SDK method (not a state update via `put`).
- `batchCreateItems(vaultId, items[])` — up to 100 items via SDK `items.createAll()`
- `searchItems(vaults[], filter?)` — iterates allowed vaults, aggregates matching items

### `VaultService` (`services/vault-service.ts`, ~200-250 lines)

- `listVaults()` — filtered by `OP_ALLOWED_VAULTS`
- `getVault(vaultId, includeAccessors?)` — vault details; SDK has `vaults.get(vaultId, params)` with optional accessor detail
- `createVault(name, description?)` — new vault
- `updateVault(vaultId, changes)` — update name/description
- `deleteVault(vaultId)` — permanent deletion
- `grantPermissions(vaultId, groupPermissions[])` — SDK `vaults.grantGroupPermissions(vaultId, GroupAccess[])`. Service maps human-readable permission strings to bitmask.
- `updatePermissions(groupVaultPermissions[])` — SDK `vaults.updateGroupPermissions(GroupVaultAccess[])`. Note: SDK takes array where each entry includes vaultId.
- `revokePermissions(vaultId, groupIds[])` — revoke access for specified groups

### `SecretService` (`services/secret-service.ts`, ~100-150 lines)

- `resolveSecret(reference)` — resolves `op://vault/item/field` to value
- `resolveSecrets(references[])` — SDK `secrets.resolveAll()` returns per-reference success/error
- `generatePassword(recipe)` — SDK `Secrets.generatePassword()` (static method, no client needed). Accepts typed recipe discriminated by `type` field.

## ServiceContext

```typescript
interface OnePasswordConfig {
  serviceAccountToken: string;
  allowedVaults: string[];  // parsed from OP_ALLOWED_VAULTS, ['*'] = all
  enableWrite: boolean;
  enableDelete: boolean;
  enableVaultAdmin: boolean;
}

interface ServiceContext {
  readonly client: OnePasswordClient;
  readonly items: ItemService;
  readonly vaults: VaultService;
  readonly secrets: SecretService;
  checkWriteEnabled(): void;
  checkDeleteEnabled(): void;
  checkVaultAdminEnabled(): void;
}
```

Feature flag checks throw descriptive errors:
```
"Write operations are disabled. Set OP_ENABLE_WRITE=true to enable."
"Delete operations are disabled. Set OP_ENABLE_DELETE=true to enable."
"Vault admin operations are disabled. Set OP_ENABLE_VAULT_ADMIN=true to enable."
```

## CLI Design

**Binary:** `mcp-op-cli`

```bash
# Vault operations
mcp-op-cli vault list
mcp-op-cli vault get <vaultId> --include-accessors
mcp-op-cli vault create <name> --description "..."
mcp-op-cli vault update <vaultId> --name "new name"
mcp-op-cli vault delete <vaultId>
mcp-op-cli vault grant <vaultId> --group <groupId> --permissions read,create,update
mcp-op-cli vault update-permissions --group <groupId> --vault <vaultId> --permissions read,create,update,delete
mcp-op-cli vault revoke <vaultId> --groups <groupId1>,<groupId2>

# Item operations
mcp-op-cli item list <vaultId> --title "search" --tag "azure" --state active
mcp-op-cli item get <vaultId> <itemId>
mcp-op-cli item batch-get <vaultId> --ids <id1>,<id2>,<id3>
mcp-op-cli item search --title "search" --tag "azure"
mcp-op-cli item create <vaultId> --category Login --title "..." --fields '{"username":"...","password":"..."}' --notes "..."
mcp-op-cli item update <vaultId> <itemId> --title "new name" --tags "azure,prod"
mcp-op-cli item archive <vaultId> <itemId>
mcp-op-cli item delete <vaultId> <itemId>
mcp-op-cli item batch-create <vaultId> --file items.json
mcp-op-cli item batch-delete <vaultId> --ids <id1>,<id2>

# Secret operations
mcp-op-cli secret resolve "op://vault/item/field"
mcp-op-cli secret resolve-all "op://vault/item/field1" "op://vault/item/field2"
mcp-op-cli secret generate-password --type random --length 32 --include-symbols --include-digits
mcp-op-cli secret generate-password --type memorable --word-count 4 --separator digits
mcp-op-cli secret generate-password --type pin --length 8
```

Output: summary to stdout, full JSON cached to `.claude/.context/.mcp-op-cache/`.

## Documentation Deliverables

| File | Content |
|------|---------|
| `packages/onepassword/CLAUDE.md` | Package guidance, env vars, tool list, CLI usage |
| `packages/onepassword/.env.example` | All env vars with documentation comments |
| `docs/documentation/onepassword.md` | User-facing: MCP config with all env vars, prompts table, notable behavior |
| `docs/technical/ONEPASSWORD_TECHNICAL.md` | Full tool reference, parameters, examples, error handling, CLI architecture |

## Root File Updates

- `README.md` — add onepassword to package table (21 tools)
- `CLAUDE.md` — add `mcp-op` / `mcp-op-cli` to binary mapping table
- `scripts/publish-all.sh` — add `onepassword` to PACKAGES array
- Meta package (`packages/meta/`) — add onepassword import and registration

## MCP Config Example

```json
{
  "mcpServers": {
    "onepassword": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/onepassword", "mcp-op"],
      "env": {
        "OP_SERVICE_ACCOUNT_TOKEN": "<your-service-account-token>",
        "OP_ALLOWED_VAULTS": "*",
        "OP_ENABLE_WRITE": "false",
        "OP_ENABLE_DELETE": "false",
        "OP_ENABLE_VAULT_ADMIN": "false"
      }
    }
  }
}
```

## Error Handling

- **Vault/item not found** — return `isError: true` with descriptive message including the ID that wasn't found
- **Vault not in allowlist** — return `isError: true` listing the allowed vaults for discoverability
- **Feature flag disabled** — throw from `checkWriteEnabled()` / `checkDeleteEnabled()` / `checkVaultAdminEnabled()` with the env var name to set
- **Auth errors** (expired/invalid SA token) — surface the SDK error with a hint to check `OP_SERVICE_ACCOUNT_TOKEN`
- **Optimistic concurrency conflict** on `update-item` — return `isError: true` suggesting the caller retry (re-fetch and re-apply changes)
- **Batch operations** — use SDK batch methods which return per-item success/error. Surface partial failures with details on which items succeeded and which failed, rather than failing atomically.
- **Rate limiting** — surface SDK rate limit errors with the retry-after hint if available

## Security Considerations

- **Service Account token** must be stored securely (env var, never committed)
- **Vault filtering** provides defense-in-depth on top of SA permissions
- **Feature flags default to disabled** — fail-closed approach
- **Delete operations** are the most dangerous — separate flag from write
- **Vault admin** is the highest privilege tier — separate flag
- **Concealed fields** — the SDK returns concealed field values; tool responses should handle these appropriately (return them when explicitly requested, but flag them as sensitive)
- **No stdout logging** — MCP protocol compliance, all logging to stderr
- **Optimistic concurrency** — update-item uses Item version field to prevent silent overwrites

## Future Considerations (Out of Scope)

- **Runtime secret resolution** — agents resolving credentials per-session to inject into tool calls. Interesting but increases token cost per session. Explore separately.
- **Connect Server backend** — if rate limits become a problem, the service layer can be swapped to use Connect Server without changing the tool surface.
- **User/group management** — would require CLI (`op`) integration. Not needed currently.
- **Item sharing** — SDK has `items.shares` API for creating share links with expiration and recipient restrictions. Relevant for IT admin workflows. Add when needed.
- **File attachments** — SDK has `items.files` API for attaching/reading/deleting files on items and replacing documents. Relevant for Document category items. Add when needed.
