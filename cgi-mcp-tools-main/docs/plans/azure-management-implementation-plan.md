# Azure Management MCP Server - Implementation Plan

## Executive Summary

Create a new `@mcp-consultant-tools/azure-management` package providing read-only access to Azure resources via the Azure Resource Manager (ARM) API. This enables discovery, inspection, and troubleshooting of Azure infrastructure without requiring direct portal access.

**Primary Goal:** Allow Claude to answer questions like:
- "What function apps do we have?"
- "Show me the configuration of the sync function app"
- "What alerts are configured for this resource group?"
- "List all resources in the dev environment"

---

## Target Resource Types

Based on commonly used resources (from Azure portal screenshot):

| Resource Type | ARM Provider | Priority | Notes |
|---------------|--------------|----------|-------|
| Function App | `Microsoft.Web/sites` (kind=functionapp) | P0 | Primary driver for this work |
| App Service | `Microsoft.Web/sites` (kind=app) | P0 | Web apps |
| App Service Plan | `Microsoft.Web/serverfarms` | P1 | Hosting plans |
| Application Insights | `Microsoft.Insights/components` | P1 | Already have separate MCP, but useful for discovery |
| Key Vault | `Microsoft.KeyVault/vaults` | P0 | Secrets management |
| Storage Account | `Microsoft.Storage/storageAccounts` | P1 | Blob/Queue/Table storage |
| SQL Server | `Microsoft.Sql/servers` | P1 | Database servers |
| SQL Database | `Microsoft.Sql/servers/databases` | P1 | Databases |
| Service Bus Namespace | `Microsoft.ServiceBus/namespaces` | P1 | Already have separate MCP |
| Front Door | `Microsoft.Cdn/profiles` (Standard_AzureFrontDoor) | P2 | CDN/routing |
| Data Factory | `Microsoft.DataFactory/factories` | P2 | Already have separate MCP |
| Event Grid System Topic | `Microsoft.EventGrid/systemTopics` | P2 | Event routing |
| Alert Rules | `Microsoft.Insights/metricAlerts` | P1 | Monitoring |
| Smart Detector Alert Rules | `Microsoft.AlertsManagement/smartDetectorAlertRules` | P2 | AI-based alerts |
| Action Groups | `Microsoft.Insights/actionGroups` | P1 | Notification routing |

---

## Architecture

### Package Structure

```
packages/
└── azure-management/
    ├── src/
    │   ├── index.ts                    # MCP server entry point
    │   ├── AzureManagementService.ts   # Main service facade
    │   ├── auth/
    │   │   └── AzureAuthProvider.ts    # Token acquisition
    │   ├── client/
    │   │   └── ArmClient.ts            # ARM API HTTP client
    │   ├── services/
    │   │   ├── ResourceService.ts      # Generic resource operations
    │   │   ├── FunctionAppService.ts   # Function App specific
    │   │   ├── AppServiceService.ts    # App Service specific
    │   │   ├── KeyVaultService.ts      # Key Vault specific
    │   │   ├── StorageService.ts       # Storage Account specific
    │   │   ├── SqlService.ts           # SQL Server/Database specific
    │   │   ├── MonitoringService.ts    # Alerts, Action Groups
    │   │   └── NetworkingService.ts    # Front Door, etc.
    │   ├── types/
    │   │   ├── arm-types.ts            # ARM API response types
    │   │   └── resource-types.ts       # Resource-specific types
    │   └── utils/
    │       ├── resource-id-parser.ts   # Parse ARM resource IDs
    │       └── arm-api-versions.ts     # API version constants
    ├── CLAUDE.md
    ├── package.json
    ├── tsconfig.json
    └── README.md
```

### Authentication

Uses the same pattern as other Azure packages:

```typescript
// Environment variables
AZURE_TENANT_ID=your-tenant-id
AZURE_CLIENT_ID=your-client-id
AZURE_CLIENT_SECRET=your-client-secret
AZURE_SUBSCRIPTION_ID=your-subscription-id
AZURE_RESOURCE_GROUP=optional-default-resource-group
```

**Required Azure AD App Registration Permissions:**
- `Reader` role on subscription or resource group (for discovery)
- Additional roles for specific operations (documented per-tool)

**Authentication Flow:**
1. Use `@azure/identity` ClientSecretCredential
2. Request token for `https://management.azure.com/.default`
3. Cache token until near expiration
4. Include in Authorization header for ARM API calls

