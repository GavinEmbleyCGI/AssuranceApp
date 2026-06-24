# PowerPlatform Data Package

This package shares guidance with the main PowerPlatform package.

**Read:** `packages/powerplatform/CLAUDE.md` for complete guidance.

## Package-Specific Notes

- **Purpose:** Data CRUD operations on Dataverse records
- **Tools:** 11 tools, 0 prompts
- **Production-Safe:** NO - Operational use only
- **Granular flags required:** Enable specific operations via environment variables

## Environment Flags

```bash
POWERPLATFORM_ENABLE_CREATE=false   # Enable record creation
POWERPLATFORM_ENABLE_UPDATE=false   # Enable record updates
POWERPLATFORM_ENABLE_DELETE=false   # Enable record deletion (most dangerous)
```

## Key Tools

- `query-records` - OData filter queries (read-only, always enabled)
- `get-record` - Get specific record by ID (read-only, always enabled)
- `get-entity-metadata` - Entity metadata for CRUD operations
- `get-lookup-target` - Lookup field target info
- `get-flow-runs` - Power Automate flow run history (read-only, always enabled)
- `create-record` - Create new records (requires ENABLE_CREATE=true)
- `update-record` - Update existing records (requires ENABLE_UPDATE=true)
- `delete-record` - Delete records (requires ENABLE_DELETE=true, confirm: true)
- `execute-action` - Execute Custom APIs/Actions
- `associate-records` - Associate two records via N:N/1:N navigation property (requires ENABLE_CREATE=true)
- `disassociate-records` - Remove association between two records (requires ENABLE_DELETE=true)

## Data Format

```typescript
// Lookups: Use @odata.bind syntax
{ 'parentaccountid@odata.bind': '/accounts(guid)' }

// Option sets: Integer values
{ statecode: 0 }

// Money: Decimal values
{ revenue: 1000000.00 }
```

## CLI Usage

Binary: `mcp-pp-data-cli`

```bash
# Query records
mcp-pp-data-cli data query accounts --filter "name eq 'Acme'"

# Get record by ID
mcp-pp-data-cli data get accounts 00000000-0000-0000-0000-000000000001
```
