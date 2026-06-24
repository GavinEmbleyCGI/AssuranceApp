# Service Bus Namespace Address Support - Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix MCP PowerPlatform tools to correctly handle Service Bus-specific fields (`namespaceaddress`, `saskey`, `saskeyname`, `issaskeyset`) on the `serviceendpoint` entity.

**Architecture:** Changes span 3 packages (powerplatform-core, powerplatform, powerplatform-customization). The core service layer gets the field mappings. The readonly package surfaces them. The customization package exposes new parameters for writing them.

**Tech Stack:** TypeScript, Zod, Commander.js, Dataverse Web API (OData)

**Design Doc:** `docs/plans/2026-02-27-service-bus-namespace-address-design.md`

---

## Task 1: Update ServiceEndpoint Interface and Query (Read Side — Core)

**Files:**
- Modify: `packages/powerplatform-core/src/services/IntegrationAuditService.ts:39-51` (ServiceEndpoint interface)
- Modify: `packages/powerplatform-core/src/services/IntegrationAuditService.ts:314-317` (query $select)
- Modify: `packages/powerplatform-core/src/services/IntegrationAuditService.ts:339-357` (mapping)

### Step 1: Add new fields to the ServiceEndpoint interface

In `IntegrationAuditService.ts`, update the `ServiceEndpoint` interface (lines 39-51):

```typescript
export interface ServiceEndpoint {
  id: string;
  name: string;
  url: string;
  namespaceAddress: string | null;
  path: string | null;
  contractType: 'OneWay' | 'TwoWay' | 'Queue' | 'Topic' | 'REST' | 'Queue (Persistent)' | 'EventHub' | 'Webhook' | 'EventGrid' | 'Unknown';
  authType: string;
  connectionMode: string;
  description: string | null;
  messageStepCount: number;
  isManaged: boolean;
  createdOn: string;
  modifiedOn: string;
  sasKeyName: string | null;
  isSasKeySet: boolean;
  solutionNamespace: string | null;
  urlMismatch: boolean;
  sasKeyWarning: boolean;
}
```

### Step 2: Update the Dataverse query to select new fields

In `getServiceEndpoints()` (line 317), update the `$select` to include the new fields:

```typescript
`api/data/v9.2/serviceendpoints?$select=serviceendpointid,name,url,namespaceaddress,path,contract,authtype,connectionmode,description,ismanaged,createdon,modifiedon,saskeyname,issaskeyset,solutionnamespace&$orderby=name&$top=${maxRecords}`
```

### Step 3: Update the response mapping

In the `endpoints` mapping (lines 339-357), add the new fields and mismatch/warning detection:

```typescript
const endpoints: ServiceEndpoint[] = response.value.map((ep) => {
  const contractNum = ep.contract as number;
  const authNum = ep.authtype as number;
  const connModeNum = ep.connectionmode as number;
  const contractLabel = (CONTRACT_TYPES[contractNum] || 'Unknown') as ServiceEndpoint['contractType'];
  const namespaceAddr = (ep.namespaceaddress as string) || null;
  const url = (ep.url as string) || '';

  // Detect url vs namespaceaddress mismatch for SB contracts
  const isSbContract = ['Queue', 'Queue (Persistent)', 'Topic', 'EventHub'].includes(contractLabel);
  const urlMismatch = isSbContract && !!namespaceAddr && !!url && namespaceAddr !== url;

  // Detect SAS key not set when authType is SASKey
  const isSasKeySet = ep.issaskeyset as boolean ?? false;
  const sasKeyWarning = authNum === 5 && !isSasKeySet; // 5 = SASKey

  return {
    id: ep.serviceendpointid as string,
    name: ep.name as string,
    url,
    namespaceAddress: namespaceAddr,
    path: (ep.path as string) || null,
    contractType: contractLabel,
    authType: AUTH_TYPES[authNum] || `Unknown (${authNum})`,
    connectionMode: CONNECTION_MODES[connModeNum] || `Unknown (${connModeNum})`,
    description: (ep.description as string) || null,
    messageStepCount: stepCounts.get(ep.serviceendpointid as string) || 0,
    isManaged: ep.ismanaged as boolean,
    createdOn: ep.createdon as string,
    modifiedOn: ep.modifiedon as string,
    sasKeyName: (ep.saskeyname as string) || null,
    isSasKeySet,
    solutionNamespace: (ep.solutionnamespace as string) || null,
    urlMismatch,
    sasKeyWarning,
  };
});
```

