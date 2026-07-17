const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { AsyncLocalStorage } = require("async_hooks");
const { spawn } = require("child_process");
const { PublicClientApplication, InteractionRequiredAuthError } = require("@azure/msal-node");

const ROOT = path.resolve(__dirname, "..");
const CLIENTS_DIR = path.join(ROOT, "client-folder");
const PUBLIC_DIR = path.join(__dirname, "public");
const SKILLS_DIR = path.join(ROOT, ".codex", "skills");
const DEFAULT_PORT = Number(process.env.PORT || 4785);
const LOCAL_SOLUTION_CACHE = ".local-solution-cache";
const AUTH_METHOD_APP_REG = "appreg";
const AUTH_METHOD_USER = "user";
const authRequestContext = new AsyncLocalStorage();
const msalApplications = new Map();
const pendingDeviceSignIns = new Map();
const OUTPUT_FILE_TYPES = new Map([
  [".md", { label: "Report", contentType: "text/markdown; charset=utf-8" }],
  [".doc", { label: "Word Doc", contentType: "application/msword; charset=utf-8" }],
  [".docx", { label: "Word Doc", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }],
  [".mmd", { label: "Mermaid", contentType: "text/plain; charset=utf-8" }],
  [".txt", { label: "Text", contentType: "text/plain; charset=utf-8" }],
  [".json", { label: "Data", contentType: "application/json; charset=utf-8" }],
  [".svg", { label: "Diagram", contentType: "image/svg+xml; charset=utf-8" }],
  [".png", { label: "Diagram", contentType: "image/png" }],
  [".jpg", { label: "Diagram", contentType: "image/jpeg" }],
  [".jpeg", { label: "Diagram", contentType: "image/jpeg" }],
  [".webp", { label: "Diagram", contentType: "image/webp" }],
  [".pdf", { label: "Report", contentType: "application/pdf" }],
]);

