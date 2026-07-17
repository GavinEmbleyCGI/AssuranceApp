# Dataverse App Registration and Key Vault Authentication

This guide primarily covers App Registration authentication. The local Assurance app also supports delegated Microsoft user sign-in as an alternative for Dataverse operations. It never collects a user's password; username, password, MFA, and Conditional Access prompts are handled by Microsoft.

## Selectable Authentication Methods

The Assurance app lets the operator choose per run between:

| Method | Use | Credential handling |
| --- | --- | --- |
| App Registration | Unattended or application-level Dataverse access | Client secret from Windows Credential Manager locally or Key Vault when hosted |
| Microsoft user sign-in | Delegated access using the signed-in user's Dataverse roles | Device-code sign-in with Microsoft and an encrypted local MSAL token cache |

Optional non-secret configuration for delegated sign-in:

```env
PP_USER_CLIENT_ID=22222222-2222-2222-2222-222222222222
```

Configure this as a public-client App Registration with delegated Dataverse permission and public client flows enabled. It must not be the confidential `PP_CLIENT_ID` that uses the stored client secret. No secret is needed for `PP_USER_CLIENT_ID`. Do not configure or store user passwords. The Resource Owner Password Credentials flow is intentionally not used because it is deprecated, bypasses modern interactive protections, and does not support MFA.

## Target Model

The current local pattern is:

```text
client-folder/<client>/<environment>/.env
  -> non-secret Dataverse settings

Windows Credential Manager
  -> Dataverse App Registration client secret
```

The Azure-ready pattern should become:

```text
client-folder/<client>/<environment>/.env or hosted client config
  -> non-secret Dataverse settings and Key Vault secret reference metadata

Assurance app managed identity
  -> reads the Dataverse App Registration secret from Key Vault

Dataverse App Registration
  -> authenticates to Microsoft Entra ID using client credentials

Dataverse application user
  -> authorizes what that App Registration can do inside the Dataverse environment
```

There are two separate identities:

| Identity | Purpose | Required access |
| --- | --- | --- |
| Assurance app managed identity | Lets the hosted app read Key Vault | `Key Vault Secrets User` on the relevant vault or secret |
| Dataverse App Registration | Lets Assurance authenticate to Dataverse | Application user in the Dataverse environment with least-privilege security roles |

The Dataverse App Registration should not need access to Key Vault. The hosted Assurance app reads the secret from Key Vault and uses that secret to request a Dataverse access token.

## Client Environment Configuration

Keep client/environment configuration non-secret. For the current folder model, each Dataverse environment could use:

```env
PP_AUTH_METHOD=appreg-keyvault
PP_ENVIRONMENT_URL=https://contoso.crm11.dynamics.com
PP_TENANT_ID=00000000-0000-0000-0000-000000000000
PP_CLIENT_ID=11111111-1111-1111-1111-111111111111
PP_KEYVAULT_URI=https://kv-assurance-contoso-prod.vault.azure.net/
PP_CLIENT_SECRET_NAME=pp-client-secret-contoso-prod
```

Do not add `PP_CLIENT_SECRET` to `.env`.

If the app later moves client configuration out of local files, keep the same logical values in the hosted configuration store. The important part is that the selected client/environment resolves to one Dataverse URL, one tenant ID, one App Registration client ID, one Key Vault URI, and one Key Vault secret name.

Recommended naming:

| Item | Example |
| --- | --- |
| App Registration | `appreg-assurance-pp-contoso-prod` |
| Key Vault | `kv-assurance-contoso-prod` |
| Key Vault secret | `pp-client-secret-contoso-prod` |
| Dataverse application user | Same name as the App Registration where possible |

For strong separation, use separate App Registrations and secrets for `dev`, `test`, and `prod`.

## Entra App Registration Setup

Create one App Registration for each Dataverse client/environment boundary you want to isolate.

1. In Microsoft Entra ID, create an App Registration.
2. Use a single-tenant registration unless the same App Registration must work across multiple tenants.
3. Record the Application client ID and tenant ID.
4. Create a client secret.
5. Immediately store the secret value in the environment's Key Vault.
6. Record the secret expiry date in your operational register.

For this server-to-server pattern, do not use delegated user credentials. The app requests a token using the OAuth client credentials flow and the Dataverse scope:

```text
<dataverse-environment-url>/.default
```

Example:

```text
https://contoso.crm11.dynamics.com/.default
```

