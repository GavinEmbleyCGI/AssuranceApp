# Azure DevOps Entra ID (Client Credentials) Authentication

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Entra ID (Azure AD) app registration authentication to both `azure-devops` and `azure-devops-admin` packages, so they can authenticate using `client_id` + `client_secret` + `tenant_id` instead of (or in addition to) a Personal Access Token.

**Architecture:** Both ADO packages currently use `AzureDevOpsClient` / `AdminClient` which construct a static `Basic` auth header from a PAT. We introduce a shared `AdoAuthProvider` class (in each package — no new core dependency) that supports two auth modes: `pat` (existing) and `entra-id` (new). The provider is responsible for producing the `Authorization` header value. For `entra-id` mode it acquires a Bearer token from Azure AD using `@azure/identity` `ClientSecretCredential` (same library already used by `azure-management`, `azure-storage`, `azure-b2c`). The Azure DevOps resource scope is `499b84ac-1321-427f-aa17-267ca6975798/.default`. Token caching with 5-minute buffer follows the established monorepo pattern.

**Tech Stack:** TypeScript, `@azure/identity` ^4.5.0, `ClientSecretCredential`, existing axios HTTP clients

---

## Scope & Design Decisions

### Auth mode detection

Auto-detect from environment variables:
- If `AZUREDEVOPS_TENANT_ID` + `AZUREDEVOPS_CLIENT_ID` + `AZUREDEVOPS_CLIENT_SECRET` are set → `entra-id` mode
- If `AZUREDEVOPS_PAT` is set → `pat` mode
- If both are set → prefer `entra-id` (log a warning about PAT being ignored)
- If neither → error

### Why not a shared core auth module?