### ARM API Base Pattern

```typescript
// Base URL pattern
const baseUrl = `https://management.azure.com/subscriptions/${subscriptionId}`;

// List resources in subscription
GET ${baseUrl}/resources?api-version=2021-04-01

// List resources in resource group
GET ${baseUrl}/resourceGroups/${resourceGroup}/resources?api-version=2021-04-01

// Get specific resource
GET ${baseUrl}/resourceGroups/${rg}/providers/${provider}/${resourceType}/${name}?api-version=${version}
```

---

## Tool Specifications

### Phase 1: Core Discovery & Function Apps (P0)

#### Tool 1: `list-resources`
**Purpose:** List all resources in subscription or resource group with filtering

```typescript
{
  // Parameters
  resourceGroup?: string,        // Filter by resource group
  resourceType?: string,         // Filter by type (e.g., "Microsoft.Web/sites")
  tagFilter?: string,            // Filter by tag (e.g., "environment=dev")
  nameContains?: string,         // Filter by name substring
  maxResults?: number            // Limit results (default: 100)
}

// Returns
{
  resources: [{
    id: string,                  // Full ARM resource ID
    name: string,
    type: string,                // e.g., "Microsoft.Web/sites"
    kind?: string,               // e.g., "functionapp" or "app"
    location: string,
    resourceGroup: string,
    tags: Record<string, string>,
    properties: {
      // Varies by resource type - summary only
    }
  }],
  summary: {
    total: number,
    byType: Record<string, number>,
    byResourceGroup: Record<string, number>,
    byLocation: Record<string, number>
  }
}
```

#### Tool 2: `get-resource`
**Purpose:** Get detailed information about any resource by ID or name

```typescript
{
  // Parameters (one of these required)
  resourceId?: string,           // Full ARM resource ID
  // OR
  resourceGroup: string,
  resourceType: string,          // e.g., "Microsoft.Web/sites"
  resourceName: string
}

// Returns: Full resource details including all properties
```

#### Tool 3: `list-resource-groups`
**Purpose:** List resource groups in subscription

```typescript
{
  // Parameters
  tagFilter?: string,            // Filter by tag
  nameContains?: string          // Filter by name
}

// Returns
{
  resourceGroups: [{
    name: string,
    location: string,
    tags: Record<string, string>,
    provisioningState: string,
    resourceCount?: number       // Optional: count resources in each
  }]
}
```

#### Tool 4: `list-function-apps`
**Purpose:** List all Function Apps with key details

```typescript
{
  // Parameters
  resourceGroup?: string,        // Filter by resource group
  includeConfiguration?: boolean,// Include app settings (default: false)
  includeSlots?: boolean         // Include deployment slots (default: false)
}

// Returns
{
  functionApps: [{
    id: string,
    name: string,
    resourceGroup: string,
    location: string,
    state: string,               // "Running", "Stopped"
    defaultHostName: string,     // e.g., "func-dev-aop-sc-sync-uks-01.azurewebsites.net"
    appServicePlanId: string,
    runtime: string,             // e.g., "dotnet", "node", "python"
    runtimeVersion: string,      // e.g., "6.0", "18"
    operatingSystem: string,     // "Windows" or "Linux"
    sku: string,                 // e.g., "Dynamic", "EP1"
    httpsOnly: boolean,
    functionsCount?: number,     // If available
    configuration?: {            // If includeConfiguration=true
      appSettings: Record<string, string>,
      connectionStrings: Record<string, string>
    },
    slots?: string[]             // If includeSlots=true
  }],
  summary: {
    total: number,
    byState: Record<string, number>,
    byRuntime: Record<string, number>,
    bySku: Record<string, number>
  }
}
```

#### Tool 5: `get-function-app`
**Purpose:** Get detailed Function App information

```typescript
{
  // Parameters
  name: string,
  resourceGroup?: string,        // Uses default if not specified
  includeConfiguration?: boolean,// Include app settings (default: true)
  includeFunctions?: boolean,    // List functions in the app (default: true)
  includeDeployments?: boolean   // Recent deployments (default: false)
}

