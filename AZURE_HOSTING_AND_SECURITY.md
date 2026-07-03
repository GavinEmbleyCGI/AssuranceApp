# Assurance 360 Azure Hosting and Security Guide

This guide describes how to turn the local Assurance 360 app into a secure internal Azure-hosted application.

The target model is:

- **Authentication**: Microsoft Entra ID proves who the user is.
- **Authorization**: Assurance 360 decides what that authenticated user can access.
- **Secrets**: Azure Key Vault stores service secrets; the web app uses managed identity to read them.
- **Outputs**: generated reports are stored in private Azure Storage and served only after app-side authorization.

## 1. Target Architecture

```text
User with Microsoft login and MFA
        |
        v
Microsoft Entra ID
        |
        v
Azure App Service Authentication
        |
        v
Assurance 360 App Service
        |
        +--> Authorization policy checks
        |
        +--> Azure Key Vault
        |
        +--> Dataverse / Power Platform
        |
        +--> GitHub / Azure DevOps
        |
        +--> Private Azure Blob Storage reports
```

Use **Azure App Service for Linux / Node.js** as the first hosting option. It is the closest match to the current Node app and gives you platform authentication, managed identity, app settings, deployment slots, logging, and simple scaling.

## 2. Azure Resources

Create these resources per environment, for example `dev`, `test`, and `prod`:

| Resource | Purpose |
|---|---|
| Resource group | Holds all app resources for an environment |
| App Service Plan | Compute for the Node app |
| App Service | Hosts Assurance 360 |
| User-assigned managed identity | Stable identity for Key Vault and Storage access |
| Key Vault | Stores Dataverse, GitHub, Azure DevOps, and other service secrets |
| Storage account | Stores generated reports and temporary review artifacts |
| Blob containers | Separate private containers for reports, uploads, and temporary code review work |
| Application Insights | App telemetry and errors |
| Log Analytics workspace | Central log retention and KQL queries |
| Microsoft Entra app registration | User sign-in and app roles |
| Enterprise application | User/group assignment and Conditional Access target |

Recommended naming pattern:

```text
rg-assurance-prod
asp-assurance-prod
app-assurance-prod
id-assurance-prod
kv-assurance-prod
stassuranceprod
appi-assurance-prod
```

Starter Bicep templates for these resources are available in [infra/](infra/). The templates deploy the Azure infrastructure, App Service Authentication settings, managed identity, Key Vault, Storage containers, Application Insights, and Log Analytics. They intentionally do not create the Microsoft Entra app registration; create and govern that separately so app roles, Enterprise App assignment, and Conditional Access stay under identity administration control.

## 3. Authentication: Who Is Signed In?

Use Microsoft Entra ID through **App Service Authentication**.

Configuration:

1. Create or let App Service create an Entra app registration.
2. Configure App Service Authentication with Microsoft Entra ID.
3. Set unauthenticated requests to **redirect to Microsoft sign-in**.
4. Set the Enterprise Application property **Assignment required** to `Yes`.
5. Assign only approved users or groups to the Enterprise App.
6. Apply Conditional Access to this Enterprise App.

Conditional Access baseline:

| Control | Recommendation |
|---|---|
| MFA | Required |
| Users | Target approved Assurance groups |
| Cloud app | Assurance 360 Enterprise App |
| Device | Prefer compliant or hybrid joined devices for production |
| Sign-in risk | Block or require password reset for risky users |
| Locations | Optionally restrict to trusted countries or networks |
| Session | Consider sign-in frequency for privileged roles |

The current app does not need to implement the sign-in flow itself if App Service Authentication is used. App Service authenticates the user first and forwards identity information to the app in request headers.

## 4. Authorization: What Can They Access?

Authentication alone is not enough. After Entra signs the user in, the app must decide what the user can do.

Use two layers:

1. **Entra app roles** for broad application roles.
2. **Assurance authorization matrix** for client, environment, skill, and report-level permissions.