The `core` package currently has zero auth code. Adding Azure-specific auth there would:
1. Add `@azure/identity` as a dependency to ALL packages (even those that don't use Azure AD)
2. Break the clean core = utilities-only pattern

Instead, each ADO package gets its own `ado-auth-provider.ts` (~60 lines). If we later want to DRY this up, we can extract to core or a shared package, but YAGNI for now.

### Azure DevOps app registration prerequisites

The user's Entra ID app registration needs:
1. API permissions: `Azure DevOps` → `user_impersonation` (delegated) **OR** the app must be added to the ADO organization's authorized apps
2. The app must be added to the ADO organization: Organization Settings → Microsoft Entra → Connect to app
3. The service principal must be added to the ADO organization as a user and given appropriate project permissions

This is documented in the user docs, not enforced in code.

---

## File Structure

### azure-devops package

| File | Action | Responsibility |
|------|--------|----------------|
| `packages/azure-devops/src/ado-auth-provider.ts` | **Create** | Auth provider: PAT or Entra ID token acquisition with caching |
| `packages/azure-devops/src/models/api-types.ts` | **Modify** | Add auth fields to `AzureDevOpsConfig` |
| `packages/azure-devops/src/azure-devops-client.ts` | **Modify** | Use auth provider instead of static Basic header |
| `packages/azure-devops/src/context-factory.ts` | **Modify** | Read new env vars, pass to config |
| `packages/azure-devops/src/index.ts` | **Modify** | Same changes as context-factory (keep in sync) |
| `packages/azure-devops/package.json` | **Modify** | Add `@azure/identity` dependency |

### azure-devops-admin package

| File | Action | Responsibility |
|------|--------|----------------|
| `packages/azure-devops-admin/src/ado-auth-provider.ts` | **Create** | Same auth provider (copy from azure-devops) |
| `packages/azure-devops-admin/src/types.ts` | **Modify** | Add auth fields to `AzureDevOpsAdminConfig` |
| `packages/azure-devops-admin/src/services/admin-client.ts` | **Modify** | Use auth provider instead of static Basic header |
| `packages/azure-devops-admin/src/context-factory.ts` | **Modify** | Read new env vars, pass to config |
| `packages/azure-devops-admin/src/index.ts` | **Modify** | Same changes as context-factory |
| `packages/azure-devops-admin/package.json` | **Modify** | Add `@azure/identity` dependency |

### Documentation

| File | Action |
|------|--------|
| `docs/documentation/AZURE_DEVOPS.md` | **Modify** - Add Entra ID config to MCP JSON block |
| `docs/documentation/AZURE_DEVOPS_ADMIN.md` | **Modify** - Add Entra ID config to MCP JSON block |
| `packages/azure-devops/CLAUDE.md` | **Modify** - Update auth section |
| `packages/azure-devops-admin/CLAUDE.md` | **Modify** - Update auth section |

---

## Chunk 1: azure-devops package — Auth Provider & Client

### Task 1: Add `@azure/identity` dependency

**Files:**
- Modify: `packages/azure-devops/package.json`

- [ ] **Step 1: Add dependency**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
npm install @azure/identity@^4.5.0 --workspace=packages/azure-devops
```

- [ ] **Step 2: Verify it installed**

```bash
node -e "require.resolve('@azure/identity', { paths: ['packages/azure-devops'] })" && echo "OK"
```

Expected: OK (no error)

---

### Task 2: Create `ado-auth-provider.ts` in azure-devops

**Files:**
- Create: `packages/azure-devops/src/ado-auth-provider.ts`

- [ ] **Step 1: Create the auth provider file**

```typescript
// packages/azure-devops/src/ado-auth-provider.ts

/**
 * Authentication provider for Azure DevOps.
 * Supports PAT (Basic) and Entra ID (Bearer) authentication.
 */
import { ClientSecretCredential } from '@azure/identity';

/** Azure DevOps resource ID for OAuth2 scope */
const ADO_RESOURCE_SCOPE = '499b84ac-1321-427f-aa17-267ca6975798/.default';

/** Refresh token 5 minutes before expiry */
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export type AuthMode = 'pat' | 'entra-id';

export interface PatAuthConfig {
  mode: 'pat';
  pat: string;
}

export interface EntraIdAuthConfig {
  mode: 'entra-id';
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export type AdoAuthConfig = PatAuthConfig | EntraIdAuthConfig;

export class AdoAuthProvider {
  private readonly config: AdoAuthConfig;
  private credential: ClientSecretCredential | null = null;
  private tokenCache: { token: string; expiresOn: number } | null = null;

  constructor(config: AdoAuthConfig) {
    this.config = config;
    if (config.mode === 'entra-id') {
      this.credential = new ClientSecretCredential(
        config.tenantId,
        config.clientId,
        config.clientSecret,
      );
    }
  }

  get mode(): AuthMode {
    return this.config.mode;
  }

  /**
   * Get the Authorization header value.
   * PAT mode: returns "Basic <base64>" (static, no async needed but kept async for uniform API).
   * Entra ID mode: returns "Bearer <token>" (acquires/caches token).
   */
  async getAuthHeader(): Promise<string> {
    if (this.config.mode === 'pat') {
      return `Basic ${Buffer.from(`:${this.config.pat}`).toString('base64')}`;
    }

    // Entra ID mode — return cached token if still valid
    const now = Date.now();
    if (this.tokenCache && this.tokenCache.expiresOn > now + TOKEN_REFRESH_BUFFER_MS) {
      return `Bearer ${this.tokenCache.token}`;
    }

    // Acquire new token
    const tokenResponse = await this.credential!.getToken(ADO_RESOURCE_SCOPE);
    if (!tokenResponse || !tokenResponse.token) {
      throw new Error('Failed to acquire Azure DevOps access token via Entra ID');
    }

    this.tokenCache = {
      token: tokenResponse.token,
      expiresOn: tokenResponse.expiresOnTimestamp,
    };

    console.error(
      `Azure DevOps Entra ID token acquired, expires at ${new Date(tokenResponse.expiresOnTimestamp).toISOString()}`,
    );

    return `Bearer ${this.tokenCache.token}`;
  }
}

/**
 * Detect auth mode from environment variables and build config.
 * Priority: Entra ID > PAT. If both set, Entra ID wins (PAT ignored with warning).
 */
export function resolveAuthConfig(): AdoAuthConfig {
  const hasEntraId =
    process.env.AZUREDEVOPS_TENANT_ID &&
    process.env.AZUREDEVOPS_CLIENT_ID &&
    process.env.AZUREDEVOPS_CLIENT_SECRET;
  const hasPat = !!process.env.AZUREDEVOPS_PAT;

  if (hasEntraId && hasPat) {
    console.error(
      'Both Entra ID credentials and PAT are configured. Using Entra ID; PAT will be ignored.',
    );
  }

  if (hasEntraId) {
    return {
      mode: 'entra-id',
      tenantId: process.env.AZUREDEVOPS_TENANT_ID!,
      clientId: process.env.AZUREDEVOPS_CLIENT_ID!,
      clientSecret: process.env.AZUREDEVOPS_CLIENT_SECRET!,
    };
  }

  if (hasPat) {
    return {
      mode: 'pat',
      pat: process.env.AZUREDEVOPS_PAT!,
    };
  }

  throw new Error(
    'Missing Azure DevOps authentication. Provide either:\n' +
    '  - AZUREDEVOPS_PAT (Personal Access Token), or\n' +
    '  - AZUREDEVOPS_TENANT_ID + AZUREDEVOPS_CLIENT_ID + AZUREDEVOPS_CLIENT_SECRET (Entra ID)',
  );
}
```

- [ ] **Step 2: Verify it compiles**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
npx tsc --noEmit --project packages/azure-devops/tsconfig.json 2>&1 | head -20
```

Expected: No errors (or only pre-existing unrelated ones)

---

### Task 3: Update `AzureDevOpsConfig` type

**Files:**
- Modify: `packages/azure-devops/src/models/api-types.ts:5-23`

- [ ] **Step 1: Add auth fields to config interface**

Replace the existing `AzureDevOpsConfig` interface with:

```typescript
export interface AzureDevOpsConfig {
  organization: string;
  projects: string[];  // List of allowed projects
  apiVersion?: string;

  // Authentication — one of these must be provided
  /** @deprecated Use authMode detection instead. Kept for backward compatibility. */
  pat?: string;
  authMode?: 'pat' | 'entra-id';

  // Feature flags
  enableWorkItemWrite?: boolean;
  enableWorkItemDelete?: boolean;
  enableWikiWrite?: boolean;
  enableWikiDelete?: boolean;
  /**
   * Comment format for work item comments.
   * - 'markdown' (default): Send comments as Markdown (for orgs with Markdown preview enabled)
   * - 'html': Convert Markdown to HTML before sending (for legacy orgs without Markdown preview)
   */
  commentFormat?: 'markdown' | 'html';

  // Pull Request Operations
  enablePullRequestWrite?: boolean;
}
```

Note: `pat` becomes optional (not required) since Entra ID mode doesn't use it. The `pat` field stays for backward compatibility — existing code that reads `config.pat` still works.

---

### Task 4: Update `AzureDevOpsClient` to use `AdoAuthProvider`

**Files:**
- Modify: `packages/azure-devops/src/azure-devops-client.ts`

The key change: the `_authHeader` field (currently a static string) becomes an `AdoAuthProvider` instance. All request methods become async for the auth header (they already return Promises, so callers don't change).

- [ ] **Step 1: Update the client constructor and request methods**

Replace the import block and class:

```typescript
/**
 * Azure DevOps HTTP Client
 *
 * Handles authentication, base URL construction, and API requests.
 * Supports PAT (Basic) and Entra ID (Bearer) authentication.
 */
import axios, { type AxiosResponse } from 'axios';
import type { AzureDevOpsConfig, AdoApiCollectionResponse } from './models/index.js';
import { AdoAuthProvider, type AdoAuthConfig } from './ado-auth-provider.js';

export class AzureDevOpsClient {
  private readonly _config: AzureDevOpsConfig;
  private readonly _baseUrl: string;
  private readonly _searchUrl: string;
  private readonly _extMgmtUrl: string;
  private readonly _authProvider: AdoAuthProvider;
  private readonly _apiVersion: string;

  constructor(config: AzureDevOpsConfig, authConfig: AdoAuthConfig) {
    this._config = {
      ...config,
      apiVersion: config.apiVersion || '7.1',
      enableWorkItemWrite: config.enableWorkItemWrite ?? false,
      enableWorkItemDelete: config.enableWorkItemDelete ?? false,
      enableWikiWrite: config.enableWikiWrite ?? false,
      enableWikiDelete: config.enableWikiDelete ?? false,
      enablePullRequestWrite: config.enablePullRequestWrite ?? false,
    };

    this._baseUrl = `https://dev.azure.com/${this._config.organization}`;
    this._searchUrl = `https://almsearch.dev.azure.com/${this._config.organization}`;
    this._extMgmtUrl = `https://extmgmt.dev.azure.com/${this._config.organization}`;
    this._apiVersion = this._config.apiVersion!;

    this._authProvider = new AdoAuthProvider(authConfig);
  }

  /** Read-only access to config */
  get config(): AzureDevOpsConfig { return this._config; }

  /** Read-only access to organization name */
  get organization(): string { return this._config.organization; }

  /** Read-only access to API version */
  get apiVersion(): string { return this._apiVersion; }

  /** Read-only access to base URL */
  get baseUrl(): string { return this._baseUrl; }

  /** Read-only access to extension management URL */
  get extMgmtUrl(): string { return this._extMgmtUrl; }

  /** Current authentication mode */
  get authMode(): string { return this._authProvider.mode; }

  /**
   * Validate that a project is in the allowed list
   */
  validateProject(project: string): void {
    if (this._config.projects.includes('*')) return;
    if (!this._config.projects.includes(project)) {
      throw new Error(`Project '${project}' is not in the allowed projects list. Allowed projects: ${this._config.projects.join(', ')}`);
    }
  }

  /**
   * Make an authenticated request to the Azure DevOps API
   */
  async request<T>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    data?: any,
    useSearchUrl: boolean = false,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    try {
      const baseUrl = useSearchUrl ? this._searchUrl : this._baseUrl;
      const url = `${baseUrl}/${endpoint}`;
      const authHeader = await this._authProvider.getAuthHeader();

      const response = await axios({
        method,
        url,
        headers: {
          'Authorization': authHeader,
          'Content-Type': method === 'PATCH' ? 'application/json-patch+json' : 'application/json',
          'Accept': 'application/json',
          ...customHeaders
        },
        data
      });

      return response.data as T;
    } catch (error: any) {
      const errorDetails = error.response?.data?.message || error.response?.data || error.message;
      console.error('Azure DevOps API request failed:', {
        endpoint,
        method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        error: errorDetails
      });

      if (error.response?.status === 401) {
        throw new Error('Azure DevOps authentication failed. Please check your credentials (PAT or Entra ID app registration).');
      }
      if (error.response?.status === 403) {
        throw new Error('Azure DevOps access denied. Please check your permissions and project access.');
      }
      if (error.response?.status === 404) {
        throw new Error(`Azure DevOps resource not found: ${endpoint}`);
      }

      throw new Error(`Azure DevOps API request failed: ${error.message} - ${JSON.stringify(errorDetails)}`);
    }
  }

  /**
   * Make a raw request returning the full AxiosResponse (for ETag/header access)
   */
  async requestRaw(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    data?: any,
    customHeaders?: Record<string, string>,
    responseType?: 'json' | 'arraybuffer'
  ): Promise<AxiosResponse> {
    try {
      const url = `${this._baseUrl}/${endpoint}`;
      const authHeader = await this._authProvider.getAuthHeader();

      return await axios({
        method,
        url,
        headers: {
          'Authorization': authHeader,
          'Content-Type': method === 'PATCH' ? 'application/json-patch+json' : 'application/json',
          'Accept': responseType === 'arraybuffer' ? 'application/octet-stream' : 'application/json',
          ...customHeaders
        },
        data,
        responseType: responseType || 'json'
      });
    } catch (error: any) {
      const errorDetails = error.response?.data?.message || error.response?.data || error.message;
      console.error('Azure DevOps API request failed:', {
        endpoint,
        method,
        status: error.response?.status,
        error: errorDetails
      });

      if (error.response?.status === 401) {
        throw new Error('Azure DevOps authentication failed. Please check your credentials (PAT or Entra ID app registration).');
      }
      if (error.response?.status === 403) {
        throw new Error('Azure DevOps access denied. Please check your permissions and project access.');
      }
      if (error.response?.status === 404) {
        throw new Error(`Azure DevOps resource not found: ${endpoint}`);
      }

      throw new Error(`Azure DevOps API request failed: ${error.message} - ${JSON.stringify(errorDetails)}`);
    }
  }

  /**
   * Make an authenticated request to the Azure DevOps Extension Management API.
   */
  async extRequest<T>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    data?: any,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    try {
      const url = `${this._extMgmtUrl}/${endpoint}`;
      const authHeader = await this._authProvider.getAuthHeader();

      const response = await axios({
        method,
        url,
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...customHeaders
        },
        data
      });

      return response.data as T;
    } catch (error: any) {
      const errorDetails = error.response?.data?.message || error.response?.data || error.message;
      console.error('Azure DevOps Extension Management API request failed:', {
        endpoint,
        method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        error: errorDetails
      });

      if (error.response?.status === 401) {
        throw new Error('Azure DevOps authentication failed. Please check your credentials (PAT or Entra ID app registration).');
      }
      if (error.response?.status === 403) {
        throw new Error('Azure DevOps access denied. Please check your permissions and project access.');
      }
      if (error.response?.status === 404) {
        throw new Error(`Azure DevOps extension resource not found: ${endpoint}`);
      }

      throw new Error(`Azure DevOps Extension Management API request failed: ${error.message} - ${JSON.stringify(errorDetails)}`);
    }
  }

  // Convenience methods
  async get<T>(endpoint: string, customHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'GET', undefined, false, customHeaders);
  }

  async post<T>(endpoint: string, data?: any, useSearchUrl: boolean = false, customHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'POST', data, useSearchUrl, customHeaders);
  }

  async patch<T>(endpoint: string, data?: any, customHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'PATCH', data, false, customHeaders);
  }

  async put<T>(endpoint: string, data?: any, customHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'PUT', data, false, customHeaders);
  }

  async del<T>(endpoint: string, customHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>(endpoint, 'DELETE', undefined, false, customHeaders);
  }
}
```

**Key changes:**
- Constructor now takes `(config, authConfig)` instead of just `(config)`
- `_authHeader: string` replaced by `_authProvider: AdoAuthProvider`
- All request methods call `await this._authProvider.getAuthHeader()` instead of using static `this._authHeader`
- Error messages updated to mention both auth methods

---

### Task 5: Update `context-factory.ts` (azure-devops)

**Files:**
- Modify: `packages/azure-devops/src/context-factory.ts:1-57`

- [ ] **Step 1: Update context factory to resolve auth config**

```typescript
/**
 * Shared ServiceContext factory for Azure DevOps.
 * Used by both MCP server (index.ts) and CLI (cli.ts).
 */

