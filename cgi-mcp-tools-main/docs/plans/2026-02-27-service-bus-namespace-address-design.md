# Design: Service Bus Endpoint Field Support

**Date:** 2026-02-27
**Author:** Klemens Stelk
**Status:** Approved

## Problem

The MCP PowerPlatform tools (`get-service-endpoints`, `update-service-endpoint`, `create-service-endpoint`) don't correctly handle Service Bus-specific fields on the `serviceendpoint` entity:

- **`namespaceaddress`**: The runtime-authoritative Service Bus namespace URI. The tools only read/write `url`, which is not what the Plugin Registration Tool or runtime uses for Queue/Topic/EventHub contracts.
- **`saskey`**: The dedicated SAS key field for Service Bus authentication. The tools route `authValue` to the generic `authvalue` field, which doesn't set `saskey` (and `issaskeyset` remains `false`).

This causes misleading reads and silent update failures when managing Service Bus service endpoints.

## Scope

Three changes across three packages:

1. **Read** — Surface `namespaceaddress` and SAS fields in `get-service-endpoints`
2. **Update** — Add `namespaceAddress`, `sasKey`, `saskeyname` parameters to `update-service-endpoint`
3. **Create** — Auto-set `namespaceaddress` from `url` for Queue/Topic/EventHub contracts

## Design

### 1. Read — `get-service-endpoints`

**Package:** powerplatform-core (`IntegrationAuditService.ts`)

#### Query Changes

Add fields to `$select`:

```
Before: serviceendpointid,name,url,contract,authtype,connectionmode,description,ismanaged,createdon,modifiedon
After:  serviceendpointid,name,url,namespaceaddress,path,contract,authtype,connectionmode,description,ismanaged,createdon,modifiedon,saskeyname,issaskeyset,solutionnamespace
```

#### Interface Changes

Add optional fields to `ServiceEndpoint`:

```typescript
export interface ServiceEndpoint {
  // ... existing fields ...
  namespaceAddress: string | null;     // Service Bus namespace URI (sb://)
  path: string | null;                 // Queue/topic name
  sasKeyName: string | null;           // SAS policy name
  isSasKeySet: boolean;                // Whether SAS key value is configured
  solutionNamespace: string | null;    // Namespace identifier
  urlMismatch: boolean;                // true when url ≠ namespaceAddress for SB contracts
  sasKeyWarning: boolean;              // true when authType=SASKey but issaskeyset=false
}
```

#### Mismatch Detection

For Queue/Topic/EventHub contracts:
- If `url` and `namespaceaddress` are both populated and differ → `urlMismatch: true`
- If `authtype` is SASKey (5) and `issaskeyset` is `false` → `sasKeyWarning: true`

#### URL Validation

In `getServiceEndpointsValidated()`, for SB contract types, validate `namespaceAddress` (the runtime field) instead of/in addition to `url`.

### 2. Update — `update-service-endpoint`

**Package:** powerplatform-core (`ServiceEndpointService.ts`)

#### Options Interface

```typescript
export interface UpdateServiceEndpointOptions {
  // ... existing fields ...
  namespaceAddress?: string;  // Service Bus namespace URI
  sasKey?: string;            // SAS key value (sensitive)
  saskeyname?: string;        // SAS policy name
}
```

#### Field Mapping

```typescript
if (options.namespaceAddress !== undefined) updates.namespaceaddress = options.namespaceAddress;
if (options.sasKey !== undefined) updates.saskey = options.sasKey;
if (options.saskeyname !== undefined) updates.saskeyname = options.saskeyname;
```

#### Audit Logging

Mask `sasKey` in audit logs (same pattern as `authValue`).

**Package:** powerplatform-customization (`app-endpoint-tools.ts`)

Add 3 optional Zod parameters to `update-service-endpoint` MCP tool:
- `namespaceAddress` — "Service Bus namespace URI (sb://). Used by Queue/Topic/EventHub contracts."
- `sasKey` — "SAS key value for Service Bus authentication."
- `saskeyname` — "SAS policy name (e.g., 'DataverseAccess')."

**Package:** powerplatform-customization (`cli/commands/integration-commands.ts`)

Add 3 CLI options to `update-endpoint`:
- `--namespace-address <uri>`
- `--sas-key <value>`
- `--sas-key-name <name>`

### 3. Create — `create-service-endpoint`

**Package:** powerplatform-core (`ServiceEndpointService.ts`)

In `createServiceEndpoint()`, after building `endpointData`:

```typescript
// For Service Bus contracts, set namespaceaddress to keep in sync with url
if (['Queue', 'Topic', 'EventHub'].includes(options.contract)) {
  endpointData.namespaceaddress = options.url;
}
```

No changes to MCP tool or CLI — the existing `url` parameter implicitly populates both fields for SB contracts.

## Files Changed

| Package | File | Change |
|---------|------|--------|
| powerplatform-core | `services/IntegrationAuditService.ts` | Add fields to query, interface, mismatch/SAS detection |
| powerplatform-core | `services/ServiceEndpointService.ts` | Add namespaceAddress/sasKey to update; auto-set on create |
| powerplatform-customization | `tools/app-endpoint-tools.ts` | Add 3 new params to update-service-endpoint tool |
| powerplatform-customization | `cli/commands/integration-commands.ts` | Add 3 CLI options to update-endpoint |

## Not In Scope

- Modifying `register-webhook` (webhook-only, no SB contracts)
- Adding CLI command for `register-webhook` (separate task)
- Changes to `gen-integration-audit` report format (inherits from ServiceEndpoint interface changes)

## Entity Field Reference

| Dataverse Field    | MCP Parameter     | Used By                        |
|--------------------|-------------------|--------------------------------|
| `url`              | `url`             | Webhook/REST contracts         |
| `namespaceaddress` | `namespaceAddress` | Queue/Topic/EventHub runtime  |
| `path`             | `path`            | Queue/topic name               |
| `saskey`           | `sasKey`          | SAS key value (sensitive)      |
| `saskeyname`       | `saskeyname`      | SAS policy name                |
| `issaskeyset`      | (read-only)       | Whether SAS key is configured  |
| `solutionnamespace`| (read-only)       | Namespace identifier           |
