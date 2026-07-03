# Assurance — Secrets Architecture

Credentials are stored in **Windows Credential Manager** by the person who installs the app. The app itself has no ability to create, modify, rotate, or delete credentials — it only reads what the installer has already put there.

---

## Trust model

```
Human installer  →  stores credentials in Windows Credential Manager (once, during setup)
CLIs             →  read credentials silently at runtime (read-only)
AI agent         →  never involved with credentials at any point
```

The AI agent calls allowlisted CLIs only. It never has access to the file system paths where config lives, and has no mechanism to reach Windows Credential Manager directly.

---

## During installation

When setting up a client folder, the installer stores each required credential in Windows Credential Manager manually. The app expects them to already be present — if a credential is missing, the relevant CLI will fail with a message indicating which credential needs to be added.

Credentials are stored under the naming convention `Assurance/<client>/<service>`, e.g.:

| Target name | Contains |
|---|---|
| `Assurance/contoso/arm` | Azure service principal client secret |
| `Assurance/contoso/pp` | Power Platform application user secret |
| `Assurance/contoso/la` | Log Analytics workspace key |
| `Assurance/contoso/eid` | Entra ID client secret |
| `Assurance/contoso/ado` | Azure DevOps PAT |
| `Assurance/contoso/github` | GitHub fine-grained PAT |

For app clients that use environment subfolders such as `client-folder/contoso/UAT/.env`, include the environment folder in the target name, for example `Assurance/contoso/UAT/pp`.

For GitHub, prefer a fine-grained PAT with the smallest repository set required for review work. Minimum read-only permissions are `Metadata: Read` and `Contents: Read`; add `Pull requests: Read`, `Actions: Read`, or `Commit statuses: Read` only if a skill explicitly needs that evidence.

To store a credential securely without it appearing in shell history:

```powershell
$secret = Read-Host "Client secret" -AsSecureString
$plain  = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
              [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret))
cmdkey /generic:"Assurance/contoso/arm" /user:"assurance" /pass:$plain
```

Or via the Windows Credential Manager UI: **Control Panel → Credential Manager → Windows Credentials → Add a generic credential**.

**Never** pass secrets as inline arguments — they appear in `Get-History` and process listings:

```powershell
# ❌ WRONG — visible in shell history
cmdkey /generic:"Assurance/contoso/arm" /user:"assurance" /pass:"my-secret-here"

# ✅ CORRECT — use Read-Host -AsSecureString
```

---

## What the .env file contains

The `.env` file in each client folder holds **non-secret configuration only** — values that identify a resource but do not grant access on their own.

### ✅ Safe to store in .env

```env
AZURE_TENANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
AZURE_SUBSCRIPTION_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
PP_ENVIRONMENT_URL=https://contoso.crm11.dynamics.com
PP_CLIENT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
LA_WORKSPACE_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
ADO_ORGANIZATION=https://dev.azure.com/contoso
ADO_PROJECT=MainProject
GITHUB_HOST=https://github.com
GITHUB_OWNER=contoso
GITHUB_REPO=application-repo
```

### ❌ Never store in .env

```env
AZURE_CLIENT_SECRET=...     # ❌  belongs in Credential Manager
PP_CLIENT_SECRET=...        # ❌  belongs in Credential Manager
LA_WORKSPACE_KEY=...        # ❌  belongs in Credential Manager
ADO_PAT=...                 # ❌  belongs in Credential Manager
GITHUB_TOKEN=...            # ❌  belongs in Credential Manager
```

---

## Credential management

Any changes to credentials — including updates, removal, or adding a new client — are the responsibility of the person who owns the machine. The app has no capability to assist with this. Use `cmdkey` or the Windows Credential Manager UI directly.

To remove a credential:

```powershell
cmdkey /delete:"Assurance/contoso/arm"
```

To verify what is stored (shows key names only, never values):

```powershell
cmdkey /list | Select-String "Assurance"
```