// Returns
{
  functionApp: {
    // All fields from list-function-apps plus:
    identity?: {
      type: string,              // "SystemAssigned", "UserAssigned"
      principalId?: string,
      tenantId?: string
    },
    vnetIntegration?: {
      vnetName: string,
      subnetName: string
    },
    cors?: {
      allowedOrigins: string[]
    }
  },
  configuration?: {
    appSettings: [{
      name: string,
      value: string,             // May be redacted for secrets
      slotSetting: boolean
    }],
    connectionStrings: [{
      name: string,
      type: string,
      value: string              // Redacted
    }],
    generalSettings: {
      alwaysOn: boolean,
      http20Enabled: boolean,
      minTlsVersion: string,
      ftpsState: string
    }
  },
  functions?: [{
    name: string,
    trigger: {
      type: string,              // "httpTrigger", "timerTrigger", etc.
      direction: string,
      // Trigger-specific properties
    },
    bindings: [{
      type: string,
      direction: string,
      name: string
    }],
    isDisabled: boolean
  }],
  deployments?: [{
    id: string,
    status: string,
    startTime: string,
    endTime?: string,
    author: string,
    message: string
  }]
}
```

#### Tool 6: `list-functions`
**Purpose:** List functions within a Function App

```typescript
{
  // Parameters
  functionAppName: string,
  resourceGroup?: string
}

// Returns
{
  functions: [{
    name: string,
    functionAppName: string,
    trigger: {
      type: string,
      // Trigger-specific details
    },
    bindings: [...],
    isDisabled: boolean,
    scriptHref?: string,
    configHref?: string
  }],
  summary: {
    total: number,
    byTriggerType: Record<string, number>,
    disabled: number
  }
}
```

#### Tool 7: `get-function-keys`
**Purpose:** Get function and host keys (requires elevated permissions)

```typescript
{
  // Parameters
  functionAppName: string,
  resourceGroup?: string,
  functionName?: string          // Omit for host keys only
}

// Returns
{
  hostKeys: [{
    name: string,                // e.g., "default", "master"
    value: string                // The actual key
  }],
  functionKeys?: [{              // If functionName specified
    name: string,
    value: string
  }]
}
```

**⚠️ Security Note:** This tool returns sensitive keys. Requires `Website Contributor` role.

---

### Phase 2: App Services & Hosting (P1)

#### Tool 8: `list-app-services`
**Purpose:** List all App Services (web apps)

```typescript
{
  resourceGroup?: string,
  includeConfiguration?: boolean
}

// Returns: Similar structure to list-function-apps
```

#### Tool 9: `get-app-service`
**Purpose:** Get detailed App Service information

```typescript
{
  name: string,
  resourceGroup?: string,
  includeConfiguration?: boolean,
  includeDeployments?: boolean
}

// Returns: Similar structure to get-function-app
```

#### Tool 10: `list-app-service-plans`
**Purpose:** List hosting plans

```typescript
{
  resourceGroup?: string
}

// Returns
{
  plans: [{
    id: string,
    name: string,
    resourceGroup: string,
    location: string,
    sku: {
      name: string,              // e.g., "S1", "P1v2"
      tier: string,              // e.g., "Standard", "Premium"
      capacity: number           // Instance count
    },
    kind: string,                // e.g., "app", "functionapp"
    workerCount: number,
    numberOfSites: number,       // Apps hosted on this plan
    reserved: boolean            // Linux = true
  }]
}
```

---

### Phase 3: Key Vault (P0)

#### Tool 11: `list-key-vaults`
**Purpose:** List Key Vaults in subscription

```typescript
{
  resourceGroup?: string
}

// Returns
{
  vaults: [{
    id: string,
    name: string,
    resourceGroup: string,
    location: string,
    vaultUri: string,            // e.g., "https://kvdaopscuks01.vault.azure.net/"
    sku: string,                 // "standard" or "premium"
    enableSoftDelete: boolean,
    enablePurgeProtection: boolean,
    enableRbacAuthorization: boolean,
    networkAcls?: {
      defaultAction: string,
      ipRules: string[],
      virtualNetworkRules: string[]
    }
  }]
}
```

#### Tool 12: `get-key-vault`
**Purpose:** Get Key Vault details

```typescript
{
  name: string,
  resourceGroup?: string,
  includeAccessPolicies?: boolean
}

// Returns: Full vault details with optional access policies
```

#### Tool 13: `list-key-vault-secrets`
**Purpose:** List secret names (NOT values) in a Key Vault

**Note:** Requires separate Key Vault data plane call, not ARM API.

```typescript
{
  vaultName: string
}