import { AzureDevOpsClient } from './azure-devops-client.js';
import type { AzureDevOpsConfig } from './models/index.js';
import type { ServiceContext } from './types.js';
import { resolveAuthConfig } from './ado-auth-provider.js';
import {
  WikiService,
  WorkItemService,
  PullRequestService,
  BuildService,
  VariableGroupService,
  SyncService,
  ConfigurationService,
  ChecklistService,
} from './services/index.js';

/**
 * Build a ServiceContext from environment variables (lazy client initialization).
 */
export function createServiceContext(): ServiceContext {
  let client: AzureDevOpsClient | null = null;

  function getClient(): AzureDevOpsClient {
    if (!client) {
      // Validate required non-auth config
      const missingConfig: string[] = [];
      if (!process.env.AZUREDEVOPS_ORGANIZATION) missingConfig.push("AZUREDEVOPS_ORGANIZATION");
      if (!process.env.AZUREDEVOPS_PROJECTS) missingConfig.push("AZUREDEVOPS_PROJECTS");

      if (missingConfig.length > 0) {
        throw new Error(
          `Missing required Azure DevOps configuration: ${missingConfig.join(", ")}. ` +
          `Set environment variables for organization and allowed projects.`
        );
      }

      // Resolve auth (throws if neither PAT nor Entra ID configured)
      const authConfig = resolveAuthConfig();

      const config: AzureDevOpsConfig = {
        organization: process.env.AZUREDEVOPS_ORGANIZATION!,
        projects: process.env.AZUREDEVOPS_PROJECTS!.split(",").map(p => p.trim()).filter(p => p),
        apiVersion: process.env.AZUREDEVOPS_API_VERSION || "7.1",
        authMode: authConfig.mode,
        enableWorkItemWrite: process.env.AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE === "true",
        enableWorkItemDelete: process.env.AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE === "true",
        enableWikiWrite: process.env.AZUREDEVOPS_ENABLE_WIKI_WRITE === "true",
        enableWikiDelete: process.env.AZUREDEVOPS_ENABLE_WIKI_DELETE === "true",
        enablePullRequestWrite: process.env.AZUREDEVOPS_ENABLE_PR_WRITE === "true",
        commentFormat: (process.env.AZUREDEVOPS_COMMENT_FORMAT as 'markdown' | 'html') || 'markdown',
      };

      client = new AzureDevOpsClient(config, authConfig);
      console.error(`Azure DevOps service initialized (auth: ${authConfig.mode})`);
    }
    return client;
  }

  // Lazy service singletons
  let wiki: WikiService | null = null;
  let workItem: WorkItemService | null = null;
  let pullRequest: PullRequestService | null = null;
  let build: BuildService | null = null;
  let variableGroup: VariableGroupService | null = null;
  let sync: SyncService | null = null;
  let configuration: ConfigurationService | null = null;
  let checklist: ChecklistService | null = null;

  return {
    get client() { return getClient(); },
    get wiki() { return wiki ??= new WikiService(getClient()); },
    get workItem() { return workItem ??= new WorkItemService(getClient()); },
    get pullRequest() { return pullRequest ??= new PullRequestService(getClient()); },
    get build() { return build ??= new BuildService(getClient()); },
    get variableGroup() { return variableGroup ??= new VariableGroupService(getClient()); },
    get sync() { return sync ??= new SyncService(workItem ??= new WorkItemService(getClient())); },
    get configuration() { return configuration ??= new ConfigurationService(); },
    get checklist() { return checklist ??= new ChecklistService(getClient(), workItem ??= new WorkItemService(getClient())); },
  };
}
```

**Key changes:**
- Removed `AZUREDEVOPS_PAT` from the required config check (auth validation now in `resolveAuthConfig()`)
- Added `import { resolveAuthConfig }`
- `AzureDevOpsClient` now receives `(config, authConfig)`
- Log message includes auth mode

---

### Task 6: Update `index.ts` (azure-devops) — keep in sync with context-factory

**Files:**
- Modify: `packages/azure-devops/src/index.ts`

The `index.ts` doesn't have its own `createServiceContext()` — it imports from `context-factory.ts`. So no changes needed to the factory logic. But verify the exports are correct.

- [ ] **Step 1: Add auth provider to exports**

Add to the exports section:

```typescript
export { AdoAuthProvider, resolveAuthConfig } from './ado-auth-provider.js';
export type { AdoAuthConfig, AuthMode } from './ado-auth-provider.js';
```

This allows the meta package or external consumers to access the auth types if needed.

---

### Task 7: Build and verify azure-devops compiles

- [ ] **Step 1: Build the package**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
npm run build --workspace=packages/azure-devops 2>&1 | tail -20
```