### Step 4: Update ServiceEndpointSlim to include namespaceAddress

In the `ServiceEndpointSlim` interface (lines 196-202) and the mapping in `getServiceEndpointsValidated()` (lines 398-404):

```typescript
export interface ServiceEndpointSlim {
  id: string;
  name: string;
  url: string;
  namespaceAddress: string | null;
  contractType: string;
  createdOn: string;
  modifiedOn: string;
}
```

And update the mapping:

```typescript
const allEndpoints: ServiceEndpointSlim[] = result.endpoints.map((ep) => ({
  id: ep.id,
  name: ep.name,
  url: ep.url,
  namespaceAddress: ep.namespaceAddress,
  contractType: ep.contractType,
  createdOn: ep.createdOn,
  modifiedOn: ep.modifiedOn,
}));
```

### Step 5: Update URL validation to check namespaceAddress for SB contracts

In `getServiceEndpointsValidated()`, the flagging logic (lines 408-420) should also validate `namespaceAddress` for SB contracts:

```typescript
if (requiredUrlStrings && requiredUrlStrings.length > 0) {
  const SB_CONTRACTS = ['Queue', 'Queue (Persistent)', 'Topic', 'EventHub'];
  for (const ep of allEndpoints) {
    // For SB contracts, validate namespaceAddress (runtime-authoritative)
    // For other contracts, validate url
    const isSb = SB_CONTRACTS.includes(ep.contractType);
    const urlToValidate = isSb ? (ep.namespaceAddress || ep.url) : ep.url;
    if (!urlToValidate) continue;
    const matches = requiredUrlStrings.some((pattern) =>
      urlToValidate.toLowerCase().includes(pattern.toLowerCase())
    );
    if (!matches) {
      flaggedEndpoints.push({
        endpoint: ep,
        urlIssue: isSb
          ? `Namespace address does not match any required pattern: ${requiredUrlStrings.join(', ')}`
          : `URL does not match any required pattern: ${requiredUrlStrings.join(', ')}`,
      });
    }
  }
}
```

### Step 6: Build and verify compilation

Run: `npm run build --workspace=packages/powerplatform-core`

Expected: Successful build (the powerplatform package that depends on this will also need to be aware of the new fields in the interface, but it just passes through JSON so no code changes needed there).

### Step 7: Build downstream packages

Run: `npm run build --workspace=packages/powerplatform && npm run build --workspace=packages/powerplatform-customization`

Expected: Successful build. The readonly package serializes the full result object to JSON, so new fields are automatically included.

### Step 8: Commit

```bash
git add packages/powerplatform-core/src/services/IntegrationAuditService.ts
git commit -m "feat(powerplatform-core): add namespaceAddress, SAS fields to ServiceEndpoint query

Surface namespaceaddress, path, saskeyname, issaskeyset, solutionnamespace
from Dataverse serviceendpoint entity. Add mismatch detection between url
and namespaceAddress for Service Bus contracts. Add SAS key warning when
authType is SASKey but issaskeyset is false.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Task 2: Update ServiceEndpointService for Create and Update (Write Side — Core)

**Files:**
- Modify: `packages/powerplatform-core/src/services/ServiceEndpointService.ts:33-44` (UpdateServiceEndpointOptions)
- Modify: `packages/powerplatform-core/src/services/ServiceEndpointService.ts:150-181` (createServiceEndpoint)
- Modify: `packages/powerplatform-core/src/services/ServiceEndpointService.ts:243-297` (updateServiceEndpoint)

### Step 1: Add new fields to UpdateServiceEndpointOptions

In `ServiceEndpointService.ts`, update the `UpdateServiceEndpointOptions` interface (lines 33-44):

```typescript
export interface UpdateServiceEndpointOptions {
  serviceEndpointId: string;
  name?: string;
  url?: string;
  authType?: 'Anonymous' | 'HttpHeader' | 'HttpQueryString' | 'WebKey' | 'SASKey' | 'AzureKey' | 'Certificate';
  authValue?: string;
  description?: string;
  messageFormat?: 'Json' | 'BinaryXML' | 'TextXML';
  /** Service Bus queue/topic path */
  path?: string;
  /** Service Bus namespace URI (sb://) */
  namespaceAddress?: string;
  /** Service Bus SAS key value (sensitive) */
  sasKey?: string;
  /** Service Bus SAS key name */
  saskeyname?: string;
  solutionUniqueName?: string;
}
```

### Step 2: Add field mappings in updateServiceEndpoint()

In `updateServiceEndpoint()` (after line 255), add the new field mappings:

```typescript
if (options.namespaceAddress !== undefined) updates.namespaceaddress = options.namespaceAddress;
if (options.sasKey !== undefined) updates.saskey = options.sasKey;
if (options.saskeyname !== undefined) updates.saskeyname = options.saskeyname;
```

### Step 3: Mask sasKey in audit logging

In the audit logging section of `updateServiceEndpoint()` (around line 280), mask `saskey`:

```typescript
parameters: {
  ...updates,
  authvalue: updates.authvalue ? '***' : undefined,
  saskey: updates.saskey ? '***' : undefined,
},
```

### Step 4: Auto-set namespaceaddress in createServiceEndpoint()

In `createServiceEndpoint()`, after line 180 (after the `saskey` block), add:

```typescript
// For Service Bus contracts, auto-set namespaceaddress to keep in sync with url
if (['Queue', 'Topic', 'EventHub'].includes(options.contract)) {
  endpointData.namespaceaddress = options.url;
}
```

### Step 5: Build and verify

Run: `npm run build --workspace=packages/powerplatform-core`

Expected: Successful build.

### Step 6: Commit

```bash
git add packages/powerplatform-core/src/services/ServiceEndpointService.ts
git commit -m "feat(powerplatform-core): add namespaceAddress, sasKey to update-service-endpoint