// Returns
{
  secrets: [{
    name: string,
    enabled: boolean,
    created: string,
    updated: string,
    contentType?: string,
    tags: Record<string, string>
    // NO value returned - just metadata
  }]
}
```

---

### Phase 4: Storage (P1)

#### Tool 14: `list-storage-accounts`
**Purpose:** List storage accounts

```typescript
{
  resourceGroup?: string
}

// Returns
{
  accounts: [{
    id: string,
    name: string,
    resourceGroup: string,
    location: string,
    kind: string,                // "StorageV2", "BlobStorage", etc.
    sku: string,                 // "Standard_LRS", "Premium_ZRS", etc.
    accessTier: string,          // "Hot", "Cool"
    httpsOnly: boolean,
    primaryEndpoints: {
      blob: string,
      queue: string,
      table: string,
      file: string
    },
    networkRules?: {
      defaultAction: string,
      ipRules: string[]
    }
  }]
}
```

#### Tool 15: `get-storage-account`
**Purpose:** Get detailed storage account info

```typescript
{
  name: string,
  resourceGroup?: string,
  includeKeys?: boolean          // Requires elevated permissions
}
```

---

### Phase 5: SQL (P1)

#### Tool 16: `list-sql-servers`
**Purpose:** List SQL servers

```typescript
{
  resourceGroup?: string
}

// Returns
{
  servers: [{
    id: string,
    name: string,
    resourceGroup: string,
    location: string,
    fullyQualifiedDomainName: string,
    administratorLogin: string,
    version: string,             // e.g., "12.0"
    state: string,
    publicNetworkAccess: string,
    databases: [{                // Summary only
      name: string,
      status: string
    }]
  }]
}
```

#### Tool 17: `list-sql-databases`
**Purpose:** List databases on a SQL server

```typescript
{
  serverName: string,
  resourceGroup?: string
}

// Returns
{
  databases: [{
    id: string,
    name: string,
    serverName: string,
    status: string,
    sku: {
      name: string,              // e.g., "S0", "GP_Gen5_2"
      tier: string,
      capacity: number
    },
    maxSizeBytes: number,
    collation: string,
    creationDate: string,
    earliestRestoreDate?: string
  }]
}
```

---

### Phase 6: Monitoring & Alerts (P1)

#### Tool 18: `list-alert-rules`
**Purpose:** List metric alert rules

```typescript
{
  resourceGroup?: string,
  targetResourceId?: string      // Filter alerts for specific resource
}

// Returns
{
  alerts: [{
    id: string,
    name: string,
    resourceGroup: string,
    description: string,
    severity: number,            // 0-4
    enabled: boolean,
    scopes: string[],            // Target resource IDs
    criteria: {
      allOf: [{
        metricName: string,
        metricNamespace: string,
        operator: string,        // "GreaterThan", "LessThan", etc.
        threshold: number,
        timeAggregation: string
      }]
    },
    actions: [{
      actionGroupId: string
    }],
    windowSize: string,          // e.g., "PT5M"
    evaluationFrequency: string
  }]
}
```

#### Tool 19: `list-action-groups`
**Purpose:** List notification action groups

```typescript
{
  resourceGroup?: string
}

// Returns
{
  actionGroups: [{
    id: string,
    name: string,
    resourceGroup: string,
    enabled: boolean,
    emailReceivers: [{
      name: string,
      emailAddress: string,
      useCommonAlertSchema: boolean
    }],
    smsReceivers: [...],
    webhookReceivers: [...],
    azureAppPushReceivers: [...],
    automationRunbookReceivers: [...],
    azureFunctionReceivers: [...]
  }]
}
```

#### Tool 20: `list-smart-detector-alerts`
**Purpose:** List AI-based anomaly detection alerts

```typescript
{
  resourceGroup?: string
}

// Returns smart detector alert rules
```

---

### Phase 7: Networking (P2)

#### Tool 21: `list-front-doors`
**Purpose:** List Azure Front Door profiles

```typescript
{
  resourceGroup?: string
}