Expected: Build succeeds with no TypeScript errors.

- [ ] **Step 2: Verify CLI still works**

```bash
node packages/azure-devops/build/cli.js --help
```

Expected: Help output with no crashes.

- [ ] **Step 3: Commit**

```bash
git add packages/azure-devops/src/ado-auth-provider.ts \
       packages/azure-devops/src/azure-devops-client.ts \
       packages/azure-devops/src/models/api-types.ts \
       packages/azure-devops/src/context-factory.ts \
       packages/azure-devops/src/index.ts \
       packages/azure-devops/package.json \
       package-lock.json
git commit -m "feat(azure-devops): add Entra ID client credentials authentication

Support app registration auth via AZUREDEVOPS_TENANT_ID, CLIENT_ID, CLIENT_SECRET.
Auto-detects auth mode from env vars. PAT auth remains fully supported.
Uses @azure/identity ClientSecretCredential with token caching."
```

---

## Chunk 2: azure-devops-admin package — Same pattern

### Task 8: Add `@azure/identity` dependency to azure-devops-admin

**Files:**
- Modify: `packages/azure-devops-admin/package.json`

- [ ] **Step 1: Add dependency**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
npm install @azure/identity@^4.5.0 --workspace=packages/azure-devops-admin
```

---

### Task 9: Create `ado-auth-provider.ts` in azure-devops-admin

**Files:**
- Create: `packages/azure-devops-admin/src/ado-auth-provider.ts`

- [ ] **Step 1: Copy the auth provider**

Copy the exact same file from `packages/azure-devops/src/ado-auth-provider.ts`. The file is identical — same classes, same logic.

---

### Task 10: Update `AzureDevOpsAdminConfig` type

**Files:**
- Modify: `packages/azure-devops-admin/src/types.ts:15-51`

- [ ] **Step 1: Make `pat` optional and add `authMode`**

```typescript
export interface AzureDevOpsAdminConfig {
  organization: string;
  /** @deprecated Use authMode detection instead. Kept for backward compatibility. */
  pat?: string;
  authMode?: 'pat' | 'entra-id';
  projects: string[];
  apiVersion?: string;