Add namespaceAddress, sasKey, saskeyname fields to UpdateServiceEndpointOptions
and map them to the correct Dataverse fields (namespaceaddress, saskey, saskeyname).
Auto-set namespaceaddress on create for Queue/Topic/EventHub contracts.
Mask sasKey in audit logs.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Task 3: Update MCP Tool Registration (Customization Package)

**Files:**
- Modify: `packages/powerplatform-customization/src/tools/app-endpoint-tools.ts:142-184` (update-service-endpoint tool)

### Step 1: Add 3 new Zod parameters to update-service-endpoint

In `app-endpoint-tools.ts`, update the tool registration (lines 142-184). Add after the `path` parameter (line 155):

```typescript
namespaceAddress: z.string().optional()
  .describe("Service Bus namespace URI (sb://). The runtime-authoritative address for Queue/Topic/EventHub contracts. Use this instead of url for Service Bus endpoints."),
sasKey: z.string().optional()
  .describe("Service Bus SAS key value. Maps to the dedicated saskey field (not authValue). Required for SASKey authentication on Service Bus endpoints."),
saskeyname: z.string().optional()
  .describe("Service Bus SAS key name / policy name (e.g., 'DataverseAccess'). Maps to the dedicated saskeyname field."),
```

### Step 2: Pass new params to service method

Update the `service.updateServiceEndpoint()` call (lines 161-171) to include the new fields:

```typescript
await service.updateServiceEndpoint({
  serviceEndpointId: params.serviceEndpointId,
  name: params.name,
  url: params.url,
  authType: params.authType,
  authValue: params.authValue,
  description: params.description,
  messageFormat: params.messageFormat,
  path: params.path,
  namespaceAddress: params.namespaceAddress,
  sasKey: params.sasKey,
  saskeyname: params.saskeyname,
  solutionUniqueName: params.solutionUniqueName || POWERPLATFORM_DEFAULT_SOLUTION || undefined,
});
```

### Step 3: Build and verify

Run: `npm run build --workspace=packages/powerplatform-customization`

Expected: Successful build.

### Step 4: Commit