Microsoft recommends using the most secure authentication flow available. A certificate is preferable to a client secret for longer-term hardening, but this guide assumes a client secret because that is the requested pattern.

## Dataverse Application User Setup

The App Registration must be represented inside each Dataverse environment as an application user.

1. Open the Power Platform admin center.
2. Select the target environment.
3. Go to **Settings**.
4. Go to **Users + permissions**.
5. Open **Application users**.
6. Select **New app user**.
7. Add the Microsoft Entra App Registration by application name or application ID.
8. Select the correct business unit.
9. Assign only the security roles required for Assurance skills in that environment.
10. Save the application user.

All Dataverse operations run as this application user. The signed-in Assurance user does not automatically flow into Dataverse unless you implement a separate impersonation design, which is not recommended as the first version.

Recommended Dataverse role posture:

| Need | Role approach |
| --- | --- |
| Read solution components, forms, flows, web resources, plugins, and metadata | Custom read-only Assurance review role where possible |
| Test a connection by reading accounts | Read access to the table used by the connection test, or change the test to call `WhoAmI` instead |
| Admin-only evidence | Add explicit environment-specific exception roles and document why they are needed |

Avoid assigning System Administrator unless a skill genuinely requires it and there is a recorded exception.

## Key Vault Setup

Store the App Registration client secret in the Key Vault for the selected client/environment.

Recommended secret:

```text
Name: pp-client-secret-contoso-prod
Value: <the App Registration client secret value>
Content type: application/x-client-secret
Tags:
  client = contoso
  environment = prod
  purpose = dataverse-appreg
```

Use an unversioned secret reference in configuration by storing only the secret name. That allows secret rotation by adding a new version under the same name.

Grant access to the Assurance app managed identity:

| Principal | Scope | Role |
| --- | --- | --- |
| Assurance App Service managed identity | Environment Key Vault | `Key Vault Secrets User` |

If many client environments share one Key Vault, prefer separate secrets and tightly controlled naming. A separate Key Vault per client/environment gives cleaner isolation and simpler emergency revocation.

Human administrators who rotate the secret should use a privileged Key Vault role such as `Key Vault Secrets Officer`. The running app should only be able to read secrets.

## App Code Change

The current app builds a PowerShell bootstrap script that reads the Dataverse secret from Windows Credential Manager. Replace that with a server-side secret provider that reads Key Vault using the Assurance app managed identity.

The change should be made around the Dataverse runtime configuration path in:

```text
assurance-app/server.js
```

Current behavior to replace:

```text
buildPowerPlatformBootstrapScript(client)
  -> parses client .env
  -> reads Assurance/<client>/dataverseapi or Assurance/<client>/pp from Windows Credential Manager
  -> sets POWERPLATFORM_CLIENT_SECRET
```

Target behavior:

```text
loadDataverseConfig(client)
  -> parses client .env or hosted client config
  -> validates PP_ENVIRONMENT_URL, PP_TENANT_ID, PP_CLIENT_ID, PP_KEYVAULT_URI, PP_CLIENT_SECRET_NAME
  -> reads the secret from Key Vault using managed identity
  -> passes the secret only in memory to the Dataverse token request or child CLI process
```

Required Node packages:

```powershell
npm install @azure/identity @azure/keyvault-secrets
```

Example secret provider shape:

```js
const { DefaultAzureCredential } = require("@azure/identity");
const { SecretClient } = require("@azure/keyvault-secrets");

const credential = new DefaultAzureCredential();
const secretClients = new Map();

function getSecretClient(vaultUri) {
  if (!secretClients.has(vaultUri)) {
    secretClients.set(vaultUri, new SecretClient(vaultUri, credential));
  }
  return secretClients.get(vaultUri);
}

async function readClientSecretFromKeyVault(env) {
  const vaultUri = env.PP_KEYVAULT_URI;
  const secretName = env.PP_CLIENT_SECRET_NAME;

  if (!vaultUri || !secretName) {
    throw new Error("Dataverse Key Vault configuration is missing.");
  }

  const client = getSecretClient(vaultUri);
  const secret = await client.getSecret(secretName);

  if (!secret.value) {
    throw new Error("Dataverse client secret was empty.");
  }

  return secret.value;
}
```

If the App Service uses a user-assigned managed identity, set the App Service `AZURE_CLIENT_ID` app setting to that managed identity's client ID. `DefaultAzureCredential` can then use that identity when reading Key Vault.