  // Pipeline operations
  enablePipelineUpsert?: boolean;
  enablePipelineDelete?: boolean;

  // Service connection operations
  enableServiceConnUpsert?: boolean;
  enableServiceConnDelete?: boolean;

  // Variable group admin operations
  enableVariableGroupUpsert?: boolean;
  enableVariableGroupDelete?: boolean;

  // Agent pool operations
  enableAgentPoolUpsert?: boolean;
  enableAgentPoolDisable?: boolean;

  // Environment operations
  enableEnvironmentUpsert?: boolean;
  enableEnvironmentDelete?: boolean;

  // Classification node (iteration/area) operations
  enableClassificationNodeUpsert?: boolean;
  enableClassificationNodeDelete?: boolean;

  // Project operations
  enableProjectUpsert?: boolean;
  enableProjectDelete?: boolean;

  // Artifact feed allowlist
  feeds?: string[];
}
```

---

### Task 11: Update `AdminClient` to use `AdoAuthProvider`

**Files:**
- Modify: `packages/azure-devops-admin/src/services/admin-client.ts`

- [ ] **Step 1: Update the client**

```typescript
/**
 * Shared HTTP client for Azure DevOps Admin API.
 * Provides authenticated request methods, project/feed validation, and date formatting.
 */
import axios from 'axios';
import type { AzureDevOpsAdminConfig, AdoApiCollectionResponse } from '../types.js';
import { AdoAuthProvider, type AdoAuthConfig } from '../ado-auth-provider.js';