```bash
git add packages/powerplatform-customization/src/tools/app-endpoint-tools.ts
git commit -m "feat(powerplatform-customization): add namespaceAddress, sasKey params to update-service-endpoint

Add 3 new optional parameters: namespaceAddress, sasKey, saskeyname.
These map to Service Bus-specific Dataverse fields that were previously
unreachable through the MCP tool.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Task 4: Update CLI Commands (Customization Package)

**Files:**
- Modify: `packages/powerplatform-customization/src/cli/commands/integration-commands.ts:49-80` (update-endpoint command)

### Step 1: Add 3 new CLI options to update-endpoint

In `integration-commands.ts`, add after the `--path` option (line 59):

```typescript
.option('--namespace-address <uri>', 'Service Bus namespace URI (sb://). Runtime-authoritative for Queue/Topic/EventHub.')
.option('--sas-key <value>', 'Service Bus SAS key value')
.option('--sas-key-name <name>', 'Service Bus SAS key / policy name')
```

### Step 2: Pass new options to service method

Update the `service.updateServiceEndpoint()` call (lines 65-75) to include the new fields:

```typescript
await service.updateServiceEndpoint({
  serviceEndpointId: opts.serviceEndpointId,
  name: opts.name,
  url: opts.url,
  authType: opts.authType,
  authValue: opts.authValue,
  description: opts.description,
  messageFormat: opts.messageFormat,
  path: opts.path,
  namespaceAddress: opts.namespaceAddress,
  sasKey: opts.sasKey,
  saskeyname: opts.sasKeyName,
  solutionUniqueName: opts.solution || POWERPLATFORM_DEFAULT_SOLUTION || undefined,
});
```

Note: Commander converts `--sas-key-name` to `opts.sasKeyName` (camelCase).

### Step 3: Build and verify

Run: `npm run build --workspace=packages/powerplatform-customization`

Expected: Successful build.

### Step 4: Verify CLI help

Run: `node packages/powerplatform-customization/build/cli.js integration update-endpoint --help`

Expected: Output should show `--namespace-address`, `--sas-key`, `--sas-key-name` options.

### Step 5: Commit

```bash
git add packages/powerplatform-customization/src/cli/commands/integration-commands.ts
git commit -m "feat(powerplatform-customization): add namespaceAddress, sasKey CLI options

Add --namespace-address, --sas-key, --sas-key-name options to
the update-endpoint CLI command.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Task 5: Full Build + MCP Local Test

**Files:** None (verification only)

### Step 1: Full monorepo build

Run: `npm run build`

Expected: All packages build successfully.

### Step 2: Test get-service-endpoints via MCP local tester

Use the `mcp-local-tester` agent to test `get-service-endpoints` in the powerplatform package:

```
Test the get-service-endpoints tool in powerplatform package with args: {}
```

Expected: Response includes new fields (`namespaceAddress`, `sasKeyName`, `isSasKeySet`, `urlMismatch`, `sasKeyWarning`) in the endpoint objects.

### Step 3: Test update-service-endpoint via MCP local tester

Use the `mcp-local-tester` agent to test `update-service-endpoint` in the powerplatform-customization package. This will validate that the tool accepts the new parameters without error:

```
Test the update-service-endpoint tool in powerplatform-customization package, verify tool listing includes namespaceAddress, sasKey, saskeyname parameters
```

### Step 4: Verify CLI help for all affected packages

Run:
```bash
node packages/powerplatform-customization/build/cli.js integration update-endpoint --help
```

Expected: Shows `--namespace-address`, `--sas-key`, `--sas-key-name` options.

---

## Task 6: Update Documentation

**Files:**
- Modify: `docs/documentation/POWERPLATFORM.md`
- Modify: `docs/documentation/POWERPLATFORM_CUSTOMIZATION.md`
- Modify: `docs/technical/POWERPLATFORM_TECHNICAL.md`
- Modify: `docs/release-notes/v28.0.0-beta.15.md` (or create new beta release notes)

### Step 1: Update POWERPLATFORM.md

Add a note about Service Bus-specific fields in the Integration Audit section. Mention that `get-service-endpoints` now returns `namespaceAddress`, `sasKeyName`, `isSasKeySet`, and flags mismatches.

### Step 2: Update POWERPLATFORM_CUSTOMIZATION.md

Document the new `update-service-endpoint` parameters: `namespaceAddress`, `sasKey`, `saskeyname`.

### Step 3: Update POWERPLATFORM_TECHNICAL.md

Add the Service Bus field mapping table from the design doc to the technical documentation.

### Step 4: Update or create release notes

Add a section to the release notes documenting the Service Bus endpoint field support changes.

### Step 5: Commit

```bash
git add docs/
git commit -m "docs: document Service Bus namespace address and SAS key support

Update PowerPlatform documentation to reflect new namespaceAddress,
sasKey, and saskeyname fields in get-service-endpoints and
update-service-endpoint tools.

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>"
```

---

## Summary

| Task | Package | What Changes |
|------|---------|-------------|
| 1 | powerplatform-core | Add fields to ServiceEndpoint interface, query, mapping, validation |
| 2 | powerplatform-core | Add namespaceAddress/sasKey to update options; auto-set on create |
| 3 | powerplatform-customization | Add 3 Zod params to update-service-endpoint MCP tool |
| 4 | powerplatform-customization | Add 3 CLI options to update-endpoint command |
| 5 | (verification) | Full build + MCP local tests |
| 6 | docs | Update documentation and release notes |