// Returns
{
  frontDoors: [{
    id: string,
    name: string,
    resourceGroup: string,
    sku: string,
    state: string,
    endpoints: [{
      name: string,
      hostName: string,
      enabledState: string
    }],
    originGroups: [{
      name: string,
      origins: string[]
    }],
    routes: [{
      name: string,
      patterns: string[]
    }]
  }]
}
```

#### Tool 22: `get-front-door`
**Purpose:** Get detailed Front Door configuration

---

### Phase 8: Event Grid (P2)

#### Tool 23: `list-event-grid-topics`
**Purpose:** List Event Grid system and custom topics

```typescript
{
  resourceGroup?: string,
  includeSystemTopics?: boolean
}
```

---

### Phase 9: Data Factory (P2)

#### Tool 24: `list-data-factories`
**Purpose:** List Data Factory instances (summary - detailed analysis in separate MCP)

---

### Utility Tools

#### Tool 25: `query-resource-graph`
**Purpose:** Run Azure Resource Graph queries for advanced searching

```typescript
{
  query: string,                 // KQL-like query
  subscriptions?: string[]       // Optional: query across subscriptions
}

// Example queries:
// "Resources | where type == 'microsoft.web/sites' | where kind contains 'functionapp'"
// "Resources | where tags.environment == 'dev'"
```

#### Tool 26: `get-resource-tags`
**Purpose:** Get tags for a resource

#### Tool 27: `list-locations`
**Purpose:** List available Azure locations

---

## API Version Management

Each resource type requires a specific API version. Centralize in `arm-api-versions.ts`:

```typescript
export const ARM_API_VERSIONS = {
  // Core
  'Microsoft.Resources/resourceGroups': '2021-04-01',
  'Microsoft.Resources/subscriptions': '2021-04-01',

  // Compute & Web
  'Microsoft.Web/sites': '2022-09-01',
  'Microsoft.Web/serverfarms': '2022-09-01',
  'Microsoft.Web/sites/functions': '2022-09-01',

  // Storage
  'Microsoft.Storage/storageAccounts': '2023-01-01',

  // SQL
  'Microsoft.Sql/servers': '2021-11-01',
  'Microsoft.Sql/servers/databases': '2021-11-01',

  // Key Vault
  'Microsoft.KeyVault/vaults': '2023-02-01',

  // Monitoring
  'Microsoft.Insights/components': '2020-02-02',
  'Microsoft.Insights/metricAlerts': '2018-03-01',
  'Microsoft.Insights/actionGroups': '2023-01-01',
  'Microsoft.AlertsManagement/smartDetectorAlertRules': '2021-04-01',

  // Networking
  'Microsoft.Cdn/profiles': '2023-05-01',

  // Event Grid
  'Microsoft.EventGrid/systemTopics': '2022-06-15',

  // Service Bus
  'Microsoft.ServiceBus/namespaces': '2022-10-01-preview',

  // Data Factory
  'Microsoft.DataFactory/factories': '2018-06-01'
};
```

---

## Implementation Phases

### Phase 1: Foundation & Function Apps (Week 1)
**Goal:** Core infrastructure + primary use case (Function App discovery)

**Tasks:**
1. Create package scaffold (`package.json`, `tsconfig.json`, etc.)
2. Implement `AzureAuthProvider` using `@azure/identity`
3. Implement `ArmClient` with retry logic and error handling
4. Implement `ResourceService` with generic ARM operations
5. Implement `FunctionAppService`
6. Register tools: `list-resources`, `get-resource`, `list-resource-groups`, `list-function-apps`, `get-function-app`, `list-functions`, `get-function-keys`
7. Create CLAUDE.md documentation
8. Test against dev subscription

**Deliverables:**
- Working package with 7 tools
- Can list and inspect Function Apps

### Phase 2: App Services & Key Vault (Week 1-2)
**Goal:** Complete web hosting + secrets management coverage

**Tasks:**
1. Implement `AppServiceService`
2. Implement `KeyVaultService` (ARM + data plane for secrets list)
3. Register tools: `list-app-services`, `get-app-service`, `list-app-service-plans`, `list-key-vaults`, `get-key-vault`, `list-key-vault-secrets`
4. Test against dev subscription

**Deliverables:**
- 6 additional tools (13 total)
- Can inspect App Services and Key Vaults

### Phase 3: Storage & SQL (Week 2)
**Goal:** Data storage coverage

**Tasks:**
1. Implement `StorageService`
2. Implement `SqlService`
3. Register tools: `list-storage-accounts`, `get-storage-account`, `list-sql-servers`, `list-sql-databases`
4. Test against dev subscription

**Deliverables:**
- 4 additional tools (17 total)

### Phase 4: Monitoring & Alerts (Week 2-3)
**Goal:** Observability coverage

**Tasks:**
1. Implement `MonitoringService`
2. Register tools: `list-alert-rules`, `list-action-groups`, `list-smart-detector-alerts`
3. Add prompt for alert troubleshooting
4. Test against dev subscription

**Deliverables:**
- 3 additional tools (20 total)
- Alert troubleshooting prompt

### Phase 5: Networking & Event Grid (Week 3)
**Goal:** Infrastructure routing coverage

**Tasks:**
1. Implement `NetworkingService` (Front Door)
2. Add Event Grid support to `ResourceService`
3. Register tools: `list-front-doors`, `get-front-door`, `list-event-grid-topics`
4. Test against dev subscription

**Deliverables:**
- 3 additional tools (23 total)

### Phase 6: Advanced Features (Week 3-4)
**Goal:** Power user capabilities

**Tasks:**
1. Implement `query-resource-graph` using Azure Resource Graph API
2. Add utility tools: `get-resource-tags`, `list-locations`
3. Create prompts for common scenarios
4. Comprehensive testing
5. Beta release

**Deliverables:**
- 3 additional tools (26 total)
- Multiple prompts
- Beta release to npm

---

## Environment Configuration

### Full Configuration Example

```bash
# Required - Azure AD Authentication
AZURE_TENANT_ID=your-tenant-id
AZURE_CLIENT_ID=your-client-id
AZURE_CLIENT_SECRET=your-client-secret
AZURE_SUBSCRIPTION_ID=your-subscription-id