export class AdminClient {
  readonly config: AzureDevOpsAdminConfig;
  readonly baseUrl: string;
  readonly feedsUrl: string;
  readonly apiVersion: string;
  private readonly authProvider: AdoAuthProvider;

  constructor(config: AzureDevOpsAdminConfig, authConfig: AdoAuthConfig) {
    this.config = {
      ...config,
      apiVersion: config.apiVersion || '7.1',
      enablePipelineUpsert: config.enablePipelineUpsert ?? false,
      enablePipelineDelete: config.enablePipelineDelete ?? false,
      enableServiceConnUpsert: config.enableServiceConnUpsert ?? false,
      enableServiceConnDelete: config.enableServiceConnDelete ?? false,
      enableVariableGroupUpsert: config.enableVariableGroupUpsert ?? false,
      enableVariableGroupDelete: config.enableVariableGroupDelete ?? false,
      enableAgentPoolUpsert: config.enableAgentPoolUpsert ?? false,
      enableAgentPoolDisable: config.enableAgentPoolDisable ?? false,
      enableEnvironmentUpsert: config.enableEnvironmentUpsert ?? false,
      enableEnvironmentDelete: config.enableEnvironmentDelete ?? false,
      enableClassificationNodeUpsert: config.enableClassificationNodeUpsert ?? false,
      enableClassificationNodeDelete: config.enableClassificationNodeDelete ?? false,
      enableProjectUpsert: config.enableProjectUpsert ?? false,
      enableProjectDelete: config.enableProjectDelete ?? false,
    };

    this.baseUrl = `https://dev.azure.com/${this.config.organization}`;
    this.feedsUrl = `https://feeds.dev.azure.com/${this.config.organization}`;
    this.apiVersion = this.config.apiVersion!;
    this.authProvider = new AdoAuthProvider(authConfig);
  }

  /** Current authentication mode */
  get authMode(): string { return this.authProvider.mode; }

  validateProject(project: string): void {
    if (this.config.projects.includes('*')) return;
    if (!this.config.projects.includes(project)) {
      throw new Error(`Project '${project}' is not in the allowed projects list. Allowed projects: ${this.config.projects.join(', ')}`);
    }
  }

  validateFeed(feedName: string): void {
    if (this.config.feeds && this.config.feeds.length > 0
        && !this.config.feeds.includes(feedName)) {
      throw new Error(
        `Feed '${feedName}' is not in the allowed feeds list. ` +
        `Allowed feeds: ${this.config.feeds.join(', ')}`
      );
    }
  }

  formatDateForAdo(dateStr: string): string {
    if (dateStr.includes('T')) {
      return dateStr;
    }
    return `${dateStr}T00:00:00Z`;
  }