const APP_SKILLS = [
  {
    id: "dataverse-connection-test",
    displayName: "Test Dataverse Connection",
    type: "Power Platform",
    summary: "Verify Dataverse credentials by listing the first 20 account records.",
    skillPath: null,
    description: "Runs a read-only account query against Dataverse and writes a small Markdown evidence report.",
    outputs: [
      "Connection test report",
      "Top 20 account names and IDs",
      "Environment and query evidence",
    ],
    supportsLocalSolution: false,
    runLabel: "Test Connection",
    requiresPowerPlatform: true,
    requiresSolution: false,
    parameters: {
      solution: {
        enabled: false,
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "flow-documenter",
    displayName: "Document Cloud Flows",
    type: "Power Platform",
    summary: "Create a documentation pack for every cloud flow in a selected solution.",
    skillPath: path.join(SKILLS_DIR, "flow-documenter", "SKILL.md"),
    description: "Generates solution-level Markdown documentation, per-flow pages, and visual diagrams from live Dataverse flow metadata or workflow definitions inside a local exported solution package.",
    outputs: [
      "Solution README and flow inventory",
      "Per-flow Markdown detail pages",
      "SVG diagrams, Mermaid source, and FigJam-ready SVGs",
    ],
    supportsLocalSolution: true,
    runLabel: "Document Flows",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "cloud-flow-health",
    displayName: "Cloud Flow Health Report",
    type: "Power Platform",
    summary: "Review run history and surface health signals for solution cloud flows.",
    skillPath: null,
    description: "Generates a Markdown health report with run counts, success and failure rates, run-rate expectations, and key observations. Local solution packages produce package-only flow evidence because run history is not included in exported ZIP files.",
    outputs: [
      "Flow health report",
      "Success, failure, and other run counts",
      "Run-rate checks and missed-run observations for scheduled flows",
    ],
    supportsLocalSolution: true,
    runLabel: "Generate Health Report",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: true,
        label: "Reporting window",
        defaultDays: 30,
        options: [
          { value: 7, label: "Last 7 days" },
          { value: 30, label: "Last 30 days" },
          { value: 90, label: "Last 90 days" },
        ],
      },
    },
  },
  {
    id: "solution-ootb-columns",
    displayName: "Review Solution OOTB Columns",
    type: "Power Platform",
    summary: "Find OOTB Dataverse columns included by tables in a selected solution.",
    skillPath: null,
    description: "Generates a Markdown report listing tables that include out-of-the-box columns, highlighted field types, included lookup relationships, and selected-solution dependency items. Local packages can be used for offline field inventory where dependency metadata is not available.",
    outputs: [
      "Solution component review report in Markdown and Word-compatible .doc format",
      "OOTB Dataverse columns grouped by table",
      "Copy-safe Markdown field-type labels and coloured .doc field-type highlighting",
      "Selected-solution dependency subgrids for developed dependent items",
    ],
    supportsLocalSolution: true,
    runLabel: "Review Components",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "solution-form-customisation-review",
    displayName: "Review OOTB Table Forms",
    type: "Power Platform",
    summary: "Classify forms on OOTB Dataverse tables as custom or out-of-the-box.",
    skillPath: null,
    description: "Generates a Markdown page listing only out-of-the-box Dataverse tables from the selected solution and classifies their forms, with custom forms marked by a tick and OOTB managed forms marked with a warning icon.",
    outputs: [
      "OOTB table form customisation review in Markdown",
      "Forms grouped by OOTB Dataverse table",
      "Custom versus OOTB form status using Dataverse metadata",
    ],
    supportsLocalSolution: false,
    runLabel: "Review OOTB Table Forms",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "solution-javascript-documentation",
    displayName: "Document Custom JavaScript",
    type: "Power Platform",
    summary: "Document custom JavaScript web resources and table form usage in a selected solution.",
    skillPath: null,
    description: "Generates a Markdown page that lists custom/unmanaged JavaScript web resources in the solution, detects named functions in their source, shows where functions are applied to table forms when registered, and explains what each function appears to do.",
    outputs: [
      "Custom JavaScript documentation in Markdown",
      "Custom JavaScript web resources, detected functions, tables, forms, and events",
      "Simplified script behaviour notes from detected Dataverse client API usage",
    ],
    supportsLocalSolution: false,
    runLabel: "Document Custom JavaScript",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "solution-plugin-assembly-step-review",
    displayName: "Review Plug-in Assemblies",
    type: "Power Platform",
    summary: "List plug-in assemblies and plug-in steps in a selected solution.",
    skillPath: null,
    description: "Generates a Markdown report listing plug-in assemblies, plug-in types, registered steps, messages, impacted Dataverse tables, filtering fields, and plug-in image fields for the selected solution.",
    outputs: [
      "Plug-in assembly and step review in Markdown",
      "Assembly, type, step, message, stage, mode, and status",
      "Impacted Dataverse tables plus filtering and image fields",
    ],
    supportsLocalSolution: false,
    runLabel: "Review Plug-ins",
    requiresPowerPlatform: true,
    requiresSolution: true,
    parameters: {
      solution: {
        enabled: true,
        label: "Solution unique name",
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "deployed-code-review",
    displayName: "Review Deployed Code",
    type: "Code Review",
    summary: "Recursively review source code and Dataverse plug-in logic in a selected parent folder and all subfolders.",
    skillPath: null,
    description: "Scans files in the selected parent folder and every nested subfolder, identifies Dataverse plug-in entry points and supporting C# logic, detects projects and source inventory throughout the folder tree, checks for common maintainability, security, deployment, and configuration risks, and writes a Markdown code review report.",
    outputs: [
      "Deployed code review report in Markdown",
      "Project inventory, detected frameworks, and git metadata",
      "Nested Dataverse plug-in classes, messages, stages, tables, fields, SDK operations, and related calls",
      "Plain-English pseudo-flow descriptions of detected plug-in and supporting business logic",
      "Prioritised findings with file paths and recommendations",
    ],
    supportsLocalSolution: false,
    runLabel: "Review Code",
    requiresPowerPlatform: false,
    requiresSolution: false,
    parameters: {
      localPath: {
        enabled: true,
        label: "Parent code folder path",
        placeholder: "C:\\path\\to\\parent-code-folder",
      },
      solution: {
        enabled: false,
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
  {
    id: "dynamics-app-customisation-breakdown",
    displayName: "Dynamics App Customisation Breakdown",
    type: "Power Platform",
    summary: "Assess the customisation level deployed to a selected Dynamics model-driven app.",
    skillPath: null,
    description: "Uses the selected app and selected solution evidence, or an offline exported solution package, to classify UI, data model, automation, integrations, and code footprint as low, medium, or high customisation.",
    outputs: [
      "Customisation breakdown report in Markdown and Word-compatible .doc format",
      "Low / medium / high rating by architecture area",
      "Evidence from app components, selected solution components, and Dataverse metadata",
    ],
    supportsLocalSolution: true,
    runLabel: "Assess Customisation",
    requiresPowerPlatform: true,
    requiresSolution: false,
    requiresSolutions: true,
    requiresApp: true,
    parameters: {
      app: {
        enabled: true,
        label: "Dynamics app",
      },
      solution: {
        enabled: false,
      },
      solutions: {
        enabled: true,
        label: "Solutions to assess",
        multiple: true,
      },
      reportingWindow: {
        enabled: false,
      },
    },
  },
];

function sendJson(res, status, body) {
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
  });
  res.end(data);
}

function sendText(res, status, body, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function isSafeClientSegment(value) {
  return /^[a-zA-Z0-9_-]+(?: [a-zA-Z0-9_-]+)*$/.test(String(value || ""));
}

function assertClientName(client) {
  const segments = String(client || "").split("/");
  if (segments.length < 1 || segments.length > 2 || segments.some(segment => !isSafeClientSegment(segment))) {
    const error = new Error("Invalid client name.");
    error.status = 400;
    throw error;
  }
}

function getClientPath(client) {
  assertClientName(client);
  return path.join(CLIENTS_DIR, ...String(client).split("/"));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
    if (Buffer.concat(chunks).length > 1024 * 1024) {
      const error = new Error("Request body too large.");
      error.status = 413;
      throw error;
    }
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

async function parseEnvFile(envPath) {
  const result = {};
  const text = await fsp.readFile(envPath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim().replace(/^"|"$/g, "");
    result[key] = value;
  }
  return result;
}

function normalizeAuthMethod(value) {
  return String(value || "").toLowerCase() === AUTH_METHOD_USER ? AUTH_METHOD_USER : AUTH_METHOD_APP_REG;
}

function currentAuthMethod() {
  return normalizeAuthMethod(authRequestContext.getStore()?.authMethod);
}

async function getDataverseEnvironmentConfig(client) {
  const env = await parseEnvFile(path.join(getClientPath(client), ".env"));
  const environmentUrl = String(env.PP_ENVIRONMENT_URL || "").replace(/\/$/, "");
  const tenantId = String(env.PP_TENANT_ID || "");
  const appClientId = String(env.PP_CLIENT_ID || "");
  // Interactive OAuth must use a public-client application. Never fall back to
  // the confidential App Registration used by the client-credentials flow.
  const userClientId = String(env.PP_USER_CLIENT_ID || "");
  return { env, environmentUrl, tenantId, appClientId, userClientId };
}

function validateUserAuthConfig(config) {
  const missing = [];
  if (!config.environmentUrl) missing.push("PP_ENVIRONMENT_URL");
  if (!config.tenantId) missing.push("PP_TENANT_ID");
  if (!config.userClientId) missing.push("PP_USER_CLIENT_ID");
  if (missing.length) {
    const suffix = missing.includes("PP_USER_CLIENT_ID")
      ? " Add the Application (client) ID of a Microsoft Entra public-client app. This is a client ID only: do not add or store a client secret."
      : "";
    const error = new Error(`Microsoft user sign-in configuration is missing: ${missing.join(", ")}.${suffix}`);
    error.status = 400;
    throw error;
  }
}

class EncryptedMsalTokenCache {
  constructor(clientId) {
    this.cacheDir = path.join(os.homedir(), ".mcp-consultant-tools");
    this.cacheFile = path.join(this.cacheDir, `token-cache-${clientId}.enc`);
    const machineId = os.hostname() + os.userInfo().username;
    this.encryptionKey = crypto.scryptSync(machineId, "mcp-powerplatform-auth", 32);
  }

  createPlugin() {
    return {
      beforeCacheAccess: async context => {
        if (!fs.existsSync(this.cacheFile)) return;
        try {
          const encrypted = await fsp.readFile(this.cacheFile);
          context.tokenCache.deserialize(this.decrypt(encrypted));
        } catch (error) {
          console.error(`Microsoft user token cache could not be read: ${error.message}`);
        }
      },
      afterCacheAccess: async context => {
        if (!context.cacheHasChanged) return;
        await fsp.mkdir(this.cacheDir, { recursive: true, mode: 0o700 });
        const encrypted = this.encrypt(context.tokenCache.serialize());
        await fsp.writeFile(this.cacheFile, encrypted, { mode: 0o600 });
      },
    };
  }

  encrypt(value) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  }

  decrypt(value) {
    if (value.length < 33) throw new Error("Encrypted token cache is invalid.");
    const decipher = crypto.createDecipheriv("aes-256-gcm", this.encryptionKey, value.subarray(0, 16));
    decipher.setAuthTag(value.subarray(16, 32));
    return decipher.update(value.subarray(32)) + decipher.final("utf8");
  }

  async clear() {
    if (fs.existsSync(this.cacheFile)) await fsp.unlink(this.cacheFile);
  }
}

function userAuthScopes(config) {
  return [`${config.environmentUrl}/.default`, "offline_access", "openid", "profile"];
}

async function getMsalApplication(client) {
  const config = await getDataverseEnvironmentConfig(client);
  validateUserAuthConfig(config);
  const key = `${config.tenantId}:${config.userClientId}`;
  if (!msalApplications.has(key)) {
    const persistentCache = new EncryptedMsalTokenCache(config.userClientId);
    const application = new PublicClientApplication({
      auth: {
        clientId: config.userClientId,
        authority: `https://login.microsoftonline.com/${config.tenantId}`,
      },
      cache: { cachePlugin: persistentCache.createPlugin() },
    });
    msalApplications.set(key, { application, persistentCache });
  }
  return { ...msalApplications.get(key), config };
}

function publicDeviceSignInState(state) {
  if (!state) return null;
  return {
    status: state.status,
    userCode: state.userCode || "",
    verificationUri: state.verificationUri || "",
    message: state.message || "",
    expiresAt: state.expiresAt || "",
    account: state.account || null,
    error: state.error || "",
  };
}

async function getUserAuthenticationStatus(client) {
  assertClientName(client);
  const { application, config } = await getMsalApplication(client);
  const pending = pendingDeviceSignIns.get(client);
  const accounts = await application.getTokenCache().getAllAccounts();
  const cachedAccount = accounts[0] ? {
    name: accounts[0].name || "",
    username: accounts[0].username || "",
  } : null;
  const account = cachedAccount || (pending?.status === "authenticated" ? pending.account : null);
  let authenticated = !accounts[0] && pending?.status === "authenticated";
  let authenticationError = "";
  if (accounts[0]) {
    try {
      await application.acquireTokenSilent({ account: accounts[0], scopes: userAuthScopes(config) });
      authenticated = true;
    } catch (error) {
      if (error instanceof InteractionRequiredAuthError || /interaction_required|invalid_grant/i.test(String(error?.message || ""))) {
        authenticationError = "Your Microsoft sign-in requires interaction. Sign in again.";
      } else {
        throw error;
      }
    }
  }
  return {
    method: AUTH_METHOD_USER,
    authenticated,
    account,
    pending: publicDeviceSignInState(pending) || (authenticationError ? { status: "error", error: authenticationError } : null),
  };
}

async function startUserAuthentication(client) {
  assertClientName(client);
  const existing = pendingDeviceSignIns.get(client);
  if (existing?.status === "pending" && Date.parse(existing.expiresAt || "") > Date.now()) {
    return publicDeviceSignInState(existing);
  }
  existing?.cancel?.();

  const { application, persistentCache, config } = await getMsalApplication(client);
  const cachedAccounts = await application.getTokenCache().getAllAccounts();
  for (const account of cachedAccounts) await application.getTokenCache().removeAccount(account);
  await persistentCache.clear();
  let releaseDetails;
  let rejectDetails;
  const detailsReady = new Promise((resolve, reject) => {
    releaseDetails = resolve;
    rejectDetails = reject;
  });
  const state = {
    status: "starting",
    userCode: "",
    verificationUri: "",
    message: "Preparing Microsoft sign-in...",
    expiresAt: "",
    account: null,
    error: "",
    cancel: null,
  };
  pendingDeviceSignIns.set(client, state);

  const deviceCodeRequest = {
    scopes: userAuthScopes(config),
    deviceCodeCallback: response => {
      state.status = "pending";
      state.userCode = response.userCode || "";
      state.verificationUri = response.verificationUri || "https://microsoft.com/devicelogin";
      state.message = response.message || "Open the Microsoft sign-in page and enter the displayed code.";
      state.expiresAt = new Date(Date.now() + Number(response.expiresIn || 900) * 1000).toISOString();
      releaseDetails();
    },
  };
  state.cancel = () => { deviceCodeRequest.cancel = true; };
  application.acquireTokenByDeviceCode(deviceCodeRequest).then(result => {
    state.status = "authenticated";
    state.account = result.account ? {
      name: result.account.name || "",
      username: result.account.username || "",
    } : null;
    state.message = "Microsoft user sign-in completed.";
    state.error = "";
  }).catch(error => {
    state.status = "error";
    state.error = String(error?.message || "Microsoft user sign-in failed.").replace(/\s+/g, " ").trim();
    state.message = "Microsoft user sign-in failed.";
    rejectDetails(error);
  });

  await Promise.race([
    detailsReady,
    new Promise((_, reject) => setTimeout(() => reject(new Error("Microsoft sign-in could not be started.")), 15000)),
  ]);
  return publicDeviceSignInState(state);
}

async function signOutUserAuthentication(client) {
  assertClientName(client);
  pendingDeviceSignIns.get(client)?.cancel?.();
  const { application, persistentCache } = await getMsalApplication(client);
  const accounts = await application.getTokenCache().getAllAccounts();
  for (const account of accounts) await application.getTokenCache().removeAccount(account);
  await persistentCache.clear();
  pendingDeviceSignIns.delete(client);
  return { authenticated: false, account: null };
}

async function getUserDataverseAccessToken(client) {
  const { application, config } = await getMsalApplication(client);
  const accounts = await application.getTokenCache().getAllAccounts();
  if (!accounts.length) {
    const error = new Error("Sign in with your Microsoft user account before using this authentication method.");
    error.status = 401;
    throw error;
  }
  try {
    const result = await application.acquireTokenSilent({
      account: accounts[0],
      scopes: userAuthScopes(config),
    });
    return { accessToken: result.accessToken, config };
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError || /interaction_required|invalid_grant/i.test(String(error?.message || ""))) {
      const authError = new Error("Your Microsoft sign-in has expired or requires interaction. Sign in again.");
      authError.status = 401;
      throw authError;
    }
    throw error;
  }
}

function psString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildPowerPlatformBootstrapScript(client, authMethod = currentAuthMethod()) {
  const envPath = path.join(getClientPath(client), ".env");
  const targetA = `Assurance/${client}/dataverseapi`;
  const targetB = `Assurance/${client}/pp`;
  const commonScript = `
$ErrorActionPreference = 'Stop'
$envPath = ${psString(envPath)}
$values = @{}
foreach ($rawLine in Get-Content -LiteralPath $envPath) {
  $line = $rawLine.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $idx = $line.IndexOf('=')
    $key = $line.Substring(0, $idx).Trim()
    $val = $line.Substring($idx + 1).Trim().Trim('"')
    $values[$key] = $val
  }
}
$env:POWERPLATFORM_URL = $values['PP_ENVIRONMENT_URL']
$env:POWERPLATFORM_CLIENT_ID = if (${normalizeAuthMethod(authMethod) === AUTH_METHOD_USER ? "$true" : "$false"}) { $values['PP_USER_CLIENT_ID'] } else { $values['PP_CLIENT_ID'] }
$env:POWERPLATFORM_TENANT_ID = $values['PP_TENANT_ID']
`;

  if (normalizeAuthMethod(authMethod) === AUTH_METHOD_USER) {
    return `${commonScript}
Remove-Item Env:POWERPLATFORM_CLIENT_SECRET -ErrorAction SilentlyContinue
`;
  }

  return `${commonScript}
$source = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class AssuranceCredentialReader {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct CREDENTIAL {
    public UInt32 Flags;
    public UInt32 Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public UInt32 CredentialBlobSize;
    public IntPtr CredentialBlob;
    public UInt32 Persist;
    public UInt32 AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool CredRead(string target, UInt32 type, UInt32 reservedFlag, out IntPtr credentialPtr);
  [DllImport("advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]
  private static extern void CredFree(IntPtr buffer);
  public static string ReadPassword(string target) {
    IntPtr credPtr;
    if (!CredRead(target, 1, 0, out credPtr)) {
      throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    try {
      CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));
      if (cred.CredentialBlob == IntPtr.Zero || cred.CredentialBlobSize == 0) return "";
      return Marshal.PtrToStringUni(cred.CredentialBlob, (int)cred.CredentialBlobSize / 2);
    }
    finally {
      CredFree(credPtr);
    }
  }
}
'@
Add-Type -TypeDefinition $source
$secret = $null
foreach ($target in @(${psString(targetA)}, ${psString(targetB)})) {
  try {
    $candidate = [AssuranceCredentialReader]::ReadPassword($target)
    if (-not [string]::IsNullOrWhiteSpace($candidate)) {
      $secret = $candidate
      break
    }
  } catch {}
}
if ([string]::IsNullOrWhiteSpace($secret)) {
  throw 'No Dataverse app secret found in Windows Credential Manager.'
}
$env:POWERPLATFORM_CLIENT_ID = $values['PP_CLIENT_ID']
$env:POWERPLATFORM_CLIENT_SECRET = $secret
`;
}

function buildPowerPlatformScript(client, args) {
  const argsLiteral = args.map(psString).join(", ");

  return `
${buildPowerPlatformBootstrapScript(client, currentAuthMethod())}
$commandArgs = @(${argsLiteral})
& mcp-pp-cli @commandArgs
exit $LASTEXITCODE
`;
}

function buildDataverseGetScript(client, apiPath) {
  return `
${buildPowerPlatformBootstrapScript(client, AUTH_METHOD_APP_REG)}
$baseUrl = $values['PP_ENVIRONMENT_URL'].TrimEnd('/')
$tenantId = $values['PP_TENANT_ID']
$clientId = $values['PP_CLIENT_ID']
$apiPath = ${psString(apiPath)}
$token = Invoke-RestMethod -Method Post -Uri "https://login.microsoftonline.com/$tenantId/oauth2/v2.0/token" -Body @{
  grant_type = 'client_credentials'
  client_id = $clientId
  client_secret = $secret
  scope = "$baseUrl/.default"
}
$headers = @{
  Authorization = "Bearer $($token.access_token)"
  Accept = 'application/json'
  'OData-MaxVersion' = '4.0'
  'OData-Version' = '4.0'
  Prefer = 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"'
}
$response = Invoke-RestMethod -Method Get -Uri "$baseUrl/$apiPath" -Headers $headers
$response | ConvertTo-Json -Depth 100
`;
}

async function runPowerPlatform(client, args) {
  const clientPath = getClientPath(client);
  await fsp.access(path.join(clientPath, ".env"));
  if (currentAuthMethod() === AUTH_METHOD_USER) {
    validateUserAuthConfig(await getDataverseEnvironmentConfig(client));
  }

  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      buildPowerPlatformScript(client, args),
    ], {
      cwd: clientPath,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", data => { stdout += data.toString(); });
    child.stderr.on("data", data => { stderr += data.toString(); });
    child.on("error", reject);
    child.on("close", code => {
      if (code !== 0) {
        const error = new Error(stderr || stdout || `Power Platform command failed with code ${code}.`);
        error.status = 502;
        error.details = { code, stdout, stderr, args };
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function runPowerShellScript(script, cwd = ROOT) {
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script,
    ], {
      cwd,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", data => { stdout += data.toString(); });
    child.stderr.on("data", data => { stderr += data.toString(); });
    child.on("error", reject);
    child.on("close", code => {
      if (code !== 0) {
        const error = new Error(stderr || stdout || `PowerShell command failed with code ${code}.`);
        error.status = 502;
        error.details = { code, stdout, stderr };
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

async function runDataverseGet(client, apiPath) {
  const clientPath = getClientPath(client);
  await fsp.access(path.join(clientPath, ".env"));

  if (!String(apiPath || "").startsWith("api/data/v9.2/")) {
    const error = new Error("Invalid Dataverse API path.");
    error.status = 400;
    throw error;
  }

  if (currentAuthMethod() === AUTH_METHOD_USER) {
    const { accessToken, config } = await getUserDataverseAccessToken(client);
    const response = await fetch(`${config.environmentUrl}/${apiPath}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        "OData-MaxVersion": "4.0",
        "OData-Version": "4.0",
        Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"',
      },
    });
    if (!response.ok) {
      const detail = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 1000);
      const error = new Error(`Dataverse user request failed with HTTP ${response.status}${detail ? `: ${detail}` : "."}`);
      error.status = response.status === 401 || response.status === 403 ? response.status : 502;
      throw error;
    }
    return response.json();
  }

  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      buildDataverseGetScript(client, apiPath),
    ], {
      cwd: clientPath,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", data => { stdout += data.toString(); });
    child.stderr.on("data", data => { stderr += data.toString(); });
    child.on("error", reject);
    child.on("close", code => {
      if (code !== 0) {
        const error = new Error(stderr || stdout || `Dataverse request failed with code ${code}.`);
        error.status = 502;
        error.details = { code, stdout, stderr, apiPath };
        reject(error);
        return;
      }
      resolve(parseJsonCommand({ stdout, stderr }));
    });
  });
}

function parseJsonCommand(result) {
  const trimmed = result.stdout.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}

function percent(part, total) {
  if (!total) return "n/a";
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function slugify(value) {
  return String(value || "solution")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "solution";
}

function markdownCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|") || "none reported";
}

function firstLine(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function wrapDiagramText(value, maxChars = 42) {
  const words = firstLine(value).split(" ").filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let index = 0; index < word.length; index += maxChars) {
        lines.push(word.slice(index, index + maxChars));
      }
      continue;
    }

    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) lines.push(current);
  return lines.length ? lines : ["Unknown"];
}

function svgTextBlock(lines, x, y, options = {}) {
  const size = options.size || 14;
  const lineHeight = options.lineHeight || 17;
  const weight = options.weight ? ` font-weight="${options.weight}"` : "";
  const fill = options.fill || "#1f2933";
  const anchor = options.anchor || "middle";
  const tspans = lines.map((line, index) => {
    const dy = index === 0 ? 0 : lineHeight;
    return `<tspan x="${x}" dy="${dy}">${escapeHtml(line)}</tspan>`;
  }).join("");
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${fill}"${weight}>${tspans}</text>`;
}

function diagramSvg(title, nodes) {
  const titleLines = wrapDiagramText(title, 52);
  const width = 760;
  const nodeHeight = 58;
  const top = 68;
  const gap = 26;
  const height = Math.max(180, top + nodes.length * (nodeHeight + gap) + 34);
  const blocks = nodes.map((node, index) => {
    const y = top + index * (nodeHeight + gap);
    const nodeLines = wrapDiagramText(node, 46).slice(0, 3);
    const textY = y + 23 - ((nodeLines.length - 1) * 8);
    const arrow = index < nodes.length - 1
      ? `<line x1="380" y1="${y + nodeHeight}" x2="380" y2="${y + nodeHeight + gap - 8}" stroke="#667085" stroke-width="2"/><path d="M374 ${y + nodeHeight + gap - 8} L386 ${y + nodeHeight + gap - 8} L380 ${y + nodeHeight + gap}" fill="#667085"/>`
      : "";
    return `
      <rect x="170" y="${y}" width="420" height="${nodeHeight}" rx="6" fill="#ffffff" stroke="#98a2b3"/>
      ${svgTextBlock(nodeLines, 380, textY)}
      ${arrow}`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f6f7f9"/>
  ${svgTextBlock(titleLines.slice(0, 2), 380, 30, { size: 18, weight: 700 })}
  <g font-family="Segoe UI, Arial, sans-serif">${blocks}
  </g>
</svg>
`;
}

function figJamSvg(title, nodes) {
  const width = 980;
  const nodeWidth = 300;
  const nodeMinHeight = 82;
  const x = 340;
  const top = 96;
  const gap = 38;
  const titleLines = wrapDiagramText(title, 58);
  const preparedNodes = nodes.map((node, index) => {
    const lines = wrapDiagramText(node, 34).slice(0, 4);
    const height = Math.max(nodeMinHeight, 34 + lines.length * 18);
    const accent = index === 0 ? "#146c63" : index === nodes.length - 1 ? "#667085" : "#4d7cfe";
    const fill = index === 0 ? "#e4f3f1" : index === nodes.length - 1 ? "#f2f4f7" : "#eef4ff";
    return { lines, height, accent, fill };
  });
  let cursor = top;
  const blocks = preparedNodes.map((node, index) => {
    const y = cursor;
    cursor += node.height + gap;
    const textY = y + 34 - ((node.lines.length - 1) * 8);
    const arrowY1 = y + node.height;
    const arrowY2 = y + node.height + gap - 12;
    const arrow = index < preparedNodes.length - 1
      ? `<line x1="${x + nodeWidth / 2}" y1="${arrowY1}" x2="${x + nodeWidth / 2}" y2="${arrowY2}" stroke="#475467" stroke-width="3" stroke-linecap="round"/>
      <path d="M${x + nodeWidth / 2 - 8} ${arrowY2} L${x + nodeWidth / 2 + 8} ${arrowY2} L${x + nodeWidth / 2} ${arrowY2 + 12} Z" fill="#475467"/>`
      : "";
    return `
      <rect x="${x}" y="${y}" width="${nodeWidth}" height="${node.height}" rx="10" fill="${node.fill}" stroke="${node.accent}" stroke-width="3"/>
      <rect x="${x}" y="${y}" width="10" height="${node.height}" rx="5" fill="${node.accent}"/>
      ${svgTextBlock(node.lines, x + nodeWidth / 2 + 6, textY, { size: 16, lineHeight: 18 })}
      ${arrow}`;
  }).join("");
  const height = Math.max(240, cursor + 24);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <title>${escapeHtml(title)}</title>
  <g font-family="Inter, Segoe UI, Arial, sans-serif">
    ${svgTextBlock(titleLines.slice(0, 2), width / 2, 44, { size: 24, weight: 700, fill: "#101828" })}
    ${blocks}
  </g>
</svg>
`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeHeaderValue(value) {
  return String(value ?? "").replace(/[\r\n"]/g, "_");
}

function resolveOutputPath(filePath) {
  if (!filePath) {
    const error = new Error("Output path is required.");
    error.status = 400;
    throw error;
  }

  const resolved = path.resolve(String(filePath));
  const relative = path.relative(CLIENTS_DIR, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    const error = new Error("Output path is outside the client workspace.");
    error.status = 403;
    throw error;
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!OUTPUT_FILE_TYPES.has(ext)) {
    const error = new Error("Output file type cannot be opened in the app.");
    error.status = 415;
    throw error;
  }

  return { resolved, relative: relative.replace(/\\/g, "/"), type: OUTPUT_FILE_TYPES.get(ext) };
}

function describeOutputFile(file) {
  const filePath = typeof file === "string" ? file : file.path;
  const output = resolveOutputPath(filePath);
  return {
    name: typeof file === "string" ? path.basename(output.resolved) : file.name || path.basename(output.resolved),
    type: typeof file === "string" ? output.type.label : file.type || output.type.label,
    path: output.resolved,
    relativePath: output.relative,
    url: `/api/outputs/file?path=${encodeURIComponent(output.resolved)}`,
    copyable: typeof file === "string" ? true : file.copyable !== false,
  };
}

function buildOutputList(files) {
  const seen = new Set();
  const outputs = [];
  for (const file of files.filter(Boolean)) {
    const output = describeOutputFile(file);
    const key = output.path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    outputs.push(output);
  }
  return outputs;
}

function mermaidLabel(value) {
  return firstLine(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, "'");
}

function mermaidForFlow(definition) {
  const trigger = definition.summary?.trigger;
  const actions = definition.summary?.actions || [];
  const lines = ["flowchart TD"];
  lines.push(`  T["${mermaidLabel(`Trigger: ${trigger?.name || trigger?.type || "Unknown"}`)}"]`);
  let previous = "T";
  actions.forEach((action, index) => {
    const id = `A${index + 1}`;
    lines.push(`  ${id}["${mermaidLabel(`${action.name || `Action ${index + 1}`}: ${action.type || "Action"}`)}"]`);
    lines.push(`  ${previous} --> ${id}`);
    previous = id;
  });
  lines.push(`  ${previous} --> E["End"]`);
  return lines.join("\n");
}

function diagramNodesForFlow(definition) {
  const trigger = definition.summary?.trigger;
  const actions = definition.summary?.actions || [];
  return [
    `Trigger: ${trigger?.name || trigger?.type || "Unknown"}`,
    ...actions.map(action => `${action.name || "Action"}: ${action.type || "Action"}`),
    "End",
  ];
}

function countExpectedDailyRuns(flow, start, end) {
  const recurrence = flow.definition?.summary?.trigger?.recurrence;
  if (!recurrence || recurrence.frequency !== "Day") return null;

  const interval = Number(recurrence.interval || 1);
  const scheduleStart = new Date(recurrence.startTime || flow.createdOn || start.toISOString());
  if (Number.isNaN(scheduleStart.getTime())) return null;

  let expected = 0;
  const cursor = new Date(scheduleStart);
  while (cursor < start) {
    cursor.setUTCDate(cursor.getUTCDate() + interval);
  }
  while (cursor < end) {
    expected += 1;
    cursor.setUTCDate(cursor.getUTCDate() + interval);
  }
  return expected;
}

function rateFlow(flow, expectedRuns) {
  if (flow.state !== "Activated") return "Unhealthy";
  if (expectedRuns !== null && expectedRuns > 0 && flow.totalRuns < expectedRuns) return "Unhealthy";
  if (flow.totalRuns === 0) return expectedRuns && expectedRuns > 0 ? "Unhealthy" : "Warning";
  if (flow.successRate < 0.8) return "Unhealthy";
  if (flow.failed > 0 || flow.successRate < 0.95) return "Warning";
  return "Healthy";
}

function buildReport({ client, solution, start, end, generatedAt, flows, limitations }) {
  const lines = [];
  lines.push(`# ${solution} Cloud Flow Health Report`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution unique name: ${solution}`);
  lines.push(`Report generated: ${generatedAt.toISOString()}`);
  lines.push(`Reporting window: ${start.toISOString()} to ${end.toISOString()}`);
  lines.push("");
  lines.push("## Executive Summary");
  lines.push("");
  lines.push("| Flow | Runs | Success Rate | Failure Rate | Run Rate | Health |");
  lines.push("| --- | ---: | ---: | ---: | --- | --- |");
  for (const flow of flows) {
    lines.push(`| ${flow.name.replace(/\|/g, "\\|")} | ${flow.totalRuns} | ${percent(flow.succeeded, flow.totalRuns)} | ${percent(flow.failed, flow.totalRuns)} | ${flow.runRate} | ${flow.health} |`);
  }
  lines.push("");
  lines.push("## Flow Findings");
  for (const flow of flows) {
    lines.push("");
    lines.push(`### ${flow.name}`);
    lines.push("");
    lines.push("Metadata:");
    lines.push(`- Flow ID: \`${flow.flowId}\``);
    lines.push(`- State: ${flow.state}`);
    lines.push(`- Managed: ${flow.isManaged ? "Yes" : "No"}`);
    lines.push(`- Created: ${flow.createdOn || "Unknown"}`);
    lines.push(`- Modified: ${flow.modifiedOn || "Unknown"}`);
    lines.push(`- Trigger: ${flow.triggerDescription}`);
    lines.push(`- Connectors: ${flow.connectors.length ? flow.connectors.join(", ") : "None returned"}`);
    lines.push(`- Explicit error handling detected: ${flow.hasErrorHandling ? "Yes" : "No"}`);
    lines.push("");
    lines.push("Run health:");
    lines.push(`- Runs in reporting window: ${flow.totalRuns}`);
    lines.push(`- Succeeded: ${flow.succeeded}`);
    lines.push(`- Failed: ${flow.failed}`);
    lines.push(`- Cancelled/running/other: ${flow.other}`);
    lines.push(`- Success rate: ${percent(flow.succeeded, flow.totalRuns)}`);
    lines.push(`- Failure rate: ${percent(flow.failed, flow.totalRuns)}`);
    lines.push(`- Latest returned run: ${flow.latestRun || "None"}`);
    if (flow.failureMessages.length) {
      lines.push(`- Failure summary: ${flow.failureMessages.join("; ")}`);
    }
    lines.push("");
    lines.push(`Run-frequency assessment: ${flow.runRate}`);
    lines.push("");
    lines.push(`Health rating: ${flow.health}`);
    if (flow.observations.length) {
      lines.push("");
      lines.push("Observations:");
      for (const observation of flow.observations) {
        lines.push(`- ${observation}`);
      }
    }
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("Commands used:");
  lines.push("- `mcp-pp-cli --json --no-cache solution components <solution>`");
  lines.push("- `mcp-pp-cli --json --no-cache flow list --max 500 --include-system`");
  lines.push("- `mcp-pp-cli --json --no-cache flow definition <flow-id> --summary`");
  lines.push("- `mcp-pp-cli --json --no-cache flow runs <flow-id> --started-after <start> --started-before <end> --max 500`");
  lines.push("");
  lines.push("Authentication source:");
  lines.push("- Non-secret environment/client values from `client-folder/<client>/.env`");
  lines.push(currentAuthMethod() === AUTH_METHOD_USER
    ? "- Delegated Microsoft user token acquired interactively and read from the encrypted local MSAL cache"
    : "- Dataverse application secret read in memory from Windows Credential Manager");
  if (limitations.length) {
    lines.push("");
    lines.push("Limitations:");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function listClients() {
  const entries = await fsp.readdir(CLIENTS_DIR, { withFileTypes: true });
  const clients = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const clientPath = path.join(CLIENTS_DIR, entry.name);
    const environments = [];
    const rootEnvPath = path.join(clientPath, ".env");
    if (fs.existsSync(rootEnvPath)) {
      const env = await parseEnvFile(rootEnvPath);
      environments.push({
        name: entry.name,
        ref: entry.name,
        hasPowerPlatform: Boolean(env.PP_ENVIRONMENT_URL && env.PP_TENANT_ID && (env.PP_CLIENT_ID || env.PP_USER_CLIENT_ID)),
        supportsAppRegistrationAuth: Boolean(env.PP_ENVIRONMENT_URL && env.PP_CLIENT_ID && env.PP_TENANT_ID),
        supportsUserAuth: Boolean(env.PP_ENVIRONMENT_URL && env.PP_TENANT_ID && env.PP_USER_CLIENT_ID),
        hasGitHub: Boolean(env.GITHUB_HOST && env.GITHUB_OWNER),
        environmentUrl: env.PP_ENVIRONMENT_URL || "",
        tenantId: env.PP_TENANT_ID || "",
        clientId: env.PP_CLIENT_ID || "",
        userClientId: env.PP_USER_CLIENT_ID || "",
        githubHost: env.GITHUB_HOST || "",
        githubOwner: env.GITHUB_OWNER || "",
        githubRepo: env.GITHUB_REPO || "",
      });
    }

    const environmentEntries = await fsp.readdir(clientPath, { withFileTypes: true });
    for (const environmentEntry of environmentEntries) {
      if (!environmentEntry.isDirectory()) continue;
      if (!isSafeClientSegment(environmentEntry.name)) continue;
      const envPath = path.join(clientPath, environmentEntry.name, ".env");
      if (!fs.existsSync(envPath)) continue;
      const env = await parseEnvFile(envPath);
      environments.push({
        name: environmentEntry.name,
        ref: `${entry.name}/${environmentEntry.name}`,
        hasPowerPlatform: Boolean(env.PP_ENVIRONMENT_URL && env.PP_TENANT_ID && (env.PP_CLIENT_ID || env.PP_USER_CLIENT_ID)),
        supportsAppRegistrationAuth: Boolean(env.PP_ENVIRONMENT_URL && env.PP_CLIENT_ID && env.PP_TENANT_ID),
        supportsUserAuth: Boolean(env.PP_ENVIRONMENT_URL && env.PP_TENANT_ID && env.PP_USER_CLIENT_ID),
        hasGitHub: Boolean(env.GITHUB_HOST && env.GITHUB_OWNER),
        environmentUrl: env.PP_ENVIRONMENT_URL || "",
        tenantId: env.PP_TENANT_ID || "",
        clientId: env.PP_CLIENT_ID || "",
        userClientId: env.PP_USER_CLIENT_ID || "",
        githubHost: env.GITHUB_HOST || "",
        githubOwner: env.GITHUB_OWNER || "",
        githubRepo: env.GITHUB_REPO || "",
      });
    }

    if (!environments.length) continue;
    environments.sort((a, b) => a.name.localeCompare(b.name));
    clients.push({
      name: entry.name,
      environments,
      hasPowerPlatform: environments.some(environment => environment.hasPowerPlatform),
      hasGitHub: environments.some(environment => environment.hasGitHub),
    });
  }
  return clients.sort((a, b) => a.name.localeCompare(b.name));
}

function getSkillAvailability(skill) {
  if (!skill.skillPath) {
    return {
      available: true,
      availabilityLabel: "Ready",
      availabilityMessage: "",
    };
  }

  const relativePath = path.relative(ROOT, skill.skillPath);
  if (fs.existsSync(skill.skillPath)) {
    return {
      available: true,
      availabilityLabel: "Ready",
      availabilityMessage: `Backed by ${relativePath}`,
    };
  }

  return {
    available: false,
    availabilityLabel: "Unavailable",
    availabilityMessage: `Missing backing skill file: ${relativePath}`,
  };
}

function getSkillDefinition(skillId) {
  return APP_SKILLS.find(skill => skill.id === skillId);
}

async function listSkills() {
  return APP_SKILLS.map(({ skillPath, ...skill }) => ({
    ...skill,
    ...getSkillAvailability({ ...skill, skillPath }),
  }));
}

async function listSolutionsForClient(client) {
  assertClientName(client);
  const payload = parseJsonCommand(await runPowerPlatform(client, [
    "--json", "--no-cache", "solution", "list",
  ]));
  return (payload.value || [])
    .filter(solution => solution.isvisible !== false)
    .map(solution => ({
      uniqueName: solution.uniquename,
      friendlyName: solution.friendlyname || solution.uniquename,
      solutionId: solution.solutionid,
      isManaged: Boolean(solution.ismanaged),
      version: solution.version || "",
      modifiedOn: solution.modifiedon || "",
      createdOn: solution.createdon || "",
    }))
    .sort((a, b) => a.friendlyName.localeCompare(b.friendlyName));
}

async function listAppsForClient(client) {
  assertClientName(client);
  const payload = parseJsonCommand(await runPowerPlatform(client, [
    "--json", "--no-cache", "app", "list", "--active-only", "--max", "200",
  ]));
  return (payload.apps || [])
    .map(app => ({
      appId: app.appmoduleid,
      name: app.name || app.uniquename || app.appmoduleid,
      uniqueName: app.uniquename || "",
      state: app.state || "",
      published: Boolean(app.published),
      modifiedOn: app.modifiedon || "",
      createdOn: app.createdon || "",
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function collectSolutionFlows(client, solution) {
  const [solutions, componentsPayload, flowListPayload] = await Promise.all([
    listSolutionsForClient(client),
    runPowerPlatform(client, ["--json", "--no-cache", "solution", "components", solution]).then(parseJsonCommand),
    runPowerPlatform(client, ["--json", "--no-cache", "flow", "list", "--max", "500", "--include-system"]).then(parseJsonCommand),
  ]);
  const solutionInfo = solutions.find(item => item.uniqueName === solution) || {
    uniqueName: solution,
    friendlyName: solution,
    solutionId: "",
    isManaged: false,
  };
  const workflowComponents = (componentsPayload.value || [])
    .filter(item => item.componenttype === 29 && item.objectid);
  const componentMap = new Map(workflowComponents.map(item => [
    String(item.objectid).toLowerCase(),
    item,
  ]));
  const flowMap = new Map((flowListPayload.flows || []).map(flow => [
    String(flow.workflowid).toLowerCase(),
    flow,
  ]));

  const flows = [];
  for (const component of workflowComponents) {
    const flowId = String(component.objectid).toLowerCase();
    const metadata = flowMap.get(flowId) || {
      workflowid: flowId,
      name: flowId,
      state: "Unknown",
    };
    const definition = parseJsonCommand(await runPowerPlatform(client, [
      "--json", "--no-cache", "flow", "definition", flowId, "--summary",
    ]));
    flows.push({
      flowId,
      component,
      metadata,
      definition,
      componentId: component.solutioncomponentid,
    });
  }

  return {
    solutionInfo,
    components: workflowComponents,
    componentMap,
    flows: flows.sort((a, b) => (a.definition.name || a.metadata.name || "").localeCompare(b.definition.name || b.metadata.name || "")),
  };
}

function normalizeGuid(value) {
  return String(value || "").replace(/[{}]/g, "").toLowerCase();
}

function localizedLabel(label, fallback = "") {
  return label?.UserLocalizedLabel?.Label
    || label?.LocalizedLabels?.[0]?.Label
    || fallback
    || "";
}

function formattedValue(record, field) {
  return record?.[`${field}@OData.Community.Display.V1.FormattedValue`] || record?.[field] || "";
}

function componentIncludesSubcomponents(component) {
  const behavior = component.rootcomponentbehavior;
  return behavior === null || behavior === undefined || Number(behavior) === 0;
}

function isLookupLikeAttribute(attribute) {
  return ["Lookup", "Customer", "Owner", "PartyList"].includes(attribute.attributeType);
}

function fieldTypeInfo(attribute) {
  const type = attribute.attributeType || "Unknown";
  const labels = {
    BigInt: "Whole number field",
    Boolean: "Two options field",
    CalendarRules: "Calendar rules field",
    Customer: "Customer lookup field",
    DateTime: "Date/time field",
    Decimal: "Decimal number field",
    Double: "Floating point number field",
    EntityName: "Entity name field",
    Integer: "Whole number field",
    Lookup: "Lookup field",
    ManagedProperty: "Managed property field",
    Memo: "Multiple lines of text field",
    Money: "Currency field",
    Owner: "Owner lookup field",
    PartyList: "Party list lookup field",
    Picklist: "Choice field",
    State: "State field",
    Status: "Status field",
    String: "Single line of text field",
    Uniqueidentifier: "Unique identifier field",
    Virtual: "Virtual field",
  };
  const label = labels[type] || `${type} field`;
  const color = isLookupLikeAttribute(attribute)
    ? "#b42318"
    : ["Picklist", "State", "Status", "Boolean"].includes(type)
      ? "#6941c6"
      : ["Integer", "BigInt", "Decimal", "Double", "Money"].includes(type)
        ? "#175cd3"
        : ["DateTime"].includes(type)
          ? "#a15c00"
          : "#067647";
  return { type, label, color };
}

function fieldTypeBadge(attribute, escape = markdownCell) {
  const info = fieldTypeInfo(attribute);
  const text = `${info.label} (${info.type})`;
  return `<span style="color:${info.color};font-weight:700">${escape(text)}</span>`;
}

function fieldTypeMarkdown(attribute) {
  const info = fieldTypeInfo(attribute);
  const text = `${info.label} (${info.type})`;
  return isLookupLikeAttribute(attribute)
    ? `**LOOKUP - ${markdownCell(text)}**`
    : markdownCell(text);
}

function summarizeRelationship(relationship, inclusion) {
  const from = `${relationship.referencingEntity || "unknown"}.${relationship.referencingAttribute || "unknown"}`;
  const to = `${relationship.referencedEntity || "unknown"}.${relationship.referencedAttribute || "unknown"}`;
  return `${relationship.schemaName || relationship.metadataId || "Unnamed relationship"} (${from} -> ${to}; ${inclusion})`;
}

function componentKey(type, objectId) {
  return `${Number(type)}:${normalizeGuid(objectId)}`;
}

function componentTypeName(type) {
  return ({
    20: "Security Role",
    24: "Form",
    26: "View",
    59: "Chart",
    60: "System Form",
    90: "Plugin Type",
    92: "Plugin Step",
    93: "Plugin Step Image",
  })[Number(type)] || COMPONENT_TYPE_NAMES[Number(type)] || `Component type ${type}`;
}

function isLocalSolutionSource(body) {
  return body.solutionSource === "local" || Boolean(body.localSolutionPath);
}

function cleanLocalPath(value) {
  return String(value || "").trim().replace(/^["']|["']$/g, "");
}

function isGuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

function parseXmlAttributes(text) {
  const attrs = {};
  const attrRegex = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = attrRegex.exec(text || "")) !== null) {
    attrs[match[1].toLowerCase()] = decodeXml(match[2] ?? match[3] ?? "");
  }
  return attrs;
}

function firstXmlText(xml, tagNames) {
  for (const tag of Array.isArray(tagNames) ? tagNames : [tagNames]) {
    const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(xml || "");
    if (match) return decodeXml(match[1].replace(/<[^>]+>/g, " "));
  }
  return "";
}

function firstLocalizedDescription(xml) {
  const match = /<LocalizedName\b([^>]*)>/i.exec(xml || "");
  if (!match) return "";
  return parseXmlAttributes(match[1]).description || "";
}

function booleanish(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (["1", "true", "yes"].includes(normalized)) return true;
  if (["0", "false", "no"].includes(normalized)) return false;
  return null;
}

async function readTextFile(filePath) {
  const buffer = await fsp.readFile(filePath);
  return buffer.toString("utf8").replace(/^\uFEFF/, "");
}

async function walkFiles(root, maxFiles = 10000) {
  const files = [];
  async function visit(current) {
    if (files.length >= maxFiles) return;
    const entries = await fsp.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await visit(fullPath);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
      if (files.length >= maxFiles) return;
    }
  }
  await visit(root);
  return files;
}

function localSolutionCacheName(filePath, stat) {
  const base = slugify(path.basename(filePath, path.extname(filePath)));
  return `${base}-${stat.size}-${Math.floor(stat.mtimeMs)}`;
}

async function resolveLocalSolutionRoot(client, rawPath) {
  const inputPath = cleanLocalPath(rawPath);
  if (!inputPath) {
    const error = new Error("Local solution ZIP or extracted folder path is required.");
    error.status = 400;
    throw error;
  }

  const resolved = path.resolve(inputPath);
  let stat;
  try {
    stat = await fsp.stat(resolved);
  } catch {
    const error = new Error(`Local solution path was not found: ${resolved}`);
    error.status = 400;
    throw error;
  }

  if (stat.isDirectory()) return resolved;

  if (!stat.isFile() || path.extname(resolved).toLowerCase() !== ".zip") {
    const error = new Error("Local solution source must be an extracted folder or a .zip file.");
    error.status = 400;
    throw error;
  }

  const cacheDir = path.join(getClientPath(client), LOCAL_SOLUTION_CACHE, localSolutionCacheName(resolved, stat));
  await fsp.mkdir(cacheDir, { recursive: true });
  const solutionXml = path.join(cacheDir, "solution.xml");
  try {
    await fsp.access(solutionXml);
    return cacheDir;
  } catch {
    await runPowerShellScript(`
$ErrorActionPreference = 'Stop'
Expand-Archive -LiteralPath ${psString(resolved)} -DestinationPath ${psString(cacheDir)} -Force
`, ROOT);
    return cacheDir;
  }
}

function parseLocalSolutionInfo(solutionXml, fallbackName) {
  const uniqueName = firstXmlText(solutionXml, "UniqueName") || slugify(fallbackName);
  return {
    uniqueName,
    friendlyName: firstLocalizedDescription(solutionXml) || firstXmlText(solutionXml, "FriendlyName") || uniqueName,
    solutionId: "",
    isManaged: booleanish(firstXmlText(solutionXml, "Managed")) || false,
    version: firstXmlText(solutionXml, "Version") || "",
    source: "local-solution-package",
  };
}

function parseLocalSolutionComponents(solutionXml, solutionUniqueName) {
  const components = [];
  let index = 0;
  const regex = /<RootComponent\b([^>]*)\/?>/gi;
  let match;
  while ((match = regex.exec(solutionXml || "")) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const componentType = Number(attrs.type || attrs.componenttype || 0);
    if (!componentType) continue;
    const rawId = normalizeGuid(attrs.id || attrs.objectid || "");
    const schemaName = attrs.schemaname || attrs.schema || attrs.name || "";
    const objectid = rawId || schemaName || `local-component-${index}`;
    const solutioncomponentid = `local-${componentType}-${objectid}-${index}`;
    components.push({
      solutioncomponentid,
      objectid,
      componenttype: componentType,
      rootcomponentbehavior: attrs.behavior ?? attrs.rootcomponentbehavior ?? null,
      schemaName,
      displayName: attrs.displayname || attrs.displaynameenglish || schemaName || objectid,
      solutionUniqueName,
      solutionUniqueNames: [solutionUniqueName],
      source: "local-solution-package",
    });
    index += 1;
  }
  return components;
}

function localAttributeType(rawType) {
  const type = String(rawType || "").toLowerCase();
  if (type.includes("lookup") || type.includes("customer") || type.includes("owner")) return "Lookup";
  if (type.includes("picklist") || type.includes("choice") || type.includes("state") || type.includes("status")) return "Picklist";
  if (type.includes("memo") || type.includes("textarea") || type.includes("multiline")) return "Memo";
  if (type.includes("boolean") || type.includes("bit")) return "Boolean";
  if (type.includes("datetime") || type.includes("date")) return "DateTime";
  if (type.includes("money")) return "Money";
  if (type.includes("decimal")) return "Decimal";
  if (type.includes("double") || type.includes("float")) return "Double";
  if (type.includes("integer") || type.includes("int")) return "Integer";
  if (type.includes("primarykey") || type.includes("uniqueidentifier") || type.includes("guid")) return "Uniqueidentifier";
  if (type.includes("partylist")) return "PartyList";
  if (type.includes("image")) return "Image";
  if (type.includes("file")) return "File";
  return rawType ? "String" : "Unknown";
}

function parseLocalAttributeBlock(block) {
  const open = /^<attribute\b([^>]*)>/i.exec(block || "") || /^<Attribute\b([^>]*)>/i.exec(block || "");
  const attrs = parseXmlAttributes(open?.[1] || "");
  const logicalName = firstXmlText(block, ["LogicalName", "logicalname", "Name", "name"]) || attrs.physicalname || attrs.name || attrs.logicalname || "";
  if (!logicalName) return null;
  const rawType = firstXmlText(block, ["Type", "type", "AttributeType", "attributetype"]) || attrs.type || "";
  const customValue = firstXmlText(block, ["IsCustomField", "iscustomfield", "IsCustomAttribute", "iscustomattribute"]) || attrs.iscustomfield || attrs.iscustomattribute;
  const parsedCustom = booleanish(customValue);
  return {
    logicalName,
    schemaName: firstXmlText(block, ["SchemaName", "schemaname"]) || logicalName,
    displayName: firstLocalizedDescription(block) || firstXmlText(block, ["DisplayName", "displayname"]) || logicalName,
    attributeType: localAttributeType(rawType),
    type: rawType || "Unknown",
    metadataId: normalizeGuid(firstXmlText(block, ["MetadataId", "metadataid"]) || attrs.id || attrs.metadataid),
    isCustomAttribute: parsedCustom ?? false,
    source: "local-solution-package",
  };
}

function parseLocalTables(customizationsXml, components, solutionUniqueName) {
  const tables = [];
  const entityRegex = /<Entity\b[^>]*>[\s\S]*?<\/Entity>/gi;
  let match;
  while ((match = entityRegex.exec(customizationsXml || "")) !== null) {
    const block = match[0];
    const logicalName = firstXmlText(block, ["Name", "name", "LogicalName", "logicalname"]);
    if (!logicalName) continue;
    const parsedCustom = booleanish(firstXmlText(block, ["IsCustomEntity", "iscustomentity"]));
    const attributes = [];
    const attributeRegex = /<attribute\b[^>]*>[\s\S]*?<\/attribute>/gi;
    let attributeMatch;
    while ((attributeMatch = attributeRegex.exec(block)) !== null) {
      const attribute = parseLocalAttributeBlock(attributeMatch[0]);
      if (attribute) attributes.push(attribute);
    }
    tables.push({
      logicalName,
      displayName: firstLocalizedDescription(block) || logicalName,
      schemaName: firstXmlText(block, ["SchemaName", "schemaname"]) || logicalName,
      isCustomEntity: parsedCustom ?? false,
      componentBehavior: "local solution package",
      customColumns: attributes.filter(attribute => attribute.isCustomAttribute),
      ootbColumns: attributes.filter(attribute => !attribute.isCustomAttribute).map(attribute => ({
        ...attribute,
        lookupLike: isLookupLikeAttribute(attribute),
        includedRelationships: [],
        dependencies: [],
      })),
      customRelationships: [],
      relationships: [],
      solutionUniqueName,
    });
  }

  const existingTableComponents = new Set(components
    .filter(component => Number(component.componenttype) === 1)
    .map(component => String(component.schemaName || component.objectid || "").toLowerCase()));
  for (const table of tables) {
    if (existingTableComponents.has(table.logicalName.toLowerCase())) continue;
    components.push({
      solutioncomponentid: `local-1-${table.logicalName}`,
      objectid: table.logicalName,
      componenttype: 1,
      rootcomponentbehavior: null,
      schemaName: table.logicalName,
      displayName: table.displayName,
      solutionUniqueName,
      solutionUniqueNames: [solutionUniqueName],
      source: "local-solution-package",
    });
  }

  return tables;
}

function localFlowSummaryFromDefinition(definition) {
  const triggers = Object.entries(definition?.triggers || {});
  const actions = Object.entries(definition?.actions || {}).map(([name, action]) => ({
    name,
    type: action?.type || "Action",
    runAfter: Object.keys(action?.runAfter || {}),
  }));
  const connectors = [...new Set(actions
    .map(action => String(action.type || ""))
    .filter(Boolean))];
  return {
    trigger: triggers[0]
      ? { name: triggers[0][0], type: triggers[0][1]?.type || "Trigger", recurrence: triggers[0][1]?.recurrence }
      : { name: "Unknown", type: "Unknown" },
    triggerInfo: triggers.length ? `${triggers[0][0]} (${triggers[0][1]?.type || "Trigger"})` : "No trigger returned in package",
    actions,
    connectors,
    customApisCalled: [],
    tablesModified: [],
    hasLoops: actions.some(action => /foreach|until|scope/i.test(action.type)),
    hasConditions: actions.some(action => /if|switch|condition/i.test(action.type)),
    hasErrorHandling: actions.some(action => action.runAfter.length),
  };
}

function localFlowDefinitionFromJson(filePath, json) {
  const properties = json.properties || json;
  const rawDefinition = properties.definition || json.definition || {};
  const definition = typeof rawDefinition === "string"
    ? JSON.parse(rawDefinition)
    : rawDefinition;
  const id = normalizeGuid(properties.workflowid || properties.workflowId || json.workflowid || path.basename(filePath, path.extname(filePath)));
  const name = properties.displayName || properties.name || json.displayName || json.name || id || path.basename(filePath, path.extname(filePath));
  return {
    flowId: id || slugify(name),
    metadata: {
      workflowid: id,
      name,
      state: properties.state || json.state || "Unknown",
      isManaged: Boolean(properties.isManaged || json.isManaged),
      primaryEntity: properties.primaryEntity || "",
    },
    definition: {
      name,
      state: properties.state || json.state || "Unknown",
      isManaged: Boolean(properties.isManaged || json.isManaged),
      createdOn: properties.createdTime || properties.createdon || "",
      modifiedOn: properties.lastModifiedTime || properties.modifiedon || "",
      primaryEntity: properties.primaryEntity || "",
      description: properties.description || "",
      type: "Cloud flow",
      category: properties.category ?? 5,
      summary: localFlowSummaryFromDefinition(definition),
    },
  };
}

function localFlowDefinitionFromXml(filePath, xml) {
  const id = normalizeGuid(firstXmlText(xml, ["WorkflowId", "workflowid"]) || path.basename(filePath, path.extname(filePath)));
  const name = firstXmlText(xml, ["Name", "name"]) || firstLocalizedDescription(xml) || id || path.basename(filePath, path.extname(filePath));
  const state = firstXmlText(xml, ["StateCode", "statecode", "State", "state"]) || "Unknown";
  return {
    flowId: id || slugify(name),
    metadata: {
      workflowid: id,
      name,
      state,
      isManaged: false,
      primaryEntity: firstXmlText(xml, ["PrimaryEntity", "primaryentity"]),
    },
    definition: {
      name,
      state,
      isManaged: false,
      createdOn: "",
      modifiedOn: "",
      primaryEntity: firstXmlText(xml, ["PrimaryEntity", "primaryentity"]),
      description: firstXmlText(xml, ["Description", "description"]),
      type: "Workflow",
      category: Number(firstXmlText(xml, ["Category", "category"])) || 0,
      summary: {
        trigger: { name: "Package metadata", type: "Workflow" },
        triggerInfo: "Workflow metadata was read from the local solution package.",
        actions: [],
        connectors: [],
        customApisCalled: [],
        tablesModified: [],
        hasLoops: false,
        hasConditions: false,
        hasErrorHandling: false,
      },
    },
  };
}

async function parseLocalFlows(files, components, solutionInfo) {
  const workflowFiles = files.filter(file => /[\\/]Workflows[\\/]/i.test(file) && /\.(json|xml)$/i.test(file));
  const componentMap = new Map(components
    .filter(component => Number(component.componenttype) === 29)
    .map(component => [normalizeGuid(component.objectid || component.schemaName), component]));
  const flows = [];
  for (const file of workflowFiles) {
    try {
      const text = await readTextFile(file);
      const flow = path.extname(file).toLowerCase() === ".json"
        ? localFlowDefinitionFromJson(file, JSON.parse(text))
        : localFlowDefinitionFromXml(file, text);
      const component = componentMap.get(normalizeGuid(flow.flowId)) || {
        solutioncomponentid: `local-29-${flow.flowId}`,
        objectid: flow.flowId,
        componenttype: 29,
        rootcomponentbehavior: null,
        schemaName: flow.definition.name,
        displayName: flow.definition.name,
        solutionUniqueName: solutionInfo.uniqueName,
        solutionUniqueNames: [solutionInfo.uniqueName],
        source: "local-solution-package",
      };
      flow.component = component;
      flow.componentId = component.solutioncomponentid;
      flows.push(flow);
    } catch {
      // Ignore individual workflow files that are not parseable exports.
    }
  }
  return flows.sort((a, b) => (a.definition.name || "").localeCompare(b.definition.name || ""));
}

function localWebResourceType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if ([".js", ".mjs"].includes(ext)) return 3;
  if ([".html", ".htm"].includes(ext)) return 1;
  if (ext === ".css") return 2;
  return 0;
}

function parseLocalWebResources(files, components) {
  const byComponentName = components
    .filter(component => Number(component.componenttype) === 61)
    .map(component => ({
      webresourceid: normalizeGuid(component.objectid),
      name: component.schemaName || component.displayName || component.objectid,
      displayname: component.displayName || component.schemaName || component.objectid,
      webresourcetype: localWebResourceType(component.schemaName || component.displayName || ""),
      ismanaged: false,
    }));
  const fromFiles = files
    .filter(file => /[\\/]WebResources[\\/]/i.test(file))
    .map(file => ({
      webresourceid: normalizeGuid(path.basename(file, path.extname(file))),
      name: path.relative(path.dirname(path.dirname(file)), file).replace(/\\/g, "/"),
      displayname: path.basename(file),
      webresourcetype: localWebResourceType(file),
      ismanaged: false,
    }));
  return [...byComponentName, ...fromFiles];
}

async function loadLocalSolutionPackage(client, rawPath) {
  assertClientName(client);
  const root = await resolveLocalSolutionRoot(client, rawPath);
  const files = await walkFiles(root);
  const solutionXmlPath = files.find(file => path.basename(file).toLowerCase() === "solution.xml");
  const customizationsXmlPath = files.find(file => path.basename(file).toLowerCase() === "customizations.xml");
  if (!solutionXmlPath) {
    const error = new Error("The local package does not contain solution.xml.");
    error.status = 400;
    throw error;
  }
  const solutionXml = await readTextFile(solutionXmlPath);
  const solutionInfo = parseLocalSolutionInfo(solutionXml, path.basename(root));
  const components = parseLocalSolutionComponents(solutionXml, solutionInfo.uniqueName);
  const customizationsXml = customizationsXmlPath ? await readTextFile(customizationsXmlPath) : "";
  const tables = parseLocalTables(customizationsXml, components, solutionInfo.uniqueName);
  const flows = await parseLocalFlows(files, components, solutionInfo);
  const webResources = parseLocalWebResources(files, components);
  return {
    root,
    files,
    solutionInfo,
    components,
    tables,
    flows,
    webResources,
    sourceDescription: `Local solution package: ${root}`,
  };
}

function dependencyTypeName(type) {
  return ({
    0: "None",
    1: "Solution internal",
    2: "Published",
    4: "Unpublished",
  })[Number(type)] || `Dependency type ${type ?? "unknown"}`;
}

function dependencyItemLabel(item) {
  return item.dependentName || `${item.dependentComponentTypeName} ${item.dependentObjectId}`;
}

async function getDependencyComponentDetails(client, item) {
  const id = item.dependentObjectId;
  const type = Number(item.dependentComponentType);
  if (!id) return null;

  if (type === 1) {
    const entity = await runDataverseGet(client, `api/data/v9.2/EntityDefinitions(${id})?$select=LogicalName,SchemaName,DisplayName,IsCustomEntity`);
    return {
      name: `${localizedLabel(entity.DisplayName, entity.LogicalName)} (${entity.LogicalName || id})`,
      isCustom: Boolean(entity.IsCustomEntity),
      isManaged: null,
    };
  }
  if ([24, 60].includes(type)) {
    const form = await runDataverseGet(client, `api/data/v9.2/systemforms(${id})?$select=name,type,objecttypecode,ismanaged`);
    return {
      name: form.name || id,
      detail: form.objecttypecode ? `Table: ${form.objecttypecode}` : "",
      isManaged: Boolean(form.ismanaged),
    };
  }
  if (type === 26) {
    const view = await runDataverseGet(client, `api/data/v9.2/savedqueries(${id})?$select=name,returnedtypecode,ismanaged`);
    return {
      name: view.name || id,
      detail: view.returnedtypecode ? `Table: ${view.returnedtypecode}` : "",
      isManaged: Boolean(view.ismanaged),
    };
  }
  if (type === 29) {
    const workflow = await runDataverseGet(client, `api/data/v9.2/workflows(${id})?$select=name,category,primaryentity,ismanaged`);
    return {
      name: workflow.name || id,
      detail: workflow.primaryentity ? `Primary table: ${workflow.primaryentity}` : "",
      isManaged: Boolean(workflow.ismanaged),
    };
  }
  if (type === 59) {
    const chart = await runDataverseGet(client, `api/data/v9.2/savedqueryvisualizations(${id})?$select=name,primaryentitytypecode,ismanaged`);
    return {
      name: chart.name || id,
      detail: chart.primaryentitytypecode ? `Table: ${chart.primaryentitytypecode}` : "",
      isManaged: Boolean(chart.ismanaged),
    };
  }
  if (type === 61) {
    const resource = await runDataverseGet(client, `api/data/v9.2/webresourceset(${id})?$select=name,displayname,webresourcetype,ismanaged`);
    return {
      name: resource.displayname || resource.name || id,
      detail: resource.name || "",
      isManaged: Boolean(resource.ismanaged),
    };
  }
  if (type === 80) {
    const app = await runDataverseGet(client, `api/data/v9.2/appmodules(${id})?$select=name,uniquename,ismanaged`);
    return {
      name: app.name || app.uniquename || id,
      detail: app.uniquename || "",
      isManaged: Boolean(app.ismanaged),
    };
  }
  if (type === 91) {
    const assembly = await runDataverseGet(client, `api/data/v9.2/pluginassemblies(${id})?$select=name,ismanaged`);
    return {
      name: assembly.name || id,
      isManaged: Boolean(assembly.ismanaged),
    };
  }
  if (type === 92) {
    const step = await runDataverseGet(client, `api/data/v9.2/sdkmessageprocessingsteps(${id})?$select=name,stage,mode,statuscode`);
    return {
      name: step.name || id,
      detail: `Stage: ${step.stage ?? "unknown"}; mode: ${step.mode ?? "unknown"}`,
      isManaged: null,
    };
  }

  return null;
}

async function enrichDependencyItems(client, items) {
  const cache = new Map();
  for (const item of items) {
    const key = componentKey(item.dependentComponentType, item.dependentObjectId);
    if (!cache.has(key)) {
      try {
        cache.set(key, await getDependencyComponentDetails(client, item));
      } catch {
        cache.set(key, null);
      }
    }
    const detail = cache.get(key);
    if (!detail) {
      item.developedEvidence = "Selected solution component";
      continue;
    }
    item.dependentName = detail.name || item.dependentName;
    item.dependentDetail = detail.detail || "";
    item.dependentManaged = detail.isManaged;
    item.developedEvidence = detail.isManaged === false
      ? "Unmanaged selected solution component"
      : detail.isCustom
        ? "Custom selected solution component"
        : "Selected solution component";
  }
}

async function collectOotbColumnDependencies(client, tables, solutionComponentIndex, limitations) {
  const columnsById = new Map();
  for (const table of tables) {
    for (const column of table.ootbColumns) {
      column.dependencies = [];
      if (column.metadataId) columnsById.set(column.metadataId, column);
    }
  }

  const columnIds = [...columnsById.keys()];
  const dependencyItems = [];
  const batchSize = 15;
  for (let index = 0; index < columnIds.length; index += batchSize) {
    const batch = columnIds.slice(index, index + batchSize);
    const objectFilter = batch.map(id => `requiredcomponentobjectid eq ${id}`).join(" or ");
    const filter = encodeURIComponent(`requiredcomponenttype eq 2 and (${objectFilter})`);
    const select = "dependencyid,dependencytype,dependentcomponentobjectid,dependentcomponenttype,requiredcomponentobjectid,requiredcomponenttype";
    try {
      const payload = await runDataverseGet(client, `api/data/v9.2/dependencies?$select=${select}&$filter=${filter}&$top=5000`);
      for (const dependency of payload.value || []) {
        const requiredId = normalizeGuid(dependency.requiredcomponentobjectid);
        const dependentType = Number(dependency.dependentcomponenttype);
        const dependentObjectId = normalizeGuid(dependency.dependentcomponentobjectid);
        const selectedComponent = solutionComponentIndex.get(componentKey(dependentType, dependentObjectId));
        const column = columnsById.get(requiredId);
        if (!column || !selectedComponent) continue;
        if (dependentType === 2 && dependentObjectId === requiredId) continue;

        const item = {
          dependencyId: normalizeGuid(dependency.dependencyid),
          dependencyType: dependencyTypeName(dependency.dependencytype),
          dependentComponentType: dependentType,
          dependentComponentTypeName: componentTypeName(dependentType),
          dependentObjectId,
          solutionComponentId: normalizeGuid(selectedComponent.solutioncomponentid),
          dependentName: selectedComponent.name || selectedComponent.displayname || "",
          dependentManaged: null,
          dependentDetail: "",
          developedEvidence: "Selected solution component",
        };
        if (!column.dependencies.some(existing => existing.dependencyId === item.dependencyId || (
          existing.dependentComponentType === item.dependentComponentType
          && existing.dependentObjectId === item.dependentObjectId
        ))) {
          column.dependencies.push(item);
          dependencyItems.push(item);
        }
      }
    } catch (error) {
      limitations.push(`Could not inspect OOTB column dependencies for a batch of ${batch.length} column(s): ${error.message}`);
    }
  }

  await enrichDependencyItems(client, dependencyItems);
  for (const table of tables) {
    for (const column of table.ootbColumns) {
      column.dependencies.sort((a, b) => dependencyItemLabel(a).localeCompare(dependencyItemLabel(b)));
    }
  }
}

async function testDataverseConnection(body) {
  const client = body.client || "";
  assertClientName(client);

  const generatedAt = new Date();
  const payload = await runDataverseGet(client, "api/data/v9.2/accounts?$select=name,accountid,accountnumber,_ownerid_value,createdon,modifiedon&$orderby=name%20asc&$top=20");
  const accounts = (payload.value || []).map(account => ({
    accountId: account.accountid || "",
    name: account.name || "(no name)",
    accountNumber: account.accountnumber || "",
    owner: formattedValue(account, "_ownerid_value"),
    createdOn: account.createdon || "",
    modifiedOn: account.modifiedon || "",
  }));

  const lines = [];
  lines.push("# Dataverse Connection Test");
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("Query: `accounts?$select=name,accountid,accountnumber,_ownerid_value,createdon,modifiedon&$orderby=name asc&$top=20`");
  lines.push(`Result: Retrieved ${accounts.length} account record(s).`);
  lines.push("");
  lines.push("## Accounts");
  lines.push("");
  lines.push("| Account | Account ID | Account Number | Owner | Created On | Modified On |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const account of accounts) {
    lines.push(`| ${markdownCell(account.name)} | \`${markdownCell(account.accountId)}\` | ${markdownCell(account.accountNumber)} | ${markdownCell(account.owner)} | ${markdownCell(account.createdOn)} | ${markdownCell(account.modifiedOn)} |`);
  }
  if (!accounts.length) {
    lines.push("| No accounts returned |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: Dataverse Web API");
  lines.push("- Operation: Read-only account query");
  lines.push("- Raw secrets included: No");
  lines.push("");

  const reportDir = path.join(getClientPath(client), "markdown", "_connection-tests");
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "dataverse-connection-test.md");
  await fsp.writeFile(reportPath, `${lines.join("\n")}\n`, "utf8");

  return {
    skillId: "dataverse-connection-test",
    skillName: "Test Dataverse Connection",
    client,
    outputPath: reportPath,
    reportPath,
    files: [reportPath],
    outputs: buildOutputList([reportPath]),
    accounts,
    message: `Dataverse connection succeeded; retrieved ${accounts.length} account record(s).`,
  };
}

async function getEntityByMetadataId(client, metadataId) {
  return runDataverseGet(client, `api/data/v9.2/EntityDefinitions(${metadataId})?$select=LogicalName,SchemaName,DisplayName,MetadataId,IsCustomEntity,EntitySetName`);
}

async function getEntityByLogicalName(client, entityLogicalName) {
  return runDataverseGet(client, `api/data/v9.2/EntityDefinitions(LogicalName='${odataString(entityLogicalName)}')?$select=LogicalName,SchemaName,DisplayName,MetadataId,IsCustomEntity,EntitySetName`);
}

async function getEntityAttributesForReview(client, entityLogicalName) {
  const payload = await runDataverseGet(client, `api/data/v9.2/EntityDefinitions(LogicalName='${entityLogicalName}')/Attributes?$select=MetadataId,LogicalName,SchemaName,AttributeType,DisplayName,IsCustomAttribute,IsPrimaryId,IsPrimaryName,AttributeTypeName,RequiredLevel`);
  return (payload.value || []).map(attribute => ({
    metadataId: normalizeGuid(attribute.MetadataId),
    logicalName: attribute.LogicalName || "",
    schemaName: attribute.SchemaName || attribute.LogicalName || "",
    displayName: localizedLabel(attribute.DisplayName, attribute.LogicalName),
    attributeType: attribute.AttributeType || attribute.AttributeTypeName?.Value || "Unknown",
    isCustomAttribute: Boolean(attribute.IsCustomAttribute),
    isPrimaryId: Boolean(attribute.IsPrimaryId),
    isPrimaryName: Boolean(attribute.IsPrimaryName),
    requiredLevel: attribute.RequiredLevel?.Value || "",
  }));
}

async function getManyToOneRelationshipsForReview(client, entityLogicalName) {
  const payload = await runDataverseGet(client, `api/data/v9.2/EntityDefinitions(LogicalName='${entityLogicalName}')/ManyToOneRelationships?$select=SchemaName,MetadataId,RelationshipType,ReferencedAttribute,ReferencedEntity,ReferencingAttribute,ReferencingEntity,ReferencedEntityNavigationPropertyName,ReferencingEntityNavigationPropertyName,IsCustomRelationship`);
  return (payload.value || []).map(relationship => ({
    metadataId: normalizeGuid(relationship.MetadataId),
    schemaName: relationship.SchemaName || "",
    relationshipType: relationship.RelationshipType || "",
    isCustomRelationship: Boolean(relationship.IsCustomRelationship),
    referencedAttribute: relationship.ReferencedAttribute || "",
    referencedEntity: relationship.ReferencedEntity || "",
    referencingAttribute: relationship.ReferencingAttribute || "",
    referencingEntity: relationship.ReferencingEntity || "",
    referencedNavigation: relationship.ReferencedEntityNavigationPropertyName || "",
    referencingNavigation: relationship.ReferencingEntityNavigationPropertyName || "",
  }));
}

function buildOotbSolutionColumnsReport({ client, solutionInfo, generatedAt, tables, totals, limitations }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} OOTB Solution Column Review`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Tables reviewed | ${totals.tablesReviewed} |`);
  lines.push(`| Tables with OOTB columns in scope | ${tables.length} |`);
  lines.push(`| OOTB columns found | ${totals.ootbColumns} |`);
  lines.push(`| Lookup-like OOTB columns found | ${totals.lookupColumns} |`);
  lines.push(`| Included relationships linked to lookup fields | ${totals.includedRelationships} |`);
  lines.push(`| OOTB columns with selected-solution dependency items | ${totals.columnsWithDependencies} |`);
  lines.push(`| Selected-solution dependency items | ${totals.dependencyItems} |`);
  lines.push("");
  lines.push("Field types are plain Markdown for clean copy/paste. Lookup-like field types are flagged with `LOOKUP`; the Word-compatible .doc highlights lookup-like field types in red.");
  lines.push("Dependency subgrids list selected-solution components that Dataverse reports as depending on the OOTB column.");
  lines.push("");

  if (!tables.length) {
    lines.push("No OOTB Dataverse columns were found for the solution table components that were reviewed.");
    lines.push("");
  }

  for (const table of tables) {
    lines.push(`## ${table.displayName} (\`${table.logicalName}\`)`);
    lines.push("");
    lines.push(`- Table type: ${table.isCustomEntity ? "Custom table" : "OOTB Dataverse table"}`);
    lines.push(`- Table component behavior: ${table.componentBehavior}`);
    lines.push(`- OOTB columns in scope: ${table.ootbColumns.length}`);
    lines.push("");
    lines.push("| Column | Display Name | Field Type | Required Level | Inclusion | Dependency Items | Included Relationship(s) |");
    lines.push("| --- | --- | --- | --- | --- | ---: | --- |");
    for (const column of table.ootbColumns) {
      const relationships = column.includedRelationships.length
        ? column.includedRelationships.map(item => summarizeRelationship(item.relationship, item.inclusion)).join("; ")
        : column.lookupLike
          ? "No included relationship component found for this lookup field."
          : "";
      lines.push(`| \`${markdownCell(column.logicalName)}\` | ${markdownCell(column.displayName)} | ${fieldTypeMarkdown(column)} | ${markdownCell(column.requiredLevel)} | ${markdownCell(column.inclusion)} | ${column.dependencies.length} | ${markdownCell(relationships)} |`);
    }
    lines.push("");
    lines.push(...dependencySubgridMarkdown(table));
  }

  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: Dataverse Web API and solution component metadata");
  lines.push("- OOTB column rule: `IsCustomAttribute === false`");
  lines.push("- Lookup-like field rule: `Lookup`, `Customer`, `Owner`, or `PartyList` attribute type");
  lines.push("- Dependency item rule: Dataverse dependency records where the OOTB column is the required component and the dependent component is included in the selected solution");
  lines.push("- Raw secrets included: No");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function tableRelationshipsHtml(column) {
  if (column.includedRelationships.length) {
    return column.includedRelationships
      .map(item => escapeHtml(summarizeRelationship(item.relationship, item.inclusion)))
      .join("<br>");
  }
  if (column.lookupLike) {
    return "No included relationship component found for this lookup field.";
  }
  return "";
}

function dependencyManagedLabel(value) {
  if (value === true) return "Managed";
  if (value === false) return "Unmanaged";
  return "Unknown";
}

function dependencySubgridMarkdown(table) {
  const rows = [];
  for (const column of table.ootbColumns) {
    for (const item of column.dependencies || []) {
      rows.push(`| \`${markdownCell(column.logicalName)}\` | ${markdownCell(dependencyItemLabel(item))} | ${markdownCell(item.dependentComponentTypeName)} | ${markdownCell(item.developedEvidence)} | ${dependencyManagedLabel(item.dependentManaged)} | ${markdownCell(item.dependencyType)} | \`${markdownCell(item.dependentObjectId)}\` |`);
    }
  }

  const lines = [];
  lines.push("### Dependency Items");
  lines.push("");
  if (!rows.length) {
    lines.push("No selected-solution dependency items were returned for these OOTB columns.");
    lines.push("");
    return lines;
  }
  lines.push("| OOTB Column | Dependent Item | Component Type | Developed Evidence | Managed | Dependency Type | Object ID |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  lines.push(...rows);
  lines.push("");
  return lines;
}

function dependencySubgridHtml(table) {
  const rows = [];
  for (const column of table.ootbColumns) {
    for (const item of column.dependencies || []) {
      rows.push(`<tr>
        <td><code>${escapeHtml(column.logicalName)}</code></td>
        <td>${escapeHtml(dependencyItemLabel(item))}${item.dependentDetail ? `<br><span class="meta">${escapeHtml(item.dependentDetail)}</span>` : ""}</td>
        <td>${escapeHtml(item.dependentComponentTypeName)}</td>
        <td>${escapeHtml(item.developedEvidence)}</td>
        <td>${escapeHtml(dependencyManagedLabel(item.dependentManaged))}</td>
        <td>${escapeHtml(item.dependencyType)}</td>
        <td><code>${escapeHtml(item.dependentObjectId)}</code></td>
      </tr>`);
    }
  }

  if (!rows.length) {
    return "<h3>Dependency Items</h3><p>No selected-solution dependency items were returned for these OOTB columns.</p>";
  }
  return `<h3>Dependency Items</h3>
    <table class="subgrid">
      <thead>
        <tr>
          <th>OOTB Column</th>
          <th>Dependent Item</th>
          <th>Component Type</th>
          <th>Developed Evidence</th>
          <th>Managed</th>
          <th>Dependency Type</th>
          <th>Object ID</th>
        </tr>
      </thead>
      <tbody>${rows.join("")}</tbody>
    </table>`;
}

function buildOotbSolutionColumnsDoc({ client, solutionInfo, generatedAt, tables, totals, limitations }) {
  const summaryRows = [
    ["Tables reviewed", totals.tablesReviewed],
    ["Tables with OOTB columns in scope", tables.length],
    ["OOTB columns found", totals.ootbColumns],
    ["Lookup-like OOTB columns found", totals.lookupColumns],
    ["Included relationships linked to lookup fields", totals.includedRelationships],
    ["OOTB columns with selected-solution dependency items", totals.columnsWithDependencies],
    ["Selected-solution dependency items", totals.dependencyItems],
  ].map(([label, count]) => `<tr><td>${escapeHtml(label)}</td><td class="number">${escapeHtml(count)}</td></tr>`).join("");

  const tableSections = tables.length
    ? tables.map(table => {
      const rows = table.ootbColumns.map(column => {
        return `<tr>
          <td><code>${escapeHtml(column.logicalName)}</code></td>
          <td>${escapeHtml(column.displayName)}</td>
          <td>${fieldTypeBadge(column, escapeHtml)}</td>
          <td>${escapeHtml(column.requiredLevel)}</td>
          <td>${escapeHtml(column.inclusion)}</td>
          <td class="number">${escapeHtml(column.dependencies.length)}</td>
          <td>${tableRelationshipsHtml(column)}</td>
        </tr>`;
      }).join("");
      return `<h2>${escapeHtml(table.displayName)} (<code>${escapeHtml(table.logicalName)}</code>)</h2>
        <ul>
          <li>Table type: ${escapeHtml(table.isCustomEntity ? "Custom table" : "OOTB Dataverse table")}</li>
          <li>Table component behavior: ${escapeHtml(table.componentBehavior)}</li>
          <li>OOTB columns in scope: ${escapeHtml(table.ootbColumns.length)}</li>
        </ul>
        <table>
          <thead>
            <tr>
              <th>Column</th>
              <th>Display Name</th>
              <th>Field Type</th>
              <th>Required Level</th>
              <th>Inclusion</th>
              <th>Dependency Items</th>
              <th>Included Relationship(s)</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        ${dependencySubgridHtml(table)}`;
    }).join("")
    : "<p>No OOTB Dataverse columns were found for the solution table components that were reviewed.</p>";

  const limitationSection = limitations.length
    ? `<h2>Limitations</h2><ul>${limitations.map(limitation => `<li>${escapeHtml(limitation)}</li>`).join("")}</ul>`
    : "";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(solutionInfo.friendlyName)} OOTB Solution Column Review</title>
    <style>
      body { font-family: "Segoe UI", Arial, sans-serif; color: #1f2933; line-height: 1.4; }
      h1 { font-size: 24pt; margin-bottom: 6pt; }
      h2 { font-size: 16pt; margin-top: 18pt; border-bottom: 1px solid #d8dde6; padding-bottom: 4pt; }
      h3 { font-size: 12pt; margin-top: 12pt; }
      p, li { font-size: 10.5pt; }
      table { border-collapse: collapse; width: 100%; margin: 8pt 0 14pt; }
      th, td { border: 1px solid #b8c0cc; padding: 5pt; vertical-align: top; font-size: 9.5pt; }
      th { background: #f2f4f7; text-align: left; }
      code { font-family: Consolas, monospace; }
      .lookup { color: #b42318; font-weight: 700; }
      .number { text-align: right; }
      .meta { color: #667085; }
      .subgrid th { background: #eef4ff; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(solutionInfo.friendlyName)} OOTB Solution Column Review</h1>
    <p class="meta">Environment/client: ${escapeHtml(client)}<br>
    Solution unique name: ${escapeHtml(solutionInfo.uniqueName)}<br>
    Generated on: ${escapeHtml(generatedAt.toISOString())}</p>

    <h2>Summary</h2>
    <table>
      <thead><tr><th>Measure</th><th>Count</th></tr></thead>
      <tbody>${summaryRows}</tbody>
    </table>
    <p>Field types are highlighted by category. Lookup-like field types are highlighted in red.</p>
    <p>Dependency subgrids list selected-solution components that Dataverse reports as depending on the OOTB column.</p>

    ${tableSections}

    <h2>Source</h2>
    <ul>
      <li>Data source: Dataverse Web API and solution component metadata</li>
      <li>OOTB column rule: <code>IsCustomAttribute === false</code></li>
      <li>Lookup-like field rule: <code>Lookup</code>, <code>Customer</code>, <code>Owner</code>, or <code>PartyList</code> attribute type</li>
      <li>Dependency item rule: Dataverse dependency records where the OOTB column is the required component and the dependent component is included in the selected solution</li>
      <li>Raw secrets included: No</li>
    </ul>
    ${limitationSection}
  </body>
</html>
`;
}

function totalsForOotbTables(tables) {
  return {
    tablesReviewed: tables.length,
    ootbColumns: tables.reduce((sum, table) => sum + table.ootbColumns.length, 0),
    lookupColumns: tables.reduce((sum, table) => sum + table.ootbColumns.filter(column => column.lookupLike).length, 0),
    includedRelationships: tables.reduce((sum, table) => sum + table.ootbColumns.reduce((columnSum, column) => columnSum + column.includedRelationships.length, 0), 0),
    columnsWithDependencies: tables.reduce((sum, table) => sum + table.ootbColumns.filter(column => column.dependencies.length).length, 0),
    dependencyItems: tables.reduce((sum, table) => sum + table.ootbColumns.reduce((columnSum, column) => columnSum + column.dependencies.length, 0), 0),
  };
}

async function reviewLocalSolutionOotbColumns(body) {
  const client = body.client || "";
  assertClientName(client);
  const generatedAt = new Date();
  const limitations = [
    "Generated from a local solution package. Dataverse dependency records and relationship metadata are not available unless the skill is run against a live environment.",
  ];
  const localPackage = await loadLocalSolutionPackage(client, body.localSolutionPath);
  const tables = localPackage.tables
    .filter(table => table.ootbColumns.length)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const totals = totalsForOotbTables(tables);
  if (!localPackage.tables.length) {
    limitations.push("No table metadata was found in customizations.xml.");
  }

  const solutionSlug = slugify(`${localPackage.solutionInfo.uniqueName}-local`);
  const reportDir = path.join(getClientPath(client), "markdown", solutionSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "ootb-solution-columns-report.md");
  const docPath = path.join(reportDir, "ootb-solution-columns-report.doc");
  const reportInput = {
    client,
    solutionInfo: localPackage.solutionInfo,
    generatedAt,
    tables,
    totals,
    limitations,
  };
  await fsp.writeFile(reportPath, buildOotbSolutionColumnsReport(reportInput), "utf8");
  await fsp.writeFile(docPath, buildOotbSolutionColumnsDoc(reportInput), "utf8");

  return {
    skillId: "solution-ootb-columns",
    skillName: "Review Solution OOTB Columns",
    client,
    solution: localPackage.solutionInfo.uniqueName,
    source: "local-solution-package",
    localSolutionPath: localPackage.root,
    outputPath: reportPath,
    reportPath,
    docPath,
    files: [reportPath, docPath],
    outputs: buildOutputList([
      { path: reportPath, type: "Markdown Report" },
      { path: docPath, type: "Word Doc" },
    ]),
    tables: tables.map(table => ({
      logicalName: table.logicalName,
      displayName: table.displayName,
      isCustomEntity: table.isCustomEntity,
      componentBehavior: table.componentBehavior,
      ootbColumnCount: table.ootbColumns.length,
      lookupColumnCount: table.ootbColumns.filter(column => column.lookupLike).length,
      includedRelationshipCount: 0,
      dependencyCount: 0,
    })),
    totals,
    limitations,
    message: `Reviewed local package ${localPackage.solutionInfo.uniqueName}; found ${totals.ootbColumns} OOTB column(s).`,
  };
}

async function reviewSolutionOotbColumns(body) {
  if (isLocalSolutionSource(body)) {
    return reviewLocalSolutionOotbColumns(body);
  }

  const client = body.client || "";
  const solution = body.solution || "";
  assertClientName(client);
  if (!solution) {
    const error = new Error("Solution is required.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const [solutions, componentsPayload] = await Promise.all([
    listSolutionsForClient(client),
    runPowerPlatform(client, ["--json", "--no-cache", "solution", "components", solution]).then(parseJsonCommand),
  ]);
  const solutionInfo = solutions.find(item => item.uniqueName === solution) || {
    uniqueName: solution,
    friendlyName: solution,
    solutionId: "",
    isManaged: false,
  };
  const components = componentsPayload.value || [];
  const solutionComponentIndex = new Map(components
    .filter(component => component.objectid)
    .map(component => [componentKey(component.componenttype, component.objectid), component]));
  const attributeComponentIds = new Set(components
    .filter(component => Number(component.componenttype) === 2)
    .map(component => normalizeGuid(component.objectid)));
  const relationshipComponentIds = new Set(components
    .filter(component => [3, 10].includes(Number(component.componenttype)))
    .map(component => normalizeGuid(component.objectid)));
  const tableComponents = components.filter(component => Number(component.componenttype) === 1 && component.objectid);

  const tables = [];
  const limitations = [];
  let includedRelationshipsTotal = 0;
  for (const component of tableComponents) {
    const tableMetadataId = normalizeGuid(component.objectid);
    let entity;
    try {
      entity = await getEntityByMetadataId(client, tableMetadataId);
    } catch (error) {
      limitations.push(`Could not resolve table component ${component.objectid}: ${error.message}`);
      continue;
    }

    const logicalName = entity.LogicalName || "";
    if (!logicalName) {
      limitations.push(`Table component ${component.objectid} did not return a logical name.`);
      continue;
    }

    const includesSubcomponents = componentIncludesSubcomponents(component);
    const [attributes, relationships] = await Promise.all([
      getEntityAttributesForReview(client, logicalName),
      getManyToOneRelationshipsForReview(client, logicalName),
    ]);

    const ootbColumns = attributes
      .filter(attribute => !attribute.isCustomAttribute)
      .filter(attribute => includesSubcomponents || attributeComponentIds.has(attribute.metadataId))
      .map(attribute => {
        const relatedRelationships = isLookupLikeAttribute(attribute)
          ? relationships.filter(relationship => String(relationship.referencingAttribute).toLowerCase() === attribute.logicalName.toLowerCase())
          : [];
        const includedRelationships = relatedRelationships
          .filter(relationship => includesSubcomponents || relationshipComponentIds.has(relationship.metadataId))
          .map(relationship => ({
            relationship,
            inclusion: relationshipComponentIds.has(relationship.metadataId)
              ? "explicit relationship component"
              : "included via table subcomponents",
          }));
        includedRelationshipsTotal += includedRelationships.length;
        return {
          ...attribute,
          lookupLike: isLookupLikeAttribute(attribute),
          inclusion: attributeComponentIds.has(attribute.metadataId)
            ? "explicit column component"
            : "included via table subcomponents",
          includedRelationships,
        };
      })
      .sort((a, b) => a.logicalName.localeCompare(b.logicalName));

    if (!ootbColumns.length) continue;

    tables.push({
      metadataId: tableMetadataId,
      logicalName,
      schemaName: entity.SchemaName || logicalName,
      displayName: localizedLabel(entity.DisplayName, logicalName),
      isCustomEntity: Boolean(entity.IsCustomEntity),
      componentBehavior: includesSubcomponents
        ? "Includes subcomponents"
        : `Root behavior ${component.rootcomponentbehavior}`,
      ootbColumns,
    });
  }

  tables.sort((a, b) => a.displayName.localeCompare(b.displayName));
  await collectOotbColumnDependencies(client, tables, solutionComponentIndex, limitations);
  const totals = {
    tablesReviewed: tableComponents.length,
    ootbColumns: tables.reduce((sum, table) => sum + table.ootbColumns.length, 0),
    lookupColumns: tables.reduce((sum, table) => sum + table.ootbColumns.filter(column => column.lookupLike).length, 0),
    includedRelationships: includedRelationshipsTotal,
    columnsWithDependencies: tables.reduce((sum, table) => sum + table.ootbColumns.filter(column => column.dependencies.length).length, 0),
    dependencyItems: tables.reduce((sum, table) => sum + table.ootbColumns.reduce((columnSum, column) => columnSum + column.dependencies.length, 0), 0),
  };
  if (!tableComponents.length) {
    limitations.push("No table components (component type 1) were found in the selected solution.");
  }

  const solutionSlug = slugify(solution);
  const reportDir = path.join(getClientPath(client), "markdown", solutionSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "ootb-solution-columns-report.md");
  const docPath = path.join(reportDir, "ootb-solution-columns-report.doc");
  await fsp.writeFile(reportPath, buildOotbSolutionColumnsReport({
    client,
    solutionInfo,
    generatedAt,
    tables,
    totals,
    limitations,
  }), "utf8");
  await fsp.writeFile(docPath, buildOotbSolutionColumnsDoc({
    client,
    solutionInfo,
    generatedAt,
    tables,
    totals,
    limitations,
  }), "utf8");

  return {
    skillId: "solution-ootb-columns",
    skillName: "Review Solution OOTB Columns",
    client,
    solution,
    reportPath,
    outputPath: reportPath,
    docPath,
    files: [reportPath, docPath],
    outputs: buildOutputList([
      { path: reportPath, type: "Markdown Report" },
      { path: docPath, type: "Word Doc" },
    ]),
    tables: tables.map(table => ({
      logicalName: table.logicalName,
      displayName: table.displayName,
      isCustomEntity: table.isCustomEntity,
      componentBehavior: table.componentBehavior,
      ootbColumnCount: table.ootbColumns.length,
      lookupColumnCount: table.ootbColumns.filter(column => column.lookupLike).length,
      includedRelationshipCount: table.ootbColumns.reduce((sum, column) => sum + column.includedRelationships.length, 0),
      dependencyCount: table.ootbColumns.reduce((sum, column) => sum + column.dependencies.length, 0),
    })),
    totals,
    limitations,
    message: `Reviewed ${tableComponents.length} table component(s); found ${totals.ootbColumns} OOTB column(s) and ${totals.dependencyItems} selected-solution dependency item(s).`,
  };
}

function customOotbStatus(isCustom) {
  if (isCustom === true) return "✅ Custom";
  if (isCustom === false) return "⚠️ OOTB";
  return "Unknown";
}

function formTypeLabel(form) {
  const formatted = formattedValue(form, "type");
  if (formatted && !/^\d+$/.test(String(formatted))) return String(formatted);
  return ({
    2: "Main",
    5: "Mobile",
    6: "Quick View",
    7: "Quick Create",
    11: "Card",
  })[Number(form.type)] || String(form.type || "Unknown");
}

function componentCandidateTableName(component) {
  return component.logicalName
    || component.logicalname
    || component.schemaName
    || component.schemaname
    || component.name
    || component.displayname
    || component.displayName
    || "";
}

function tableReviewSummary(table) {
  const customForms = table.forms.filter(form => !form.isManaged).length;
  const ootbForms = table.forms.filter(form => form.isManaged).length;
  return {
    logicalName: table.logicalName,
    displayName: table.displayName,
    isCustomEntity: table.isCustomEntity,
    tableStatus: customOotbStatus(table.isCustomEntity),
    inSolutionAsTable: table.inSolutionAsTable,
    formCount: table.forms.length,
    customFormCount: customForms,
    ootbFormCount: ootbForms,
    forms: table.forms.map(form => ({
      formId: form.formId,
      name: form.name,
      type: form.typeLabel,
      isManaged: form.isManaged,
      status: customOotbStatus(!form.isManaged),
      inclusion: form.inclusions.join("; "),
    })),
  };
}

async function resolveFormReviewTable(client, logicalName, fallback = {}, limitations = []) {
  const normalizedLogicalName = String(logicalName || fallback.logicalName || "").trim();
  if (!normalizedLogicalName) {
    return {
      metadataId: "",
      logicalName: "unknown",
      schemaName: "unknown",
      displayName: "Unknown table",
      isCustomEntity: null,
      inSolutionAsTable: Boolean(fallback.inSolutionAsTable),
      componentBehavior: fallback.componentBehavior || "",
      forms: [],
    };
  }

  try {
    let entity = null;
    if (fallback.metadataId && isGuid(fallback.metadataId)) {
      entity = await getEntityByMetadataId(client, fallback.metadataId);
    }
    let logical = entity?.LogicalName || entity?.logicalName || entity?.logicalname || "";
    if (!logical && normalizedLogicalName && normalizedLogicalName !== "unknown") {
      entity = await getEntityByLogicalName(client, normalizedLogicalName);
      logical = entity?.LogicalName || entity?.logicalName || entity?.logicalname || normalizedLogicalName;
    }
    if (!logical) {
      throw new Error(`No logical table name was returned for ${fallback.metadataId || normalizedLogicalName || "component"}.`);
    }
    const metadataId = entity.MetadataId || entity.metadataId || entity.metadataid || fallback.metadataId;
    const schemaName = entity.SchemaName || entity.schemaName || entity.schemaname || logical;
    const displayName = entity.DisplayName || entity.displayName || entity.displayname;
    const isCustomEntity = entity.IsCustomEntity ?? entity.isCustomEntity ?? entity.iscustomentity;
    const parsedCustomEntity = typeof isCustomEntity === "boolean"
      ? isCustomEntity
      : booleanish(isCustomEntity);
    return {
      metadataId: normalizeGuid(metadataId),
      logicalName: logical,
      schemaName,
      displayName: localizedLabel(displayName, logical),
      isCustomEntity: parsedCustomEntity,
      inSolutionAsTable: Boolean(fallback.inSolutionAsTable),
      componentBehavior: fallback.componentBehavior || "",
      forms: [],
    };
  } catch (error) {
    limitations.push(`Could not resolve table metadata for ${normalizedLogicalName}: ${error.message}`);
    return {
      metadataId: normalizeGuid(fallback.metadataId),
      logicalName: normalizedLogicalName,
      schemaName: normalizedLogicalName,
      displayName: fallback.displayName || normalizedLogicalName,
      isCustomEntity: null,
      inSolutionAsTable: Boolean(fallback.inSolutionAsTable),
      componentBehavior: fallback.componentBehavior || "",
      forms: [],
    };
  }
}

function addFormReviewForm(formMap, rawForm, inclusion) {
  const formId = normalizeGuid(rawForm.formid || rawForm.formId);
  if (!formId) return;
  const existing = formMap.get(formId);
  if (existing) {
    if (inclusion && !existing.inclusions.includes(inclusion)) {
      existing.inclusions.push(inclusion);
    }
    return;
  }

  formMap.set(formId, {
    formId,
    name: rawForm.name || formId,
    type: rawForm.type,
    typeLabel: formTypeLabel(rawForm),
    tableLogicalName: rawForm.objecttypecode || "",
    isManaged: Boolean(rawForm.ismanaged),
    createdOn: rawForm.createdon || "",
    modifiedOn: rawForm.modifiedon || "",
    inclusions: inclusion ? [inclusion] : [],
  });
}

async function getSystemFormForReview(client, formId) {
  return runDataverseGet(client, `api/data/v9.2/systemforms(${formId})?$select=formid,name,type,objecttypecode,ismanaged`);
}

async function collectFormsForTableReview(client, tableLogicalName, formMap, inclusion, limitations) {
  try {
    const filter = encodeURIComponent(`objecttypecode eq '${odataString(tableLogicalName)}'`);
    const payload = await runDataverseGet(client, `api/data/v9.2/systemforms?$filter=${filter}&$select=formid,name,type,objecttypecode,ismanaged&$top=500`);
    for (const form of payload.value || []) {
      addFormReviewForm(formMap, form, inclusion);
    }
  } catch (error) {
    limitations.push(`Could not inspect forms for table ${tableLogicalName}: ${error.message}`);
  }
}

async function collectSolutionFormReview(client, components, limitations) {
  const tableMap = new Map();
  const formMap = new Map();
  const tableComponents = components.filter(component => Number(component.componenttype) === 1 && component.objectid);
  const formComponents = components.filter(component => [24, 60].includes(Number(component.componenttype)) && component.objectid);

  for (const component of tableComponents) {
    const metadataId = normalizeGuid(component.objectid);
    const candidateName = componentCandidateTableName(component);
    const table = await resolveFormReviewTable(client, candidateName, {
      metadataId,
      logicalName: candidateName,
      displayName: component.displayname || component.displayName || candidateName,
      inSolutionAsTable: true,
      componentBehavior: componentIncludesSubcomponents(component)
        ? "Includes subcomponents"
        : `Root behavior ${component.rootcomponentbehavior}`,
    }, limitations);
    if (table.logicalName === "unknown") continue;
    tableMap.set(table.logicalName.toLowerCase(), table);

    if (componentIncludesSubcomponents(component)) {
      await collectFormsForTableReview(
        client,
        table.logicalName,
        formMap,
        `included via table subcomponents (${table.logicalName})`,
        limitations
      );
    }
  }

  for (const component of formComponents) {
    const formId = normalizeGuid(component.objectid);
    try {
      const form = await getSystemFormForReview(client, formId);
      addFormReviewForm(formMap, form, "explicit form component");
    } catch (error) {
      limitations.push(`Could not inspect solution form component ${formId}: ${error.message}`);
    }
  }

  for (const form of formMap.values()) {
    const tableKey = String(form.tableLogicalName || "unknown").toLowerCase();
    if (!tableMap.has(tableKey)) {
      const table = await resolveFormReviewTable(client, form.tableLogicalName, {
        inSolutionAsTable: false,
      }, limitations);
      tableMap.set(table.logicalName.toLowerCase(), table);
    }
    const table = tableMap.get(tableKey) || tableMap.get(String(form.tableLogicalName || "unknown").toLowerCase());
    if (table) table.forms.push(form);
  }

  const allTables = [...tableMap.values()].map(table => ({
    ...table,
    forms: table.forms.sort((a, b) => a.name.localeCompare(b.name)),
  })).sort((a, b) => a.displayName.localeCompare(b.displayName));
  const skippedCustomTables = allTables.filter(table => table.isCustomEntity === true);
  const skippedUnresolvedTables = allTables.filter(table => table.isCustomEntity !== false && table.isCustomEntity !== true);
  const tables = allTables.filter(table => table.isCustomEntity === false);

  if (!tableComponents.length) {
    limitations.push("No table components (component type 1) were found in the selected solution.");
  }
  if (skippedCustomTables.length) {
    limitations.push(`${skippedCustomTables.length} custom table(s) were excluded because this skill only reviews forms on OOTB Dataverse tables.`);
  }
  if (skippedUnresolvedTables.length) {
    limitations.push(`${skippedUnresolvedTables.length} table(s) were excluded because the table metadata could not be resolved as OOTB.`);
  }
  if (!formComponents.length && !allTables.some(table => table.forms.length)) {
    limitations.push("No form components (component type 60) were found in the selected solution.");
  }

  return { tables, tableComponents, formComponents, skippedCustomTables, skippedUnresolvedTables };
}

function totalsForFormReview(tables, tableComponents, formComponents, skippedCustomTables = [], skippedUnresolvedTables = []) {
  const forms = tables.flatMap(table => table.forms);
  return {
    ootbTablesReviewed: tables.length,
    tablesReviewed: tables.length,
    tableComponents: tableComponents.length,
    formComponents: formComponents.length,
    formsFound: forms.length,
    customTablesSkipped: skippedCustomTables.length,
    unresolvedTablesSkipped: skippedUnresolvedTables.length,
    customTables: 0,
    ootbTables: tables.length,
    customForms: forms.filter(form => !form.isManaged).length,
    ootbForms: forms.filter(form => form.isManaged).length,
    tablesWithForms: tables.filter(table => table.forms.length).length,
  };
}

function buildSolutionFormCustomisationReport({ client, solutionInfo, generatedAt, tables, totals, limitations }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} Form Customisation Review`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| OOTB tables reviewed | ${totals.ootbTablesReviewed} |`);
  lines.push(`| Table components in solution | ${totals.tableComponents} |`);
  lines.push(`| Form components in solution | ${totals.formComponents} |`);
  lines.push(`| Forms found on OOTB tables | ${totals.formsFound} |`);
  lines.push(`| Custom tables excluded | ${totals.customTablesSkipped} |`);
  lines.push(`| Unresolved tables excluded | ${totals.unresolvedTablesSkipped} |`);
  lines.push(`| Custom forms | ${totals.customForms} |`);
  lines.push(`| OOTB forms | ${totals.ootbForms} |`);
  lines.push("");
  lines.push("## Legend");
  lines.push("");
  lines.push("| Icon | Meaning | Rule |");
  lines.push("| --- | --- | --- |");
  lines.push("| ✅ | Custom form | Form: `ismanaged === false` |");
  lines.push("| ⚠️ | OOTB table or form | Table: `IsCustomEntity === false`; form: `ismanaged === true` |");
  lines.push("");
  lines.push("## Tables and Forms");
  lines.push("");
  lines.push("| Table | Table Status | Form | Form Type | Form Status | Inclusion | Form ID |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const table of tables) {
    if (!table.forms.length) {
      lines.push(`| ${markdownCell(table.displayName)} (\`${markdownCell(table.logicalName)}\`) | ${customOotbStatus(table.isCustomEntity)} | No form component found in solution scope |  |  | ${markdownCell(table.componentBehavior || "table component")} |  |`);
      continue;
    }
    for (const form of table.forms) {
      lines.push(`| ${markdownCell(table.displayName)} (\`${markdownCell(table.logicalName)}\`) | ${customOotbStatus(table.isCustomEntity)} | ${markdownCell(form.name)} | ${markdownCell(form.typeLabel)} | ${customOotbStatus(!form.isManaged)} | ${markdownCell(form.inclusions.join("; "))} | \`${markdownCell(form.formId)}\` |`);
    }
  }
  if (!tables.length) {
    lines.push("| No OOTB Dataverse table forms were found in the selected solution |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: Dataverse Web API and solution component metadata");
  lines.push("- Table scope: OOTB Dataverse tables only, where `IsCustomEntity === false`");
  lines.push("- Form scope: explicit form components and forms under OOTB table components that include subcomponents");
  lines.push("- Form custom rule: `ismanaged === false`");
  lines.push("- Raw secrets included: No");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function reviewSolutionForms(body) {
  const client = body.client || "";
  const solution = body.solution || "";
  assertClientName(client);
  if (!solution) {
    const error = new Error("Solution is required.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const limitations = [];
  const [solutions, componentsPayload] = await Promise.all([
    listSolutionsForClient(client),
    runPowerPlatform(client, ["--json", "--no-cache", "solution", "components", solution]).then(parseJsonCommand),
  ]);
  const solutionInfo = solutions.find(item => item.uniqueName === solution) || {
    uniqueName: solution,
    friendlyName: solution,
    solutionId: "",
    isManaged: false,
  };
  const components = componentsPayload.value || [];
  const {
    tables,
    tableComponents,
    formComponents,
    skippedCustomTables,
    skippedUnresolvedTables,
  } = await collectSolutionFormReview(client, components, limitations);
  const totals = totalsForFormReview(tables, tableComponents, formComponents, skippedCustomTables, skippedUnresolvedTables);

  const solutionSlug = slugify(solution);
  const reportDir = path.join(getClientPath(client), "markdown", solutionSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "form-customisation-review.md");
  await fsp.writeFile(reportPath, buildSolutionFormCustomisationReport({
    client,
    solutionInfo,
    generatedAt,
    tables,
    totals,
    limitations,
  }), "utf8");

  return {
    skillId: "solution-form-customisation-review",
    skillName: "Review OOTB Table Forms",
    client,
    solution,
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([{ path: reportPath, type: "Markdown Report" }]),
    tables: tables.map(tableReviewSummary),
    totals,
    limitations,
    message: `Reviewed ${totals.ootbTablesReviewed} OOTB table(s) and ${totals.formsFound} form(s); found ${totals.customForms} custom form(s) and ${totals.ootbForms} OOTB form(s).`,
  };
}

const COMPONENT_TYPE_NAMES = {
  1: "Table",
  2: "Column",
  3: "Relationship",
  10: "Entity Relationship",
  24: "Privilege",
  26: "Security Role",
  29: "Workflow / Flow",
  48: "Ribbon Command",
  59: "View / Chart",
  60: "Form",
  61: "Web Resource",
  62: "Site Map",
  66: "Custom Control",
  80: "Model-driven App",
  90: "Plugin Type",
  91: "Plugin Assembly",
  92: "Plugin Step",
  93: "Plugin Step Image",
  95: "Service Endpoint",
  300: "Canvas App / Custom Page",
  371: "Connector",
  372: "Environment Variable Definition",
  373: "Environment Variable Value",
};

const RATING_ORDER = {
  "Low / standard": 1,
  "Medium / low-code": 2,
  "High / custom": 3,
};

function assertGuid(value, label = "ID") {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""))) {
    const error = new Error(`Invalid ${label}.`);
    error.status = 400;
    throw error;
  }
}

function normalizeSolutionNames(value) {
  const rawNames = Array.isArray(value) ? value : [value];
  const names = [];
  for (const rawName of rawNames) {
    const name = String(rawName || "").trim();
    if (!name) continue;
    if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
      const error = new Error("Invalid solution unique name.");
      error.status = 400;
      throw error;
    }
    if (!names.includes(name)) names.push(name);
  }
  if (!names.length) {
    const error = new Error("Select at least one solution to assess.");
    error.status = 400;
    throw error;
  }
  return names;
}

function odataString(value) {
  return String(value || "").replace(/'/g, "''");
}

function componentCount(components, type) {
  return components.filter(component => Number(component.componenttype) === type).length;
}

function componentIdsByType(components, type) {
  return new Set(components
    .filter(component => Number(component.componenttype) === type)
    .map(component => normalizeGuid(component.objectid))
    .filter(Boolean));
}

function componentObjectIds(components) {
  return new Set(components
    .map(component => normalizeGuid(component.objectid))
    .filter(Boolean));
}

function combineSets(...sets) {
  const combined = new Set();
  for (const set of sets) {
    for (const value of set || []) {
      if (value) combined.add(value);
    }
  }
  return combined;
}

function uniqueCount(items, getKey) {
  const keys = new Set();
  for (const item of items || []) {
    const key = getKey(item);
    if (key) keys.add(key);
  }
  return keys.size;
}

const DATAVERSE_GENERATED_COLUMN_NAMES = new Set([
  "createdby",
  "createdon",
  "createdonbehalfby",
  "importsequencenumber",
  "modifiedby",
  "modifiedon",
  "modifiedonbehalfby",
  "overriddencreatedon",
  "ownerid",
  "owningbusinessunit",
  "owningteam",
  "owninguser",
  "processid",
  "statecode",
  "statuscode",
  "timezoneruleversionnumber",
  "traversedpath",
  "utcconversiontimezonecode",
  "versionnumber",
]);

function isDataverseGeneratedColumn(attribute, entityLogicalName = "") {
  const logicalName = String(attribute?.logicalName || "").toLowerCase();
  const entityName = String(entityLogicalName || "").toLowerCase();
  if (!logicalName) return false;
  if (attribute.isPrimaryId || attribute.isPrimaryName) return true;
  if (entityName && logicalName === `${entityName}id`) return true;
  return DATAVERSE_GENERATED_COLUMN_NAMES.has(logicalName);
}

function compactList(items, max = 8) {
  const filtered = items.filter(Boolean);
  if (filtered.length <= max) return filtered.join(", ") || "None";
  return `${filtered.slice(0, max).join(", ")} and ${filtered.length - max} more`;
}

function ratingClass(level) {
  if (level.startsWith("High")) return "High";
  if (level.startsWith("Medium")) return "Medium";
  return "Low";
}

function highestRating(areas) {
  return areas.reduce((highest, area) => (
    RATING_ORDER[area.level] > RATING_ORDER[highest] ? area.level : highest
  ), "Low / standard");
}

const CUSTOMISATION_THRESHOLDS = {
  UI: {
    lowMax: 50,
    mediumMax: 150,
    lowRange: "0-50",
    mediumRange: "51-150",
    highRange: "151+",
  },
  "Data model": {
    lowMax: 10,
    mediumMax: 20,
    lowRange: "0-10",
    mediumRange: "11-20",
    highRange: "21+",
  },
  Automation: {
    lowMax: 9,
    mediumMax: 20,
    lowRange: "0-9",
    mediumRange: "10-20",
    highRange: "21+",
  },
  Integrations: {
    lowMax: 9,
    mediumMax: 20,
    lowRange: "0-9",
    mediumRange: "10-20",
    highRange: "21+",
  },
  "Code footprint": {
    lowMax: 9,
    mediumMax: 20,
    lowRange: "0-9",
    mediumRange: "10-20",
    highRange: "21+",
  },
};

function thresholdAssessment(area, values) {
  const threshold = CUSTOMISATION_THRESHOLDS[area];
  const score = values.reduce((sum, value) => sum + (Number(value) || 0), 0);
  if (!threshold) return { level: "Low / standard", score, threshold: null };
  if (score <= threshold.lowMax) return { level: "Low / standard", score, threshold };
  if (score <= threshold.mediumMax) return { level: "Medium / low-code", score, threshold };
  return { level: "High / custom", score, threshold };
}

function thresholdLabel(assessment) {
  const threshold = assessment?.threshold;
  if (!threshold) return "No threshold configured";
  return `Low ${threshold.lowRange}; Medium ${threshold.mediumRange}; High ${threshold.highRange}`;
}

function thresholdInterpretation(area, assessment, zeroText) {
  const threshold = assessment.threshold;
  if (assessment.level === "High / custom") {
    return `${area} score is ${assessment.score}, which is in the High / custom range (${threshold.highRange}).`;
  }
  if (assessment.level === "Medium / low-code") {
    return `${area} score is ${assessment.score}, which is in the Medium / low-code range (${threshold.mediumRange}).`;
  }
  if (assessment.score > 0) {
    return `${area} score is ${assessment.score}, which is in the Low / standard range (${threshold.lowRange}).`;
  }
  return zeroText;
}

function customisationThresholdRows() {
  return Object.entries(CUSTOMISATION_THRESHOLDS).map(([area, threshold]) => ({
    area,
    low: threshold.lowRange,
    medium: threshold.mediumRange,
    high: threshold.highRange,
  }));
}

function addSolutionComponents(componentMap, components, solutionName) {
  for (const component of components) {
    const objectId = normalizeGuid(component.objectid);
    const solutionComponentId = normalizeGuid(component.solutioncomponentid);
    const key = `${Number(component.componenttype) || component.componenttype}:${objectId || solutionComponentId}`;
    const existing = componentMap.get(key);
    if (existing) {
      existing.solutionUniqueNames = [...new Set([...(existing.solutionUniqueNames || []), solutionName])];
      existing.solutionUniqueName = existing.solutionUniqueNames.join(", ");
      continue;
    }
    componentMap.set(key, {
      ...component,
      solutionUniqueName: solutionName,
      solutionUniqueNames: [solutionName],
    });
  }
}

async function getSelectedSolutionComponents(client, solutionNames, limitations) {
  const componentMap = new Map();

  for (const solutionName of solutionNames) {
    let loaded = false;
    try {
      const payload = parseJsonCommand(await runPowerPlatform(client, [
        "--json", "--no-cache", "solution", "components", solutionName,
      ]));
      addSolutionComponents(componentMap, payload.value || [], solutionName);
      loaded = true;
    } catch (error) {
      limitations.push(`Could not read ${solutionName} solution components through the CLI: ${error.message}`);
    }

    if (loaded) continue;

    try {
      const filter = encodeURIComponent(`uniquename eq '${odataString(solutionName)}'`);
      const solutionPayload = await runDataverseGet(client, `api/data/v9.2/solutions?$filter=${filter}&$select=solutionid,friendlyname,uniquename&$top=1`);
      const solution = (solutionPayload.value || [])[0];
      if (!solution?.solutionid) {
        limitations.push(`Solution ${solutionName} was not found through the Dataverse Web API fallback.`);
        continue;
      }
      const componentsPayload = await runDataverseGet(client, `api/data/v9.2/solutioncomponents?$filter=_solutionid_value%20eq%20${solution.solutionid}&$select=solutioncomponentid,objectid,componenttype,rootcomponentbehavior&$orderby=componenttype&$top=5000`);
      addSolutionComponents(componentMap, componentsPayload.value || [], solutionName);
    } catch (error) {
      limitations.push(`Could not read ${solutionName} solution components through the Dataverse Web API fallback: ${error.message}`);
    }
  }

  return [...componentMap.values()];
}

async function getEntityMetadataForApp(client, component, limitations) {
  try {
    const entity = await getEntityByMetadataId(client, normalizeGuid(component.objectid));
    const logicalName = entity.LogicalName || "";
    if (!logicalName) return null;
    const [attributes, relationships] = await Promise.all([
      getEntityAttributesForReview(client, logicalName),
      getManyToOneRelationshipsForReview(client, logicalName),
    ]);
    return {
      metadataId: normalizeGuid(entity.MetadataId),
      logicalName,
      displayName: localizedLabel(entity.DisplayName, logicalName),
      schemaName: entity.SchemaName || logicalName,
      isCustomEntity: Boolean(entity.IsCustomEntity),
      customColumns: attributes.filter(attribute => attribute.isCustomAttribute),
      ootbColumns: attributes.filter(attribute => !attribute.isCustomAttribute),
      customRelationships: relationships.filter(relationship => relationship.isCustomRelationship),
      relationships,
    };
  } catch (error) {
    limitations.push(`Could not inspect app table component ${component.objectid}: ${error.message}`);
    return null;
  }
}

function normalizeWebResourceName(value) {
  return String(value || "")
    .trim()
    .replace(/^\$?webresource:/i, "")
    .replace(/^\/+/, "")
    .toLowerCase();
}

function extractFormJavaScriptEvidence(formXml) {
  const xml = decodeXml(formXml);
  const libraries = new Set();
  const handlers = new Set();

  for (const match of xml.matchAll(/<Library\b([^>]*)>/gi)) {
    const attrs = parseXmlAttributes(match[1]);
    const library = attrs.name || attrs.libraryname || attrs.library || "";
    if (library) libraries.add(library);
  }

  for (const match of xml.matchAll(/<Handler\b([^>]*)>/gi)) {
    const attrs = parseXmlAttributes(match[1]);
    const library = attrs.libraryname || attrs.library || attrs.name || "";
    const functionName = attrs.functionname || "";
    if (library) libraries.add(library);
    if (functionName) {
      handlers.add(library ? `${library}:${functionName}` : functionName);
    }
  }

  for (const match of xml.matchAll(/\$?webresource:([^"'<>\s]+)/gi)) {
    if (match[1]) libraries.add(match[1]);
  }

  const hasJavaScript = Boolean(
    libraries.size ||
    handlers.size ||
    /formLibraries|eventHandler|libraryName|functionName|\.(?:js|mjs)\b|webresource/i.test(xml)
  );

  return {
    hasJavaScript,
    libraries: [...libraries].sort((a, b) => a.localeCompare(b)),
    handlers: [...handlers].sort((a, b) => a.localeCompare(b)),
  };
}

async function collectFormEvidence(client, entityNames, limitations, formIds = new Set()) {
  const forms = [];
  const formMap = new Map();
  const selectedFormIds = new Set([...formIds].map(normalizeGuid).filter(Boolean));

  const addForm = (entityName, form) => {
    const formXml = String(form.formxml || "");
    const javascript = extractFormJavaScriptEvidence(formXml);
    const formId = normalizeGuid(form.formid);
    const resolvedEntityName = entityName || form.objecttypecode || "";
    const key = formId || `${resolvedEntityName}:${form.name || ""}:${form.type || ""}`.toLowerCase();
    const fromSelectedSolution = Boolean(formId && selectedFormIds.has(formId));
    const existing = formMap.get(key);
    if (existing) {
      existing.fromSelectedSolution = existing.fromSelectedSolution || fromSelectedSolution;
      return;
    }
    const evidence = {
      formId,
      entityName: resolvedEntityName,
      name: form.name || "",
      type: form.type,
      isManaged: Boolean(form.ismanaged),
      fromSelectedSolution,
      hasJavaScript: javascript.hasJavaScript,
      javascriptLibraries: javascript.libraries,
      javascriptHandlers: javascript.handlers,
      hasPcfOrCustomControl: /customcontrol|controlDescriptions|customControlDefaultConfig/i.test(formXml),
      hasConditionalVisibility: /visible\s*=\s*"false"|setVisible|visibility/i.test(formXml),
    };
    forms.push(evidence);
    formMap.set(key, evidence);
  };

  for (const entityName of entityNames) {
    try {
      const filter = encodeURIComponent(`objecttypecode eq '${odataString(entityName)}'`);
      const payload = await runDataverseGet(client, `api/data/v9.2/systemforms?$filter=${filter}&$select=formid,name,type,formxml,ismanaged,objecttypecode&$top=200`);
      for (const form of payload.value || []) {
        addForm(entityName, form);
      }
    } catch (error) {
      limitations.push(`Could not inspect forms for table ${entityName}: ${error.message}`);
    }
  }

  for (const formId of formIds) {
    try {
      const form = await runDataverseGet(client, `api/data/v9.2/systemforms(${formId})?$select=formid,name,type,formxml,ismanaged,objecttypecode`);
      addForm(form.objecttypecode || "", form);
    } catch (error) {
      limitations.push(`Could not inspect selected solution form ${formId}: ${error.message}`);
    }
  }

  const javascriptForms = forms.filter(form => form.hasJavaScript);
  const javascriptLibraries = new Set();
  for (const form of javascriptForms) {
    for (const library of form.javascriptLibraries) {
      javascriptLibraries.add(library);
    }
  }

  return {
    forms,
    total: forms.length,
    javascriptForms,
    javascriptLibraries: [...javascriptLibraries].sort((a, b) => a.localeCompare(b)),
    withJavaScript: javascriptForms.length,
    withPcfOrCustomControl: forms.filter(form => form.hasPcfOrCustomControl).length,
    withConditionalVisibility: forms.filter(form => form.hasConditionalVisibility).length,
  };
}

async function collectWorkflowEvidence(client, entityNames, solutionWorkflowIds, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/workflows?$select=workflowid,name,category,primaryentity,type,mode,statecode,statuscode,ismanaged,modifiedon&$top=5000");
    const entitySet = new Set(entityNames.map(name => name.toLowerCase()));
    const workflows = (payload.value || []).filter(workflow => {
      const idMatches = solutionWorkflowIds.has(normalizeGuid(workflow.workflowid));
      const entityMatches = workflow.primaryentity
        ? entitySet.has(String(workflow.primaryentity).toLowerCase())
        : false;
      return idMatches && (entitySet.size === 0 || entityMatches || Number(workflow.category) === 5);
    });
    return {
      workflows,
      businessRules: workflows.filter(workflow => Number(workflow.category) === 2),
      businessProcessFlows: workflows.filter(workflow => Number(workflow.category) === 4),
      cloudFlows: workflows.filter(workflow => Number(workflow.category) === 5),
      classicWorkflows: workflows.filter(workflow => Number(workflow.category) === 0),
      actions: workflows.filter(workflow => Number(workflow.category) === 3),
    };
  } catch (error) {
    limitations.push(`Could not inspect workflow and flow evidence: ${error.message}`);
    return { workflows: [], businessRules: [], businessProcessFlows: [], cloudFlows: [], classicWorkflows: [], actions: [] };
  }
}

function pluginStepStageName(step) {
  const formatted = formattedValue(step, "stage");
  if (formatted && !/^\d+$/.test(String(formatted))) return formatted;
  return ({
    10: "Pre-validation",
    20: "Pre-operation",
    40: "Post-operation",
  })[Number(step.stage)] || String(step.stage || "unknown");
}

function pluginStepModeName(step) {
  const formatted = formattedValue(step, "mode");
  if (formatted && !/^\d+$/.test(String(formatted))) return formatted;
  return ({
    0: "Synchronous",
    1: "Asynchronous",
  })[Number(step.mode)] || String(step.mode || "unknown");
}

function normalizePluginStep(step) {
  return {
    ...step,
    id: normalizeGuid(step.sdkmessageprocessingstepid),
    displayName: step.name || formattedValue(step, "_eventhandler_value") || step.sdkmessageprocessingstepid || "Unnamed plugin step",
    primaryObject: step.sdkmessagefilterid?.primaryobjecttypecode || "",
    pluginTypeName: step.plugintypeid?.typename || formattedValue(step, "_eventhandler_value") || "unknown",
    stageName: pluginStepStageName(step),
    modeName: pluginStepModeName(step),
    statusName: formattedValue(step, "statuscode") || String(step.statuscode || "unknown"),
  };
}

async function getPluginStepById(client, stepId) {
  return runDataverseGet(
    client,
    `api/data/v9.2/sdkmessageprocessingsteps(${stepId})?$select=sdkmessageprocessingstepid,name,stage,mode,statuscode,_sdkmessagefilterid_value,_eventhandler_value&$expand=sdkmessagefilterid($select=primaryobjecttypecode),plugintypeid($select=typename)`
  );
}

async function collectPluginStepEvidence(client, entityNames, solutionPluginStepIds, limitations) {
  const entitySet = new Set(entityNames.map(name => name.toLowerCase()));
  const solutionStepIdSet = new Set([...solutionPluginStepIds].map(normalizeGuid).filter(Boolean));
  const stepMap = new Map();

  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/sdkmessageprocessingsteps?$select=sdkmessageprocessingstepid,name,stage,mode,statuscode,_sdkmessagefilterid_value,_eventhandler_value&$expand=sdkmessagefilterid($select=primaryobjecttypecode),plugintypeid($select=typename)&$top=5000");
    for (const step of payload.value || []) {
      const id = normalizeGuid(step.sdkmessageprocessingstepid);
      if (id) stepMap.set(id, normalizePluginStep(step));
    }
  } catch (error) {
    limitations.push(`Could not inspect all plugin step evidence: ${error.message}`);
  }

  for (const stepId of solutionStepIdSet) {
    if (stepMap.has(stepId)) continue;
    try {
      const step = await getPluginStepById(client, stepId);
      stepMap.set(stepId, normalizePluginStep(step));
    } catch (error) {
      limitations.push(`Could not inspect selected solution plugin step ${stepId}: ${error.message}`);
    }
  }

  const allSteps = [...stepMap.values()];
  const solutionSteps = allSteps.filter(step => solutionStepIdSet.has(step.id));
  const appTableSteps = allSteps.filter(step => {
    const primaryObject = step.primaryObject;
    return primaryObject && entitySet.has(String(primaryObject).toLowerCase());
  });

  return {
    steps: solutionSteps,
    solutionSteps,
    appTableSteps,
  };
}

function pluginAssemblySourceName(assembly) {
  const formatted = formattedValue(assembly, "sourcetype");
  if (formatted && !/^\d+$/.test(String(formatted))) return formatted;
  return ({
    0: "Database",
    1: "Disk",
    2: "Normal",
  })[Number(assembly.sourcetype)] || String(assembly.sourcetype ?? "unknown");
}

function pluginAssemblyIsolationName(assembly) {
  const formatted = formattedValue(assembly, "isolationmode");
  if (formatted && !/^\d+$/.test(String(formatted))) return formatted;
  return ({
    1: "None",
    2: "Sandbox",
  })[Number(assembly.isolationmode)] || String(assembly.isolationmode ?? "unknown");
}

function pluginImageTypeName(image) {
  const formatted = formattedValue(image, "imagetype");
  if (formatted && !/^\d+$/.test(String(formatted))) return formatted;
  return ({
    0: "Pre Image",
    1: "Post Image",
    2: "Both",
  })[Number(image.imagetype)] || String(image.imagetype ?? "unknown");
}

function splitPluginFieldList(value) {
  return String(value || "")
    .split(/[;,]/)
    .map(item => item.trim())
    .filter(Boolean)
    .filter((item, index, items) => items.findIndex(other => other.toLowerCase() === item.toLowerCase()) === index)
    .sort((a, b) => a.localeCompare(b));
}

function normalizePluginAssembly(assembly) {
  return {
    id: normalizeGuid(assembly.pluginassemblyid),
    name: assembly.name || assembly.pluginassemblyid || "Unnamed assembly",
    version: assembly.version || "",
    culture: assembly.culture || "",
    publicKeyToken: assembly.publickeytoken || "",
    sourceName: pluginAssemblySourceName(assembly),
    isolationName: pluginAssemblyIsolationName(assembly),
    isManaged: Boolean(assembly.ismanaged),
  };
}

function normalizePluginTypeForReview(type) {
  return {
    id: normalizeGuid(type.plugintypeid),
    assemblyId: normalizeGuid(type._pluginassemblyid_value || type.pluginassemblyid?.pluginassemblyid),
    name: type.typename || type.friendlyname || type.name || type.plugintypeid || "Unnamed plug-in type",
    friendlyName: type.friendlyname || type.name || type.typename || "",
    isWorkflowActivity: Boolean(type.isworkflowactivity),
  };
}

function normalizePluginStepForReview(step) {
  const pluginType = step.plugintypeid || {};
  return {
    id: normalizeGuid(step.sdkmessageprocessingstepid),
    name: step.name || step.sdkmessageprocessingstepid || "Unnamed plug-in step",
    pluginTypeId: normalizeGuid(pluginType.plugintypeid || step._eventhandler_value),
    pluginTypeName: pluginType.typename || pluginType.friendlyname || formattedValue(step, "_eventhandler_value") || "unknown",
    messageName: step.sdkmessageid?.name || formattedValue(step, "_sdkmessageid_value") || "unknown",
    tableLogicalName: step.sdkmessagefilterid?.primaryobjecttypecode || "",
    secondaryTableLogicalName: step.sdkmessagefilterid?.secondaryobjecttypecode || "",
    filteringFields: splitPluginFieldList(step.filteringattributes),
    stageName: pluginStepStageName(step),
    modeName: pluginStepModeName(step),
    statusName: formattedValue(step, "statuscode") || formattedValue(step, "statecode") || String(step.statuscode ?? step.statecode ?? "unknown"),
    rank: step.rank ?? "",
    description: step.description || "",
  };
}

function normalizePluginStepImageForReview(image) {
  return {
    id: normalizeGuid(image.sdkmessageprocessingstepimageid),
    stepId: normalizeGuid(image._sdkmessageprocessingstepid_value),
    name: image.name || image.sdkmessageprocessingstepimageid || "Unnamed image",
    imageTypeName: pluginImageTypeName(image),
    alias: image.entityalias || "",
    messagePropertyName: image.messagepropertyname || "",
    fields: splitPluginFieldList(image.attributes),
  };
}

async function listPluginAssembliesForReview(client, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/pluginassemblies?$select=pluginassemblyid,name,version,culture,publickeytoken,sourcetype,isolationmode,ismanaged&$top=5000");
    return (payload.value || []).map(normalizePluginAssembly).filter(item => item.id);
  } catch (error) {
    limitations.push(`Could not inspect plug-in assemblies: ${error.message}`);
    return [];
  }
}

async function listPluginTypesForReview(client, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/plugintypes?$select=plugintypeid,name,typename,friendlyname,_pluginassemblyid_value,isworkflowactivity&$top=5000");
    return (payload.value || []).map(normalizePluginTypeForReview).filter(item => item.id);
  } catch (error) {
    limitations.push(`Could not inspect plug-in types: ${error.message}`);
    return [];
  }
}

async function listPluginStepsForReview(client, limitations) {
  try {
    const payload = await runDataverseGet(
      client,
      "api/data/v9.2/sdkmessageprocessingsteps?$select=sdkmessageprocessingstepid,name,stage,mode,rank,statuscode,statecode,filteringattributes,description,_sdkmessageid_value,_sdkmessagefilterid_value,_eventhandler_value&$expand=sdkmessageid($select=name),sdkmessagefilterid($select=primaryobjecttypecode,secondaryobjecttypecode),plugintypeid($select=plugintypeid,typename,name,friendlyname)&$top=5000"
    );
    return (payload.value || []).map(normalizePluginStepForReview).filter(item => item.id);
  } catch (error) {
    limitations.push(`Could not inspect plug-in steps: ${error.message}`);
    return [];
  }
}

async function getPluginStepForReviewById(client, stepId) {
  const step = await runDataverseGet(
    client,
    `api/data/v9.2/sdkmessageprocessingsteps(${stepId})?$select=sdkmessageprocessingstepid,name,stage,mode,rank,statuscode,statecode,filteringattributes,description,_sdkmessageid_value,_sdkmessagefilterid_value,_eventhandler_value&$expand=sdkmessageid($select=name),sdkmessagefilterid($select=primaryobjecttypecode,secondaryobjecttypecode),plugintypeid($select=plugintypeid,typename,name,friendlyname)`
  );
  return normalizePluginStepForReview(step);
}

async function listPluginStepImagesForReview(client, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/sdkmessageprocessingstepimages?$select=sdkmessageprocessingstepimageid,name,imagetype,entityalias,attributes,messagepropertyname,_sdkmessageprocessingstepid_value&$top=5000");
    return (payload.value || []).map(normalizePluginStepImageForReview).filter(item => item.id);
  } catch (error) {
    limitations.push(`Could not inspect plug-in step images: ${error.message}`);
    return [];
  }
}

async function resolvePluginTableInfo(client, tableLogicalNames, limitations) {
  const tableInfo = new Map();
  const uniqueNames = [...new Set(tableLogicalNames
    .map(name => String(name || "").trim())
    .filter(Boolean)
    .filter(name => !["none", "unknown"].includes(name.toLowerCase())))]
    .sort((a, b) => a.localeCompare(b));

  for (const tableLogicalName of uniqueNames) {
    const fallback = {
      logicalName: tableLogicalName,
      displayName: tableLogicalName,
      attributes: new Map(),
    };
    try {
      const entity = await getEntityByLogicalName(client, tableLogicalName);
      fallback.logicalName = entity.LogicalName || tableLogicalName;
      fallback.displayName = localizedLabel(entity.DisplayName, fallback.logicalName);
    } catch (error) {
      limitations.push(`Could not resolve table metadata for plug-in table ${tableLogicalName}: ${error.message}`);
    }

    try {
      const attributes = await getEntityAttributesForReview(client, tableLogicalName);
      fallback.attributes = new Map(attributes.map(attribute => [
        String(attribute.logicalName || "").toLowerCase(),
        attribute,
      ]));
    } catch (error) {
      limitations.push(`Could not resolve field metadata for plug-in table ${tableLogicalName}: ${error.message}`);
    }

    tableInfo.set(tableLogicalName.toLowerCase(), fallback);
  }

  return tableInfo;
}

function pluginTableLabel(tableLogicalName, tableInfo) {
  const logicalName = String(tableLogicalName || "").trim();
  if (!logicalName) return "Not table-specific";
  const table = tableInfo.get(logicalName.toLowerCase());
  if (!table) return logicalName;
  return `${table.displayName || table.logicalName} (${table.logicalName || logicalName})`;
}

function pluginFieldLabels(fields, tableLogicalName, tableInfo) {
  const table = tableInfo.get(String(tableLogicalName || "").toLowerCase());
  return fields.map(field => {
    const attribute = table?.attributes?.get(String(field || "").toLowerCase());
    if (!attribute) return field;
    const displayName = attribute.displayName || attribute.logicalName || field;
    return `${displayName} (${attribute.logicalName || field})`;
  });
}

function pluginFilteringFieldsLabel(step, tableInfo) {
  if (step.filteringFields.length) {
    return compactList(pluginFieldLabels(step.filteringFields, step.tableLogicalName, tableInfo));
  }
  return String(step.messageName || "").toLowerCase() === "update"
    ? "All fields (no filtering attributes declared)"
    : "Not field-filtered";
}

function pluginImageFieldsLabel(images, tableLogicalName, tableInfo) {
  if (!images.length) return "No step images";
  const fields = [...new Set(images.flatMap(image => image.fields).map(field => field.toLowerCase()))]
    .map(lowerField => images.flatMap(image => image.fields).find(field => field.toLowerCase() === lowerField))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (!fields.length) return "Step images registered without field list";
  return compactList(pluginFieldLabels(fields, tableLogicalName, tableInfo));
}

function pluginImageSummary(images, tableLogicalName, tableInfo) {
  if (!images.length) return "No step images";
  return compactList(images.map(image => {
    const fields = image.fields.length
      ? compactList(pluginFieldLabels(image.fields, tableLogicalName, tableInfo), 5)
      : "no field list";
    return `${image.name} (${image.imageTypeName}${image.alias ? `, alias ${image.alias}` : ""}: ${fields})`;
  }), 5);
}

function solutionComponentIdSet(components, type) {
  return componentIdsByType(components, type);
}

async function collectSolutionPluginAssemblyReview(client, components, limitations) {
  const assemblyComponentIds = solutionComponentIdSet(components, 91);
  const typeComponentIds = solutionComponentIdSet(components, 90);
  const stepComponentIds = solutionComponentIdSet(components, 92);
  const imageComponentIds = solutionComponentIdSet(components, 93);

  const [assemblies, types, steps, images] = await Promise.all([
    listPluginAssembliesForReview(client, limitations),
    listPluginTypesForReview(client, limitations),
    listPluginStepsForReview(client, limitations),
    listPluginStepImagesForReview(client, limitations),
  ]);

  const assemblyMap = new Map(assemblies.map(assembly => [assembly.id, assembly]));
  const typeMap = new Map(types.map(type => [type.id, type]));
  const imageStepIds = new Set(images
    .filter(image => imageComponentIds.has(image.id))
    .map(image => image.stepId)
    .filter(Boolean));
  const stepMap = new Map(steps.map(step => [step.id, step]));
  for (const stepId of [...new Set([...stepComponentIds, ...imageStepIds])]) {
    if (stepMap.has(stepId)) continue;
    try {
      const step = await getPluginStepForReviewById(client, stepId);
      if (step.id) stepMap.set(step.id, step);
    } catch (error) {
      limitations.push(`Could not inspect selected solution plug-in step ${stepId}: ${error.message}`);
    }
  }
  const availableSteps = [...stepMap.values()];

  const selectedTypeIds = new Set([...typeComponentIds]);
  for (const type of types) {
    if (assemblyComponentIds.has(type.assemblyId)) selectedTypeIds.add(type.id);
  }

  const selectedSteps = availableSteps.filter(step => (
    stepComponentIds.has(step.id)
    || imageStepIds.has(step.id)
    || selectedTypeIds.has(step.pluginTypeId)
  ));

  for (const step of selectedSteps) {
    if (step.pluginTypeId) selectedTypeIds.add(step.pluginTypeId);
  }

  const selectedAssemblyIds = new Set([...assemblyComponentIds]);
  for (const typeId of selectedTypeIds) {
    const type = typeMap.get(typeId);
    if (type?.assemblyId) selectedAssemblyIds.add(type.assemblyId);
  }

  const selectedTypes = [...selectedTypeIds]
    .map(typeId => typeMap.get(typeId))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));

  const imagesByStep = new Map();
  for (const image of images) {
    if (!selectedSteps.some(step => step.id === image.stepId)) continue;
    if (!imagesByStep.has(image.stepId)) imagesByStep.set(image.stepId, []);
    imagesByStep.get(image.stepId).push(image);
  }
  for (const stepImages of imagesByStep.values()) {
    stepImages.sort((a, b) => `${a.imageTypeName} ${a.name}`.localeCompare(`${b.imageTypeName} ${b.name}`));
  }

  const tableInfo = await resolvePluginTableInfo(client, selectedSteps.map(step => step.tableLogicalName), limitations);

  const stepRows = selectedSteps
    .map(step => {
      const type = typeMap.get(step.pluginTypeId);
      const assembly = assemblyMap.get(type?.assemblyId || "");
      const stepImages = imagesByStep.get(step.id) || [];
      const imageFields = [...new Set(stepImages.flatMap(image => image.fields).map(field => field.toLowerCase()))]
        .map(lowerField => stepImages.flatMap(image => image.fields).find(field => field.toLowerCase() === lowerField))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      return {
        assemblyId: assembly?.id || type?.assemblyId || "",
        assemblyName: assembly?.name || "Assembly not resolved",
        pluginTypeId: type?.id || step.pluginTypeId,
        pluginTypeName: type?.name || step.pluginTypeName,
        stepId: step.id,
        stepName: step.name,
        messageName: step.messageName,
        tableLogicalName: step.tableLogicalName,
        tableName: pluginTableLabel(step.tableLogicalName, tableInfo),
        secondaryTableLogicalName: step.secondaryTableLogicalName,
        filteringFields: step.filteringFields,
        filteringFieldsLabel: pluginFilteringFieldsLabel(step, tableInfo),
        imageFields,
        imageFieldsLabel: pluginImageFieldsLabel(stepImages, step.tableLogicalName, tableInfo),
        images: stepImages,
        imageSummary: pluginImageSummary(stepImages, step.tableLogicalName, tableInfo),
        stageName: step.stageName,
        modeName: step.modeName,
        statusName: step.statusName,
        rank: step.rank,
        description: step.description,
      };
    })
    .sort((a, b) => `${a.assemblyName} ${a.pluginTypeName} ${a.stepName}`.localeCompare(`${b.assemblyName} ${b.pluginTypeName} ${b.stepName}`));

  const selectedAssemblies = [...selectedAssemblyIds]
    .map(assemblyId => assemblyMap.get(assemblyId) || {
      id: assemblyId,
      name: "Assembly not resolved",
      version: "",
      culture: "",
      publicKeyToken: "",
      sourceName: "unknown",
      isolationName: "unknown",
      isManaged: null,
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const assemblySummaries = selectedAssemblies.map(assembly => ({
    ...assembly,
    pluginTypes: selectedTypes.filter(type => type.assemblyId === assembly.id),
    steps: stepRows.filter(row => row.assemblyId === assembly.id),
  }));

  return {
    assemblies: assemblySummaries,
    pluginTypes: selectedTypes,
    stepRows,
    componentCounts: {
      assemblies: assemblyComponentIds.size,
      pluginTypes: typeComponentIds.size,
      steps: stepComponentIds.size,
      images: imageComponentIds.size,
    },
  };
}

function buildPluginAssemblyStepReviewReport({ client, solutionInfo, generatedAt, assemblies, stepRows, totals, limitations }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} Plug-in Assembly and Step Review`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Plug-in assemblies listed | ${totals.assemblies} |`);
  lines.push(`| Plug-in types listed | ${totals.pluginTypes} |`);
  lines.push(`| Plug-in steps listed | ${totals.steps} |`);
  lines.push(`| Steps with table-specific registration | ${totals.tableSpecificSteps} |`);
  lines.push(`| Steps with filtering fields declared | ${totals.stepsWithFilteringFields} |`);
  lines.push(`| Step images listed | ${totals.images} |`);
  lines.push("");
  lines.push("## Plug-in Assemblies");
  lines.push("");
  lines.push("| Assembly | Managed | Version | Isolation | Source | Plug-in Types | Steps |");
  lines.push("| --- | --- | --- | --- | --- | ---: | ---: |");
  for (const assembly of assemblies) {
    lines.push(`| ${markdownCell(assembly.name)} | ${assembly.isManaged === null ? "Unknown" : assembly.isManaged ? "Yes" : "No"} | ${markdownCell(assembly.version || "unknown")} | ${markdownCell(assembly.isolationName || "unknown")} | ${markdownCell(assembly.sourceName || "unknown")} | ${assembly.pluginTypes.length} | ${assembly.steps.length} |`);
  }
  if (!assemblies.length) {
    lines.push("| No plug-in assemblies found in the selected solution |  |  |  |  | 0 | 0 |");
  }
  lines.push("");
  lines.push("## Plug-in Steps");
  lines.push("");
  lines.push("| Assembly | Plug-in Type | Step | Message | Table | Filtering Fields | Image Fields | Stage | Mode | Status |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of stepRows) {
    lines.push(`| ${markdownCell(row.assemblyName)} | ${markdownCell(row.pluginTypeName)} | ${markdownCell(row.stepName)} | ${markdownCell(row.messageName)} | ${markdownCell(row.tableName)} | ${markdownCell(row.filteringFieldsLabel)} | ${markdownCell(row.imageFieldsLabel)} | ${markdownCell(row.stageName)} | ${markdownCell(row.modeName)} | ${markdownCell(row.statusName)} |`);
  }
  if (!stepRows.length) {
    lines.push("| No plug-in steps found for the selected solution assemblies/types/steps |  |  |  |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Step Image Details");
  lines.push("");
  lines.push("| Assembly | Step | Images |");
  lines.push("| --- | --- | --- |");
  for (const row of stepRows.filter(row => row.images.length)) {
    lines.push(`| ${markdownCell(row.assemblyName)} | ${markdownCell(row.stepName)} | ${markdownCell(row.imageSummary)} |`);
  }
  if (!stepRows.some(row => row.images.length)) {
    lines.push("| No plug-in step images found for listed steps |  |  |");
  }
  lines.push("");
  lines.push("## Assembly Details");
  lines.push("");
  for (const assembly of assemblies) {
    lines.push(`### ${assembly.name}`);
    lines.push("");
    lines.push("| Plug-in Type | Steps | Tables Impacted |");
    lines.push("| --- | ---: | --- |");
    for (const type of assembly.pluginTypes) {
      const typeSteps = assembly.steps.filter(row => row.pluginTypeId === type.id);
      const tables = [...new Set(typeSteps.map(row => row.tableName).filter(Boolean))];
      lines.push(`| ${markdownCell(type.name)} | ${typeSteps.length} | ${markdownCell(compactList(tables))} |`);
    }
    if (!assembly.pluginTypes.length) {
      lines.push("| No plug-in types resolved for this assembly | 0 |  |");
    }
    lines.push("");
  }
  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: Dataverse solution components, plug-in assemblies, plug-in types, SDK message processing steps, SDK message filters, and plug-in step images.");
  lines.push("- Table rule: the impacted table is read from the step SDK message filter primary object type code.");
  lines.push("- Field rule: filtering fields come from step filtering attributes; image fields come from plug-in step image attributes.");
  lines.push("- Empty update filtering fields mean the update step is not field-filtered and may run for any updated field.");
  lines.push("- Raw secrets included: No");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function reviewSolutionPluginAssemblies(body) {
  const client = body.client || "";
  const solution = body.solution || "";
  assertClientName(client);
  if (!solution) {
    const error = new Error("Solution is required.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const limitations = [];
  const [solutions, componentsPayload] = await Promise.all([
    listSolutionsForClient(client),
    runPowerPlatform(client, ["--json", "--no-cache", "solution", "components", solution]).then(parseJsonCommand),
  ]);
  const solutionInfo = solutions.find(item => item.uniqueName === solution) || {
    uniqueName: solution,
    friendlyName: solution,
    solutionId: "",
    isManaged: false,
  };
  const components = componentsPayload.value || [];
  const { assemblies, pluginTypes, stepRows, componentCounts } = await collectSolutionPluginAssemblyReview(client, components, limitations);
  const totals = {
    assemblies: assemblies.length,
    pluginTypes: pluginTypes.length,
    steps: stepRows.length,
    tableSpecificSteps: stepRows.filter(row => row.tableLogicalName).length,
    stepsWithFilteringFields: stepRows.filter(row => row.filteringFields.length).length,
    images: stepRows.reduce((sum, row) => sum + row.images.length, 0),
    solutionAssemblyComponents: componentCounts.assemblies,
    solutionPluginTypeComponents: componentCounts.pluginTypes,
    solutionPluginStepComponents: componentCounts.steps,
    solutionPluginStepImageComponents: componentCounts.images,
  };

  const solutionSlug = slugify(solution);
  const reportDir = path.join(getClientPath(client), "markdown", solutionSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "plugin-assembly-step-review.md");
  await fsp.writeFile(reportPath, buildPluginAssemblyStepReviewReport({
    client,
    solutionInfo,
    generatedAt,
    assemblies,
    stepRows,
    totals,
    limitations,
  }), "utf8");

  return {
    skillId: "solution-plugin-assembly-step-review",
    skillName: "Review Plug-in Assemblies",
    client,
    solution,
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([{ path: reportPath, type: "Markdown Report" }]),
    assemblies,
    stepRows,
    totals,
    limitations,
    message: `Documented ${stepRows.length} plug-in step(s) across ${assemblies.length} plug-in assembl${assemblies.length === 1 ? "y" : "ies"}.`,
  };
}

const CODE_REVIEW_SKIP_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  "bower_components",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".output",
  "bin",
  "obj",
  "target",
  ".terraform",
  ".venv",
  "venv",
  "env",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".gradle",
]);

const CODE_REVIEW_TEXT_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".json",
  ".cs",
  ".csproj",
  ".sln",
  ".vb",
  ".py",
  ".ps1",
  ".psm1",
  ".java",
  ".kt",
  ".go",
  ".rs",
  ".php",
  ".rb",
  ".yml",
  ".yaml",
  ".xml",
  ".config",
  ".props",
  ".targets",
  ".html",
  ".css",
  ".scss",
  ".sql",
  ".sh",
  ".bash",
  ".dockerfile",
  ".tf",
  ".md",
  ".txt",
]);

const CODE_REVIEW_SPECIAL_FILES = new Set([
  "dockerfile",
  "makefile",
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "requirements.txt",
  "pyproject.toml",
  "poetry.lock",
  "pom.xml",
  "build.gradle",
  "gradlew",
  ".gitignore",
  ".dockerignore",
  "appsettings.json",
  "appsettings.development.json",
  "web.config",
  "readme.md",
  ".env",
  ".env.local",
  ".env.production",
]);

const CODE_REVIEW_MAX_FILES = 2500;
const CODE_REVIEW_MAX_READ_BYTES = 512 * 1024;
const CODE_REVIEW_MAX_FINDINGS = 200;

function isReviewableCodeFile(filePath) {
  const base = path.basename(filePath).toLowerCase();
  const ext = path.extname(filePath).toLowerCase();
  return CODE_REVIEW_SPECIAL_FILES.has(base) || CODE_REVIEW_TEXT_EXTENSIONS.has(ext);
}

function isEnvironmentSecretFile(filePath) {
  const base = path.basename(filePath).toLowerCase();
  return base === ".env" || /^\.env\.(?!example$|sample$|template$)/i.test(base);
}

function codeReviewRelative(root, filePath) {
  return path.relative(root, filePath).replace(/\\/g, "/") || ".";
}

async function walkCodeReviewFiles(root, limitations) {
  const files = [];
  const folders = [];
  let skippedBySize = 0;
  let skippedByLimit = 0;

  async function visit(current) {
    if (files.length >= CODE_REVIEW_MAX_FILES) {
      skippedByLimit += 1;
      return;
    }
    let entries = [];
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch (error) {
      limitations.push(`Could not read folder ${current}: ${error.message}`);
      return;
    }
    folders.push(codeReviewRelative(root, current));

    for (const entry of entries) {
      if (files.length >= CODE_REVIEW_MAX_FILES) {
        skippedByLimit += 1;
        return;
      }
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (CODE_REVIEW_SKIP_DIRS.has(entry.name.toLowerCase())) continue;
        await visit(fullPath);
        continue;
      }
      if (!entry.isFile() || !isReviewableCodeFile(fullPath)) continue;
      let stat;
      try {
        stat = await fsp.stat(fullPath);
      } catch (error) {
        limitations.push(`Could not stat file ${codeReviewRelative(root, fullPath)}: ${error.message}`);
        continue;
      }
      if (stat.size > CODE_REVIEW_MAX_READ_BYTES) {
        skippedBySize += 1;
        continue;
      }
      files.push({
        path: fullPath,
        relativePath: codeReviewRelative(root, fullPath),
        extension: path.extname(fullPath).toLowerCase() || path.basename(fullPath).toLowerCase(),
        size: stat.size,
      });
    }
  }

  await visit(root);
  if (skippedBySize) limitations.push(`${skippedBySize} file(s) were skipped because they exceeded ${CODE_REVIEW_MAX_READ_BYTES} bytes.`);
  if (skippedByLimit) limitations.push(`File scan stopped after ${CODE_REVIEW_MAX_FILES} reviewable file(s).`);
  return {
    files: files.sort((a, b) => a.relativePath.localeCompare(b.relativePath)),
    folders: folders.sort((a, b) => a.localeCompare(b)),
  };
}

async function readCodeReviewText(file, limitations) {
  if (isEnvironmentSecretFile(file.path)) return "";
  try {
    return (await fsp.readFile(file.path, "utf8")).replace(/^\uFEFF/, "");
  } catch (error) {
    limitations.push(`Could not read ${file.relativePath}: ${error.message}`);
    return "";
  }
}

function addCodeFinding(findings, finding) {
  if (findings.length >= CODE_REVIEW_MAX_FINDINGS) return;
  const key = [
    finding.severity,
    finding.category,
    finding.file,
    finding.line || "",
    finding.title,
  ].join("|").toLowerCase();
  if (findings.some(existing => [
    existing.severity,
    existing.category,
    existing.file,
    existing.line || "",
    existing.title,
  ].join("|").toLowerCase() === key)) return;
  findings.push({
    severity: finding.severity || "Low",
    category: finding.category || "Code quality",
    file: finding.file || "",
    line: finding.line || "",
    title: finding.title || "",
    recommendation: finding.recommendation || "",
  });
}

function lineLooksPlaceholder(line) {
  return /example|sample|placeholder|changeme|your-|<|>|xxx|todo|dummy|null|undefined/i.test(line);
}

function lineLooksLikeReviewRule(line) {
  return /\/.+\.test\((compact|line)\)/.test(line)
    || /^const\s+\w+\s*=\s*\/.+\/[a-z]*;?$/.test(line);
}

function analyzeCodeFile(file, text, findings) {
  if (isEnvironmentSecretFile(file.path)) {
    addCodeFinding(findings, {
      severity: "Medium",
      category: "Secrets",
      file: file.relativePath,
      title: "Environment file is present in the deployed folder",
      recommendation: "Confirm this file is intended for deployment and contains no secrets. Prefer deployment-time environment variables or a managed secret store.",
    });
    return;
  }

  const lines = text.split(/\r?\n/);
  let consoleLogCount = 0;
  let todoCount = 0;
  let emptyCatchCount = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index];
    const compact = line.trim();
    if (!compact) continue;

    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "High",
        category: "Secrets",
        file: file.relativePath,
        line: lineNumber,
        title: "Private key material appears to be present",
        recommendation: "Remove private keys from deployed source and rotate the credential. Store private keys in a managed secret store.",
      });
    }

    if (/(password|passwd|pwd|secret|token|api[_-]?key|client[_-]?secret|connectionstring)\s*[:=]\s*["'][^"']{8,}["']/i.test(compact) && !lineLooksPlaceholder(compact)) {
      addCodeFinding(findings, {
        severity: "High",
        category: "Secrets",
        file: file.relativePath,
        line: lineNumber,
        title: "Possible hard-coded secret or token",
        recommendation: "Move secrets into a managed secret store or environment variable and rotate the exposed value if it has been deployed.",
      });
    }

    if (/(Server|Data Source)\s*=.+;(User ID|User Id|UID)\s*=.+;(Password|PWD)\s*=/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "High",
        category: "Secrets",
        file: file.relativePath,
        line: lineNumber,
        title: "Connection string appears to include embedded credentials",
        recommendation: "Use managed identity or a secret store reference rather than deploying database credentials in source/config.",
      });
    }

    if (!/xmlns\s*=/.test(compact) && /["'`]http:\/\/(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b|www\.w3\.org\b|schemas\.)[a-z0-9.-]+/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "Medium",
        category: "Transport security",
        file: file.relativePath,
        line: lineNumber,
        title: "Plain HTTP URL found",
        recommendation: "Use HTTPS for external calls unless this is a documented internal-only endpoint protected by another channel.",
      });
    }

    if (/\beval\s*\(|new Function\s*\(/.test(compact)) {
      addCodeFinding(findings, {
        severity: "High",
        category: "Injection risk",
        file: file.relativePath,
        line: lineNumber,
        title: "Dynamic code execution detected",
        recommendation: "Avoid dynamic code execution. Replace with explicit parsing or a constrained command map.",
      });
    }

    if (/child_process\.(exec|execSync)\s*\(|\bProcess\.Start\s*\(/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "Medium",
        category: "Command execution",
        file: file.relativePath,
        line: lineNumber,
        title: "Shell or process execution found",
        recommendation: "Review input handling around process execution and prefer argument arrays over interpolated shell commands.",
      });
    }

    if (!lineLooksLikeReviewRule(compact) && (/["'`]\s*(SELECT|UPDATE|DELETE|INSERT)\b.+(\+|\$\{|String\.Format|format\()/i.test(compact) || /ExecuteSqlRaw\s*\(\s*\$?"/i.test(compact))) {
      addCodeFinding(findings, {
        severity: "High",
        category: "SQL injection",
        file: file.relativePath,
        line: lineNumber,
        title: "SQL appears to be built dynamically",
        recommendation: "Use parameterised queries or ORM parameter binding for user-controlled values.",
      });
    }

    if (!lineLooksLikeReviewRule(compact) && /rejectUnauthorized\s*:\s*false|TrustServerCertificate\s*=\s*True|ValidateIssuer\s*=\s*false|ServerCertificateCustomValidationCallback.+true/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "High",
        category: "Transport security",
        file: file.relativePath,
        line: lineNumber,
        title: "TLS or certificate validation appears to be disabled",
        recommendation: "Enable certificate validation and fix the certificate trust chain rather than bypassing validation.",
      });
    }

    if (!lineLooksLikeReviewRule(compact) && /Access-Control-Allow-Origin.+\*|cors\s*\(\s*{[^}]*origin\s*:\s*["']\*["']/i.test(compact)) {
      addCodeFinding(findings, {
        severity: "Medium",
        category: "Web security",
        file: file.relativePath,
        line: lineNumber,
        title: "Wildcard CORS configuration found",
        recommendation: "Restrict CORS origins to known domains and document any deliberate public API exposure.",
      });
    }

    if (/console\.log\s*\(/.test(compact)) consoleLogCount += 1;
    if (/\b(TODO|FIXME|HACK)\b/i.test(compact)) todoCount += 1;
    if (/catch\s*(\([^)]*\))?\s*{\s*}/i.test(compact)) emptyCatchCount += 1;
  }

  if (consoleLogCount >= 5) {
    addCodeFinding(findings, {
      severity: "Low",
      category: "Logging",
      file: file.relativePath,
      title: `${consoleLogCount} console.log statements found`,
      recommendation: "Replace ad hoc console logging with structured logging and remove noisy deployment diagnostics.",
    });
  }
  if (todoCount) {
    addCodeFinding(findings, {
      severity: "Low",
      category: "Maintainability",
      file: file.relativePath,
      title: `${todoCount} TODO/FIXME/HACK marker(s) found`,
      recommendation: "Review open markers before accepting the deployed code as production-ready.",
    });
  }
  if (emptyCatchCount) {
    addCodeFinding(findings, {
      severity: "Medium",
      category: "Reliability",
      file: file.relativePath,
      title: `${emptyCatchCount} empty catch block(s) found`,
      recommendation: "Log, handle, or rethrow exceptions so operational failures are diagnosable.",
    });
  }
}

function collectCodeReviewMatches(text, patterns) {
  const values = new Set();
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (match[1]) values.add(match[1]);
    }
  }
  return [...values].sort((a, b) => a.localeCompare(b));
}

function detectDataversePluginLogic(file, text) {
  if (file.extension !== ".cs" || !text.trim()) return null;

  const implementsPlugin = /:\s*[^\r\n{]*\bIPlugin\b/.test(text);
  const inheritsPluginBase = /:\s*[^\r\n{]*\bPluginBase\b/.test(text);
  const definesPluginBase = /\bclass\s+PluginBase\b/.test(text);
  const hasPluginContext = /\bIPluginExecutionContext\b/.test(text);
  const hasOrganizationService = /\bIOrganizationService(?:Factory)?\b/.test(text);
  const hasXrmSdk = /\bMicrosoft\.Xrm\.Sdk\b/.test(text);
  const hasSdkEntityLogic = /\b(?:Entity|EntityReference|QueryExpression|OrganizationRequest|ColumnSet|ConditionExpression)\b/.test(text);
  const pluginNamedPath = /plugin/i.test(file.relativePath);
  const isEntryPoint = implementsPlugin || inheritsPluginBase;
  const isBaseClass = definesPluginBase && implementsPlugin;
  const isRelatedLogic = hasXrmSdk && (hasOrganizationService || hasSdkEntityLogic);
  if (!isEntryPoint && !isBaseClass && !(pluginNamedPath && isRelatedLogic) && !(hasPluginContext && hasOrganizationService)) return null;

  const namespaceMatch = text.match(/\bnamespace\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/);
  const classMatches = [...text.matchAll(/\b(?:class|interface|record|struct)\s+([A-Za-z_]\w*)\s*(?:\:\s*([^\r\n{]+))?/g)];
  const pluginClasses = classMatches
    .filter(match => /\b(?:IPlugin|PluginBase)\b/.test(match[2] || ""))
    .map(match => match[1]);
  const classes = pluginClasses.length ? pluginClasses : classMatches.map(match => match[1]);
  const registrations = [...text.matchAll(/\bRegistration\s*:\s*([a-z][a-z0-9_]*)\s*\|\s*([A-Za-z][A-Za-z0-9]*)\s*\|\s*([^|\r\n*]+?)(?:\s*\|\s*([^\r\n*]+))?\s*(?:\*\/|$)/gim)];
  const messages = [...new Set([
    ...registrations.map(match => match[2]),
    ...collectCodeReviewMatches(text, [
    /\bMessageName\s*(?:==|!=)\s*["']([A-Za-z][A-Za-z0-9]*)["']/gi,
    /\bMessageName\s*\.\s*Equals\s*\(\s*["']([A-Za-z][A-Za-z0-9]*)["']/gi,
    /["']([A-Za-z][A-Za-z0-9]*)["']\s*\.\s*Equals\s*\([^)]*\bMessageName\b/gi,
    /\bMessageName\.([A-Za-z][A-Za-z0-9]*)\b/g,
    ]),
  ])].sort((a, b) => a.localeCompare(b));
  const stageNumbers = collectCodeReviewMatches(text, [
    /\b(?:context\.)?Stage\s*(?:==|!=)\s*(10|20|40)\b/gi,
  ]);
  const normalizePluginStage = value => {
    const stage = String(value || "").trim();
    if (/pre[ -]?validation/i.test(stage)) return "10 (Pre-validation)";
    if (/pre[ -]?operation/i.test(stage)) return "20 (Pre-operation)";
    if (/post[ -]?operation/i.test(stage)) return "40 (Post-operation)";
    return stage;
  };
  const stageNames = [...new Set([
    ...stageNumbers.map(stage => ({
    10: "10 (Pre-validation)",
    20: "20 (Pre-operation)",
    40: "40 (Post-operation)",
    })[stage] || stage),
    ...registrations.map(match => normalizePluginStage(match[3])),
  ])];
  const targetTables = [...new Set([
    ...registrations.map(match => match[1]),
    ...collectCodeReviewMatches(text, [
    /\b(?:PrimaryEntityName|LogicalName)\s*(?:==|!=)\s*["']([a-z][a-z0-9_]*)["']/gi,
    ]),
  ])].sort((a, b) => a.localeCompare(b));
  const tables = [...new Set([
    ...targetTables,
    ...collectCodeReviewMatches(text, [
    /\bnew\s+(?:Entity|EntityReference|QueryExpression)\s*\(\s*["']([a-z][a-z0-9_]*)["']/gi,
    /\b(?:Retrieve|Delete)\s*\(\s*["']([a-z][a-z0-9_]*)["']/gi,
    ]),
  ])].sort((a, b) => a.localeCompare(b));
  const fields = collectCodeReviewMatches(text, [
    /\bGetAttributeValue\s*<[^>]+>\s*\(\s*["']([a-z][a-z0-9_]*)["']/gi,
    /\[\s*["']([a-z][a-z0-9_]*)["']\s*\]/gi,
    /\b(?:ConditionExpression|AddCondition)\s*\(\s*["']([a-z][a-z0-9_]*)["']/gi,
  ]).filter(value => !["target"].includes(value.toLowerCase()));
  const operations = collectCodeReviewMatches(text, [
    /\bservice\s*\.\s*(Create|Update|Delete|Retrieve|RetrieveMultiple|Execute)\s*\(/gi,
  ]);
  const relatedCalls = [...text.matchAll(/\b([A-Z][A-Za-z0-9_]*(?:Service|Mapper|Handler|Helper))\s*\.\s*([A-Z][A-Za-z0-9_]*)\s*\(/g)]
    .map(match => `${match[1]}.${match[2]}`)
    .filter((value, index, values) => values.indexOf(value) === index)
    .sort((a, b) => a.localeCompare(b));
  const inputParameters = collectCodeReviewMatches(text, [
    /\b(?:InputParameters|OutputParameters|PreEntityImages|PostEntityImages)\s*\[\s*["']([^"']+)["']\s*\]/gi,
  ]);
  const modes = [...new Set(registrations.map(match => (match[4] || "").trim()).filter(Boolean))];
  const methods = collectCodeReviewMatches(text, [
    /\b(?:public|protected|internal|private)\s+(?:static\s+)?(?:abstract\s+|override\s+|virtual\s+)?(?:async\s+)?[A-Za-z_][\w<>,.?\[\]]*\s+([A-Za-z_]\w*)\s*\(/g,
  ]);

  return {
    kind: isBaseClass ? "Plug-in base class" : isEntryPoint ? "Plug-in entry point" : "Supporting Dataverse logic",
    confidence: isEntryPoint || isBaseClass ? "High" : "Medium",
    file: file.relativePath,
    namespace: namespaceMatch?.[1] || "",
    classes,
    messages,
    stages: stageNames,
    modes,
    targetTables,
    tables,
    fields,
    operations,
    relatedCalls,
    inputParameters,
    methods,
    referencedBy: [],
  };
}

function findCalledPluginLogic(files, fileTextByPath, pluginLogic) {
  const calledTypes = new Map();
  for (const item of pluginLogic) {
    for (const call of item.relatedCalls) {
      const typeName = call.split(".")[0];
      if (!calledTypes.has(typeName)) calledTypes.set(typeName, new Set());
      calledTypes.get(typeName).add(item.file);
    }
  }

  const existingFiles = new Set(pluginLogic.map(item => item.file.toLowerCase()));
  const related = [];
  for (const file of files.filter(item => item.extension === ".cs" && !existingFiles.has(item.relativePath.toLowerCase()))) {
    const text = fileTextByPath.get(file.relativePath) || "";
    const namespaceMatch = text.match(/\bnamespace\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)/);
    for (const [typeName, referencedBy] of calledTypes) {
      if (!new RegExp(`\\b(?:class|interface|record|struct)\\s+${typeName}\\b`).test(text)) continue;
      related.push({
        kind: "Called application logic",
        confidence: "High",
        file: file.relativePath,
        namespace: namespaceMatch?.[1] || "",
        classes: [typeName],
        messages: [],
        stages: [],
        modes: [],
        targetTables: [],
        tables: [],
        fields: [],
        operations: [],
        relatedCalls: [],
        inputParameters: [],
        methods: collectCodeReviewMatches(text, [
          /\b(?:public|protected|internal|private)\s+(?:static\s+)?(?:async\s+)?[A-Za-z_][\w<>,.?\[\]]*\s+([A-Za-z_]\w*)\s*\(/g,
        ]),
        referencedBy: [...referencedBy].sort((a, b) => a.localeCompare(b)),
      });
    }
  }
  return related;
}

function csharpXmlSummary(text) {
  const match = text.match(/<summary>([\s\S]*?)<\/summary>/i);
  if (!match) return "";
  return match[1]
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*\/\/\/\s?/, "").replace(/^\s*\*\s?/, "").trim())
    .filter(line => line && !/^Registration\s*:|^Register\s+on\b/i.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPluginPseudoFlow(item, text) {
  const steps = [];
  const summary = csharpXmlSummary(text);
  if (summary) steps.push(`Purpose: ${summary}`);

  if (item.kind === "Plug-in base class") {
    if (/\bIPluginExecutionContext\b/.test(text)) steps.push("Obtain the Dataverse plug-in execution context from the service provider.");
    if (/\bIOrganizationServiceFactory\b/.test(text)) steps.push("Create an Organization Service using the execution user so derived plug-ins can read and write Dataverse data.");
    if (/\bITracingService\b/.test(text)) steps.push("Obtain the tracing service for operational diagnostics.");
    if (/\bExecute\s*\(\s*context\s*,\s*service\s*,\s*tracingService\s*\)/i.test(text)) steps.push("Delegate execution to the concrete plug-in implementation with the context, service, and tracing dependencies.");
    if (/\bInvalidPluginExecutionException\b/.test(text)) steps.push("Preserve known plug-in exceptions; trace unexpected exceptions and return them to Dataverse as plug-in execution failures.");
    return steps;
  }

  if (item.kind === "Plug-in entry point") {
    const triggerParts = [];
    if (item.modes.length) triggerParts.push(item.modes.join(" or ").toLowerCase());
    if (item.messages.length) triggerParts.push(`${item.messages.join("/")} message`);
    if (item.targetTables.length) triggerParts.push(`for ${item.targetTables.join(", ")}`);
    if (item.stages.length) triggerParts.push(`at ${item.stages.join(" or ")}`);
    if (triggerParts.length) steps.push(`Run ${triggerParts.join(" ")}.`);

    if (/\bMessageName\s*(?:==|!=)|\bStage\s*(?:==|!=)/i.test(text)) {
      steps.push("Stop without making changes when the message or pipeline stage does not match the expected registration.");
    }
    if (/\bInputParameters\s*\[\s*["']Target["']\s*\]/i.test(text)) {
      steps.push("Read the Target row from the plug-in input parameters; stop if a usable Dataverse entity was not supplied.");
    }
    if (/\bLogicalName\s*(?:==|!=)/i.test(text)) {
      steps.push(`Stop when the Target table is not one of the supported tables${item.targetTables.length ? ` (${item.targetTables.join(", ")})` : ""}.`);
    }
    if (/\bBuildAddressUpdates\s*\(/.test(text)) steps.push("Translate changed account/contact address attributes into customer address fields; stop when no supported address fields changed.");
    if (/\bGetAddressNumber\s*\(/.test(text)) steps.push("Determine whether address slot 1, 2, or 3 changed from the Target attribute names.");

    const mapperTypes = collectCodeReviewMatches(text, [
      /\bnew\s+([A-Za-z_]\w*Mapper)\s*\(/g,
    ]);
    if (mapperTypes.length && /\.ToModel\s*\(/.test(text)) steps.push(`Map the Dataverse Target into a domain model using ${mapperTypes.join(", ")}.`);
    if (item.relatedCalls.length) steps.push(`Invoke the supporting business logic: ${item.relatedCalls.join(", ")}.`);
    if (mapperTypes.length && /\.ApplyToEntity\s*\(/.test(text)) steps.push("Apply the processed domain-model values back onto the Target row before Dataverse continues the operation.");

    if (/\bnew\s+QueryExpression\s*\(/.test(text)) {
      steps.push(`Query Dataverse for matching ${item.tables.includes("customeraddress") ? "customeraddress rows" : "rows"}, applying the configured filter conditions.`);
    }
    if (/\.RetrieveMultiple\s*\(/.test(text) && /\.Count\s*==\s*0/.test(text) && /\.Create\s*\(/.test(text) && /\.Update\s*\(/.test(text)) {
      steps.push("If no matching row exists, create one; otherwise apply the changed values to each match and update it.");
    } else if (item.operations.length) {
      steps.push(`Perform these Dataverse operations as required by the branches in the code: ${item.operations.join(", ")}.`);
    }
    return steps;
  }

  if (item.kind === "Supporting Dataverse logic") {
    if (/\bMapper\b/i.test(item.classes.join(" ")) || /\bToModel\s*\(|\bApplyToEntity\s*\(/.test(text)) {
      steps.push(`Map Dataverse entity attributes${item.fields.length ? ` (${compactList(item.fields, 12)})` : ""} between SDK entities and domain models.`);
    } else {
      steps.push("Provide supporting Dataverse SDK entity or query logic used by the plug-in implementation.");
    }
    if (item.methods.length) steps.push(`Expose the supporting methods: ${item.methods.join(", ")}.`);
    return steps;
  }

  if (item.kind === "Called application logic") {
    if (item.referencedBy.length) steps.push(`Run as business logic called by ${item.referencedBy.map(value => path.posix.basename(value, ".cs")).join(", ")}.`);
    if (item.methods.length) steps.push(`Coordinate the application rules through ${item.methods.join(", ")}.`);
    if (/\bIsNullOrWhiteSpace\s*\(/.test(text) && /\bInvalidOperationException\b/.test(text)) steps.push("Validate required model values and stop processing with an error when required data is missing.");
    if (/\?\?=/.test(text)) steps.push("Populate default model values only when those values have not already been supplied.");
    return steps;
  }

  return steps;
}

function codeReviewExtensionInventory(files) {
  const counts = new Map();
  for (const file of files) {
    counts.set(file.extension, (counts.get(file.extension) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([extension, count]) => ({ extension, count }))
    .sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension));
}

function codeReviewFolderInventory(files, folders) {
  const counts = new Map(folders.map(folder => [folder, 0]));
  for (const file of files) {
    const folder = path.posix.dirname(file.relativePath);
    counts.set(folder, (counts.get(folder) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([folder, count]) => ({ folder, count }))
    .sort((a, b) => {
      if (a.folder === ".") return -1;
      if (b.folder === ".") return 1;
      return a.folder.localeCompare(b.folder);
    });
}

function detectCodeReviewProject(root, files, fileTextByPath, findings) {
  const byPath = new Map(files.map(file => [file.relativePath.toLowerCase(), file]));
  const hasFile = name => files.some(file => path.basename(file.relativePath).toLowerCase() === name.toLowerCase());
  const hasFileInFolder = (folder, name) => byPath.has(path.posix.join(folder, name).toLowerCase());
  const projectTypes = [];
  const frameworks = new Set();
  const packageFiles = files.filter(file => path.basename(file.relativePath).toLowerCase() === "package.json");

  if (packageFiles.length) {
    projectTypes.push("Node.js / JavaScript");
    for (const packageFile of packageFiles) {
      const packageFolder = path.posix.dirname(packageFile.relativePath);
      try {
        const packageJson = JSON.parse(fileTextByPath.get(packageFile.relativePath) || "{}");
        const deps = { ...(packageJson.dependencies || {}), ...(packageJson.devDependencies || {}) };
        for (const [name] of Object.entries(deps)) {
          if (["react", "next", "vue", "angular", "@angular/core", "express", "fastify", "koa", "vite", "typescript"].includes(name)) frameworks.add(name);
        }
        if (!packageJson.scripts?.test) {
          addCodeFinding(findings, {
            severity: "Low",
            category: "Testing",
            file: packageFile.relativePath,
            title: "No npm test script declared",
            recommendation: "Add a repeatable test script so deployed code can be verified consistently.",
          });
        }
      } catch {
        addCodeFinding(findings, {
          severity: "Medium",
          category: "Build metadata",
          file: packageFile.relativePath,
          title: "package.json could not be parsed",
          recommendation: "Fix package metadata so dependency and script checks can run reliably.",
        });
      }
      if (!hasFileInFolder(packageFolder, "package-lock.json") && !hasFileInFolder(packageFolder, "pnpm-lock.yaml") && !hasFileInFolder(packageFolder, "yarn.lock")) {
        addCodeFinding(findings, {
          severity: "Medium",
          category: "Dependency management",
          file: packageFile.relativePath,
          title: "No JavaScript lockfile found beside package.json",
          recommendation: "Commit a package lockfile for this project to make deployments reproducible.",
        });
      }
    }
  }

  if (files.some(file => file.extension === ".csproj" || file.extension === ".sln")) projectTypes.push(".NET");
  if (hasFile("requirements.txt") || hasFile("pyproject.toml")) projectTypes.push("Python");
  if (hasFile("pom.xml") || hasFile("build.gradle")) projectTypes.push("Java / JVM");
  if (files.some(file => file.extension === ".tf")) projectTypes.push("Terraform");
  if (hasFile("dockerfile")) projectTypes.push("Docker");
  if (!projectTypes.length) projectTypes.push("Unclassified source folder");

  if (!byPath.has("readme.md")) {
    addCodeFinding(findings, {
      severity: "Low",
      category: "Documentation",
      file: ".",
      title: "No README.md found",
      recommendation: "Add a short deployment and operations README for the folder under review.",
    });
  }
  if (!byPath.has(".gitignore")) {
    addCodeFinding(findings, {
      severity: "Medium",
      category: "Repository hygiene",
      file: ".",
      title: "No .gitignore found",
      recommendation: "Add a .gitignore to reduce the risk of committing build output, local config, or secrets.",
    });
  }

  const dockerfiles = files.filter(file => path.basename(file.relativePath).toLowerCase() === "dockerfile");
  for (const dockerfile of dockerfiles) {
    const dockerText = fileTextByPath.get(dockerfile.relativePath) || "";
    if (/^FROM\s+.+:latest\b/im.test(dockerText)) {
      addCodeFinding(findings, {
        severity: "Medium",
        category: "Deployment",
        file: dockerfile.relativePath,
        title: "Docker image uses the latest tag",
        recommendation: "Pin base images to an explicit version or digest for reproducible deployments.",
      });
    }
    if (!/^USER\s+\S+/im.test(dockerText)) {
      addCodeFinding(findings, {
        severity: "Medium",
        category: "Container security",
        file: dockerfile.relativePath,
        title: "Dockerfile does not declare a non-root user",
        recommendation: "Run the container as a non-root user unless root is explicitly required and documented.",
      });
    }
    if (!/^HEALTHCHECK\s+/im.test(dockerText)) {
      addCodeFinding(findings, {
        severity: "Low",
        category: "Operations",
        file: dockerfile.relativePath,
        title: "Dockerfile has no healthcheck",
        recommendation: "Add a healthcheck or document why health is managed externally.",
      });
    }
  }

  return {
    projectTypes: [...new Set(projectTypes)].sort((a, b) => a.localeCompare(b)),
    frameworks: [...frameworks].sort((a, b) => a.localeCompare(b)),
  };
}

function runGitCommand(cwd, args) {
  return new Promise(resolve => {
    const child = spawn("git", args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", data => { stdout += data.toString(); });
    child.stderr.on("data", data => { stderr += data.toString(); });
    child.on("error", () => resolve(""));
    child.on("close", code => {
      resolve(code === 0 ? stdout.trim() : "");
    });
    setTimeout(() => {
      try { child.kill(); } catch {}
      resolve("");
    }, 5000);
  });
}

async function collectGitMetadata(root) {
  const inside = await runGitCommand(root, ["rev-parse", "--is-inside-work-tree"]);
  if (inside !== "true") {
    return {
      isGitRepo: false,
      branch: "",
      commit: "",
      remote: "",
    };
  }
  const [branch, commit, remote] = await Promise.all([
    runGitCommand(root, ["rev-parse", "--abbrev-ref", "HEAD"]),
    runGitCommand(root, ["rev-parse", "HEAD"]),
    runGitCommand(root, ["remote", "get-url", "origin"]),
  ]);
  return {
    isGitRepo: true,
    branch,
    commit,
    remote,
  };
}

function codeSeverityRank(severity) {
  return ({ High: 0, Medium: 1, Low: 2 })[severity] ?? 3;
}

function githubConfigFromEnv(env, client) {
  return {
    host: env.GITHUB_HOST || "",
    apiUrl: env.GITHUB_API_URL || "",
    owner: env.GITHUB_OWNER || "",
    repo: env.GITHUB_REPO || "",
    credentialTarget: `Assurance/${client}/github`,
    configured: Boolean(env.GITHUB_HOST && env.GITHUB_OWNER),
  };
}

async function getClientEnvironmentConfig(client) {
  const envPath = path.join(getClientPath(client), ".env");
  const env = await parseEnvFile(envPath);
  return {
    github: githubConfigFromEnv(env, client),
  };
}

function resolveCodeReviewFolder(localPath) {
  const rawPath = cleanLocalPath(localPath);
  if (!rawPath) {
    const error = new Error("Code folder path is required.");
    error.status = 400;
    throw error;
  }
  return path.resolve(rawPath);
}

function buildCodeReviewReport({ client, sourceFolder, generatedAt, projectProfile, git, github, inventory, pluginLogic, findings, totals, limitations }) {
  const lines = [];
  lines.push(`# ${path.basename(sourceFolder)} Deployed Code Review`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Source folder: ${sourceFolder}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Reviewable files scanned | ${totals.filesScanned} |`);
  lines.push(`| Folders scanned | ${totals.foldersScanned} |`);
  lines.push(`| Files in selected parent folder | ${totals.parentFilesScanned} |`);
  lines.push(`| Files in nested subfolders | ${totals.nestedFilesScanned} |`);
  lines.push(`| C# files scanned | ${totals.csharpFilesScanned} |`);
  lines.push(`| Dataverse plug-in/supporting C# files detected | ${totals.pluginLogicFiles} |`);
  lines.push(`| High findings | ${totals.highFindings} |`);
  lines.push(`| Medium findings | ${totals.mediumFindings} |`);
  lines.push(`| Low findings | ${totals.lowFindings} |`);
  lines.push(`| Total findings | ${totals.findings} |`);
  lines.push("");
  lines.push("## Project Profile");
  lines.push("");
  lines.push("| Item | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Project type(s) | ${markdownCell(compactList(projectProfile.projectTypes))} |`);
  lines.push(`| Frameworks / libraries detected | ${markdownCell(compactList(projectProfile.frameworks))} |`);
  lines.push(`| Git repository | ${git.isGitRepo ? "Yes" : "No"} |`);
  lines.push(`| Git branch | ${markdownCell(git.branch || "Not available")} |`);
  lines.push(`| Git commit | ${markdownCell(git.commit || "Not available")} |`);
  lines.push(`| Git remote | ${markdownCell(git.remote || "Not available")} |`);
  lines.push(`| GitHub config | ${github.configured ? markdownCell(`${github.host}/${github.owner}${github.repo ? `/${github.repo}` : ""}`) : "Not configured"} |`);
  lines.push(`| GitHub credential target | ${markdownCell(github.credentialTarget)} |`);
  lines.push("");
  lines.push("## Dataverse Plug-in Logic");
  lines.push("");
  lines.push("The review checks every scanned `.cs` file at every folder depth for `IPlugin`, `PluginBase`, execution context, Organization Service, and Dataverse SDK entity/query patterns.");
  lines.push("");
  lines.push("| Type | Confidence | Class | File | Message | Stage/mode | Tables | SDK operations | Methods / related calls | Referenced by | Inputs/images |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const item of pluginLogic) {
    const stagesAndModes = [...item.stages, ...item.modes];
    const methodsAndCalls = [...item.methods, ...item.relatedCalls];
    lines.push(`| ${markdownCell(item.kind)} | ${markdownCell(item.confidence)} | ${markdownCell(compactList(item.classes))} | ${markdownCell(item.file)} | ${markdownCell(compactList(item.messages))} | ${markdownCell(compactList(stagesAndModes))} | ${markdownCell(compactList(item.tables))} | ${markdownCell(compactList(item.operations))} | ${markdownCell(compactList(methodsAndCalls))} | ${markdownCell(compactList(item.referencedBy))} | ${markdownCell(compactList(item.inputParameters))} |`);
  }
  if (!pluginLogic.length) {
    lines.push("| None detected |  |  |  |  |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("### Dataverse Fields Referenced");
  lines.push("");
  lines.push("| File | Fields |");
  lines.push("| --- | --- |");
  for (const item of pluginLogic.filter(entry => entry.fields.length)) {
    lines.push(`| ${markdownCell(item.file)} | ${markdownCell(compactList(item.fields, 30))} |`);
  }
  if (!pluginLogic.some(entry => entry.fields.length)) lines.push("| None detected |  |");
  lines.push("");
  lines.push("### Plug-in Pseudo-flow");
  lines.push("");
  lines.push("These descriptions are inferred deterministically from the C# source and should be confirmed against the deployed plug-in step registrations.");
  lines.push("");
  for (const item of pluginLogic) {
    lines.push(`#### ${item.classes[0] || path.posix.basename(item.file, ".cs")}`);
    lines.push("");
    lines.push(`Source: ${item.file}`);
    lines.push("");
    for (let index = 0; index < item.pseudoFlow.length; index += 1) {
      lines.push(`${index + 1}. ${item.pseudoFlow[index]}`);
    }
    if (!item.pseudoFlow.length) lines.push("1. No reliable pseudo-flow could be inferred from the static source patterns.");
    lines.push("");
  }
  if (!pluginLogic.length) lines.push("No Dataverse plug-in logic was detected.", "");
  lines.push("## Findings");
  lines.push("");
  lines.push("| Severity | Category | File | Line | Finding | Recommendation |");
  lines.push("| --- | --- | --- | ---: | --- | --- |");
  for (const finding of findings) {
    lines.push(`| ${markdownCell(finding.severity)} | ${markdownCell(finding.category)} | ${markdownCell(finding.file)} | ${markdownCell(finding.line || "")} | ${markdownCell(finding.title)} | ${markdownCell(finding.recommendation)} |`);
  }
  if (!findings.length) {
    lines.push("| None |  |  |  | No findings were generated by the static review rules. | Continue with manual review for business logic and architecture risks. |");
  }
  lines.push("");
  lines.push("## File Inventory");
  lines.push("");
  lines.push("| File Type | Count |");
  lines.push("| --- | ---: |");
  for (const item of inventory.extensions.slice(0, 25)) {
    lines.push(`| ${markdownCell(item.extension)} | ${item.count} |`);
  }
  if (!inventory.extensions.length) lines.push("| No reviewable files found | 0 |");
  lines.push("");
  lines.push("## Folder Coverage");
  lines.push("");
  lines.push("The selected parent folder is shown as `.`. All other rows are recursively discovered subfolders.");
  lines.push("");
  lines.push("| Folder | Reviewable files | ");
  lines.push("| --- | ---: |");
  for (const item of inventory.folders) {
    lines.push(`| ${markdownCell(item.folder)} | ${item.count} |`);
  }
  if (!inventory.folders.length) lines.push("| . | 0 |");
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: selected local parent folder plus all recursively discovered subfolders, excluding generated/dependency folders listed by the scanner.");
  lines.push("- Review method: deterministic static scan for common security, reliability, dependency, deployment, and repository hygiene signals.");
  lines.push("- Secret handling: source snippets and detected secret values are not copied into this report.");
  lines.push("- GitHub token use: no token value is written to disk or report output. If GitHub is used later, the token should be read from Windows Credential Manager.");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function reviewDeployedCode(body) {
  const client = body.client || "";
  assertClientName(client);
  const sourceFolder = resolveCodeReviewFolder(body.localPath || body.codeFolderPath || body.localSolutionPath);
  let stat;
  try {
    stat = await fsp.stat(sourceFolder);
  } catch {
    const error = new Error(`Code folder path was not found: ${sourceFolder}`);
    error.status = 404;
    throw error;
  }
  if (!stat.isDirectory()) {
    const error = new Error("Code review source must be a folder.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const limitations = [];
  const config = await getClientEnvironmentConfig(client);
  const [scan, git] = await Promise.all([
    walkCodeReviewFiles(sourceFolder, limitations),
    collectGitMetadata(sourceFolder),
  ]);
  const { files, folders } = scan;

  const findings = [];
  const pluginLogic = [];
  const fileTextByPath = new Map();
  for (const file of files) {
    const text = await readCodeReviewText(file, limitations);
    fileTextByPath.set(file.relativePath, text);
    analyzeCodeFile(file, text, findings);
    const detectedPluginLogic = detectDataversePluginLogic(file, text);
    if (detectedPluginLogic) pluginLogic.push(detectedPluginLogic);
  }
  pluginLogic.push(...findCalledPluginLogic(files, fileTextByPath, pluginLogic));
  for (const item of pluginLogic) {
    item.pseudoFlow = buildPluginPseudoFlow(item, fileTextByPath.get(item.file) || "");
  }
  const projectProfile = detectCodeReviewProject(sourceFolder, files, fileTextByPath, findings);
  if (pluginLogic.length) {
    projectProfile.projectTypes.push("Dataverse / Dynamics 365 plug-ins");
    projectProfile.projectTypes = [...new Set(projectProfile.projectTypes)].sort((a, b) => a.localeCompare(b));
    projectProfile.frameworks.push("Microsoft.Xrm.Sdk");
    projectProfile.frameworks = [...new Set(projectProfile.frameworks)].sort((a, b) => a.localeCompare(b));
  }
  pluginLogic.sort((a, b) => a.file.localeCompare(b.file));
  findings.sort((a, b) => codeSeverityRank(a.severity) - codeSeverityRank(b.severity)
    || String(a.file).localeCompare(String(b.file))
    || Number(a.line || 0) - Number(b.line || 0)
    || String(a.title).localeCompare(String(b.title)));

  const totals = {
    filesScanned: files.length,
    foldersScanned: folders.length,
    parentFilesScanned: files.filter(file => !file.relativePath.includes("/")).length,
    nestedFilesScanned: files.filter(file => file.relativePath.includes("/")).length,
    csharpFilesScanned: files.filter(file => file.extension === ".cs").length,
    pluginLogicFiles: pluginLogic.length,
    findings: findings.length,
    highFindings: findings.filter(finding => finding.severity === "High").length,
    mediumFindings: findings.filter(finding => finding.severity === "Medium").length,
    lowFindings: findings.filter(finding => finding.severity === "Low").length,
  };
  const inventory = {
    extensions: codeReviewExtensionInventory(files),
    folders: codeReviewFolderInventory(files, folders),
  };

  const reportDir = path.join(getClientPath(client), "markdown", "_code-review", slugify(path.basename(sourceFolder) || "selected-folder"));
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "deployed-code-review.md");
  await fsp.writeFile(reportPath, buildCodeReviewReport({
    client,
    sourceFolder,
    generatedAt,
    projectProfile,
    git,
    github: config.github,
    inventory,
    pluginLogic,
    findings,
    totals,
    limitations,
  }), "utf8");

  return {
    skillId: "deployed-code-review",
    skillName: "Review Deployed Code",
    client,
    sourceFolder,
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([{ path: reportPath, type: "Markdown Report" }]),
    projectProfile,
    git,
    github: config.github,
    inventory,
    pluginLogic,
    findings,
    totals,
    limitations,
    message: `Reviewed ${files.length} file(s) across ${folders.length} folder(s), detected ${pluginLogic.length} Dataverse plug-in/supporting C# file(s), and found ${findings.length} finding(s).`,
  };
}

async function collectWebResourceEvidence(client, solutionWebResourceIds, limitations, referencedNames = []) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/webresourceset?$select=webresourceid,name,displayname,webresourcetype,ismanaged,modifiedon&$top=5000");
    const referencedNameSet = new Set(referencedNames.map(normalizeWebResourceName).filter(Boolean));
    const webResources = (payload.value || []).filter(resource => {
      const idMatches = solutionWebResourceIds.has(normalizeGuid(resource.webresourceid));
      const nameMatches = referencedNameSet.has(normalizeWebResourceName(resource.name))
        || referencedNameSet.has(normalizeWebResourceName(resource.displayname));
      return idMatches || nameMatches;
    });
    return {
      webResources,
      javascript: webResources.filter(resource => Number(resource.webresourcetype) === 3),
      html: webResources.filter(resource => Number(resource.webresourcetype) === 1),
      css: webResources.filter(resource => Number(resource.webresourcetype) === 2),
    };
  } catch (error) {
    limitations.push(`Could not inspect web resource evidence: ${error.message}`);
    return { webResources: [], javascript: [], html: [], css: [] };
  }
}

function enrichFormJavaScriptMatches(formEvidence, webResourceEvidence) {
  const javascriptResourceNames = new Set();
  for (const resource of webResourceEvidence.javascript || []) {
    javascriptResourceNames.add(normalizeWebResourceName(resource.name));
    javascriptResourceNames.add(normalizeWebResourceName(resource.displayname));
  }

  for (const form of formEvidence.javascriptForms || []) {
    form.resolvedJavascriptLibraries = (form.javascriptLibraries || [])
      .filter(library => javascriptResourceNames.has(normalizeWebResourceName(library)));
    form.hasResolvedJavaScriptWebResource = Boolean(form.resolvedJavascriptLibraries.length);
  }

  formEvidence.resolvedJavaScriptForms = (formEvidence.javascriptForms || [])
    .filter(form => form.hasResolvedJavaScriptWebResource);
  formEvidence.withResolvedJavaScript = formEvidence.resolvedJavaScriptForms.length;
  return formEvidence;
}

function handlerEventContext(xml, handlerIndex) {
  const before = xml.slice(0, handlerIndex);
  const eventOpen = before.lastIndexOf("<event");
  const eventClose = before.lastIndexOf("</event>");
  if (eventOpen === -1 || eventOpen < eventClose) {
    return {
      eventName: "Unknown event",
      target: "",
      location: "Unknown form event",
    };
  }

  const openEnd = xml.indexOf(">", eventOpen);
  const openTag = openEnd === -1 ? xml.slice(eventOpen) : xml.slice(eventOpen, openEnd + 1);
  const attrs = parseXmlAttributes(openTag);
  const eventName = attrs.name || attrs.eventname || attrs.event || "Unknown event";
  const target = attrs.attribute || attrs.control || attrs.entity || attrs.type || "";
  return {
    eventName,
    target,
    location: target ? `${eventName} on ${target}` : eventName,
  };
}

function extractFormJavaScriptApplications(formXml) {
  const xml = decodeXml(formXml);
  const applications = [];
  const seen = new Set();
  const handlerRegex = /<(?:Handler|EventHandler)\b([^>]*)>/gi;
  let match;
  while ((match = handlerRegex.exec(xml)) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const functionName = attrs.functionname || attrs.function || attrs.method || "";
    const library = attrs.libraryname || attrs.library || attrs.name || "";
    if (!functionName && !library) continue;
    const context = handlerEventContext(xml, match.index);
    const key = [
      normalizeWebResourceName(library),
      functionName.toLowerCase(),
      context.location.toLowerCase(),
      attrs.parameters || "",
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    applications.push({
      library,
      functionName,
      eventName: context.eventName,
      eventTarget: context.target,
      location: context.location,
      enabled: attrs.enabled || "",
      passExecutionContext: attrs.passexecutioncontext || "",
      parameters: attrs.parameters || "",
    });
  }
  return applications.sort((a, b) => `${a.location} ${a.functionName}`.localeCompare(`${b.location} ${b.functionName}`));
}

async function getSystemFormWithXmlForJavaScript(client, formId) {
  return runDataverseGet(client, `api/data/v9.2/systemforms(${formId})?$select=formid,name,type,objecttypecode,ismanaged,formxml`);
}

async function getSystemFormsForJavaScriptByTable(client, tableLogicalName) {
  const filter = encodeURIComponent(`objecttypecode eq '${odataString(tableLogicalName)}'`);
  return runDataverseGet(client, `api/data/v9.2/systemforms?$filter=${filter}&$select=formid,name,type,objecttypecode,ismanaged,formxml&$top=500`);
}

async function collectSolutionJavaScriptForms(client, components, limitations) {
  const tableMap = new Map();
  const formMap = new Map();
  const tableComponents = components.filter(component => Number(component.componenttype) === 1 && component.objectid);
  const formComponents = components.filter(component => [24, 60].includes(Number(component.componenttype)) && component.objectid);

  const addForm = async (rawForm, inclusion) => {
    const formId = normalizeGuid(rawForm.formid || rawForm.formId);
    if (!formId || formMap.has(formId)) return;
    const applications = extractFormJavaScriptApplications(rawForm.formxml || "");
    if (!applications.length) return;

    const tableLogicalName = rawForm.objecttypecode || "unknown";
    if (!tableMap.has(tableLogicalName.toLowerCase())) {
      const table = await resolveFormReviewTable(client, tableLogicalName, { inSolutionAsTable: false }, limitations);
      if (table.logicalName !== "unknown") {
        tableMap.set(table.logicalName.toLowerCase(), table);
      }
    }

    formMap.set(formId, {
      formId,
      name: rawForm.name || formId,
      type: formTypeLabel(rawForm),
      isManaged: Boolean(rawForm.ismanaged),
      tableLogicalName,
      inclusion,
      applications,
    });
  };

  for (const component of tableComponents) {
    const metadataId = normalizeGuid(component.objectid);
    const candidateName = componentCandidateTableName(component);
    const table = await resolveFormReviewTable(client, candidateName, {
      metadataId,
      logicalName: candidateName,
      displayName: component.displayname || component.displayName || candidateName,
      inSolutionAsTable: true,
      componentBehavior: componentIncludesSubcomponents(component)
        ? "Includes subcomponents"
        : `Root behavior ${component.rootcomponentbehavior}`,
    }, limitations);
    if (table.logicalName === "unknown") continue;
    tableMap.set(table.logicalName.toLowerCase(), table);

    if (!componentIncludesSubcomponents(component)) continue;
    try {
      const payload = await getSystemFormsForJavaScriptByTable(client, table.logicalName);
      for (const form of payload.value || []) {
        await addForm(form, `included via table subcomponents (${table.logicalName})`);
      }
    } catch (error) {
      limitations.push(`Could not inspect JavaScript forms for table ${table.logicalName}: ${error.message}`);
    }
  }

  for (const component of formComponents) {
    const formId = normalizeGuid(component.objectid);
    try {
      const form = await getSystemFormWithXmlForJavaScript(client, formId);
      await addForm(form, "explicit form component");
    } catch (error) {
      limitations.push(`Could not inspect JavaScript for solution form component ${formId}: ${error.message}`);
    }
  }

  for (const form of formMap.values()) {
    const table = tableMap.get(String(form.tableLogicalName || "").toLowerCase());
    if (table) {
      table.forms.push(form);
    }
  }

  const tables = [...tableMap.values()]
    .map(table => ({
      ...table,
      forms: table.forms.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter(table => table.forms.length)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  if (!formComponents.length && !tables.length) {
    limitations.push("No JavaScript form handlers were found in explicit form components or table subcomponents for this solution.");
  }

  return { tables, tableComponents, formComponents };
}

function decodeWebResourceContent(content) {
  const value = String(content || "");
  if (!value) return "";
  try {
    return Buffer.from(value, "base64").toString("utf8").replace(/^\uFEFF/, "");
  } catch {
    return value;
  }
}

async function getWebResourceContentById(client, webResourceId) {
  return runDataverseGet(client, `api/data/v9.2/webresourceset(${webResourceId})?$select=webresourceid,name,displayname,webresourcetype,ismanaged,content`);
}

async function getWebResourceContentByName(client, name) {
  const cleanName = String(name || "").trim().replace(/^\$?webresource:/i, "").replace(/^\/+/, "");
  const filter = encodeURIComponent(`name eq '${odataString(cleanName)}' or displayname eq '${odataString(cleanName)}'`);
  const payload = await runDataverseGet(client, `api/data/v9.2/webresourceset?$filter=${filter}&$select=webresourceid,name,displayname,webresourcetype,ismanaged,content&$top=1`);
  return (payload.value || [])[0] || null;
}

async function collectJavaScriptWebResourceContent(client, solutionWebResourceIds, referencedNames, limitations) {
  const evidence = await collectWebResourceEvidence(client, solutionWebResourceIds, limitations, referencedNames);
  const resources = [];
  for (const resource of evidence.javascript || []) {
    const id = normalizeGuid(resource.webresourceid);
    try {
      const detail = await getWebResourceContentById(client, id);
      resources.push({
        ...resource,
        ...detail,
        webresourceid: id,
        contentText: decodeWebResourceContent(detail.content),
      });
    } catch (error) {
      limitations.push(`Could not read JavaScript web resource content for ${resource.name || id}: ${error.message}`);
      resources.push({
        ...resource,
        webresourceid: id,
        contentText: "",
      });
    }
  }
  const lookup = javascriptResourceLookup(resources);
  for (const referencedName of referencedNames) {
    const normalizedName = normalizeWebResourceName(referencedName);
    if (!normalizedName || lookup.has(normalizedName)) continue;
    try {
      const detail = await getWebResourceContentByName(client, referencedName);
      if (!detail || Number(detail.webresourcetype) !== 3) continue;
      const resource = {
        ...detail,
        webresourceid: normalizeGuid(detail.webresourceid),
        contentText: decodeWebResourceContent(detail.content),
      };
      resources.push(resource);
      for (const key of [resource.webresourceid, resource.name, resource.displayname].map(normalizeWebResourceName).filter(Boolean)) {
        if (!lookup.has(key)) lookup.set(key, resource);
      }
    } catch (error) {
      limitations.push(`Could not resolve referenced JavaScript web resource ${referencedName}: ${error.message}`);
    }
  }
  return resources;
}

function javascriptResourceLookup(resources) {
  const lookup = new Map();
  for (const resource of resources) {
    const names = [
      resource.webresourceid,
      resource.name,
      resource.displayname,
      resource.displayName,
    ].map(normalizeWebResourceName).filter(Boolean);
    for (const name of names) {
      if (!lookup.has(name)) lookup.set(name, resource);
    }
  }
  return lookup;
}

function resolveJavaScriptResource(library, resourceLookup) {
  const normalized = normalizeWebResourceName(library);
  if (resourceLookup.has(normalized)) return resourceLookup.get(normalized);
  const trimmed = normalized.replace(/^webresources?\//, "");
  if (resourceLookup.has(trimmed)) return resourceLookup.get(trimmed);
  for (const [name, resource] of resourceLookup.entries()) {
    if (name.endsWith(trimmed) || trimmed.endsWith(name)) return resource;
  }
  return null;
}

function isCustomJavaScriptResource(resource) {
  const managed = typeof resource?.ismanaged === "boolean"
    ? resource.ismanaged
    : booleanish(resource?.ismanaged);
  return Number(resource?.webresourcetype) === 3 && managed === false;
}

function uniqueMatches(text, regex, mapper = match => match[1]) {
  const values = new Set();
  for (const match of String(text || "").matchAll(regex)) {
    const value = mapper(match);
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b));
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripJavaScriptComments(source) {
  return String(source || "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1 ");
}

function findFunctionSnippet(source, functionName) {
  const sourceText = String(source || "");
  const rawName = String(functionName || "").trim();
  if (!sourceText || !rawName) return "";
  const lastName = rawName.split(".").filter(Boolean).pop() || rawName;
  const patterns = [
    new RegExp(`function\\s+${escapeRegExp(lastName)}\\s*\\(`, "i"),
    new RegExp(`${escapeRegExp(rawName)}\\s*=\\s*function\\s*\\(`, "i"),
    new RegExp(`${escapeRegExp(rawName)}\\s*=\\s*\\([^)]*\\)\\s*=>`, "i"),
    new RegExp(`${escapeRegExp(lastName)}\\s*:\\s*function\\s*\\(`, "i"),
    new RegExp(`${escapeRegExp(lastName)}\\s*\\([^)]*\\)\\s*\\{`, "i"),
  ];
  let index = -1;
  for (const pattern of patterns) {
    const match = pattern.exec(sourceText);
    if (match) {
      index = match.index;
      break;
    }
  }
  if (index === -1) return sourceText.slice(0, 5000);
  return sourceText.slice(index, Math.min(sourceText.length, index + 5000));
}

function addJavaScriptFunction(functionMap, name, pattern, index = 0) {
  const cleanName = String(name || "").trim();
  if (!cleanName || /^(if|for|while|switch|catch|function|return)$/.test(cleanName)) return;
  const key = cleanName.toLowerCase();
  const existing = functionMap.get(key);
  if (existing) {
    existing.patterns = [...new Set([...existing.patterns, pattern])];
    existing.index = Math.min(existing.index, index);
    return;
  }
  functionMap.set(key, {
    name: cleanName,
    patterns: [pattern],
    index,
  });
}

function extractJavaScriptFunctions(source) {
  const text = stripJavaScriptComments(source);
  const functions = new Map();
  const patterns = [
    {
      label: "function declaration",
      regex: /(?:^|[;\s])(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
    },
    {
      label: "function expression",
      regex: /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?function(?:\s+[A-Za-z_$][\w$]*)?\s*\(/g,
    },
    {
      label: "arrow function",
      regex: /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
    },
    {
      label: "namespace function",
      regex: /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*=\s*(?:async\s*)?function(?:\s+[A-Za-z_$][\w$]*)?\s*\(/g,
    },
    {
      label: "namespace arrow function",
      regex: /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
    },
    {
      label: "object function property",
      regex: /([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?function\s*\(/g,
    },
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      addJavaScriptFunction(functions, match[1], pattern.label, match.index || 0);
    }
  }

  return [...functions.values()].sort((a, b) => a.index - b.index || a.name.localeCompare(b.name));
}

function fallbackJavaScriptExplanation(functionName, whereApplied = "") {
  const name = String(functionName || "").toLowerCase();
  const location = String(whereApplied || "").toLowerCase();
  const notes = [];
  if (/validate|validation|verify|check/.test(name)) notes.push("validate data or check whether fields meet a rule");
  if (/address/.test(name)) notes.push("work with address fields or address lookup behaviour");
  if (/additionalparams|setadditionalparams|presearch|lookup/.test(name)) notes.push("add lookup filtering or extra lookup parameters");
  if (/parentcustomer|parentaccount|parentcontact/.test(name)) notes.push("shape parent customer/account/contact lookup behaviour");
  if (/onload|load/.test(name) || /onload/.test(location)) notes.push("initialise logic when the form loads");
  if (/onsave|save/.test(name) || /onsave/.test(location)) notes.push("run validation or automation when the form saves");
  if (/onchange|change/.test(name) || /onchange/.test(location)) notes.push("react when a field value changes");
  if (/notification|notify|warning|alert/.test(name)) notes.push("show a message, notification, or warning to the user");
  if (/enable|disable|visible|visibility|hide|show/.test(name)) notes.push("control whether fields or sections are enabled or visible");
  if (!notes.length) {
    return "Source content was not available; this function is registered as a form event handler.";
  }
  return `Source content was not available, but the function name suggests it may ${notes.join("; ")}.`;
}

function explainJavaScriptBehaviour(source, functionName, whereApplied = "") {
  const snippet = findFunctionSnippet(source, functionName);
  if (!snippet) {
    return {
      explanation: fallbackJavaScriptExplanation(functionName, whereApplied),
      fields: [],
      signals: [],
    };
  }

  const fields = uniqueMatches(snippet, /\.(?:getAttribute|getControl)\(\s*["']([^"']+)["']\s*\)/gi);
  const signals = [];
  const validatesFields = /validate|validation|verify|check/i.test(functionName) && fields.length;
  if (validatesFields) signals.push(`validates field values${fields.length ? ` (${compactList(fields)})` : ""}`);
  else if (/\.getValue\s*\(/i.test(snippet)) signals.push(`reads field values${fields.length ? ` (${compactList(fields)})` : ""}`);
  if (/\.setValue\s*\(/i.test(snippet)) signals.push(`sets field values${fields.length ? ` (${compactList(fields)})` : ""}`);
  if (/\.setRequiredLevel\s*\(/i.test(snippet)) signals.push(`changes required-field rules${fields.length ? ` (${compactList(fields)})` : ""}`);
  if (/\.setVisible\s*\(/i.test(snippet)) signals.push("shows or hides controls, sections, or tabs");
  if (/\.setDisabled\s*\(/i.test(snippet)) signals.push("enables or disables controls");
  if (/\.addOnChange\s*\(/i.test(snippet)) signals.push("registers field change handlers");
  if (/\.fireOnChange\s*\(/i.test(snippet)) signals.push("triggers field change logic");
  if (/setFormNotification|clearFormNotification/i.test(snippet)) signals.push("shows or clears form notifications");
  if (/Xrm\.WebApi\.(?:retrieveRecord|retrieveMultipleRecords)/i.test(snippet)) signals.push("reads Dataverse records through the Web API");
  if (/Xrm\.WebApi\.(?:createRecord|updateRecord|deleteRecord)/i.test(snippet)) signals.push("creates, updates, or deletes Dataverse records through the Web API");
  if (/openAlertDialog|openConfirmDialog|openErrorDialog/i.test(snippet)) signals.push("opens user dialog messages");
  if (/openForm|navigateTo|openUrl/i.test(snippet)) signals.push("opens another form, page, or URL");
  if (/preventDefault\s*\(/i.test(snippet)) signals.push("can stop the current save or event from continuing");
  if (/\.data\.entity\.save|\.data\.save/i.test(snippet)) signals.push("can save the current form");
  if (/refreshRibbon/i.test(snippet)) signals.push("refreshes command bar or ribbon state");
  if (/getFormContext|executionContext/i.test(snippet)) signals.push("uses the form execution context");
  if (/getCurrentAppProperties|getGlobalContext/i.test(snippet)) signals.push("reads model-driven app or environment context");

  return {
    explanation: signals.length
      ? `This function appears to do the following: ${signals.join("; ")}.`
      : "This function runs client-side form logic, but no common Dataverse client API patterns were detected in the readable source.",
    fields,
    signals,
  };
}

function resourceNamesForMatch(resource) {
  return [resource?.webresourceid, resource?.name, resource?.displayname]
    .map(normalizeWebResourceName)
    .filter(Boolean);
}

function sameJavaScriptFunctionName(left, right) {
  const leftName = String(left || "").trim().toLowerCase();
  const rightName = String(right || "").trim().toLowerCase();
  if (!leftName || !rightName) return false;
  if (leftName === rightName) return true;
  const leftLast = leftName.split(".").filter(Boolean).pop();
  const rightLast = rightName.split(".").filter(Boolean).pop();
  return Boolean(leftLast && rightLast && leftLast === rightLast);
}

function appliedRowsForFunction(resource, functionName, rows) {
  const resourceNames = resourceNamesForMatch(resource);
  return rows.filter(row => (
    resourceNames.includes(normalizeWebResourceName(row.webResourceName))
    || resourceNames.includes(normalizeWebResourceName(row.library))
    || normalizeGuid(row.webResourceId) === normalizeGuid(resource.webresourceid)
  ) && sameJavaScriptFunctionName(row.functionName, functionName));
}

function buildSolutionJavaScriptRows(tables, resources) {
  const resourceLookup = javascriptResourceLookup(resources);
  const rows = [];
  const skippedManagedLibraries = new Set();
  const skippedUnresolvedLibraries = new Set();
  for (const table of tables) {
    for (const form of table.forms) {
      for (const application of form.applications) {
        const resource = resolveJavaScriptResource(application.library, resourceLookup);
        if (!resource) {
          skippedUnresolvedLibraries.add(application.library || "Library not declared");
          continue;
        }
        if (resource.ismanaged !== false) {
          skippedManagedLibraries.add(resource.name || resource.displayname || application.library || "Managed library");
          continue;
        }
        const explanation = explainJavaScriptBehaviour(resource?.contentText || "", application.functionName, application.location);
        rows.push({
          table: {
            logicalName: table.logicalName,
            displayName: table.displayName,
            isCustomEntity: table.isCustomEntity,
          },
          form: {
            formId: form.formId,
            name: form.name,
            type: form.type,
            isManaged: form.isManaged,
          },
          eventName: application.eventName,
          eventTarget: application.eventTarget,
          whereApplied: application.location,
          functionName: application.functionName || "Function name not declared",
          library: application.library || "Library not declared",
          webResourceName: resource?.name || resource?.displayname || "",
          webResourceId: normalizeGuid(resource?.webresourceid),
          explanation: explanation.explanation,
          fields: explanation.fields,
          parameters: application.parameters || "",
        });
      }
    }
  }
  return {
    rows: rows.sort((a, b) => `${a.table.displayName} ${a.form.name} ${a.functionName}`.localeCompare(`${b.table.displayName} ${b.form.name} ${b.functionName}`)),
    skippedManagedLibraries: [...skippedManagedLibraries].sort((a, b) => a.localeCompare(b)),
    skippedUnresolvedLibraries: [...skippedUnresolvedLibraries].sort((a, b) => a.localeCompare(b)),
  };
}

function buildJavaScriptResourceFunctionDocs(resources, appliedRows) {
  return resources
    .filter(isCustomJavaScriptResource)
    .map(resource => {
      const functions = extractJavaScriptFunctions(resource.contentText).map(fn => {
        const applied = appliedRowsForFunction(resource, fn.name, appliedRows);
        const explanation = explainJavaScriptBehaviour(resource.contentText || "", fn.name, applied[0]?.whereApplied || "");
        return {
          name: fn.name,
          patterns: fn.patterns,
          applied,
          appliedWhere: applied.map(row => `${row.table.displayName} (${row.table.logicalName}) / ${row.form.name} / ${row.whereApplied}`),
          explanation: explanation.explanation,
          fields: explanation.fields,
        };
      });
      const appliedFunctionNames = new Set(functions.map(fn => fn.name.toLowerCase()));
      for (const row of appliedRows.filter(row => (
        resourceNamesForMatch(resource).includes(normalizeWebResourceName(row.webResourceName))
        || resourceNamesForMatch(resource).includes(normalizeWebResourceName(row.library))
        || normalizeGuid(row.webResourceId) === normalizeGuid(resource.webresourceid)
      ))) {
        if ([...appliedFunctionNames].some(name => sameJavaScriptFunctionName(name, row.functionName))) continue;
        const explanation = explainJavaScriptBehaviour(resource.contentText || "", row.functionName, row.whereApplied);
        appliedFunctionNames.add(String(row.functionName || "").toLowerCase());
        functions.push({
          name: row.functionName,
          patterns: ["form handler registration"],
          applied: [row],
          appliedWhere: [`${row.table.displayName} (${row.table.logicalName}) / ${row.form.name} / ${row.whereApplied}`],
          explanation: explanation.explanation,
          fields: explanation.fields,
        });
      }
      functions.sort((a, b) => a.name.localeCompare(b.name));
      return {
        webResourceId: normalizeGuid(resource.webresourceid),
        name: resource.name || resource.displayname || normalizeGuid(resource.webresourceid),
        displayName: resource.displayname || resource.name || "",
        isManaged: typeof resource.ismanaged === "boolean" ? resource.ismanaged : Boolean(booleanish(resource.ismanaged)),
        functionCount: functions.length,
        functions,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function buildSolutionJavaScriptDocumentationReport({ client, solutionInfo, generatedAt, rows, resources, resourceDocs, totals, limitations }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} Custom JavaScript Documentation`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Measure | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Tables with custom JavaScript | ${totals.tablesWithJavaScript} |`);
  lines.push(`| Forms with custom JavaScript | ${totals.formsWithJavaScript} |`);
  lines.push(`| Custom JavaScript handler registrations | ${totals.handlers} |`);
  lines.push(`| Custom JavaScript web resources documented | ${totals.customResources} |`);
  lines.push(`| Functions found in custom JavaScript web resources | ${totals.functionsDocumented} |`);
  lines.push(`| Managed/OOTB JavaScript libraries skipped | ${totals.managedLibrariesSkipped} |`);
  lines.push(`| Unresolved JavaScript libraries skipped | ${totals.unresolvedLibrariesSkipped} |`);
  lines.push("");
  lines.push("## Custom JavaScript Web Resources");
  lines.push("");
  lines.push("| Web Resource | Functions Found | Applied on Forms |");
  lines.push("| --- | ---: | --- |");
  for (const resource of resourceDocs) {
    const applied = resource.functions.flatMap(fn => fn.appliedWhere || []);
    const appliedLabel = applied.length ? compactList([...new Set(applied)]) : "Not applied by form handler registration";
    lines.push(`| ${markdownCell(resource.name)} | ${resource.functionCount} | ${markdownCell(appliedLabel)} |`);
  }
  if (!resourceDocs.length) {
    lines.push("| No custom JavaScript web resources found in this solution | 0 |  |");
  }
  lines.push("");
  lines.push("## Functions in Custom JavaScript");
  lines.push("");
  lines.push("| Web Resource | Function | Applied Where | High-Level Assessment | Fields Mentioned |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const resource of resourceDocs) {
    if (!resource.functions.length) {
      lines.push(`| ${markdownCell(resource.name)} | No named functions detected | Not applied by form handler registration | No named JavaScript functions were detected in the readable source. | None |`);
      continue;
    }
    for (const fn of resource.functions) {
      const appliedLabel = (fn.appliedWhere || []).length ? compactList(fn.appliedWhere || []) : "Not applied by form handler registration";
      lines.push(`| ${markdownCell(resource.name)} | \`${markdownCell(fn.name)}\` | ${markdownCell(appliedLabel)} | ${markdownCell(fn.explanation)} | ${markdownCell(compactList(fn.fields || []))} |`);
    }
  }
  if (!resourceDocs.length) {
    lines.push("| No custom JavaScript web resources found in this solution |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Custom JavaScript Applied to Tables");
  lines.push("");
  lines.push("| Table | Form | Where Applied | Function Name | Script Web Resource | Simplified Explanation | Fields Mentioned |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows) {
    lines.push(`| ${markdownCell(row.table.displayName)} (\`${markdownCell(row.table.logicalName)}\`) | ${markdownCell(row.form.name)} (${markdownCell(row.form.type)}) | ${markdownCell(row.whereApplied)} | \`${markdownCell(row.functionName)}\` | ${markdownCell(row.webResourceName || row.library)} | ${markdownCell(row.explanation)} | ${markdownCell(compactList(row.fields || []))} |`);
  }
  if (!rows.length) {
    lines.push("| No custom JavaScript form handlers found in this solution |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Script Web Resources");
  lines.push("");
  lines.push("| Web Resource | Managed | Functions Referenced |");
  lines.push("| --- | --- | --- |");
  for (const resource of resourceDocs) {
    const functions = resource.functions.map(fn => fn.name);
    lines.push(`| ${markdownCell(resource.name)} | ${resource.isManaged ? "Yes" : "No"} | ${markdownCell(compactList([...new Set(functions)]))} |`);
  }
  if (!resourceDocs.length) {
    lines.push("| No custom JavaScript web resource content was resolved |  |  |");
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("- Data source: Dataverse solution components, system forms, form XML, and JavaScript web resources");
  lines.push("- Custom JavaScript rule: documented libraries must resolve to JavaScript web resources where `ismanaged === false`.");
  lines.push("- Function discovery rule: named function declarations, function expressions, arrow functions, namespace assignments, and object function properties in custom JavaScript web resources.");
  lines.push("- Where-applied rule: form XML event handler registrations on forms included directly in the solution, or forms under solution table components that include subcomponents");
  lines.push("- Simplified explanations are generated from detected Dataverse client API patterns in readable JavaScript source.");
  lines.push("- Raw secrets included: No");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function documentSolutionJavaScript(body) {
  const client = body.client || "";
  const solution = body.solution || "";
  assertClientName(client);
  if (!solution) {
    const error = new Error("Solution is required.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const limitations = [];
  const [solutions, componentsPayload] = await Promise.all([
    listSolutionsForClient(client),
    runPowerPlatform(client, ["--json", "--no-cache", "solution", "components", solution]).then(parseJsonCommand),
  ]);
  const solutionInfo = solutions.find(item => item.uniqueName === solution) || {
    uniqueName: solution,
    friendlyName: solution,
    solutionId: "",
    isManaged: false,
  };
  const components = componentsPayload.value || [];
  const solutionWebResourceIds = componentIdsByType(components, 61);
  const { tables, tableComponents, formComponents } = await collectSolutionJavaScriptForms(client, components, limitations);
  const referencedLibraries = [];
  for (const table of tables) {
    for (const form of table.forms) {
      for (const application of form.applications) {
        if (application.library) referencedLibraries.push(application.library);
      }
    }
  }
  const resources = await collectJavaScriptWebResourceContent(client, solutionWebResourceIds, referencedLibraries, limitations);
  const {
    rows,
    skippedManagedLibraries,
    skippedUnresolvedLibraries,
  } = buildSolutionJavaScriptRows(tables, resources);
  const resourceDocs = buildJavaScriptResourceFunctionDocs(resources, rows);
  const resourceFunctions = resourceDocs.flatMap(resource => resource.functions.map(fn => ({
    webResourceId: resource.webResourceId,
    webResourceName: resource.name,
    functionName: fn.name,
    appliedWhere: fn.appliedWhere,
    explanation: fn.explanation,
    fields: fn.fields,
  })));
  const totals = {
    tableComponents: tableComponents.length,
    formComponents: formComponents.length,
    tablesWithJavaScript: new Set(rows.map(row => row.table.logicalName)).size,
    formsWithJavaScript: new Set(rows.map(row => row.form.formId)).size,
    handlers: rows.length,
    customResources: resourceDocs.length,
    functionsDocumented: resourceFunctions.length,
    managedLibrariesSkipped: skippedManagedLibraries.length,
    unresolvedLibrariesSkipped: skippedUnresolvedLibraries.length,
  };
  if (skippedManagedLibraries.length) {
    limitations.push(`${skippedManagedLibraries.length} managed/OOTB JavaScript librar${skippedManagedLibraries.length === 1 ? "y was" : "ies were"} skipped: ${compactList(skippedManagedLibraries)}.`);
  }
  if (skippedUnresolvedLibraries.length) {
    limitations.push(`${skippedUnresolvedLibraries.length} JavaScript librar${skippedUnresolvedLibraries.length === 1 ? "y was" : "ies were"} skipped because the web resource could not be resolved as custom: ${compactList(skippedUnresolvedLibraries)}.`);
  }

  const solutionSlug = slugify(solution);
  const reportDir = path.join(getClientPath(client), "markdown", solutionSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "javascript-documentation.md");
  await fsp.writeFile(reportPath, buildSolutionJavaScriptDocumentationReport({
    client,
    solutionInfo,
    generatedAt,
    rows,
    resources,
    resourceDocs,
    totals,
    limitations,
  }), "utf8");

  return {
    skillId: "solution-javascript-documentation",
    skillName: "Document Custom JavaScript",
    client,
    solution,
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([{ path: reportPath, type: "Markdown Report" }]),
    rows,
    resourceDocs,
    resourceFunctions,
    totals,
    skippedManagedLibraries,
    skippedUnresolvedLibraries,
    limitations,
    message: `Documented ${totals.functionsDocumented} function(s) from ${totals.customResources} custom JavaScript web resource(s), including ${rows.length} registered form handler(s).`,
  };
}

async function collectCustomApiEvidence(client, solutionComponentIds, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/customapis?$select=customapiid,uniquename,name,isprivate,isfunction,createdon,modifiedon&$top=5000");
    const customApis = (payload.value || []).filter(customApi => solutionComponentIds.has(normalizeGuid(customApi.customapiid)));
    return { customApis };
  } catch (error) {
    limitations.push(`Could not inspect Custom API evidence: ${error.message}`);
    return { customApis: [] };
  }
}

function assessCustomisationAreas(metrics) {
  const uiAssessment = thresholdAssessment("UI", [
    metrics.forms,
    metrics.views,
    metrics.dashboards,
    metrics.sitemaps,
    metrics.ribbonCommands,
    metrics.conditionalForms,
    metrics.javascriptForms,
    metrics.formPcfControls,
    metrics.solutionCustomControls,
    metrics.solutionCanvasApps,
  ]);
  const dataAssessment = thresholdAssessment("Data model", [
    metrics.customTables,
    metrics.customColumns,
    metrics.customRelationships,
  ]);
  const automationAssessment = thresholdAssessment("Automation", [
    metrics.businessRules,
    metrics.classicWorkflows,
    metrics.cloudFlows,
    metrics.businessProcessFlows,
    metrics.actions,
    metrics.pluginSteps,
    metrics.pluginStepImages,
    metrics.pluginAssemblies,
    metrics.pluginTypes,
    metrics.customApis,
  ]);
  const integrationAssessment = thresholdAssessment("Integrations", [
    metrics.customConnectors,
    metrics.serviceEndpoints,
    metrics.environmentVariables,
    metrics.customApis,
  ]);
  const codeAssessment = thresholdAssessment("Code footprint", [
    metrics.javascriptWebResources,
    metrics.htmlWebResources,
    metrics.javascriptForms,
    metrics.pluginSteps,
    metrics.pluginStepImages,
    metrics.pluginAssemblies,
    metrics.pluginTypes,
    metrics.formPcfControls,
    metrics.solutionCustomControls,
    metrics.solutionCanvasApps,
    metrics.customApis,
  ]);

  return [
    {
      area: "UI",
      level: uiAssessment.level,
      score: uiAssessment.score,
      threshold: thresholdLabel(uiAssessment),
      evidence: [
        `${metrics.forms} selected custom form(s), ${metrics.views} selected view component(s), ${metrics.dashboards} selected chart/dashboard component(s)`,
        `${metrics.sitemaps} selected site map component(s), ${metrics.ribbonCommands} selected ribbon command component(s)`,
        `${metrics.javascriptForms} form(s) with resolved JavaScript web resource evidence; ${metrics.formsWithAnyJavaScript || 0} form(s) with any JavaScript handlers/libraries`,
        `${metrics.formPcfControls + metrics.solutionCustomControls} PCF/custom control evidence item(s)`,
      ],
      interpretation: thresholdInterpretation("UI", uiAssessment, "No counted UI customisation evidence was found."),
    },
    {
      area: "Data model",
      level: dataAssessment.level,
      score: dataAssessment.score,
      threshold: thresholdLabel(dataAssessment),
      evidence: [
        `${metrics.appTables} table(s) inspected, ${metrics.customTables} selected custom table component(s)`,
        `${metrics.customColumns} selected custom column component(s); ${metrics.generatedColumnsExcluded || 0} generated Dataverse column component(s) excluded`,
        `${metrics.customRelationships} selected custom relationship component(s)`,
      ],
      interpretation: thresholdInterpretation("Data model", dataAssessment, "No counted custom data model evidence was found."),
    },
    {
      area: "Automation",
      level: automationAssessment.level,
      score: automationAssessment.score,
      threshold: thresholdLabel(automationAssessment),
      evidence: [
        `${metrics.businessRules} business rule(s), ${metrics.classicWorkflows} classic workflow(s)`,
        `${metrics.cloudFlows} cloud flow(s), ${metrics.businessProcessFlows} business process flow(s), ${metrics.actions} action(s)`,
        `${metrics.pluginSteps} plugin step(s), ${metrics.pluginStepImages} plugin step image(s), ${metrics.pluginStepsOnAppTables} tied to selected app table(s), ${metrics.pluginAssemblies} plugin assembly component(s)`,
      ],
      interpretation: thresholdInterpretation("Automation", automationAssessment, "No counted automation evidence was found in the selected solution footprint."),
    },
    {
      area: "Integrations",
      level: integrationAssessment.level,
      score: integrationAssessment.score,
      threshold: thresholdLabel(integrationAssessment),
      evidence: [
        `${metrics.customConnectors} custom connector component(s)`,
        `${metrics.serviceEndpoints} service endpoint component(s)`,
        `${metrics.environmentVariables} environment variable component(s)`,
        `${metrics.customApis} Custom API record(s)`,
      ],
      interpretation: thresholdInterpretation("Integrations", integrationAssessment, "No counted integration evidence was found in the selected solution footprint."),
    },
    {
      area: "Code footprint",
      level: codeAssessment.level,
      score: codeAssessment.score,
      threshold: thresholdLabel(codeAssessment),
      evidence: [
        `${metrics.javascriptWebResources} JavaScript web resource component(s)`,
        `${metrics.javascriptForms} form(s) with resolved JavaScript web resource evidence; ${metrics.formsWithAnyJavaScript || 0} form(s) with any JavaScript handlers/libraries`,
        `${metrics.pluginSteps} plugin step(s), ${metrics.pluginStepImages} plugin step image(s), ${metrics.customApis} Custom API record(s)`,
        `${metrics.formPcfControls + metrics.solutionCustomControls} PCF/custom control evidence item(s)`,
      ],
      interpretation: thresholdInterpretation("Code footprint", codeAssessment, "The app has no obvious code footprint in the evidence collected."),
    },
  ];
}

function pluginStepSolutionRows(solutionComponents, pluginStepEvidence = {}) {
  const detailMap = new Map((pluginStepEvidence.solutionSteps || []).map(step => [step.id, step]));
  return solutionComponents
    .filter(component => Number(component.componenttype) === 92 && component.objectid)
    .map(component => ({
      component,
      step: detailMap.get(normalizeGuid(component.objectid)),
    }));
}

function formJavaScriptRows(formEvidence = {}) {
  return formEvidence.javascriptForms || [];
}

function selectedCustomUiEvidence(solutionComponents, formEvidence = {}) {
  const selectedFormIds = combineSets(
    componentIdsByType(solutionComponents, 24),
    componentIdsByType(solutionComponents, 60)
  );
  const selectedCustomForms = (formEvidence.forms || []).filter(form => (
    form.formId &&
    selectedFormIds.has(normalizeGuid(form.formId)) &&
    form.isManaged === false
  ));

  return {
    forms: selectedCustomForms.length,
    selectedCustomForms,
    views: componentCount(solutionComponents, 26),
    dashboards: componentCount(solutionComponents, 59),
    sitemaps: componentCount(solutionComponents, 62),
    ribbonCommands: componentCount(solutionComponents, 48),
    conditionalForms: selectedCustomForms.filter(form => form.hasConditionalVisibility).length,
    formPcfControls: selectedCustomForms.filter(form => form.hasPcfOrCustomControl).length,
  };
}

function selectedCustomDataModelEvidence(solutionComponents, appEntities) {
  const selectedTableIds = componentIdsByType(solutionComponents, 1);
  const selectedColumnIds = componentIdsByType(solutionComponents, 2);
  const selectedRelationshipIds = combineSets(
    componentIdsByType(solutionComponents, 3),
    componentIdsByType(solutionComponents, 10)
  );

  const customTables = appEntities.filter(entity => (
    entity.isCustomEntity &&
    entity.metadataId &&
    selectedTableIds.has(normalizeGuid(entity.metadataId))
  ));
  const columnsByEntity = new Map();
  const relationshipsByEntity = new Map();
  const customColumns = [];
  const generatedColumns = [];
  const customRelationships = [];
  const seenColumns = new Set();
  const seenRelationships = new Set();

  for (const entity of appEntities) {
    const entityColumns = [];
    for (const column of entity.customColumns || []) {
      const columnId = normalizeGuid(column.metadataId);
      if (!columnId || !selectedColumnIds.has(columnId) || seenColumns.has(columnId)) continue;
      seenColumns.add(columnId);
      if (isDataverseGeneratedColumn(column, entity.logicalName)) {
        generatedColumns.push({ ...column, entityLogicalName: entity.logicalName });
        continue;
      }
      entityColumns.push(column);
      customColumns.push({ ...column, entityLogicalName: entity.logicalName });
    }
    columnsByEntity.set(entity.logicalName, entityColumns);

    const entityRelationships = [];
    for (const relationship of entity.relationships || []) {
      const relationshipId = normalizeGuid(relationship.metadataId);
      if (!relationshipId || !selectedRelationshipIds.has(relationshipId) || seenRelationships.has(relationshipId)) continue;
      seenRelationships.add(relationshipId);
      if (!relationship.isCustomRelationship) continue;
      entityRelationships.push(relationship);
      customRelationships.push({ ...relationship, entityLogicalName: entity.logicalName });
    }
    relationshipsByEntity.set(entity.logicalName, entityRelationships);
  }

  return {
    customTables,
    customColumns,
    customRelationships,
    generatedColumns,
    columnsByEntity,
    relationshipsByEntity,
  };
}

function groupComponentsByType(components) {
  return components.reduce((grouped, component) => {
    const name = componentTypeName(component.componenttype);
    if (!grouped[name]) grouped[name] = [];
    grouped[name].push(component);
    return grouped;
  }, {});
}

function localPluginStepEvidence(localPackage) {
  const solutionSteps = localPackage.components
    .filter(component => Number(component.componenttype) === 92)
    .map(component => ({
      id: normalizeGuid(component.objectid),
      displayName: component.displayName || component.schemaName || component.objectid || "Plugin step from solution package",
      primaryObject: "",
      pluginTypeName: "Package metadata",
      stageName: "unknown",
      modeName: "unknown",
      statusName: "unknown",
    }));
  return {
    steps: solutionSteps,
    solutionSteps,
    appTableSteps: [],
  };
}

async function assessLocalSolutionCustomisation(body) {
  const client = body.client || "";
  assertClientName(client);
  const generatedAt = new Date();
  const localPackage = await loadLocalSolutionPackage(client, body.localSolutionPath);
  const limitations = [
    "Generated from a local solution package. App-specific live component membership, run history, Dataverse dependencies, and full metadata enrichment are not available offline.",
  ];
  if (!localPackage.tables.length) {
    limitations.push("No table metadata was found in customizations.xml.");
  }

  const solutionComponents = localPackage.components;
  const appComponents = {
    components: solutionComponents,
    groupedByType: groupComponentsByType(solutionComponents),
  };
  const appEntities = localPackage.tables;
  const pluginStepEvidence = localPluginStepEvidence(localPackage);
  const formEvidence = { forms: [], javascriptForms: [], javascriptLibraries: [] };
  const workflowComponentCount = componentCount(solutionComponents, 29);
  const workflowCategoryCount = category => localPackage.flows.filter(flow => Number(flow.definition.category) === category).length;
  const javascriptWebResources = localPackage.webResources.filter(resource => Number(resource.webresourcetype) === 3);
  const htmlWebResources = localPackage.webResources.filter(resource => Number(resource.webresourcetype) === 1);
  const customRelationships = componentCount(solutionComponents, 3) + componentCount(solutionComponents, 10);
  const metrics = {
    appComponents: solutionComponents.length,
    appTables: appEntities.length,
    forms: componentCount(solutionComponents, 24) + componentCount(solutionComponents, 60),
    views: componentCount(solutionComponents, 26),
    dashboards: componentCount(solutionComponents, 59),
    sitemaps: componentCount(solutionComponents, 62),
    ribbonCommands: componentCount(solutionComponents, 48),
    conditionalForms: 0,
    formsWithAnyJavaScript: 0,
    javascriptForms: 0,
    formPcfControls: 0,
    customTables: appEntities.filter(entity => entity.isCustomEntity).length,
    customColumns: appEntities.reduce((sum, entity) => sum + entity.customColumns.length, 0),
    customRelationships,
    businessRules: workflowCategoryCount(2),
    businessProcessFlows: workflowCategoryCount(4),
    cloudFlows: workflowCategoryCount(5) || workflowComponentCount,
    classicWorkflows: workflowCategoryCount(0),
    actions: workflowCategoryCount(3),
    pluginAssemblies: componentCount(solutionComponents, 91),
    pluginTypes: componentCount(solutionComponents, 90),
    pluginSteps: componentCount(solutionComponents, 92),
    pluginStepsResolved: pluginStepEvidence.solutionSteps.length,
    pluginStepsOnAppTables: 0,
    pluginStepImages: componentCount(solutionComponents, 93),
    serviceEndpoints: componentCount(solutionComponents, 95),
    customConnectors: componentCount(solutionComponents, 371),
    environmentVariables: componentCount(solutionComponents, 372) + componentCount(solutionComponents, 373),
    solutionCustomControls: componentCount(solutionComponents, 66),
    solutionCanvasApps: componentCount(solutionComponents, 300),
    javascriptWebResources: javascriptWebResources.length,
    htmlWebResources: htmlWebResources.length,
    customApis: 0,
  };

  const areas = assessCustomisationAreas(metrics);
  const overallLevel = highestRating(areas);
  const app = {
    name: `${localPackage.solutionInfo.friendlyName} Solution Package`,
    appmoduleid: "local-solution-package",
    uniquename: localPackage.solutionInfo.uniqueName,
    state: "offline package",
  };
  const solutionNames = [localPackage.solutionInfo.uniqueName];
  const appSlug = slugify(`${localPackage.solutionInfo.uniqueName}-local-package`);
  const reportDir = path.join(getClientPath(client), "markdown", "_app-customisation", appSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "customisation-breakdown.md");
  const docPath = path.join(reportDir, "customisation-breakdown.doc");
  const reportInput = {
    client,
    app,
    solutionNames,
    generatedAt,
    appComponents,
    appEntities,
    solutionComponents,
    pluginStepEvidence,
    formEvidence,
    metrics,
    areas,
    overallLevel,
    limitations,
  };
  await fsp.writeFile(reportPath, buildDynamicsAppCustomisationReport(reportInput), "utf8");
  await fsp.writeFile(docPath, buildDynamicsAppCustomisationDoc(reportInput), "utf8");

  return {
    skillId: "dynamics-app-customisation-breakdown",
    skillName: "Dynamics App Customisation Breakdown",
    client,
    appId: app.appmoduleid,
    appName: app.name,
    solutionNames,
    source: "local-solution-package",
    localSolutionPath: localPackage.root,
    outputPath: reportPath,
    reportPath,
    docPath,
    files: [reportPath, docPath],
    outputs: buildOutputList([
      { path: reportPath, type: "Markdown Report" },
      { path: docPath, type: "Word Doc" },
    ]),
    areas,
    overallLevel,
    metrics,
    pluginSteps: pluginStepSolutionRows(solutionComponents, pluginStepEvidence).map(({ component, step }) => ({
      id: normalizeGuid(component.objectid),
      name: step?.displayName || "Plugin step detail not resolved",
      pluginType: step?.pluginTypeName || "unknown",
      primaryTable: step?.primaryObject || "not table-specific",
      stage: step?.stageName || "unknown",
      mode: step?.modeName || "unknown",
      status: step?.statusName || "unknown",
      solution: component.solutionUniqueName || "unknown",
    })),
    limitations,
    message: `Assessed local solution package ${localPackage.solutionInfo.uniqueName}; overall level is ${overallLevel}.`,
  };
}

function buildDynamicsAppCustomisationReport({ client, app, solutionNames, generatedAt, appComponents, appEntities, solutionComponents, pluginStepEvidence, formEvidence = {}, metrics, areas, overallLevel, limitations }) {
  const lines = [];
  lines.push(`# ${app.name || app.appmoduleid} Customisation Breakdown`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`App: ${app.name || app.appmoduleid}`);
  lines.push(`App ID: \`${app.appmoduleid}\``);
  lines.push(`Unique name: ${app.uniquename || "none reported"}`);
  lines.push(`Solutions assessed: ${solutionNames.join(", ")}`);
  lines.push(`State: ${app.state || "unknown"}`);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Overall Assessment");
  lines.push("");
  lines.push(`Overall level: **${overallLevel}**`);
  lines.push("");
  lines.push("This assessment uses app component metadata, app table metadata, and selected solution component evidence. UI and Data Model scoring count selected custom components only; inspected Microsoft out-of-the-box forms, tables, and generated Dataverse table columns are retained as context but excluded from those scores.");
  lines.push("");
  lines.push("Scoring uses the total counted evidence score for each area.");
  lines.push("");
  lines.push("| Area | Low / standard | Medium / low-code | High / custom |");
  lines.push("| --- | ---: | ---: | ---: |");
  for (const threshold of customisationThresholdRows()) {
    lines.push(`| ${threshold.area} | ${threshold.low} | ${threshold.medium} | ${threshold.high} |`);
  }
  lines.push("");
  lines.push("## Area Breakdown");
  lines.push("");
  lines.push("| Area | Score | Level | Threshold | Interpretation | Evidence |");
  lines.push("| --- | ---: | --- | --- | --- | --- |");
  for (const area of areas) {
    lines.push(`| ${area.area} | ${area.score} | **${area.level}** | ${markdownCell(area.threshold)} | ${markdownCell(area.interpretation)} | ${markdownCell(area.evidence.join("; "))} |`);
  }
  lines.push("");
  lines.push("## App Component Summary");
  lines.push("");
  lines.push("| Component Type | Count |");
  lines.push("| --- | ---: |");
  const groupedEntries = Object.entries(appComponents.groupedByType || {}).sort((a, b) => a[0].localeCompare(b[0]));
  for (const [typeName, items] of groupedEntries) {
    lines.push(`| ${markdownCell(typeName)} | ${items.length} |`);
  }
  if (!groupedEntries.length) lines.push("| No app components returned | 0 |");
  lines.push("");
  lines.push("## App Tables");
  lines.push("");
  lines.push("| Table | Type | Selected Custom Columns | Selected Custom Relationships |");
  lines.push("| --- | --- | ---: | ---: |");
  for (const entity of appEntities) {
    lines.push(`| ${markdownCell(entity.displayName)} (\`${markdownCell(entity.logicalName)}\`) | ${entity.isCustomEntity ? "Custom" : "Standard"} | ${(entity.selectedCustomColumns || []).length} | ${(entity.selectedCustomRelationships || []).length} |`);
  }
  if (!appEntities.length) lines.push("| No app table components resolved |  | 0 | 0 |");
  lines.push("");
  lines.push("## Key Evidence");
  lines.push("");
  lines.push(`- App components inspected: ${metrics.appComponents}`);
  lines.push(`- Selected solution components sampled: ${solutionComponents.length}`);
  lines.push(`- Selected custom table components: ${metrics.customTables}`);
  lines.push(`- Selected custom column components: ${metrics.customColumns}`);
  lines.push(`- Generated Dataverse table columns excluded from column score: ${metrics.generatedColumnsExcluded || 0}`);
  lines.push(`- Selected custom relationship components: ${metrics.customRelationships}`);
  lines.push(`- Business rules: ${metrics.businessRules}`);
  lines.push(`- Cloud flows: ${metrics.cloudFlows}`);
  lines.push(`- Plugin steps in selected solution(s): ${metrics.pluginSteps}`);
  lines.push(`- Plugin step images in selected solution(s): ${metrics.pluginStepImages}`);
  lines.push(`- Plugin steps tied to selected app tables: ${metrics.pluginStepsOnAppTables}`);
  lines.push(`- Plugin assemblies in selected solution(s): ${metrics.pluginAssemblies}`);
  lines.push(`- Plugin types in selected solution(s): ${metrics.pluginTypes}`);
  lines.push(`- Service endpoints in selected solution(s): ${metrics.serviceEndpoints}`);
  lines.push(`- Custom connectors in selected solution(s): ${metrics.customConnectors}`);
  lines.push(`- JavaScript web resources in selected solution(s) or referenced forms: ${metrics.javascriptWebResources}`);
  lines.push(`- Forms with resolved JavaScript web resource evidence: ${metrics.javascriptForms}`);
  lines.push(`- Forms with any JavaScript handlers/libraries: ${metrics.formsWithAnyJavaScript || 0}`);
  lines.push(`- Custom APIs in selected solution(s): ${metrics.customApis}`);
  lines.push("");
  lines.push("## Form JavaScript Evidence");
  lines.push("");
  lines.push("| Table | Form | Type | Resolved JavaScript Web Resources | All JavaScript Libraries | Event Handlers | Form ID |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  const jsFormRows = formJavaScriptRows(formEvidence);
  for (const form of jsFormRows) {
    lines.push(`| ${markdownCell(form.entityName || "unknown")} | ${markdownCell(form.name || "Unnamed form")} | ${markdownCell(form.type || "unknown")} | ${markdownCell(compactList(form.resolvedJavascriptLibraries || []))} | ${markdownCell(compactList(form.javascriptLibraries || []))} | ${markdownCell(compactList(form.javascriptHandlers || []))} | \`${markdownCell(form.formId || "unknown")}\` |`);
  }
  if (!jsFormRows.length) {
    lines.push("| No form JavaScript evidence found |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Plugin Step Evidence");
  lines.push("");
  lines.push("| Plugin Step | Plugin Type | Primary Table | Stage | Mode | Status | Solution(s) | Step ID |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  const pluginRows = pluginStepSolutionRows(solutionComponents, pluginStepEvidence);
  for (const { component, step } of pluginRows) {
    lines.push(`| ${markdownCell(step?.displayName || "Plugin step detail not resolved")} | ${markdownCell(step?.pluginTypeName || "unknown")} | ${markdownCell(step?.primaryObject || "not table-specific")} | ${markdownCell(step?.stageName || "unknown")} | ${markdownCell(step?.modeName || "unknown")} | ${markdownCell(step?.statusName || "unknown")} | ${markdownCell(component.solutionUniqueName || "unknown")} | \`${normalizeGuid(component.objectid)}\` |`);
  }
  if (!pluginRows.length) {
    lines.push("| No plugin step components found in selected solution(s) |  |  |  |  |  |  |  |");
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push("- `mcp-pp-cli --json --no-cache app get <app-id>`");
  lines.push("- `mcp-pp-cli --json --no-cache app components <app-id>`");
  lines.push(`- Selected solution components: ${solutionNames.join(", ")}`);
  lines.push("- Dataverse Web API metadata for app tables, forms, workflows, plugin steps, web resources, and Custom APIs");
  lines.push("- Raw secrets included: No");
  if (limitations.length) {
    lines.push("");
    lines.push("## Limitations");
    lines.push("");
    for (const limitation of limitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function buildDynamicsAppCustomisationDoc({ client, app, solutionNames, generatedAt, appComponents, appEntities, solutionComponents, pluginStepEvidence, formEvidence = {}, metrics, areas, overallLevel, limitations }) {
  const areaRows = areas.map(area => `<tr>
    <td>${escapeHtml(area.area)}</td>
    <td class="number">${escapeHtml(area.score)}</td>
    <td><span class="level ${ratingClass(area.level)}">${escapeHtml(area.level)}</span></td>
    <td>${escapeHtml(area.threshold)}</td>
    <td>${escapeHtml(area.interpretation)}</td>
    <td>${area.evidence.map(item => escapeHtml(item)).join("<br>")}</td>
  </tr>`).join("");
  const thresholdRows = customisationThresholdRows().map(threshold => `<tr>
    <td>${escapeHtml(threshold.area)}</td>
    <td class="number">${escapeHtml(threshold.low)}</td>
    <td class="number">${escapeHtml(threshold.medium)}</td>
    <td class="number">${escapeHtml(threshold.high)}</td>
  </tr>`).join("");
  const componentRows = Object.entries(appComponents.groupedByType || {})
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([typeName, items]) => `<tr><td>${escapeHtml(typeName)}</td><td class="number">${items.length}</td></tr>`)
    .join("") || "<tr><td>No app components returned</td><td class=\"number\">0</td></tr>";
  const entityRows = appEntities.map(entity => `<tr>
    <td>${escapeHtml(entity.displayName)} (<code>${escapeHtml(entity.logicalName)}</code>)</td>
    <td>${entity.isCustomEntity ? "Custom" : "Standard"}</td>
    <td class="number">${(entity.selectedCustomColumns || []).length}</td>
    <td class="number">${(entity.selectedCustomRelationships || []).length}</td>
  </tr>`).join("") || "<tr><td>No app table components resolved</td><td></td><td class=\"number\">0</td><td class=\"number\">0</td></tr>";
  const formJavaScriptTableRows = formJavaScriptRows(formEvidence).map(form => `<tr>
    <td>${escapeHtml(form.entityName || "unknown")}</td>
    <td>${escapeHtml(form.name || "Unnamed form")}</td>
    <td>${escapeHtml(form.type || "unknown")}</td>
    <td>${escapeHtml(compactList(form.resolvedJavascriptLibraries || []))}</td>
    <td>${escapeHtml(compactList(form.javascriptLibraries || []))}</td>
    <td>${escapeHtml(compactList(form.javascriptHandlers || []))}</td>
    <td><code>${escapeHtml(form.formId || "unknown")}</code></td>
  </tr>`).join("") || "<tr><td colspan=\"7\">No form JavaScript evidence found</td></tr>";
  const pluginStepRows = pluginStepSolutionRows(solutionComponents, pluginStepEvidence).map(({ component, step }) => `<tr>
    <td>${escapeHtml(step?.displayName || "Plugin step detail not resolved")}</td>
    <td>${escapeHtml(step?.pluginTypeName || "unknown")}</td>
    <td>${escapeHtml(step?.primaryObject || "not table-specific")}</td>
    <td>${escapeHtml(step?.stageName || "unknown")}</td>
    <td>${escapeHtml(step?.modeName || "unknown")}</td>
    <td>${escapeHtml(step?.statusName || "unknown")}</td>
    <td>${escapeHtml(component.solutionUniqueName || "unknown")}</td>
    <td><code>${escapeHtml(normalizeGuid(component.objectid))}</code></td>
  </tr>`).join("") || "<tr><td colspan=\"8\">No plugin step components found in selected solution(s)</td></tr>";
  const limitationSection = limitations.length
    ? `<h2>Limitations</h2><ul>${limitations.map(limitation => `<li>${escapeHtml(limitation)}</li>`).join("")}</ul>`
    : "";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(app.name || app.appmoduleid)} Customisation Breakdown</title>
    <style>
      body { font-family: "Segoe UI", Arial, sans-serif; color: #1f2933; line-height: 1.4; }
      h1 { font-size: 24pt; margin-bottom: 6pt; }
      h2 { font-size: 16pt; margin-top: 18pt; border-bottom: 1px solid #d8dde6; padding-bottom: 4pt; }
      p, li { font-size: 10.5pt; }
      table { border-collapse: collapse; width: 100%; margin: 8pt 0 14pt; }
      th, td { border: 1px solid #b8c0cc; padding: 5pt; vertical-align: top; font-size: 9.5pt; }
      th { background: #f2f4f7; text-align: left; }
      code { font-family: Consolas, monospace; }
      .meta { color: #667085; }
      .number { text-align: right; }
      .level { font-weight: 700; }
      .Low { color: #067647; }
      .Medium { color: #a15c00; }
      .High { color: #b42318; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(app.name || app.appmoduleid)} Customisation Breakdown</h1>
    <p class="meta">Environment/client: ${escapeHtml(client)}<br>
    App ID: ${escapeHtml(app.appmoduleid)}<br>
    Unique name: ${escapeHtml(app.uniquename || "none reported")}<br>
    Solutions assessed: ${escapeHtml(solutionNames.join(", "))}<br>
    State: ${escapeHtml(app.state || "unknown")}<br>
    Generated on: ${escapeHtml(generatedAt.toISOString())}</p>
    <h2>Overall Assessment</h2>
    <p><strong>${escapeHtml(overallLevel)}</strong></p>
    <p>This assessment uses app component metadata, app table metadata, and selected solution component evidence. UI and Data Model scoring count selected custom components only; inspected Microsoft out-of-the-box forms, tables, and generated Dataverse table columns are retained as context but excluded from those scores.</p>
    <p>Scoring uses the total counted evidence score for each area.</p>
    <table>
      <thead><tr><th>Area</th><th>Low / standard</th><th>Medium / low-code</th><th>High / custom</th></tr></thead>
      <tbody>${thresholdRows}</tbody>
    </table>
    <h2>Area Breakdown</h2>
    <table>
      <thead><tr><th>Area</th><th>Score</th><th>Level</th><th>Threshold</th><th>Interpretation</th><th>Evidence</th></tr></thead>
      <tbody>${areaRows}</tbody>
    </table>
    <h2>App Component Summary</h2>
    <table><thead><tr><th>Component Type</th><th>Count</th></tr></thead><tbody>${componentRows}</tbody></table>
    <h2>App Tables</h2>
    <table><thead><tr><th>Table</th><th>Type</th><th>Selected Custom Columns</th><th>Selected Custom Relationships</th></tr></thead><tbody>${entityRows}</tbody></table>
    <h2>Key Evidence</h2>
    <ul>
      <li>App components inspected: ${metrics.appComponents}</li>
      <li>Selected solution components sampled: ${solutionComponents.length}</li>
      <li>Selected custom table components: ${metrics.customTables}</li>
      <li>Selected custom column components: ${metrics.customColumns}</li>
      <li>Generated Dataverse table columns excluded from column score: ${metrics.generatedColumnsExcluded || 0}</li>
      <li>Selected custom relationship components: ${metrics.customRelationships}</li>
      <li>Business rules: ${metrics.businessRules}</li>
      <li>Cloud flows: ${metrics.cloudFlows}</li>
      <li>Plugin steps in selected solution(s): ${metrics.pluginSteps}</li>
      <li>Plugin step images in selected solution(s): ${metrics.pluginStepImages}</li>
      <li>Plugin steps tied to selected app tables: ${metrics.pluginStepsOnAppTables}</li>
      <li>Plugin assemblies in selected solution(s): ${metrics.pluginAssemblies}</li>
      <li>Plugin types in selected solution(s): ${metrics.pluginTypes}</li>
      <li>Service endpoints in selected solution(s): ${metrics.serviceEndpoints}</li>
      <li>Custom connectors in selected solution(s): ${metrics.customConnectors}</li>
      <li>JavaScript web resources in selected solution(s) or referenced forms: ${metrics.javascriptWebResources}</li>
      <li>Forms with resolved JavaScript web resource evidence: ${metrics.javascriptForms}</li>
      <li>Forms with any JavaScript handlers/libraries: ${metrics.formsWithAnyJavaScript || 0}</li>
      <li>Custom APIs in selected solution(s): ${metrics.customApis}</li>
    </ul>
    <h2>Form JavaScript Evidence</h2>
    <table>
      <thead><tr><th>Table</th><th>Form</th><th>Type</th><th>Resolved JavaScript Web Resources</th><th>All JavaScript Libraries</th><th>Event Handlers</th><th>Form ID</th></tr></thead>
      <tbody>${formJavaScriptTableRows}</tbody>
    </table>
    <h2>Plugin Step Evidence</h2>
    <table>
      <thead><tr><th>Plugin Step</th><th>Plugin Type</th><th>Primary Table</th><th>Stage</th><th>Mode</th><th>Status</th><th>Solution(s)</th><th>Step ID</th></tr></thead>
      <tbody>${pluginStepRows}</tbody>
    </table>
    <h2>Source</h2>
    <ul>
      <li>Model-driven app details and components</li>
      <li>Selected solution components: ${escapeHtml(solutionNames.join(", "))}</li>
      <li>Dataverse Web API metadata for app tables, forms, workflows, plugin steps, web resources, and Custom APIs</li>
      <li>Raw secrets included: No</li>
    </ul>
    ${limitationSection}
  </body>
</html>
`;
}

async function assessDynamicsAppCustomisation(body) {
  if (isLocalSolutionSource(body)) {
    return assessLocalSolutionCustomisation(body);
  }

  const client = body.client || "";
  const appId = body.appId || body.app || "";
  const solutionNames = normalizeSolutionNames(body.solutionNames || body.solutions || body.solution);
  assertClientName(client);
  assertGuid(appId, "app ID");

  const generatedAt = new Date();
  const limitations = [];
  const [app, appComponents, sitemap, solutionComponents] = await Promise.all([
    runPowerPlatform(client, ["--json", "--no-cache", "app", "get", appId]).then(parseJsonCommand),
    runPowerPlatform(client, ["--json", "--no-cache", "app", "components", appId]).then(parseJsonCommand),
    runPowerPlatform(client, ["--json", "--no-cache", "app", "sitemap", appId]).then(parseJsonCommand).catch(error => {
      limitations.push(`Could not read app sitemap: ${error.message}`);
      return { hasSitemap: false };
    }),
    getSelectedSolutionComponents(client, solutionNames, limitations),
  ]);

  const appComponentItems = appComponents.components || [];
  const appEntityComponents = appComponentItems.filter(component => Number(component.componenttype) === 1 && component.objectid);
  const solutionEntityComponents = solutionComponents.filter(component => Number(component.componenttype) === 1 && component.objectid);
  const entityComponentsForInspection = appEntityComponents.length ? appEntityComponents : solutionEntityComponents;
  if (!appEntityComponents.length && solutionEntityComponents.length) {
    limitations.push("The app component API returned no table components, so selected solution table components were used to inspect table and form evidence.");
  }
  const appEntities = [];
  for (const component of entityComponentsForInspection) {
    const entity = await getEntityMetadataForApp(client, component, limitations);
    if (entity) appEntities.push(entity);
  }
  const appEntityNames = appEntities.map(entity => entity.logicalName);
  const solutionWorkflowIds = componentIdsByType(solutionComponents, 29);
  const solutionWebResourceIds = componentIdsByType(solutionComponents, 61);
  const solutionFormIds = combineSets(
    componentIdsByType(solutionComponents, 24),
    componentIdsByType(solutionComponents, 60)
  );
  const solutionPluginStepIds = componentIdsByType(solutionComponents, 92);
  const solutionComponentIds = componentObjectIds(solutionComponents);

  const [formEvidence, workflowEvidence, pluginStepEvidence, customApiEvidence] = await Promise.all([
    collectFormEvidence(client, appEntityNames, limitations, solutionFormIds),
    collectWorkflowEvidence(client, appEntityNames, solutionWorkflowIds, limitations),
    collectPluginStepEvidence(client, appEntityNames, solutionPluginStepIds, limitations),
    collectCustomApiEvidence(client, solutionComponentIds, limitations),
  ]);
  const webResourceEvidence = await collectWebResourceEvidence(
    client,
    solutionWebResourceIds,
    limitations,
    formEvidence.javascriptLibraries
  );
  enrichFormJavaScriptMatches(formEvidence, webResourceEvidence);

  const solutionPluginStepsOnAppTables = pluginStepEvidence.solutionSteps.filter(step => {
    const primaryObject = step.primaryObject;
    return primaryObject && appEntityNames.some(name => name.toLowerCase() === String(primaryObject).toLowerCase());
  });
  const uiEvidence = selectedCustomUiEvidence(solutionComponents, formEvidence);
  const dataModelEvidence = selectedCustomDataModelEvidence(solutionComponents, appEntities);
  for (const entity of appEntities) {
    entity.selectedCustomColumns = dataModelEvidence.columnsByEntity.get(entity.logicalName) || [];
    entity.selectedCustomRelationships = dataModelEvidence.relationshipsByEntity.get(entity.logicalName) || [];
  }
  const metrics = {
    appComponents: appComponentItems.length,
    appTables: appEntities.length,
    forms: uiEvidence.forms,
    views: uiEvidence.views,
    dashboards: uiEvidence.dashboards,
    sitemaps: uiEvidence.sitemaps,
    ribbonCommands: uiEvidence.ribbonCommands,
    conditionalForms: uiEvidence.conditionalForms,
    formsWithAnyJavaScript: formEvidence.withJavaScript,
    javascriptForms: formEvidence.withResolvedJavaScript,
    formPcfControls: uiEvidence.formPcfControls,
    customTables: dataModelEvidence.customTables.length,
    customColumns: dataModelEvidence.customColumns.length,
    customRelationships: dataModelEvidence.customRelationships.length,
    generatedColumnsExcluded: dataModelEvidence.generatedColumns.length,
    businessRules: workflowEvidence.businessRules.length,
    businessProcessFlows: workflowEvidence.businessProcessFlows.length,
    cloudFlows: workflowEvidence.cloudFlows.length,
    classicWorkflows: workflowEvidence.classicWorkflows.length,
    actions: workflowEvidence.actions.length,
    pluginAssemblies: componentCount(solutionComponents, 91),
    pluginTypes: componentCount(solutionComponents, 90),
    pluginSteps: solutionPluginStepIds.size,
    pluginStepsResolved: pluginStepEvidence.solutionSteps.length,
    pluginStepsOnAppTables: solutionPluginStepsOnAppTables.length,
    pluginStepImages: componentCount(solutionComponents, 93),
    serviceEndpoints: componentCount(solutionComponents, 95),
    customConnectors: componentCount(solutionComponents, 371),
    environmentVariables: componentCount(solutionComponents, 372) + componentCount(solutionComponents, 373),
    solutionCustomControls: componentCount(solutionComponents, 66),
    solutionCanvasApps: componentCount(solutionComponents, 300),
    javascriptWebResources: webResourceEvidence.javascript.length,
    htmlWebResources: webResourceEvidence.html.length,
    customApis: customApiEvidence.customApis.length,
  };

  const areas = assessCustomisationAreas(metrics);
  const overallLevel = highestRating(areas);
  const appSlug = slugify(app.name || app.uniquename || appId);
  const reportDir = path.join(getClientPath(client), "markdown", "_app-customisation", appSlug);
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "customisation-breakdown.md");
  const docPath = path.join(reportDir, "customisation-breakdown.doc");
  const reportInput = {
    client,
    app,
    solutionNames,
    generatedAt,
    appComponents,
    appEntities,
    solutionComponents,
    pluginStepEvidence,
    formEvidence,
    metrics,
    areas,
    overallLevel,
    limitations,
  };
  await fsp.writeFile(reportPath, buildDynamicsAppCustomisationReport(reportInput), "utf8");
  await fsp.writeFile(docPath, buildDynamicsAppCustomisationDoc(reportInput), "utf8");

  return {
    skillId: "dynamics-app-customisation-breakdown",
    skillName: "Dynamics App Customisation Breakdown",
    client,
    appId,
    appName: app.name || app.uniquename || appId,
    solutionNames,
    outputPath: reportPath,
    reportPath,
    docPath,
    files: [reportPath, docPath],
    outputs: buildOutputList([
      { path: reportPath, type: "Markdown Report" },
      { path: docPath, type: "Word Doc" },
    ]),
    areas,
    overallLevel,
    metrics,
    formsWithJavaScript: formEvidence.javascriptForms.map(form => ({
      formId: form.formId,
      table: form.entityName,
      name: form.name,
      type: form.type,
      resolvedLibraries: form.resolvedJavascriptLibraries || [],
      libraries: form.javascriptLibraries,
      handlers: form.javascriptHandlers,
    })),
    formsWithResolvedJavaScript: (formEvidence.resolvedJavaScriptForms || []).map(form => ({
      formId: form.formId,
      table: form.entityName,
      name: form.name,
      type: form.type,
      resolvedLibraries: form.resolvedJavascriptLibraries || [],
    })),
    javascriptWebResources: webResourceEvidence.javascript.map(resource => ({
      id: normalizeGuid(resource.webresourceid),
      name: resource.name || resource.displayname || "",
      displayName: resource.displayname || resource.name || "",
      isManaged: Boolean(resource.ismanaged),
      modifiedOn: resource.modifiedon || "",
    })),
    pluginSteps: pluginStepSolutionRows(solutionComponents, pluginStepEvidence).map(({ component, step }) => ({
      id: normalizeGuid(component.objectid),
      name: step?.displayName || "Plugin step detail not resolved",
      pluginType: step?.pluginTypeName || "unknown",
      primaryTable: step?.primaryObject || "not table-specific",
      stage: step?.stageName || "unknown",
      mode: step?.modeName || "unknown",
      status: step?.statusName || "unknown",
      solution: component.solutionUniqueName || "unknown",
    })),
    limitations,
    message: `Assessed ${areas.length} customisation area(s) for ${solutionNames.length} selected solution(s); overall level is ${overallLevel}.`,
  };
}

function buildFlowInventoryMarkdown({ client, solutionInfo, flows, generatedAt }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} Flow Inventory`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Solution ID: \`${solutionInfo.solutionId || "unknown"}\``);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push(`Total flows documented: ${flows.length}`);
  lines.push("");
  lines.push("| Flow | Workflow ID | State | Managed | Created On | Modified On | Modified By |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const flow of flows) {
    const definition = flow.definition;
    const fileName = `${slugify(definition.name || flow.metadata.name || flow.flowId)}.md`;
    lines.push(`| [${markdownCell(definition.name || flow.metadata.name)}](flows/${fileName}) | \`${flow.flowId}\` | ${markdownCell(definition.state || flow.metadata.state)} | ${definition.isManaged ? "Yes" : "No"} | ${markdownCell(definition.createdOn)} | ${markdownCell(definition.modifiedOn)} | ${markdownCell(definition.modifiedBy)} |`);
  }
  lines.push("");
  lines.push("## Solution Component Evidence");
  lines.push("");
  lines.push("| Flow | Solution Component ID | Component Type | Object ID |");
  lines.push("| --- | --- | --- | --- |");
  for (const flow of flows) {
    lines.push(`| ${markdownCell(flow.definition.name || flow.metadata.name)} | \`${flow.component.solutioncomponentid}\` | ${flow.component.componenttype} | \`${flow.flowId}\` |`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function buildReadmeMarkdown({ client, solutionInfo, flows, generatedAt }) {
  const lines = [];
  lines.push(`# ${solutionInfo.friendlyName} Flow Documentation`);
  lines.push("");
  lines.push(`Environment/client: ${client}`);
  lines.push(`Solution friendly name: ${solutionInfo.friendlyName}`);
  lines.push(`Solution unique name: ${solutionInfo.uniqueName}`);
  lines.push(`Solution ID: \`${solutionInfo.solutionId || "unknown"}\``);
  lines.push(`Generated on: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("## Contents");
  lines.push("");
  lines.push("- [Flow inventory](flows.md)");
  for (const flow of flows) {
    const name = flow.definition.name || flow.metadata.name || flow.flowId;
    lines.push(`- [${name}](flows/${slugify(name)}.md)`);
  }
  lines.push("");
  lines.push("## Flow Summary");
  lines.push("");
  lines.push("| Flow | State | Managed | Trigger | Primary Integration |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const flow of flows) {
    const name = flow.definition.name || flow.metadata.name || flow.flowId;
    const summary = flow.definition.summary || {};
    const trigger = summary.trigger?.recurrence
      ? "Recurrence"
      : summary.trigger?.type || "Unknown";
    lines.push(`| [${markdownCell(name)}](flows/${slugify(name)}.md) | ${markdownCell(flow.definition.state || flow.metadata.state)} | ${flow.definition.isManaged ? "Yes" : "No"} | ${markdownCell(trigger)} | ${markdownCell((summary.connectors || []).join(", "))} |`);
  }
  lines.push("");
  lines.push("## Scope Notes");
  lines.push("");
  lines.push(`- Only flows directly included as workflow components in \`${solutionInfo.uniqueName}\` are documented here.`);
  lines.push("- No `.env` values, client secrets, tokens, or credential values are included.");
  lines.push(solutionInfo.source === "local-solution-package"
    ? "- Documentation was generated from local solution package workflow files."
    : "- Documentation was generated from live solution component metadata and flow definition summaries.");
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function buildFlowDocumentMarkdown({ client, solutionInfo, flow, generatedAt }) {
  const definition = flow.definition;
  const summary = definition.summary || {};
  const trigger = summary.trigger || {};
  const actions = summary.actions || [];
  const connectors = summary.connectors || [];
  const connectionReferences = summary.connectionReferences || [];
  const mermaid = mermaidForFlow(definition);
  const flowSlug = slugify(definition.name || flow.metadata.name || flow.flowId);
  const diagramName = `${flowSlug}.svg`;
  const mermaidName = `${flowSlug}.mmd`;
  const figJamName = `${flowSlug}.figjam.svg`;

  const lines = [];
  lines.push(`# ${definition.name || flow.metadata.name || flow.flowId}`);
  lines.push("");
  lines.push("## Metadata");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Flow ID | \`${flow.flowId}\` |`);
  lines.push(`| Solution | ${markdownCell(solutionInfo.friendlyName)} (\`${solutionInfo.uniqueName}\`) |`);
  lines.push(`| Solution Component ID | \`${flow.component.solutioncomponentid || "unknown"}\` |`);
  lines.push(`| State | ${markdownCell(definition.state || flow.metadata.state)} |`);
  lines.push(`| State Code / Status Code | \`${definition.statecode ?? flow.metadata.statecode ?? "unknown"}\` / \`${definition.statuscode ?? flow.metadata.statuscode ?? "unknown"}\` |`);
  lines.push(`| Managed | ${definition.isManaged ? "Yes" : "No"} |`);
  lines.push(`| Type | ${markdownCell(definition.type || flow.metadata.type)} |`);
  lines.push(`| Category | \`${definition.category ?? "unknown"}\` |`);
  lines.push(`| Primary Entity | ${markdownCell(definition.primaryEntity || flow.metadata.primaryEntity)} |`);
  lines.push(`| Created On | ${markdownCell(definition.createdOn || flow.metadata.createdOn)} |`);
  lines.push(`| Created By | ${markdownCell(definition.createdBy)} |`);
  lines.push(`| Modified On | ${markdownCell(definition.modifiedOn || flow.metadata.modifiedOn)} |`);
  lines.push(`| Modified By | ${markdownCell(definition.modifiedBy || flow.metadata.modifiedBy)} |`);
  lines.push(`| Description | ${markdownCell(definition.description || flow.metadata.description)} |`);
  lines.push("");
  lines.push("## Trigger Info");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| Trigger name | \`${markdownCell(trigger.name || "unknown")}\` |`);
  lines.push(`| Trigger type | \`${markdownCell(trigger.type || "unknown")}\` |`);
  if (trigger.recurrence) {
    lines.push(`| Frequency | ${markdownCell(trigger.recurrence.frequency)} |`);
    lines.push(`| Interval | ${markdownCell(trigger.recurrence.interval)} |`);
    lines.push(`| Start time | ${markdownCell(trigger.recurrence.startTime)} |`);
  }
  lines.push(`| Trigger summary | ${markdownCell(summary.triggerInfo || "none returned")} |`);
  lines.push("");
  lines.push("## Integration Details");
  lines.push("");
  lines.push("| Integration | Details |");
  lines.push("| --- | --- |");
  lines.push(`| Connectors | ${markdownCell(connectors.join(", "))} |`);
  lines.push(`| Custom APIs called | ${markdownCell((summary.customApisCalled || []).join(", "))} |`);
  lines.push(`| Tables modified | ${markdownCell((summary.tablesModified || []).join(", "))} |`);
  lines.push("");
  lines.push("## Variables Used");
  lines.push("");
  lines.push("No explicit Power Automate variable actions were returned in the flow summary.");
  lines.push("");
  lines.push("## Connections Used");
  lines.push("");
  if (connectionReferences.length) {
    lines.push("| Connection / Connector | Type |");
    lines.push("| --- | --- |");
    for (const ref of connectionReferences) {
      lines.push(`| \`${markdownCell(ref.name)}\` | \`${markdownCell(ref.type)}\` |`);
    }
  } else {
    lines.push("No connection references were returned in the flow summary.");
  }
  lines.push("");
  lines.push("## Control Flow");
  lines.push("");
  const controlNotes = [];
  if (summary.hasLoops) controlNotes.push("The flow contains at least one loop.");
  if (summary.hasConditions) controlNotes.push("The flow contains at least one condition.");
  if (summary.hasErrorHandling) controlNotes.push("The summary indicates explicit error handling.");
  if (!controlNotes.length) controlNotes.push("The flow appears linear in the summary.");
  for (const note of controlNotes) lines.push(`- ${note}`);
  lines.push("");
  lines.push("## Actions");
  lines.push("");
  if (actions.length) {
    lines.push("| Action | Type | Runs After |");
    lines.push("| --- | --- | --- |");
    for (const action of actions) {
      lines.push(`| \`${markdownCell(action.name)}\` | \`${markdownCell(action.type)}\` | ${markdownCell((action.runAfter || []).join(", "))} |`);
    }
  } else {
    lines.push("No actions were returned in the flow summary.");
  }
  lines.push("");
  lines.push("## Observations");
  lines.push("");
  lines.push(`- The flow is ${definition.state || flow.metadata.state || "in an unknown state"} and ${definition.isManaged ? "managed" : "unmanaged"} inside \`${solutionInfo.uniqueName}\`.`);
  if (!summary.hasErrorHandling) {
    lines.push("- No explicit error handling was detected in the summary.");
  }
  if (summary.hasLoops) {
    lines.push("- Loop behavior should be reviewed for expected row volume and retry behavior.");
  }
  lines.push("");
  lines.push("## Source");
  lines.push("");
  lines.push(`- Environment/client: ${client}`);
  lines.push(`- Solution: ${solutionInfo.friendlyName} (\`${solutionInfo.uniqueName}\`)`);
  lines.push(`- Generated on: ${generatedAt.toISOString()}`);
  lines.push(solutionInfo.source === "local-solution-package"
    ? "- Source commands/data: local solution package workflow files"
    : "- Source commands/data: `solution components`, `flow list`, and `flow definition --summary`");
  lines.push("- Raw secrets included: No");
  lines.push("");
  lines.push("## Visual Diagram");
  lines.push("");
  lines.push("Diagram output files:");
  lines.push(`- [SVG diagram](../diagrams/${diagramName})`);
  lines.push(`- [Mermaid source for Confluence](../diagrams/mermaid/${mermaidName})`);
  lines.push(`- [FigJam paste-friendly SVG](../diagrams/figjam/${figJamName})`);
  lines.push("");
  lines.push("```mermaid");
  lines.push(mermaid);
  lines.push("```");
  lines.push("");
  lines.push(`![Flow diagram](../diagrams/${diagramName})`);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

async function writeFlowDocumentationPack({ client, collected, generatedAt, solutionSlug }) {
  const baseDir = path.join(getClientPath(client), "markdown", solutionSlug);
  const flowsDir = path.join(baseDir, "flows");
  const diagramsDir = path.join(baseDir, "diagrams");
  const mermaidDir = path.join(diagramsDir, "mermaid");
  const figJamDir = path.join(diagramsDir, "figjam");
  await fsp.mkdir(flowsDir, { recursive: true });
  await fsp.mkdir(diagramsDir, { recursive: true });
  await fsp.mkdir(mermaidDir, { recursive: true });
  await fsp.mkdir(figJamDir, { recursive: true });

  const files = [];
  const outputFiles = [];
  const readmePath = path.join(baseDir, "README.md");
  const inventoryPath = path.join(baseDir, "flows.md");
  await fsp.writeFile(readmePath, buildReadmeMarkdown({ client, solutionInfo: collected.solutionInfo, flows: collected.flows, generatedAt }), "utf8");
  await fsp.writeFile(inventoryPath, buildFlowInventoryMarkdown({ client, solutionInfo: collected.solutionInfo, flows: collected.flows, generatedAt }), "utf8");
  files.push(readmePath, inventoryPath);
  outputFiles.push(
    { path: readmePath, type: "Report" },
    { path: inventoryPath, type: "Report" },
  );

  for (const flow of collected.flows) {
    const name = flow.definition.name || flow.metadata.name || flow.flowId;
    const flowSlug = slugify(name);
    const flowPath = path.join(flowsDir, `${slugify(name)}.md`);
    const diagramPath = path.join(diagramsDir, `${flowSlug}.svg`);
    const mermaidPath = path.join(mermaidDir, `${flowSlug}.mmd`);
    const figJamPath = path.join(diagramsDir, "figjam", `${flowSlug}.figjam.svg`);
    const nodes = diagramNodesForFlow(flow.definition);
    const mermaid = mermaidForFlow(flow.definition);
    await fsp.writeFile(flowPath, buildFlowDocumentMarkdown({ client, solutionInfo: collected.solutionInfo, flow, generatedAt }), "utf8");
    await fsp.writeFile(diagramPath, diagramSvg(name, nodes), "utf8");
    await fsp.writeFile(mermaidPath, `${mermaid}\n`, "utf8");
    await fsp.writeFile(figJamPath, figJamSvg(name, nodes), "utf8");
    files.push(flowPath, diagramPath, mermaidPath, figJamPath);
    outputFiles.push(
      { path: flowPath, type: "Report" },
      { path: diagramPath, type: "SVG Diagram" },
      { path: mermaidPath, type: "Confluence Mermaid" },
      { path: figJamPath, type: "FigJam SVG" },
    );
  }

  return { baseDir, readmePath, inventoryPath, files, outputFiles };
}

async function documentLocalCloudFlows(body) {
  const client = body.client || "";
  assertClientName(client);
  const generatedAt = new Date();
  const localPackage = await loadLocalSolutionPackage(client, body.localSolutionPath);
  const collected = {
    solutionInfo: localPackage.solutionInfo,
    components: localPackage.components.filter(component => Number(component.componenttype) === 29),
    componentMap: new Map(),
    flows: localPackage.flows,
  };
  const written = await writeFlowDocumentationPack({
    client,
    collected,
    generatedAt,
    solutionSlug: slugify(`${localPackage.solutionInfo.uniqueName}-local`),
  });

  return {
    skillId: "flow-documenter",
    skillName: "Document Cloud Flows",
    client,
    solution: localPackage.solutionInfo.uniqueName,
    source: "local-solution-package",
    localSolutionPath: localPackage.root,
    outputPath: written.readmePath,
    files: written.files,
    outputs: buildOutputList(written.outputFiles),
    flows: collected.flows.map(flow => ({
      flowId: flow.flowId,
      name: flow.definition.name || flow.metadata.name || flow.flowId,
      state: flow.definition.state || flow.metadata.state || "Unknown",
      isManaged: Boolean(flow.definition.isManaged ?? flow.metadata.isManaged),
      trigger: flow.definition.summary?.trigger?.type || "Unknown",
    })),
    limitations: [
      "Generated from local solution package workflow files. Runtime connection references and live flow state may differ from the exported package.",
    ],
    message: `Documented ${collected.flows.length} local package flow(s).`,
  };
}

async function documentCloudFlows(body) {
  if (isLocalSolutionSource(body)) {
    return documentLocalCloudFlows(body);
  }

  const client = body.client || "";
  const solution = body.solution || "";
  assertClientName(client);
  if (!solution) {
    const error = new Error("Solution is required.");
    error.status = 400;
    throw error;
  }

  const generatedAt = new Date();
  const collected = await collectSolutionFlows(client, solution);
  const solutionSlug = slugify(solution);
  const written = await writeFlowDocumentationPack({ client, collected, generatedAt, solutionSlug });

  return {
    skillId: "flow-documenter",
    skillName: "Document Cloud Flows",
    client,
    solution,
    outputPath: written.readmePath,
    files: written.files,
    outputs: buildOutputList(written.outputFiles),
    flows: collected.flows.map(flow => ({
      flowId: flow.flowId,
      name: flow.definition.name || flow.metadata.name || flow.flowId,
      state: flow.definition.state || flow.metadata.state || "Unknown",
      isManaged: Boolean(flow.definition.isManaged ?? flow.metadata.isManaged),
      trigger: flow.definition.summary?.trigger?.type || "Unknown",
    })),
    message: `Documented ${collected.flows.length} flow(s).`,
  };
}

async function generateLocalFlowHealth(body) {
  const client = body.client || "";
  assertClientName(client);
  const days = Math.max(1, Math.min(365, Number(body.days || 30)));
  const end = body.end ? new Date(body.end) : new Date();
  const start = body.start ? new Date(body.start) : new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const localPackage = await loadLocalSolutionPackage(client, body.localSolutionPath);
  const flows = localPackage.flows.map(flow => ({
    flowId: flow.flowId,
    name: flow.definition.name || flow.metadata.name || flow.flowId,
    state: flow.definition.state || flow.metadata.state || "Unknown",
    isManaged: Boolean(flow.definition.isManaged ?? flow.metadata.isManaged),
    createdOn: flow.definition.createdOn || flow.metadata.createdOn || "",
    modifiedOn: flow.definition.modifiedOn || flow.metadata.modifiedOn || "",
    triggerDescription: flow.definition.summary?.triggerInfo || flow.definition.summary?.trigger?.type || "Package metadata",
    connectors: flow.definition.summary?.connectors || [],
    hasErrorHandling: Boolean(flow.definition.summary?.hasErrorHandling),
    totalRuns: 0,
    succeeded: 0,
    failed: 0,
    other: 0,
    successRate: 0,
    latestRun: "",
    failureMessages: [],
    runRate: "Local package only; run history is not available",
    observations: [
      "This flow was found in the local solution package.",
      "Run history, missed-run checks, and runtime failures require a live Dataverse/Power Automate connection.",
    ],
    health: "Warning",
  }));
  const limitations = [
    "Generated from a local solution package. Run history is not stored in exported solution ZIP files, so success/failure rates are not assessed.",
  ];
  if (!flows.length) {
    limitations.push("No workflow files were found in the local solution package.");
  }

  const generatedAt = new Date();
  const report = buildReport({ client, solution: localPackage.solutionInfo.uniqueName, start, end, generatedAt, flows, limitations });
  const reportDir = path.join(getClientPath(client), "markdown", slugify(`${localPackage.solutionInfo.uniqueName}-local`));
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "flow-health-report.md");
  await fsp.writeFile(reportPath, report, "utf8");

  return {
    skillId: "cloud-flow-health",
    skillName: "Cloud Flow Health Report",
    client,
    solution: localPackage.solutionInfo.uniqueName,
    source: "local-solution-package",
    localSolutionPath: localPackage.root,
    start: start.toISOString(),
    end: end.toISOString(),
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([reportPath]),
    flows,
    limitations,
    message: `Generated package-only health report for ${flows.length} local package flow(s).`,
  };
}

async function generateFlowHealth(body) {
  if (isLocalSolutionSource(body)) {
    return generateLocalFlowHealth(body);
  }

  const client = body.client || "";
  assertClientName(client);
  const solution = body.solution || "TestSolution";
  const days = Math.max(1, Math.min(365, Number(body.days || 30)));
  const end = body.end ? new Date(body.end) : new Date();
  const start = body.start ? new Date(body.start) : new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    const error = new Error("Invalid date range.");
    error.status = 400;
    throw error;
  }

  const components = parseJsonCommand(await runPowerPlatform(client, [
    "--json", "--no-cache", "solution", "components", solution,
  ]));
  const workflowIds = [...new Set((components.value || [])
    .filter(item => item.componenttype === 29 && item.objectid)
    .map(item => item.objectid.toLowerCase()))];

  const flowList = parseJsonCommand(await runPowerPlatform(client, [
    "--json", "--no-cache", "flow", "list", "--max", "500", "--include-system",
  ]));
  const flowMap = new Map((flowList.flows || []).map(flow => [String(flow.workflowid).toLowerCase(), flow]));

  const limitations = [];
  const flows = [];
  for (const flowId of workflowIds) {
    const metadata = flowMap.get(flowId) || { workflowid: flowId, name: flowId, state: "Unknown" };
    const definition = parseJsonCommand(await runPowerPlatform(client, [
      "--json", "--no-cache", "flow", "definition", flowId, "--summary",
    ]));
    const runsPayload = parseJsonCommand(await runPowerPlatform(client, [
      "--json", "--no-cache", "flow", "runs", flowId,
      "--started-after", start.toISOString(),
      "--started-before", end.toISOString(),
      "--max", "500",
    ]));

    const runs = runsPayload.runs || [];
    const succeeded = runs.filter(run => run.status === "Succeeded").length;
    const failed = runs.filter(run => run.status === "Failed").length;
    const other = runs.length - succeeded - failed;
    const expectedDailyRuns = countExpectedDailyRuns({ ...metadata, definition }, start, end);
    const missed = expectedDailyRuns === null ? null : Math.max(0, expectedDailyRuns - runs.length);
    const trigger = definition.summary?.trigger || {};
    const isDaily = expectedDailyRuns !== null;
    const runRate = isDaily
      ? `${runs.length} returned / ${expectedDailyRuns} expected daily runs${missed ? `; ${missed} missed` : ""}`
      : `Event driven; ${runs.length} returned runs`;
    const failureMessages = [...new Set(runs
      .filter(run => run.error)
      .map(run => `${run.error.code || "Error"}: ${String(run.error.message || "").replace(/\s+/g, " ").trim()}`)
    )];
    const observations = [];
    if (!definition.summary?.hasErrorHandling) {
      observations.push("Definition summary did not show explicit error handling.");
    }
    if (failed > 0) {
      observations.push(`${failed} failed run(s) were returned in the reporting window.`);
    }
    if (missed) {
      observations.push(`${missed} expected scheduled run(s) were not returned.`);
    }
    if (!runs.length) {
      observations.push("No runs were returned in the reporting window.");
    }

    const flow = {
      flowId,
      name: definition.name || metadata.name || flowId,
      state: definition.state || metadata.state || "Unknown",
      isManaged: Boolean(definition.isManaged ?? metadata.isManaged),
      createdOn: definition.createdOn || metadata.createdOn || "",
      modifiedOn: definition.modifiedOn || metadata.modifiedOn || "",
      triggerDescription: trigger.recurrence
        ? `${trigger.type}, every ${trigger.recurrence.interval || 1} ${String(trigger.recurrence.frequency || "").toLowerCase()}`
        : `${trigger.type || "Unknown"}${trigger.name ? ` (${trigger.name})` : ""}`,
      connectors: definition.summary?.connectors || [],
      hasErrorHandling: Boolean(definition.summary?.hasErrorHandling),
      totalRuns: runs.length,
      succeeded,
      failed,
      other,
      successRate: runs.length ? succeeded / runs.length : 0,
      latestRun: runs[0] ? `${runs[0].startTime} (${runs[0].status})` : "",
      failureMessages,
      runRate,
      observations,
    };
    flow.health = rateFlow(flow, expectedDailyRuns);
    flows.push(flow);
  }

  if (!workflowIds.length) {
    limitations.push("No workflow components with componenttype 29 were found in the solution.");
  }

  const generatedAt = new Date();
  const report = buildReport({ client, solution, start, end, generatedAt, flows, limitations });
  const reportDir = path.join(getClientPath(client), "markdown", slugify(solution));
  await fsp.mkdir(reportDir, { recursive: true });
  const reportPath = path.join(reportDir, "flow-health-report.md");
  await fsp.writeFile(reportPath, report, "utf8");

  return {
    skillId: "cloud-flow-health",
    skillName: "Cloud Flow Health Report",
    client,
    solution,
    start: start.toISOString(),
    end: end.toISOString(),
    reportPath,
    outputPath: reportPath,
    files: [reportPath],
    outputs: buildOutputList([reportPath]),
    flows,
    limitations,
    message: `Generated health report for ${flows.length} flow(s).`,
  };
}

async function runSkill(body) {
  const skillId = body.skillId || "";
  const skill = getSkillDefinition(skillId);
  if (!skill) {
    const error = new Error(`Unsupported skill: ${skillId}`);
    error.status = 400;
    throw error;
  }

  const availability = getSkillAvailability(skill);
  if (!availability.available) {
    const error = new Error(availability.availabilityMessage || `${skill.displayName} is unavailable.`);
    error.status = 503;
    throw error;
  }

  if (skill.id === "dataverse-connection-test") {
    return testDataverseConnection(body);
  }
  if (skill.id === "flow-documenter") {
    return documentCloudFlows(body);
  }
  if (skill.id === "cloud-flow-health") {
    return generateFlowHealth(body);
  }
  if (skill.id === "solution-ootb-columns") {
    return reviewSolutionOotbColumns(body);
  }
  if (skill.id === "solution-form-customisation-review") {
    return reviewSolutionForms(body);
  }
  if (skill.id === "solution-javascript-documentation") {
    return documentSolutionJavaScript(body);
  }
  if (skill.id === "solution-plugin-assembly-step-review") {
    return reviewSolutionPluginAssemblies(body);
  }
  if (skill.id === "deployed-code-review") {
    return reviewDeployedCode(body);
  }
  if (skill.id === "dynamics-app-customisation-breakdown") {
    return assessDynamicsAppCustomisation(body);
  }

  const error = new Error(`Unsupported skill: ${skillId}`);
  error.status = 400;
  throw error;
}

async function serveStatic(req, res, pathname) {
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, relative);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml; charset=utf-8",
  }[ext] || "application/octet-stream";
  try {
    const data = await fsp.readFile(filePath);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  } catch {
    sendText(res, 404, "Not found");
  }
}

async function serveOutputFile(req, res) {
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const output = resolveOutputPath(parsed.searchParams.get("path") || "");
  let stat;
  try {
    stat = await fsp.stat(output.resolved);
  } catch {
    const error = new Error("Output file not found.");
    error.status = 404;
    throw error;
  }

  if (!stat.isFile()) {
    const error = new Error("Output file not found.");
    error.status = 404;
    throw error;
  }

  const data = await fsp.readFile(output.resolved);
  res.writeHead(200, {
    "Content-Type": output.type.contentType,
    "Content-Length": data.length,
    "Content-Disposition": `inline; filename="${sanitizeHeaderValue(path.basename(output.resolved))}"`,
    "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(data);
}

async function handleApi(req, res, pathname) {
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && pathname === "/api/clients") {
    sendJson(res, 200, { clients: await listClients() });
    return;
  }
  if (req.method === "GET" && pathname === "/api/skills") {
    sendJson(res, 200, { skills: await listSkills() });
    return;
  }
  if (req.method === "GET" && pathname === "/api/powerplatform/auth/status") {
    const client = parsed.searchParams.get("client") || "";
    sendJson(res, 200, await getUserAuthenticationStatus(client));
    return;
  }
  if (req.method === "POST" && pathname === "/api/powerplatform/auth/sign-in") {
    const body = await readBody(req);
    sendJson(res, 200, await startUserAuthentication(body.client || ""));
    return;
  }
  if (req.method === "POST" && pathname === "/api/powerplatform/auth/sign-out") {
    const body = await readBody(req);
    sendJson(res, 200, await signOutUserAuthentication(body.client || ""));
    return;
  }
  if (req.method === "GET" && pathname === "/api/powerplatform/solutions") {
    const client = parsed.searchParams.get("client") || "";
    const authMethod = normalizeAuthMethod(parsed.searchParams.get("authMethod"));
    const solutions = await authRequestContext.run({ authMethod }, () => listSolutionsForClient(client));
    sendJson(res, 200, { solutions });
    return;
  }
  if (req.method === "GET" && pathname === "/api/powerplatform/apps") {
    const client = parsed.searchParams.get("client") || "";
    const authMethod = normalizeAuthMethod(parsed.searchParams.get("authMethod"));
    const apps = await authRequestContext.run({ authMethod }, () => listAppsForClient(client));
    sendJson(res, 200, { apps });
    return;
  }
  if (req.method === "POST" && pathname === "/api/skills/run") {
    const body = await readBody(req);
    const result = await authRequestContext.run({ authMethod: normalizeAuthMethod(body.authMethod) }, () => runSkill(body));
    sendJson(res, 200, result);
    return;
  }
  if (req.method === "POST" && pathname === "/api/powerplatform/flow-health") {
    const body = await readBody(req);
    const result = await authRequestContext.run({ authMethod: normalizeAuthMethod(body.authMethod) }, () => generateFlowHealth(body));
    sendJson(res, 200, result);
    return;
  }
  if (req.method === "GET" && pathname === "/api/outputs/file") {
    await serveOutputFile(req, res);
    return;
  }
  sendJson(res, 404, { error: "API route not found." });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (parsed.pathname.startsWith("/api/")) {
      await handleApi(req, res, parsed.pathname);
      return;
    }
    await serveStatic(req, res, parsed.pathname);
  } catch (error) {
    sendJson(res, error.status || 500, {
      error: error.message || "Unexpected server error.",
      details: error.details,
    });
  }
});

server.listen(DEFAULT_PORT, "127.0.0.1", () => {
  console.log(`Assurance 360 running at http://127.0.0.1:${DEFAULT_PORT}`);
  console.log(`Workspace: ${ROOT}`);
});