### 4.1 Entra App Roles

Create app roles on the Entra app registration:

| App role | Purpose |
|---|---|
| `Assurance.Admin` | Manage clients, environments, configuration, skill access, and report retention |
| `Assurance.Runner` | Run approved skills for assigned clients/environments |
| `Assurance.Reader` | View generated reports only |
| `Assurance.PowerPlatformReviewer` | Run Power Platform and Dataverse review skills |
| `Assurance.CodeReviewer` | Run deployed code review skills |
| `Assurance.SecurityReviewer` | View higher-risk security findings and audit logs |

Assign groups to roles:

| Entra group | App role |
|---|---|
| `GG-Assurance-Admins` | `Assurance.Admin` |
| `GG-Assurance-Runners` | `Assurance.Runner` |
| `GG-Assurance-Readers` | `Assurance.Reader` |
| `GG-Assurance-PP-Reviewers` | `Assurance.PowerPlatformReviewer` |
| `GG-Assurance-Code-Reviewers` | `Assurance.CodeReviewer` |
| `GG-Assurance-Security-Reviewers` | `Assurance.SecurityReviewer` |

The app should read the authenticated user claims and role claims from the App Service Authentication headers. If roles are not present, the app should deny access by default.

### 4.2 Assurance Authorization Matrix

The app should keep its own authorization matrix for finer access.

Example:

| Principal | Client | Environment | Skill | Permission |
|---|---|---|---|---|
| `GG-Assurance-Admins` | `*` | `*` | `*` | `manage` |
| `GG-Assurance-PP-Reviewers` | `DVSA` | `UAT` | `documentCloudFlows` | `run` |
| `GG-Assurance-PP-Reviewers` | `DVSA` | `UAT` | `reviewSolutionPluginAssemblies` | `run` |
| `GG-Assurance-Code-Reviewers` | `SonicFruits` | `Dev` | `reviewDeployedCode` | `run` |
| `GG-Assurance-Readers` | `SonicFruits` | `Prod` | `*` | `read-report` |

Recommended checks:

- A user must have an Entra app role that allows the action category.
- A user must match an Assurance authorization matrix row for the selected client/environment/skill.
- Report downloads must check access to the report's client/environment before returning the file.
- Deny by default when there is no explicit match.

## 5. Secrets and Configuration

The local app currently uses:

```text
client-folder/<client>/.env
Windows Credential Manager
```

In Azure, replace this with:

```text
Non-secret config  -> App Service app settings or central config store
Secrets            -> Azure Key Vault
Secret access      -> App Service managed identity
```

### 5.1 Non-Secret Settings

Keep values like these outside Key Vault:

```text
CLIENT_CONFIG_SOURCE=storage
REPORT_STORAGE_ACCOUNT=stassuranceprod
REPORT_CONTAINER=reports
PP_ENVIRONMENT_URL=https://contoso.crm11.dynamics.com
PP_TENANT_ID=<tenant-id>
PP_CLIENT_ID=<app-registration-client-id>
GITHUB_HOST=https://github.com
GITHUB_OWNER=contoso
GITHUB_REPO=application-repo
```

App Service app settings are exposed to Node.js as environment variables.

### 5.2 Secrets

Store these in Key Vault:

| Secret | Example Key Vault secret name |
|---|---|
| Dataverse application secret | `pp-client-secret-contoso-prod` |
| GitHub PAT | `github-token-contoso-prod` |
| Azure DevOps PAT | `ado-pat-contoso-prod` |
| External API keys | `api-key-service-prod` |

Use App Service Key Vault references in app settings where direct environment variable values are still needed:

```text
PP_CLIENT_SECRET=@Microsoft.KeyVault(SecretUri=https://kv-assurance-prod.vault.azure.net/secrets/pp-client-secret-contoso-prod/)
GITHUB_TOKEN=@Microsoft.KeyVault(SecretUri=https://kv-assurance-prod.vault.azure.net/secrets/github-token-contoso-prod/)
```