# Optional - Default resource group (if not specified per-tool)
AZURE_RESOURCE_GROUP=your-default-rg

# Optional - Filtering
AZURE_ALLOWED_RESOURCE_GROUPS=rg1,rg2,rg3    # Restrict to specific RGs
AZURE_EXCLUDED_RESOURCE_TYPES=Microsoft.Compute/disks  # Hide certain types

# Optional - Features
AZURE_INCLUDE_TAGS=true                       # Include tags in listings
AZURE_REDACT_SECRETS=true                     # Redact sensitive values (default: true)
AZURE_MAX_RESULTS=100                         # Default max results
```

### MCP Server Configuration

```json
{
  "mcpServers": {
    "azure-management": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-management", "mcp-azure-mgmt"],
      "env": {
        "AZURE_TENANT_ID": "your-tenant-id",
        "AZURE_CLIENT_ID": "your-client-id",
        "AZURE_CLIENT_SECRET": "your-client-secret",
        "AZURE_SUBSCRIPTION_ID": "your-subscription-id",
        "AZURE_RESOURCE_GROUP": "your-default-rg"
      }
    }
  }
}
```

---

## Azure AD App Registration Requirements

### Minimum Permissions (Read-Only Discovery)

| Role | Scope | Purpose |
|------|-------|---------|
| `Reader` | Subscription or Resource Group | List and read all resources |

### Extended Permissions (Per Feature)

| Feature | Role | Scope | Purpose |
|---------|------|-------|---------|
| Function Keys | `Website Contributor` | Function App | Read function/host keys |
| Key Vault Secrets | `Key Vault Secrets User` | Key Vault | List secret names |
| Storage Keys | `Storage Account Key Operator` | Storage Account | Read storage keys |
| Resource Graph | `Reader` | Subscription | Query resource graph |

### App Registration Setup

1. Go to **Azure Portal** → **Azure Active Directory** → **App registrations**
2. Click **New registration**
3. Name: `MCP Azure Management` (or similar)
4. Supported account types: **Single tenant**
5. No redirect URI needed
6. Create a **Client secret** under **Certificates & secrets**
7. Assign roles:
   - Go to **Subscription** → **Access control (IAM)**
   - Click **Add role assignment**
   - Select **Reader** role
   - Assign to your app registration

---

## Error Handling

### Standard Error Response

```typescript
{
  error: {
    code: string,        // e.g., "ResourceNotFound", "AuthorizationFailed"
    message: string,     // Human-readable message
    target?: string,     // Resource that caused the error
    details?: [{         // Additional error details
      code: string,
      message: string
    }]
  }
}
```

### Common Errors

| Error Code | Meaning | User Action |
|------------|---------|-------------|
| `AuthorizationFailed` | Missing RBAC role | Assign Reader role to app |
| `ResourceNotFound` | Resource doesn't exist | Check resource name/RG |
| `SubscriptionNotFound` | Invalid subscription ID | Check AZURE_SUBSCRIPTION_ID |
| `InvalidAuthenticationToken` | Token expired/invalid | Check credentials |
| `ResourceGroupNotFound` | RG doesn't exist | Check resource group name |

---

## Security Considerations

### Read-Only by Design

This MCP server is **read-only**. No tools allow:
- Creating resources
- Modifying resources
- Deleting resources
- Changing configurations

### Secret Redaction

By default, sensitive values are redacted:
- Connection strings → `***REDACTED***`
- Storage keys → `***REDACTED***`
- App settings with "secret", "password", "key" in name → `***REDACTED***`

Override with `AZURE_REDACT_SECRETS=false` (not recommended).

### Audit Logging

All API calls are logged to stderr with:
- Timestamp
- Resource type
- Resource name
- Operation (list/get)
- Duration

---

## Testing Strategy

### Local Testing

```bash
# Build
npm run build --workspace=packages/azure-management