## Token Request Pattern

When calling Dataverse directly, request a token using the App Registration and the secret from Key Vault:

```js
async function getDataverseAccessToken({ tenantId, clientId, clientSecret, environmentUrl }) {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
    scope: `${environmentUrl.replace(/\/$/, "")}/.default`,
  });

  const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    throw new Error(`Dataverse token request failed with HTTP ${response.status}.`);
  }

  const token = await response.json();
  return token.access_token;
}
```

Use the token as a bearer token for Dataverse Web API calls:

```text
Authorization: Bearer <access-token>
Accept: application/json
OData-MaxVersion: 4.0
OData-Version: 4.0
```

For existing `mcp-pp-cli` calls, the least disruptive change is to fetch the secret in Node, then spawn the child process with these environment variables:

```text
POWERPLATFORM_URL
POWERPLATFORM_TENANT_ID
POWERPLATFORM_CLIENT_ID
POWERPLATFORM_CLIENT_SECRET
```

Do not put the secret into command-line arguments, generated scripts, logs, Markdown reports, or error details.

## Suggested Implementation Sequence

1. Add `PP_AUTH_METHOD`, `PP_KEYVAULT_URI`, and `PP_CLIENT_SECRET_NAME` to the client/environment configuration model.
2. Add a Key Vault secret provider in the Node server.
3. Change the Dataverse bootstrap path to call the secret provider instead of Windows Credential Manager.
4. Pass the secret only through in-memory variables to direct Dataverse calls or `mcp-pp-cli`.
5. Update report source text so generated reports say the secret came from Key Vault, not Windows Credential Manager.
6. Remove the Windows Credential Manager fallback after all environments have migrated.

## Validation

For each migrated client/environment:

1. Confirm the `.env` file or hosted config has no `PP_CLIENT_SECRET`.
2. Confirm the App Registration has a current client secret.
3. Confirm the Key Vault secret exists and is enabled.
4. Confirm the Assurance app managed identity has `Key Vault Secrets User`.
5. Confirm the Dataverse application user exists in the target environment.
6. Confirm the Dataverse application user has the intended security roles.
7. Run the Dataverse connection test skill.
8. Run one read-only solution skill.
9. Remove or ignore the old Windows Credential Manager secret and confirm the skill still works.

Expected failure tests:

| Test | Expected result |
| --- | --- |
| Remove Key Vault access from the app managed identity | App fails before token request with a Key Vault authorization error |
| Disable the Key Vault secret | App fails before token request with a Key Vault secret error |
| Expire or revoke the App Registration secret | Token request fails with `invalid_client` |
| Remove Dataverse application user role | Dataverse request fails with insufficient privileges |

## Rotation

Use a versioned rotation pattern:

1. Create a new client secret on the App Registration.
2. Add the new value as a new version of the same Key Vault secret name.
3. Restart the Assurance app or wait for any in-app secret cache to expire.
4. Run the Dataverse connection test.
5. Remove the old App Registration secret after successful validation.

Do not change `PP_CLIENT_SECRET_NAME` during normal rotation. Keeping the same secret name lets the app read the latest enabled version.

## Operational Rules

- Never store Dataverse client secrets in `.env`, source control, reports, logs, or command history.
- Use separate App Registrations for production and non-production.
- Use separate Key Vaults per client/environment where practical.
- Give the app managed identity read access only to the vaults or secrets it needs.
- Give the Dataverse application user only the Dataverse security roles it needs.
- Prefer certificate-based App Registration credentials as the next hardening step after this client-secret pattern is stable.

## Microsoft References

- Dataverse server-to-server authentication: https://learn.microsoft.com/en-us/power-apps/developer/data-platform/build-web-applications-server-server-s2s-authentication
- Manage Dataverse application users: https://learn.microsoft.com/en-us/power-platform/admin/manage-application-users
- Dataverse OAuth authentication: https://learn.microsoft.com/en-us/power-apps/developer/data-platform/authenticate-oauth
- App Service Key Vault references: https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references
- Azure Identity `DefaultAzureCredential` for JavaScript: https://learn.microsoft.com/en-us/javascript/api/@azure/identity/defaultazurecredential
- Azure Key Vault `SecretClient` for JavaScript: https://learn.microsoft.com/en-us/javascript/api/@azure/keyvault-secrets/secretclient
