# Field Security Profile Tools — Implementation Plan

**Date:** 2026-04-14
**Packages touched:** `powerplatform-core`, `powerplatform-customization`, `powerplatform` (readonly)
**Driver:** NEU Task #2046, User Story #1196 AC12 (EDI field security on Contact)
**Full spec:** see conversation feature request from 2026-04-14

## Scope summary

Add Field Security Profile (FSP) lifecycle and assignment tools to the customization MCP server, plus read-only counterparts to the readonly server, plus CLI parity for both. Core secures a column via `IsSecured` on attribute metadata, creates FSP records, creates `fieldpermission` records, and associates FSPs with teams/users.

## Architecture decision

- **New service:** `packages/powerplatform-core/src/services/FieldSecurityService.ts` — owns all FSP business logic.
- **Facade:** expose `this.fieldSecurity` on both `PowerPlatformService` facades (customization + readonly). Customization facade gets all methods; readonly facade gets only the read methods.
- **Why not extend AttributeService for `IsSecured`?** Keeping FSP logic co-located (secure flag + profile + permissions + assignments) is clearer than splitting the secure flag into a different service. The `set-column-secured` method will internally call the existing `AttributeService.updateAttribute` + `PublishingService.publishEntity` — no duplication.
- **Tool files:** new `tools/field-security-tools.ts` in both packages. Registered via `tools/index.ts` barrel.
- **CLI files:** new `cli/commands/field-security-commands.ts` in both packages. Registered via `cli/commands/index.ts` barrel.

## Tool inventory

### Customization package (write) — 13 tools

| Tool | Calls |
|------|-------|
| `set-column-secured` | `fieldSecurity.setColumnSecured(entity, attribute, isSecured, publishAfter=true)` |
| `set-columns-secured` | batch wrapper — loops, single publish at end |
| `create-field-security-profile` | POST `/fieldsecurityprofiles` |
| `update-field-security-profile` | PATCH `/fieldsecurityprofiles({id})` |
| `delete-field-security-profile` | DELETE `/fieldsecurityprofiles({id})` — refuses if `ismanaged=true` |
| `list-field-security-profiles` | GET with optional `$filter` on name substring |
| `get-field-security-profile` | GET FSP + permissions + team assignments + user assignments (one call, multiple requests under the hood) |
| `add-field-permission` | POST `/fieldpermissions` (with `upsert=true` default: lookup existing then PATCH) |
| `add-field-permissions` | batch wrapper |
| `remove-field-permission` | DELETE `/fieldpermissions({id})` |
| `assign-fsp-to-team` | POST `/fieldsecurityprofiles({id})/teamprofiles_association/$ref` (idempotent) |
| `unassign-fsp-from-team` | DELETE the $ref |
| `assign-fsp-to-user` | POST `/fieldsecurityprofiles({id})/systemuserprofiles_association/$ref` (idempotent) |
| `unassign-fsp-from-user` | DELETE the $ref |

(14 tools total — counted `set-columns-secured` and `add-field-permissions` as separate tool IDs.)

### Readonly package (read) — 3 tools

| Tool | Calls |
|------|-------|
| `list-field-security-profiles` | mirrors write version |
| `get-field-security-profile` | mirrors write version |
| `get-secured-columns` | For a given entity: query `EntityDefinitions(...)/Attributes?$filter=IsSecured eq true`, then for each return the FSPs that grant access (via `fieldpermission` query) |

CLI: parallel commands for every tool above via Commander `.command()` groups under `fsp` (e.g., `mcp-pp-custom-cli fsp create --name "..."`, `mcp-pp-cli fsp list`).

## Dataverse API cheat sheet (from feature request)