Prefer secretless access where possible:

- Managed identity to Azure Storage.
- Managed identity to Key Vault.
- Managed identity to Azure resources that support Microsoft Entra authentication.

## 6. Dataverse and Power Platform Access

For each Dataverse environment:

1. Create or reuse an Entra app registration for the Assurance backend.
2. In Power Platform Admin Center, create an **application user** for that app registration.
3. Assign only the security roles needed for review.
4. Prefer read-only custom roles where possible.

Recommended Dataverse role posture:

| Skill type | Required access |
|---|---|
| Flow documentation | Read workflow/flow metadata |
| Flow health | Read flow metadata and run history where exposed |
| OOTB column review | Read solution components and metadata |
| Form review | Read table/form metadata |
| JavaScript documentation | Read solution components and web resources |
| Plug-in review | Read plug-in assemblies/types/steps/images |

Avoid giving the application user broad admin rights unless the skill truly requires it. If admin rights are required for a particular evidence source, document that exception and keep it environment-specific.

## 7. Report and Artifact Storage

Do not rely on local App Service disk for generated reports.

Use Azure Blob Storage:

```text
container: reports
container: uploads
container: temp-code-review
```

Recommended report key pattern:

```text
reports/<client>/<environment>/<skill>/<yyyy>/<mm>/<dd>/<run-id>/<file-name>
```

Report access rules:

- Blob containers must be private.
- Users never receive direct storage keys.
- The app checks authorization before serving a report.
- For temporary downloads, use short-lived user delegation SAS URLs if needed.
- Apply lifecycle policies to delete old temporary files.

Suggested retention:

| Artifact | Retention |
|---|---:|
| Normal reports | 180-365 days |
| Temporary code review uploads | 1-7 days |
| Failed run diagnostics | 30-90 days |
| Audit logs | 1 year or organisational requirement |

## 8. Code Review Skill in Azure

The local code review skill accepts a folder path. In Azure, arbitrary server folder paths are not a safe or useful user interface.

Use one of these patterns instead:

| Pattern | Recommendation |
|---|---|
| GitHub repo/branch selection | Preferred |
| ZIP upload for review | Good for packaged deployments |
| Azure Files mounted share | Only if there is a strong operational need |
| Arbitrary App Service filesystem path | Avoid |

Recommended implementation:

1. User selects GitHub owner/repo/branch/tag or uploads a ZIP.
2. App creates a short-lived working directory.
3. App downloads/clones the source using the GitHub token from Key Vault.
4. App scans the code.
5. App writes the Markdown report to Blob Storage.
6. App deletes temporary source files.

Security controls:

- Limit maximum upload size.
- Scan only text/source file extensions.
- Skip build output and dependency folders such as `node_modules`, `bin`, `obj`, and `dist`.
- Never copy suspected secret values into report output.
- Log only metadata, not source content.

## 9. Application Changes Required

Before hosting the current app in Azure, change these areas:

| Current local behaviour | Azure behaviour |
|---|---|
| Reads config from `client-folder` | Read config from app settings, Blob JSON, Table Storage, or Cosmos DB |
| Reads secrets from Windows Credential Manager | Read secrets from Key Vault using managed identity |
| Writes reports under `client-folder/**/markdown` | Write reports to private Blob Storage |
| Serves files from local disk | Serve authorized reports from Blob Storage |
| Accepts local folder paths for code review | Accept GitHub repo/branch or ZIP upload |
| No user authentication in app code | Trust App Service Authentication headers and enforce app authorization |
| No per-user authorization matrix | Add client/environment/skill/report authorization checks |

Minimum app code changes:

1. Add authentication middleware that reads App Service Authentication headers.
2. Add an authorization service.
3. Add a client/environment config provider.
4. Add a Key Vault-backed secret provider.
5. Add a Blob Storage report provider.
6. Add audit logging around every skill run and report download.

