# Assurance 360 Azure Infrastructure

This folder contains Bicep templates for hosting Assurance 360 in Azure.

The template deploys:

- Linux Azure App Service Plan
- Linux Azure App Service for the Node app
- App Service Authentication configured for Microsoft Entra ID
- User-assigned managed identity
- Azure Key Vault using RBAC authorization
- Azure Storage account with private containers
- Log Analytics workspace
- Application Insights
- Diagnostic settings to Log Analytics
- Managed identity role assignments for Key Vault and Blob Storage

## Files

| File | Purpose |
|---|---|
| `main.bicep` | Main resource group deployment template |
| `main.parameters.example.json` | Example parameter file to copy and customise |

## Prerequisites

Before deploying:

1. Choose or create an Azure subscription and resource group.
2. Create a Microsoft Entra app registration for Assurance 360 sign-in.
3. Add app roles to that app registration, for example:
   - `Assurance.Admin`
   - `Assurance.Runner`
   - `Assurance.Reader`
   - `Assurance.PowerPlatformReviewer`
   - `Assurance.CodeReviewer`
4. Assign Entra groups to the Enterprise Application roles.
5. Enable **Assignment required** on the Enterprise Application.
6. Create Conditional Access policy targeting the Enterprise Application and requiring MFA.

The Bicep template configures App Service Authentication, but it does not create the Entra app registration itself.

## Entra App Registration Values

You need these values for the parameters file:

| Parameter | Where to get it |
|---|---|
| `entraTenantId` | Entra tenant ID |
| `entraClientId` | Application/client ID of the Assurance 360 app registration |
| `entraAllowedAudiences` | Usually `api://<entraClientId>` |
| `entraAllowedGroupObjectIds` | Optional group object IDs for an extra platform-level allowlist |

After the first deployment, add this redirect URI to the Entra app registration:

```text
https://<web-app-name>.azurewebsites.net/.auth/login/aad/callback
```

The deployed web app URL is emitted as the `webAppUrl` output.

## Deploy

Copy the sample parameters file:

```powershell
Copy-Item .\infra\main.parameters.example.json .\infra\main.parameters.dev.json
```

Edit:

```text
infra/main.parameters.dev.json
```

Set:

- `environmentName`
- `location`
- `entraTenantId`
- `entraClientId`
- `entraAllowedAudiences`
- tags
- any non-secret app settings

Create a resource group:

```powershell
az group create `
  --name rg-assurance-dev `
  --location uksouth
```

Deploy:

```powershell
az deployment group create `
  --resource-group rg-assurance-dev `
  --template-file .\infra\main.bicep `
  --parameters .\infra\main.parameters.dev.json
```

View outputs:

```powershell
az deployment group show `
  --resource-group rg-assurance-dev `
  --name main `
  --query properties.outputs
```

## Add Redirect URI

After deployment, copy the `webAppUrl` output and add this redirect URI to the Entra app registration:

```text
<webAppUrl>/.auth/login/aad/callback
```

Example:

```text
https://app-assurance-dev-abcd1234.azurewebsites.net/.auth/login/aad/callback
```

## Key Vault Secrets

The template creates Key Vault and gives the web app managed identity **Key Vault Secrets User**.

Add secrets such as:

```powershell
az keyvault secret set `
  --vault-name <keyVaultName> `
  --name pp-client-secret-contoso-dev `
  --value "<secret>"

az keyvault secret set `
  --vault-name <keyVaultName> `
  --name github-token-contoso-dev `
  --value "<token>"
```

Use Key Vault references in App Service app settings when the current app code still expects an environment variable:

```text
PP_CLIENT_SECRET=@Microsoft.KeyVault(SecretUri=https://<vault-name>.vault.azure.net/secrets/pp-client-secret-contoso-dev/)
GITHUB_TOKEN=@Microsoft.KeyVault(SecretUri=https://<vault-name>.vault.azure.net/secrets/github-token-contoso-dev/)
```

## Storage Containers

The template creates:

| Container | Purpose |
|---|---|
| `reports` | Markdown, DOC, SVG, Mermaid, and generated report files |
| `uploads` | ZIP uploads or other user-supplied temporary inputs |
| `temp-code-review` | Temporary source packages for code review |

All containers are private. The app should authorize report access before reading blobs or issuing a short-lived SAS URL.

## Deploy The App Code

Once the infrastructure exists, deploy the Node app from the repository root.

Example using ZIP deploy:

```powershell
Compress-Archive `
  -Path .\assurance-app\* `
  -DestinationPath .\assurance-app.zip `
  -Force

az webapp deploy `
  --resource-group rg-assurance-dev `
  --name <webAppName> `
  --src-path .\assurance-app.zip `
  --type zip
```

The current app will need code changes before it is production-ready in Azure:

- Replace Windows Credential Manager access with Key Vault/App Settings.
- Replace local `client-folder` configuration with an Azure-hosted config source.
- Replace local report file writes with Blob Storage writes.
- Replace arbitrary local folder review with GitHub repo/branch review or ZIP upload.
- Add app-side authorization checks for client, environment, skill, and report access.

## Security Defaults In The Template

The template sets:

- HTTPS only on App Service.
- App Service Authentication enabled.
- Unauthenticated requests redirected to Microsoft Entra sign-in.
- FTPS disabled.
- Minimum TLS 1.2.
- User-assigned managed identity.
- Key Vault RBAC authorization.
- Storage public blob access disabled.
- Storage shared key access disabled.
- Diagnostic logs sent to Log Analytics.

## Microsoft References

- App Service Authentication: https://learn.microsoft.com/en-us/azure/app-service/overview-authentication-authorization
- App Service `authsettingsV2` Bicep resource: https://learn.microsoft.com/en-us/azure/templates/microsoft.web/sites/config-authsettingsv2
- App Service Key Vault references: https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references
- Managed identities in Bicep: https://learn.microsoft.com/en-us/azure/azure-resource-manager/bicep/scenarios-managed-identities