- Permission enum: `0 = NotAllowed`, `4 = Allowed` (NOT 0/1 — critical gotcha)
- `IsSecured` update: PUT to `EntityDefinitions(LogicalName='x')/Attributes(LogicalName='y')` with correct `@odata.type` — existing `AttributeService.updateAttribute` already looks up `@odata.type`, so we reuse it.
- Field permission body uses `entityname` + `attributelogicalname` as strings (not GUIDs), plus `fieldsecurityprofileid@odata.bind`.
- Associate body: `{ "@odata.id": "<absolute URL>/teams(guid)" }` — requires org base URL.
- Publish required after `IsSecured` change — existing `PublishingService.publishEntity` handles this.
- Managed FSPs: check `ismanaged` before delete/update; error early.
- `AttributeIsNotSecurable` error: surface verbatim.

## Implementation order (small incremental commits)

1. **Scaffold `FieldSecurityService`** in `powerplatform-core` with stub methods + shared types (`PermissionValue` enum, `FieldPermission` interface, `FieldSecurityProfile` interface). Export from `services/index.ts`.
2. **Wire into both facades** (`PowerPlatformService` in both packages). Readonly facade exposes read methods only.
3. **Implement `setColumnSecured`** — delegates to existing `AttributeService` + `PublishingService`. Test with mcp-test-runner against `mcptests.crm4.dynamics.com`.
4. **Implement FSP CRUD** (`create`/`update`/`delete`/`list`/`get`). Managed check on delete. Test each.
5. **Implement field permissions** (`add` with upsert, `remove`, batch). Test.
6. **Implement assignments** (team + user, idempotent). Test.
7. **Readonly tools** — `list`, `get`, `get-secured-columns`. Test.
8. **Tool registration** — `field-security-tools.ts` for both packages, wire into `tools/index.ts`. Add examples to `tool-examples.ts`.
9. **CLI commands** — `field-security-commands.ts` for both packages, wire into `cli/commands/index.ts`.
10. **Build + CLI smoke test** for both packages (`--help` on the new command group).
11. **Docs:**
    - `docs/technical/POWERPLATFORM_TECHNICAL.md` and `POWERPLATFORM_CUSTOMIZATION_TECHNICAL.md` — full tool reference (XML-tagged).
    - `packages/powerplatform-customization/CLAUDE.md` and `packages/powerplatform/CLAUDE.md` — add FSP tool section.
    - `docs/release-notes/v30.0.0-beta.5-field-security-profiles.md` — new file.
    - README tool counts: customization 70 → 84, readonly 46 → 49.
12. **Local MCP test via mcp-local-tester subagent** — exercise at least `create-field-security-profile`, `set-column-secured`, `add-field-permission`, `assign-fsp-to-user`, `get-field-security-profile` end-to-end in the safe test env. Verify with a read from the readonly server.

## Test environment & data

- Use `mcptests.crm4.dynamics.com`.
- Target entity: create or reuse a throwaway custom entity with a couple of string columns, OR use `contact` with a custom column (prefer throwaway to avoid polluting test env).
- Clean up: delete the FSP and unsecure the column(s) at the end of each test pass.

## Non-goals / deferred

- No solution component management for `fieldpermission` records (add later if needed — they follow their FSP).
- No "audit field security" tool — listed in the request as a nice-to-have, defer until core is shipped.
- No bulk export/import of FSP config (e.g., JSON round-trip) — follow-up.
- No role→team automation — documented as a manual pattern in tool descriptions, not automated.

## Risks

- **`@odata.type` mismatch on lookup attributes** — mitigated by reusing existing `updateAttribute` which looks up the type first.
- **`MSCRM.MergeLabels` header not needed for `IsSecured`-only updates** but doesn't hurt; existing method already sends it.
- **Associate $ref URL needs absolute base** — must read org URL from client config; verify `PowerPlatformClient` exposes it.
- **Test env may not allow FSP creation if licensing differs** — check early, fall back to mocked unit tests if so.
- **Package size** — readonly `PowerPlatformService.ts` is at 594 lines; customization at 1016 (already over). The facade additions here are small (~10 delegating methods per file), acceptable. If the customization facade grows further, refactor is a separate task.

## Estimated effort

~3-4 hours of focused implementation + 1 hour of testing + 1 hour of docs. Heavy enough to justify a fresh handoff session after the plan is approved.