# Test with MCP inspector
npx @anthropic/mcp-inspector ./packages/azure-management/build/index.js

# Test specific tool
MCP_TEST_PACKAGE="./packages/azure-management/build/index.js" \
MCP_TEST_TOOL="list-function-apps" \
MCP_TEST_ARGS='{"resourceGroup": "your-rg"}' \
node .claude/templates/mcp-test-runner.mjs
```

### Integration Testing

1. Create test resource group with known resources
2. Run each tool against test RG
3. Validate response structure
4. Verify error handling for missing resources
5. Test permission errors (use low-privilege app)

---

## Prompts

### Prompt 1: `azure-resource-discovery`
**Purpose:** Guide through discovering resources in a subscription

### Prompt 2: `function-app-troubleshooting`
**Purpose:** Diagnose Function App issues

### Prompt 3: `alert-investigation`
**Purpose:** Investigate triggered alerts and their targets

### Prompt 4: `infrastructure-overview`
**Purpose:** Generate infrastructure summary report

---

## Relationship to Other Packages

| Package | Relationship |
|---------|--------------|
| `application-insights` | Complements - use for detailed telemetry after discovery |
| `log-analytics` | Complements - use for detailed logs after discovery |
| `azure-sql` | Complements - use for query execution after discovery |
| `service-bus` | Complements - use for message inspection after discovery |
| `azure-data-factory` | Complements - use for pipeline details after discovery |

**Typical workflow:**
1. Use `azure-management` to discover resources
2. Use specialized MCP for deep inspection

---

## Success Criteria

### Phase 1 (MVP)
- [ ] Can list all resources in subscription
- [ ] Can filter by resource group and type
- [ ] Can get Function App details including functions
- [ ] Can retrieve function keys
- [ ] Documentation complete
- [ ] Beta release published

### Full Release
- [ ] All 26+ tools implemented
- [ ] All prompts implemented
- [ ] Tested against production subscriptions
- [ ] Error handling comprehensive
- [ ] Performance acceptable (<5s for listings)
- [ ] Published to npm with `latest` tag

---

## Open Questions

1. **Multi-subscription support?** - Should we support querying across multiple subscriptions?
2. **Resource Graph by default?** - Should `list-resources` use Resource Graph API for better performance?
3. **Caching?** - Should we cache resource listings? How long?
4. **Rate limiting?** - ARM API has rate limits. How should we handle?

---

## Appendix: ARM API Reference

### Useful Endpoints

```
# List resources
GET /subscriptions/{sub}/resources

# List by resource group
GET /subscriptions/{sub}/resourceGroups/{rg}/resources

# Get resource
GET /subscriptions/{sub}/resourceGroups/{rg}/providers/{provider}/{type}/{name}

# Function App specific
GET /subscriptions/{sub}/resourceGroups/{rg}/providers/Microsoft.Web/sites/{name}/functions
GET /subscriptions/{sub}/resourceGroups/{rg}/providers/Microsoft.Web/sites/{name}/host/default/listkeys

# Resource Graph
POST /providers/Microsoft.ResourceGraph/resources
Body: { "query": "Resources | where type == 'microsoft.web/sites'" }
```

### Key Vault Data Plane

Secret listing requires Key Vault data plane (not ARM):

```
GET https://{vault-name}.vault.azure.net/secrets?api-version=7.4
Authorization: Bearer {key-vault-token}
```

Token scope: `https://vault.azure.net/.default`