## 10. Audit Logging

Every sensitive action should produce an audit event.

Log:

| Field | Example |
|---|---|
| `timestampUtc` | `2026-07-03T10:30:00Z` |
| `userObjectId` | Entra object ID |
| `userPrincipalName` | `name@domain.com` |
| `roles` | `Assurance.Runner` |
| `client` | `DVSA` |
| `environment` | `UAT` |
| `skillId` | `reviewSolutionPluginAssemblies` |
| `action` | `run-skill` |
| `result` | `success` / `failure` / `denied` |
| `outputPath` | Blob report path |
| `correlationId` | Per request/run ID |

Do not log:

- Tokens.
- Client secrets.
- GitHub PATs.
- Raw `.env` contents.
- Suspected secret values found in code review.

## 11. Deployment Flow

Recommended first deployment:

1. Create Azure resources.
2. Deploy app to a `dev` App Service.
3. Enable App Service Authentication.
4. Create Entra app roles and assign test groups.
5. Create Key Vault secrets.
6. Grant the app managed identity access to Key Vault and Storage.
7. Configure app settings.
8. Add a small config store for clients/environments.
9. Run smoke tests.
10. Deploy to `test`.
11. Repeat with production resources.

Suggested deployment slots:

```text
production
staging
```

Use slot-specific settings for:

- Key Vault secret references.
- Storage containers.
- Dataverse environment URLs.
- GitHub repo allowlists.

## 12. Operational Runbook

### Add a new user

1. Add the user to the correct Entra group.
2. Confirm the group is assigned to the Enterprise App role.
3. Add or update the Assurance authorization matrix if client/environment access is needed.
4. Ask the user to sign out/in if role claims do not refresh immediately.

### Add a new client or environment

1. Add non-secret config to the chosen config store.
2. Add required secrets to Key Vault.
3. Grant Dataverse application user roles in the target environment.
4. Add authorization matrix rows for approved groups.
5. Run a connection test skill.

### Rotate a secret

1. Add a new version of the Key Vault secret.
2. Restart the App Service or refresh Key Vault references.
3. Run a smoke test.
4. Disable/remove the old credential after validation.

### Remove access

1. Remove user from Entra group or Enterprise App assignment.
2. Remove any matching authorization matrix entries if directly assigned.
3. Review audit logs for recent activity.

## 13. Security Checklist

- [ ] App Service Authentication enabled.
- [ ] Unauthenticated users redirected or rejected.
- [ ] Enterprise App assignment required.
- [ ] Conditional Access requires MFA.
- [ ] App roles defined and assigned to groups.
- [ ] App authorization checks implemented for every skill and report download.
- [ ] Managed identity enabled.
- [ ] Key Vault secrets not stored directly in source or app config files.
- [ ] Storage containers private.
- [ ] Reports served only after authorization.
- [ ] Dataverse application users use least-privilege roles.
- [ ] GitHub tokens are fine-grained and read-only.
- [ ] Audit logging enabled.
- [ ] Application Insights enabled.
- [ ] Temporary files cleaned up.
- [ ] Production and non-production use separate app registrations and Key Vault secrets.

## 14. Microsoft References

- Azure App Service authentication and authorization: https://learn.microsoft.com/en-us/azure/app-service/overview-authentication-authorization
- App Service app settings: https://learn.microsoft.com/en-us/azure/app-service/configure-common
- App Service Key Vault references: https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references
- Microsoft Entra app roles: https://learn.microsoft.com/en-us/entra/identity-platform/howto-add-app-roles-in-apps
- Microsoft Entra Conditional Access: https://learn.microsoft.com/en-us/entra/identity/conditional-access/overview
- Power Platform application users: https://learn.microsoft.com/en-us/power-platform/admin/manage-application-users