  async makeRequest<T>(
    endpoint: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
    data?: any,
    customHeaders?: Record<string, string>,
    contentType?: string,
    baseUrlOverride?: string
  ): Promise<T> {
    try {
      const url = `${baseUrlOverride || this.baseUrl}/${endpoint}`;
      const authHeader = await this.authProvider.getAuthHeader();
      const defaultContentType = method === 'PATCH' ? 'application/json-patch+json' : 'application/json';

      const response = await axios({
        method,
        url,
        headers: {
          'Authorization': authHeader,
          'Content-Type': contentType || defaultContentType,
          'Accept': 'application/json',
          ...customHeaders
        },
        data
      });

      return response.data as T;
    } catch (error: any) {
      const errorDetails = error.response?.data?.message || error.response?.data || error.message;
      console.error('Azure DevOps Admin API request failed:', {
        endpoint,
        method,
        status: error.response?.status,
        statusText: error.response?.statusText,
        error: errorDetails
      });

      if (error.response?.status === 401) {
        throw new Error('Azure DevOps authentication failed. Please check your credentials (PAT or Entra ID app registration).');
      }
      if (error.response?.status === 403) {
        const detail = typeof errorDetails === 'string' ? errorDetails : '';
        throw new Error(`Azure DevOps access denied: ${detail || 'Please check your permissions and project access.'}`);
      }
      if (error.response?.status === 404) {
        throw new Error(`Azure DevOps resource not found: ${endpoint}`);
      }

      throw new Error(`Azure DevOps Admin API request failed: ${error.message} - ${JSON.stringify(errorDetails)}`);
    }
  }
}
```

---

### Task 12: Update `context-factory.ts` (azure-devops-admin)

**Files:**
- Modify: `packages/azure-devops-admin/src/context-factory.ts`

- [ ] **Step 1: Update to use resolveAuthConfig**

Add the import and update `getClient()`:

```typescript
import { resolveAuthConfig } from './ado-auth-provider.js';
```

In `getClient()`, replace the PAT validation with:

```typescript
function getClient(): AdminClient {
  if (!client) {
    const missingConfig: string[] = [];
    if (!process.env.AZUREDEVOPS_ORGANIZATION) missingConfig.push('AZUREDEVOPS_ORGANIZATION');
    if (!process.env.AZUREDEVOPS_PROJECTS) missingConfig.push('AZUREDEVOPS_PROJECTS');

    if (missingConfig.length > 0) {
      throw new Error(
        `Missing required Azure DevOps configuration: ${missingConfig.join(', ')}`
      );
    }

    const authConfig = resolveAuthConfig();

    const config: AzureDevOpsAdminConfig = {
      organization: process.env.AZUREDEVOPS_ORGANIZATION!,
      projects: process.env.AZUREDEVOPS_PROJECTS!.split(',').map(p => p.trim()).filter(p => p),
      apiVersion: process.env.AZUREDEVOPS_API_VERSION || '7.1',
      authMode: authConfig.mode,
      // ... all existing feature flags unchanged ...
    };

    client = new AdminClient(config, authConfig);
    console.error(`Azure DevOps Admin service initialized (auth: ${authConfig.mode})`);
  }
  return client;
}
```

---

### Task 13: Update `index.ts` (azure-devops-admin)

**Files:**
- Modify: `packages/azure-devops-admin/src/index.ts:31-107`

Apply the same changes as context-factory: import `resolveAuthConfig`, remove PAT from required checks, pass `authConfig` to `AdminClient` constructor.

- [ ] **Step 1: Update the createServiceContext in index.ts**

The `createServiceContext()` in `index.ts` is a duplicate of `context-factory.ts`. Apply the exact same pattern:
- Import `resolveAuthConfig`
- Remove `AZUREDEVOPS_PAT` from `missingConfig` check
- Call `resolveAuthConfig()` to get auth config
- Pass `authConfig` as second arg to `new AdminClient(config, authConfig)`
- Update log message

- [ ] **Step 2: Add exports**

```typescript
export { AdoAuthProvider, resolveAuthConfig } from './ado-auth-provider.js';
export type { AdoAuthConfig, AuthMode } from './ado-auth-provider.js';
```

---

### Task 14: Build and verify azure-devops-admin compiles

- [ ] **Step 1: Build the package**

```bash
cd /Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools
npm run build --workspace=packages/azure-devops-admin 2>&1 | tail -20
```

Expected: Build succeeds.

- [ ] **Step 2: Verify CLI**

```bash
node packages/azure-devops-admin/build/cli.js --help
```

- [ ] **Step 3: Full monorepo build**

```bash
npm run build 2>&1 | tail -30
```

Expected: All packages build successfully (the meta package imports both ADO packages).

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops-admin/src/ado-auth-provider.ts \
       packages/azure-devops-admin/src/services/admin-client.ts \
       packages/azure-devops-admin/src/types.ts \
       packages/azure-devops-admin/src/context-factory.ts \
       packages/azure-devops-admin/src/index.ts \
       packages/azure-devops-admin/package.json \
       package-lock.json
git commit -m "feat(azure-devops-admin): add Entra ID client credentials authentication

Same pattern as azure-devops package. Supports app registration auth
via AZUREDEVOPS_TENANT_ID, CLIENT_ID, CLIENT_SECRET with token caching."
```

---

## Chunk 3: Documentation

### Task 15: Update user documentation

**Files:**
- Modify: `docs/documentation/AZURE_DEVOPS.md`
- Modify: `docs/documentation/AZURE_DEVOPS_ADMIN.md`

- [ ] **Step 1: Update AZURE_DEVOPS.md config block**

Replace the existing config JSON to include both auth options:

```json
{
  "mcpServers": {
    "azure-devops": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/azure-devops", "mcp-ado"],
      "env": {
        "AZUREDEVOPS_ORGANIZATION": "your-org",

        "// Authentication: PAT (simple) or Entra ID (app registration)": "",
        "// Option A: Personal Access Token": "",
        "AZUREDEVOPS_PAT": "your-personal-access-token",

        "// Option B: Entra ID App Registration (overrides PAT if both set)": "",
        "AZUREDEVOPS_TENANT_ID": "",
        "AZUREDEVOPS_CLIENT_ID": "",
        "AZUREDEVOPS_CLIENT_SECRET": "",

        "AZUREDEVOPS_PROJECTS": "Project1,Project2",
        "AZUREDEVOPS_API_VERSION": "7.1",

        "AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_WRITE": "false",
        "AZUREDEVOPS_ENABLE_WIKI_DELETE": "false",
        "AZUREDEVOPS_ENABLE_PR_WRITE": "false",

        "AZUREDEVOPS_COMMENT_FORMAT": "markdown",
        "AZUREDEVOPS_SYNC_FOLDER": "docs/user-stories",
        "AZUREDEVOPS_SYNC_AUTO_COMMIT": "false"
      }
    }
  }
}
```

