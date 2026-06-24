# Documentation Review Plan

**Purpose:** Fix critical documentation issues across all MCP integration guides to ensure accuracy and usability for end-users.

**Critical Issue:** Incomplete or incorrect configuration examples (e.g., missing CLIENT_SECRET) are absolute showstoppers. Every configuration example must be complete and accurate.

**Target Audience:** End-users (not AI agents). Code examples belong in technical documentation (`docs/technical/`), not user-facing guides.

---

## Global Guidelines

Before working on any integration section below:

1. **Configuration Examples:** Merge all Claude Desktop and VS Code examples - they are identical. Keep only VS Code format.
2. **Complete First Example:** The very first configuration example MUST show ALL available environment variables with comments for optional ones.
3. **Special Tools:** List any reporting/automation tools separately (e.g., `validate-dataverse-best-practices`, `document-automation`).
4. **No Code Examples:** User documentation should NOT contain code examples - move to `docs/technical/{INTEGRATION}_TECHNICAL.md`.
5. **Length Check:** After completing tasks 1-4, if document exceeds 400 lines, flag for review to reduce further.

---

## 1. PowerPlatform (Read-Only)

**File:** `docs/documentation/POWERPLATFORM.md`

### Tasks:
- [ ] **Task 1.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 1.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "powerplatform": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/powerplatform"],
    "env": {
      "POWERPLATFORM_URL": "https://yourenvironment.crm.dynamics.com",
      "POWERPLATFORM_CLIENT_ID": "your-client-id",
      "POWERPLATFORM_CLIENT_SECRET": "your-client-secret",  // Required for service principal auth
      "POWERPLATFORM_TENANT_ID": "your-tenant-id"
    }
  }
  ```
- [ ] **Task 1.3:** Add dedicated section for special tools:
  - `validate-dataverse-best-practices` - Comprehensive validation tool
  - List parameters, use cases, output format
- [ ] **Task 1.4:** Move any code examples to `docs/technical/POWERPLATFORM_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [POWERPLATFORM_TECHNICAL.md](../technical/POWERPLATFORM_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 1.5:** Count lines after tasks 1.1-1.4. If > 400 lines, flag for review with user.

---

## 2. PowerPlatform Customization

**File:** `docs/documentation/POWERPLATFORM_CUSTOMIZATION.md`

### Tasks:
- [ ] **Task 2.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 2.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "powerplatform-customization": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/powerplatform-customization"],
    "env": {
      "POWERPLATFORM_URL": "https://yourenvironment.crm.dynamics.com",
      "POWERPLATFORM_CLIENT_ID": "your-client-id",
      "POWERPLATFORM_CLIENT_SECRET": "your-client-secret",
      "POWERPLATFORM_TENANT_ID": "your-tenant-id",
      "PUBLISHER_PREFIX": "assurance_",
      // Optional: For solution-scoped operations
      "POWERPLATFORM_DEFAULT_SOLUTION": "YourSolutionName"
    }
  }
  ```
- [ ] **Task 2.3:** Add dedicated section for special tools:
  - `document-automation` - Workflow/flow documentation generator
  - `validate-dataverse-best-practices` - If available in this package
  - List parameters, use cases, output format
- [ ] **Task 2.4:** Move any code examples to `docs/technical/POWERPLATFORM_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [POWERPLATFORM_TECHNICAL.md](../technical/POWERPLATFORM_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 2.5:** Count lines after tasks 2.1-2.4. If > 400 lines, flag for review with user.

---

## 3. PowerPlatform Data CRUD

**File:** `docs/documentation/POWERPLATFORM_DATA.md`

### Tasks:
- [ ] **Task 3.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 3.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "powerplatform-data": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/powerplatform-data"],
    "env": {
      "POWERPLATFORM_URL": "https://yourenvironment.crm.dynamics.com",
      "POWERPLATFORM_CLIENT_ID": "your-client-id",
      "POWERPLATFORM_CLIENT_SECRET": "your-client-secret",
      "POWERPLATFORM_TENANT_ID": "your-tenant-id"
    }
  }
  ```
- [ ] **Task 3.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 3.4:** Move any code examples to `docs/technical/POWERPLATFORM_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [POWERPLATFORM_TECHNICAL.md](../technical/POWERPLATFORM_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 3.5:** Count lines after tasks 3.1-3.4. If > 400 lines, flag for review with user.

---

## 4. Azure DevOps

**File:** `docs/documentation/AZURE_DEVOPS.md`

### Tasks:
- [ ] **Task 4.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 4.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "azure-devops": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/azure-devops"],
    "env": {
      "AZUREDEVOPS_ORGANIZATION": "your-organization",
      "AZUREDEVOPS_PAT": "your-personal-access-token",
      // Optional: Restrict to specific projects (comma-separated)
      "AZUREDEVOPS_PROJECTS": "Project1,Project2",
      // Optional: API version (default: 7.1)
      "AZUREDEVOPS_API_VERSION": "7.1",
      // Optional: Enable write operations (default: false)
      "AZUREDEVOPS_ENABLE_WORK_ITEM_WRITE": "true",
      "AZUREDEVOPS_ENABLE_WORK_ITEM_DELETE": "false",
      "AZUREDEVOPS_ENABLE_WIKI_WRITE": "true"
    }
  }
  ```
- [ ] **Task 4.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 4.4:** Move any code examples to `docs/technical/AZURE_DEVOPS_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [AZURE_DEVOPS_TECHNICAL.md](../technical/AZURE_DEVOPS_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 4.5:** Count lines after tasks 4.1-4.4. If > 400 lines, flag for review with user.

---

## 5. SharePoint Online

**File:** `docs/documentation/SHAREPOINT.md`

### Tasks:
- [ ] **Task 5.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 5.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "sharepoint": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/sharepoint"],
    "env": {
      "SHAREPOINT_TENANT_ID": "your-tenant-id",
      "SHAREPOINT_CLIENT_ID": "your-client-id",
      "SHAREPOINT_CLIENT_SECRET": "your-client-secret",
      // Optional: Default site URL
      "SHAREPOINT_DEFAULT_SITE_URL": "https://yourtenant.sharepoint.com/sites/yoursite"
    }
  }
  ```
- [ ] **Task 5.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 5.4:** Move any code examples to `docs/technical/SHAREPOINT_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [SHAREPOINT_TECHNICAL.md](../technical/SHAREPOINT_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 5.5:** Count lines after tasks 5.1-5.4. If > 400 lines, flag for review with user.

---

## 6. GitHub Enterprise

**File:** `docs/documentation/GITHUB_ENTERPRISE.md`

### Tasks:
- [ ] **Task 6.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 6.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "github-enterprise": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/github-enterprise"],
    "env": {
      "GITHUB_ENTERPRISE_URL": "https://github.yourcompany.com",
      "GITHUB_ENTERPRISE_TOKEN": "your-personal-access-token",
      // Optional: GitHub App authentication (alternative to PAT)
      "GITHUB_APP_ID": "your-app-id",
      "GITHUB_APP_PRIVATE_KEY": "path/to/private-key.pem",
      "GITHUB_APP_INSTALLATION_ID": "your-installation-id"
    }
  }
  ```
- [ ] **Task 6.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 6.4:** Move any code examples to `docs/technical/GITHUB_ENTERPRISE_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [GITHUB_ENTERPRISE_TECHNICAL.md](../technical/GITHUB_ENTERPRISE_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 6.5:** Count lines after tasks 6.1-6.4. If > 400 lines, flag for review with user.

---

## 7. Figma

**File:** `docs/documentation/FIGMA.md`

### Tasks:
- [ ] **Task 7.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 7.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "figma": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/figma"],
    "env": {
      "FIGMA_API_KEY": "your-personal-access-token",
      // Optional: OAuth authentication (alternative to API key)
      "FIGMA_OAUTH_TOKEN": "your-oauth-token",
      "FIGMA_USE_OAUTH": "false"
    }
  }
  ```
- [ ] **Task 7.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 7.4:** Move any code examples to `docs/technical/FIGMA_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [FIGMA_TECHNICAL.md](../technical/FIGMA_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 7.5:** Count lines after tasks 7.1-7.4. If > 400 lines, flag for review with user.

---

## 8. Application Insights

**File:** `docs/documentation/APPLICATION_INSIGHTS.md`

### Tasks:
- [ ] **Task 8.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 8.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "application-insights": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/application-insights"],
    "env": {
      "APPLICATIONINSIGHTS_APP_ID": "your-app-id",
      "APPLICATIONINSIGHTS_API_KEY": "your-api-key",
      // Optional: Entra ID authentication (alternative to API key)
      "APPLICATIONINSIGHTS_TENANT_ID": "your-tenant-id",
      "APPLICATIONINSIGHTS_CLIENT_ID": "your-client-id",
      "APPLICATIONINSIGHTS_CLIENT_SECRET": "your-client-secret"
    }
  }
  ```
- [ ] **Task 8.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 8.4:** Move any code examples to `docs/technical/APPLICATION_INSIGHTS_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [APPLICATION_INSIGHTS_TECHNICAL.md](../technical/APPLICATION_INSIGHTS_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 8.5:** Count lines after tasks 8.1-8.4. If > 400 lines, flag for review with user.

---

## 9. Log Analytics

**File:** `docs/documentation/LOG_ANALYTICS.md`

### Tasks:
- [ ] **Task 9.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 9.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "log-analytics": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/log-analytics"],
    "env": {
      "LOGANALYTICS_WORKSPACE_ID": "your-workspace-id",
      "LOGANALYTICS_TENANT_ID": "your-tenant-id",
      "LOGANALYTICS_CLIENT_ID": "your-client-id",
      "LOGANALYTICS_CLIENT_SECRET": "your-client-secret",
      // Optional: Share credentials with Application Insights
      "APPLICATIONINSIGHTS_APP_ID": "your-app-id",
      "APPLICATIONINSIGHTS_API_KEY": "your-api-key"
    }
  }
  ```
- [ ] **Task 9.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 9.4:** Move any code examples to `docs/technical/LOG_ANALYTICS_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [LOG_ANALYTICS_TECHNICAL.md](../technical/LOG_ANALYTICS_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 9.5:** Count lines after tasks 9.1-9.4. If > 400 lines, flag for review with user.

---

## 10. Azure SQL Database

**File:** `docs/documentation/AZURE_SQL.md`

### Tasks:
- [ ] **Task 10.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 10.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "azure-sql": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/azure-sql"],
    "env": {
      "AZURESQL_SERVER": "yourserver.database.windows.net",
      "AZURESQL_DATABASE": "your-database",
      "AZURESQL_USER": "your-username",
      "AZURESQL_PASSWORD": "your-password",
      // Optional: Azure AD authentication (alternative to SQL auth)
      "AZURESQL_TENANT_ID": "your-tenant-id",
      "AZURESQL_CLIENT_ID": "your-client-id",
      "AZURESQL_CLIENT_SECRET": "your-client-secret",
      // Optional: Multi-server configuration (JSON array)
      "AZURESQL_SERVERS": "[{\"name\":\"server1\",\"server\":\"...\",\"database\":\"...\"}]"
    }
  }
  ```
- [ ] **Task 10.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 10.4:** Move any code examples to `docs/technical/AZURE_SQL_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [AZURE_SQL_TECHNICAL.md](../technical/AZURE_SQL_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 10.5:** Count lines after tasks 10.1-10.4. If > 400 lines, flag for review with user.

---

## 11. Service Bus

**File:** `docs/documentation/SERVICE_BUS.md`

### Tasks:
- [ ] **Task 11.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 11.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "service-bus": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/service-bus"],
    "env": {
      "SERVICEBUS_NAMESPACE": "your-namespace.servicebus.windows.net",
      "SERVICEBUS_CONNECTION_STRING": "your-connection-string",
      // Optional: Entra ID authentication (alternative to connection string)
      "SERVICEBUS_TENANT_ID": "your-tenant-id",
      "SERVICEBUS_CLIENT_ID": "your-client-id",
      "SERVICEBUS_CLIENT_SECRET": "your-client-secret"
    }
  }
  ```
- [ ] **Task 11.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 11.4:** Move any code examples to `docs/technical/SERVICE_BUS_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [SERVICE_BUS_TECHNICAL.md](../technical/SERVICE_BUS_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 11.5:** Count lines after tasks 11.1-11.4. If > 400 lines, flag for review with user.

---

## 12. Azure AD B2C

**File:** `docs/documentation/AZURE_B2C.md`

### Tasks:
- [ ] **Task 12.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 12.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "azure-b2c": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/azure-b2c"],
    "env": {
      "AZURE_B2C_TENANT_ID": "your-tenant-id",
      "AZURE_B2C_CLIENT_ID": "your-client-id",
      "AZURE_B2C_CLIENT_SECRET": "your-client-secret",
      // Optional: Specific tenant domain
      "AZURE_B2C_TENANT_DOMAIN": "yourtenant.onmicrosoft.com"
    }
  }
  ```
- [ ] **Task 12.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 12.4:** Move any code examples to `docs/technical/AZURE_B2C_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [AZURE_B2C_TECHNICAL.md](../technical/AZURE_B2C_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 12.5:** Count lines after tasks 12.1-12.4. If > 400 lines, flag for review with user.

---

## 13. REST API (Generic OAuth2)

**File:** `docs/documentation/REST_API.md`

### Tasks:
- [ ] **Task 13.1:** Merge Claude Desktop and VS Code configuration examples - keep only VS Code format
- [ ] **Task 13.2:** Ensure first configuration example includes ALL environment variables with comments:
  ```json
  "rest-api": {
    "command": "npx",
    "args": ["-y", "@mcp-consultant-tools/rest-api"],
    "env": {
      "REST_API_BASE_URL": "https://api.example.com",
      // Optional: OAuth2 authentication
      "REST_API_CLIENT_ID": "your-client-id",
      "REST_API_CLIENT_SECRET": "your-client-secret",
      "REST_API_TOKEN_URL": "https://auth.example.com/token",
      // Optional: Bearer token (alternative to OAuth2)
      "REST_API_BEARER_TOKEN": "your-bearer-token"
    }
  }
  ```
- [ ] **Task 13.3:** Add dedicated section for special tools (if any reporting/automation tools exist)
- [ ] **Task 13.4:** Move any code examples to `docs/technical/REST_API_TECHNICAL.md`. Add note at top:
  > **For developers/technical details:** See [REST_API_TECHNICAL.md](../technical/REST_API_TECHNICAL.md) for implementation details, code examples, and API integration specifics.
- [ ] **Task 13.5:** Count lines after tasks 13.1-13.4. If > 400 lines, flag for review with user.

---

## Completion Criteria

This plan is complete when:
1. ✅ All 13 integration documentation files have been updated
2. ✅ All configuration examples are complete and accurate (no missing CLIENT_SECRET!)
3. ✅ All code examples have been moved to technical documentation
4. ✅ All documents under 400 lines (or flagged for user review if longer)
5. ✅ All technical references added at document tops

**Priority:** Fix PowerPlatform documentation first (sections 1-3) since user reported critical issue there.