Add a "Notable Behavior" bullet:

```markdown
- **Authentication modes:** Supports PAT (Personal Access Token) or Entra ID app registration (client credentials). Set `AZUREDEVOPS_TENANT_ID`, `AZUREDEVOPS_CLIENT_ID`, and `AZUREDEVOPS_CLIENT_SECRET` for Entra ID. If both PAT and Entra ID are configured, Entra ID takes priority. The app registration must be added to the ADO organization and granted appropriate project permissions.
```

- [ ] **Step 2: Update AZURE_DEVOPS_ADMIN.md config block**

Same pattern — add the three Entra ID env vars to the config JSON and a Notable Behavior bullet.

---

### Task 16: Update package CLAUDE.md files

**Files:**
- Modify: `packages/azure-devops/CLAUDE.md`
- Modify: `packages/azure-devops-admin/CLAUDE.md`

- [ ] **Step 1: Update azure-devops CLAUDE.md**

Change the Authentication line:
```markdown
- **Authentication:** Personal Access Token (PAT) or Entra ID App Registration (client credentials)
```

Add Entra ID env vars to the Environment Configuration section:
```bash
# Authentication (choose one)
# Option A: Personal Access Token
AZUREDEVOPS_PAT=your-personal-access-token-here

# Option B: Entra ID App Registration (overrides PAT if both set)
AZUREDEVOPS_TENANT_ID=your-tenant-id
AZUREDEVOPS_CLIENT_ID=your-client-id
AZUREDEVOPS_CLIENT_SECRET=your-client-secret
```

- [ ] **Step 2: Update azure-devops-admin CLAUDE.md**

Same changes.

- [ ] **Step 3: Commit documentation**

```bash
git add docs/documentation/AZURE_DEVOPS.md \
       docs/documentation/AZURE_DEVOPS_ADMIN.md \
       packages/azure-devops/CLAUDE.md \
       packages/azure-devops-admin/CLAUDE.md
git commit -m "docs: add Entra ID auth configuration to Azure DevOps packages"
```

---

## Chunk 4: MCP Local Testing

### Task 17: Test with PAT (backward compatibility)

- [ ] **Step 1: Build both packages**

```bash
npm run build --workspace=packages/azure-devops --workspace=packages/azure-devops-admin
```

- [ ] **Step 2: Test azure-devops with PAT**

```bash
MCP_TEST_PACKAGE="./packages/azure-devops/build/index.js" \
MCP_TEST_TOOL="get-configuration" \
MCP_TEST_ARGS='{}' \
node .claude/templates/mcp-test-runner.mjs
```

Expected: Returns configuration including auth mode "pat".

- [ ] **Step 3: Test azure-devops-admin with PAT**

```bash
MCP_TEST_PACKAGE="./packages/azure-devops-admin/build/index.js" \
MCP_TEST_TOOL="list-projects" \
MCP_TEST_ARGS='{}' \
node .claude/templates/mcp-test-runner.mjs
```

Expected: Returns project list (confirms PAT auth still works).

### Task 18: Test with Entra ID (if app registration available)

This requires the user to have an Entra ID app registration configured for their ADO organization. If not available, skip this task — the PAT backward compatibility test in Task 17 is sufficient for the PR.

- [ ] **Step 1: Set Entra ID env vars and test**

```bash
AZUREDEVOPS_TENANT_ID=<tenant> \
AZUREDEVOPS_CLIENT_ID=<client-id> \
AZUREDEVOPS_CLIENT_SECRET=<client-secret> \
AZUREDEVOPS_ORGANIZATION=<org> \
AZUREDEVOPS_PROJECTS=<project> \
MCP_TEST_PACKAGE="./packages/azure-devops/build/index.js" \
MCP_TEST_TOOL="get-configuration" \
MCP_TEST_ARGS='{}' \
node .claude/templates/mcp-test-runner.mjs
```

Expected: Configuration shows auth mode "entra-id" and tool succeeds.

---

## Release Notes Update

After all tasks complete, update the release notes file referenced in CLAUDE.md with:

```markdown
### Entra ID Authentication for Azure DevOps

Both `azure-devops` and `azure-devops-admin` packages now support Entra ID (Azure AD) app registration authentication via client credentials flow, in addition to Personal Access Tokens.

**New environment variables:**
- `AZUREDEVOPS_TENANT_ID` - Azure AD tenant ID
- `AZUREDEVOPS_CLIENT_ID` - App registration client ID
- `AZUREDEVOPS_CLIENT_SECRET` - App registration client secret

Auth mode is auto-detected: if Entra ID variables are set, they take priority over PAT. PAT authentication remains fully supported and is the default.
```
