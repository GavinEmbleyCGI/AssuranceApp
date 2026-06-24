const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const CLIENTS_DIR = path.join(ROOT, "client-folder");
const PUBLIC_DIR = path.join(__dirname, "public");
const SKILLS_DIR = path.join(ROOT, ".codex", "skills");
const DEFAULT_PORT = Number(process.env.PORT || 4785);
const LOCAL_SOLUTION_CACHE = ".local-solution-cache";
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

function assertClientName(client) {
  if (!/^[a-zA-Z0-9_-]+$/.test(client || "")) {
    const error = new Error("Invalid client name.");
    error.status = 400;
    throw error;
  }
}

function getClientPath(client) {
  assertClientName(client);
  return path.join(CLIENTS_DIR, client);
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

function psString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildPowerPlatformBootstrapScript(client) {
  const envPath = path.join(getClientPath(client), ".env");
  const targetA = `Assurance/${client}/dataverseapi`;
  const targetB = `Assurance/${client}/pp`;

  return `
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
$env:POWERPLATFORM_URL = $values['PP_ENVIRONMENT_URL']
$env:POWERPLATFORM_CLIENT_ID = $values['PP_CLIENT_ID']
$env:POWERPLATFORM_TENANT_ID = $values['PP_TENANT_ID']
$env:POWERPLATFORM_CLIENT_SECRET = $secret
`;
}

function buildPowerPlatformScript(client, args) {
  const argsLiteral = args.map(psString).join(", ");

  return `
${buildPowerPlatformBootstrapScript(client)}
$commandArgs = @(${argsLiteral})
& mcp-pp-cli @commandArgs
exit $LASTEXITCODE
`;
}

function buildDataverseGetScript(client, apiPath) {
  return `
${buildPowerPlatformBootstrapScript(client)}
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
  lines.push("- Dataverse application secret read in memory from Windows Credential Manager");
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
    const envPath = path.join(clientPath, ".env");
    if (!fs.existsSync(envPath)) continue;
    const env = await parseEnvFile(envPath);
    clients.push({
      name: entry.name,
      hasPowerPlatform: Boolean(env.PP_ENVIRONMENT_URL && env.PP_CLIENT_ID && env.PP_TENANT_ID),
      environmentUrl: env.PP_ENVIRONMENT_URL || "",
      tenantId: env.PP_TENANT_ID || "",
      clientId: env.PP_CLIENT_ID || "",
    });
  }
  return clients;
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

async function getEntityAttributesForReview(client, entityLogicalName) {
  const payload = await runDataverseGet(client, `api/data/v9.2/EntityDefinitions(LogicalName='${entityLogicalName}')/Attributes?$select=MetadataId,LogicalName,SchemaName,AttributeType,DisplayName,IsCustomAttribute,AttributeTypeName,RequiredLevel`);
  return (payload.value || []).map(attribute => ({
    metadataId: normalizeGuid(attribute.MetadataId),
    logicalName: attribute.LogicalName || "",
    schemaName: attribute.SchemaName || attribute.LogicalName || "",
    displayName: localizedLabel(attribute.DisplayName, attribute.LogicalName),
    attributeType: attribute.AttributeType || attribute.AttributeTypeName?.Value || "Unknown",
    isCustomAttribute: Boolean(attribute.IsCustomAttribute),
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

async function collectFormEvidence(client, entityNames, limitations) {
  const forms = [];
  for (const entityName of entityNames) {
    try {
      const filter = encodeURIComponent(`objecttypecode eq '${odataString(entityName)}'`);
      const payload = await runDataverseGet(client, `api/data/v9.2/systemforms?$filter=${filter}&$select=formid,name,type,formxml,ismanaged,objecttypecode&$top=200`);
      for (const form of payload.value || []) {
        const formXml = String(form.formxml || "");
        forms.push({
          entityName,
          name: form.name || "",
          type: form.type,
          isManaged: Boolean(form.ismanaged),
          hasJavaScript: /formLibraries|eventHandler|\.js|webresource/i.test(formXml),
          hasPcfOrCustomControl: /customcontrol|controlDescriptions|classid/i.test(formXml),
          hasConditionalVisibility: /visible\s*=\s*"false"|setVisible|visibility/i.test(formXml),
        });
      }
    } catch (error) {
      limitations.push(`Could not inspect forms for table ${entityName}: ${error.message}`);
    }
  }
  return {
    forms,
    total: forms.length,
    withJavaScript: forms.filter(form => form.hasJavaScript).length,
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

async function collectWebResourceEvidence(client, solutionWebResourceIds, limitations) {
  try {
    const payload = await runDataverseGet(client, "api/data/v9.2/webresourceset?$select=webresourceid,name,displayname,webresourcetype,ismanaged,modifiedon&$top=5000");
    const webResources = (payload.value || []).filter(resource => solutionWebResourceIds.has(normalizeGuid(resource.webresourceid)));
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
        `${metrics.forms} forms, ${metrics.views} views, ${metrics.dashboards} charts/dashboards in app/solution evidence`,
        `${metrics.ribbonCommands} ribbon command component(s)`,
        `${metrics.javascriptForms} form(s) with JavaScript evidence`,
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
        `${metrics.appTables} app table(s), ${metrics.customTables} custom table(s)`,
        `${metrics.customColumns} custom column(s) across app tables`,
        `${metrics.customRelationships} custom relationship(s) across app tables`,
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
        `${metrics.javascriptForms} form(s) with JavaScript evidence`,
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

function buildDynamicsAppCustomisationReport({ client, app, solutionNames, generatedAt, appComponents, appEntities, solutionComponents, pluginStepEvidence, metrics, areas, overallLevel, limitations }) {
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
  lines.push("This assessment uses app component metadata, app table metadata, and selected solution component evidence. Solution evidence can still include components that are not exclusively bound to the selected app; see limitations.");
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
  lines.push("| Table | Type | Custom Columns | Custom Relationships |");
  lines.push("| --- | --- | ---: | ---: |");
  for (const entity of appEntities) {
    lines.push(`| ${markdownCell(entity.displayName)} (\`${markdownCell(entity.logicalName)}\`) | ${entity.isCustomEntity ? "Custom" : "Standard"} | ${entity.customColumns.length} | ${entity.customRelationships.length} |`);
  }
  if (!appEntities.length) lines.push("| No app table components resolved |  | 0 | 0 |");
  lines.push("");
  lines.push("## Key Evidence");
  lines.push("");
  lines.push(`- App components inspected: ${metrics.appComponents}`);
  lines.push(`- Selected solution components sampled: ${solutionComponents.length}`);
  lines.push(`- Custom tables: ${metrics.customTables}`);
  lines.push(`- Custom columns across app tables: ${metrics.customColumns}`);
  lines.push(`- Custom relationships across app tables: ${metrics.customRelationships}`);
  lines.push(`- Business rules: ${metrics.businessRules}`);
  lines.push(`- Cloud flows: ${metrics.cloudFlows}`);
  lines.push(`- Plugin steps in selected solution(s): ${metrics.pluginSteps}`);
  lines.push(`- Plugin step images in selected solution(s): ${metrics.pluginStepImages}`);
  lines.push(`- Plugin steps tied to selected app tables: ${metrics.pluginStepsOnAppTables}`);
  lines.push(`- Plugin assemblies in selected solution(s): ${metrics.pluginAssemblies}`);
  lines.push(`- Plugin types in selected solution(s): ${metrics.pluginTypes}`);
  lines.push(`- Service endpoints in selected solution(s): ${metrics.serviceEndpoints}`);
  lines.push(`- Custom connectors in selected solution(s): ${metrics.customConnectors}`);
  lines.push(`- JavaScript web resources in selected solution(s): ${metrics.javascriptWebResources}`);
  lines.push(`- Custom APIs in selected solution(s): ${metrics.customApis}`);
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

function buildDynamicsAppCustomisationDoc({ client, app, solutionNames, generatedAt, appComponents, appEntities, solutionComponents, pluginStepEvidence, metrics, areas, overallLevel, limitations }) {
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
    <td class="number">${entity.customColumns.length}</td>
    <td class="number">${entity.customRelationships.length}</td>
  </tr>`).join("") || "<tr><td>No app table components resolved</td><td></td><td class=\"number\">0</td><td class=\"number\">0</td></tr>";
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
    <p>This assessment uses app component metadata, app table metadata, and selected solution component evidence. Solution evidence can still include components that are not exclusively bound to the selected app.</p>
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
    <table><thead><tr><th>Table</th><th>Type</th><th>Custom Columns</th><th>Custom Relationships</th></tr></thead><tbody>${entityRows}</tbody></table>
    <h2>Key Evidence</h2>
    <ul>
      <li>App components inspected: ${metrics.appComponents}</li>
      <li>Selected solution components sampled: ${solutionComponents.length}</li>
      <li>Custom tables: ${metrics.customTables}</li>
      <li>Custom columns across app tables: ${metrics.customColumns}</li>
      <li>Custom relationships across app tables: ${metrics.customRelationships}</li>
      <li>Business rules: ${metrics.businessRules}</li>
      <li>Cloud flows: ${metrics.cloudFlows}</li>
      <li>Plugin steps in selected solution(s): ${metrics.pluginSteps}</li>
      <li>Plugin step images in selected solution(s): ${metrics.pluginStepImages}</li>
      <li>Plugin steps tied to selected app tables: ${metrics.pluginStepsOnAppTables}</li>
      <li>Plugin assemblies in selected solution(s): ${metrics.pluginAssemblies}</li>
      <li>Plugin types in selected solution(s): ${metrics.pluginTypes}</li>
      <li>Service endpoints in selected solution(s): ${metrics.serviceEndpoints}</li>
      <li>Custom connectors in selected solution(s): ${metrics.customConnectors}</li>
      <li>JavaScript web resources in selected solution(s): ${metrics.javascriptWebResources}</li>
      <li>Custom APIs in selected solution(s): ${metrics.customApis}</li>
    </ul>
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
  const appEntities = [];
  for (const component of appEntityComponents) {
    const entity = await getEntityMetadataForApp(client, component, limitations);
    if (entity) appEntities.push(entity);
  }
  const appEntityNames = appEntities.map(entity => entity.logicalName);
  const solutionWorkflowIds = componentIdsByType(solutionComponents, 29);
  const solutionWebResourceIds = componentIdsByType(solutionComponents, 61);
  const solutionPluginStepIds = componentIdsByType(solutionComponents, 92);
  const solutionComponentIds = componentObjectIds(solutionComponents);

  const [formEvidence, workflowEvidence, pluginStepEvidence, webResourceEvidence, customApiEvidence] = await Promise.all([
    collectFormEvidence(client, appEntityNames, limitations),
    collectWorkflowEvidence(client, appEntityNames, solutionWorkflowIds, limitations),
    collectPluginStepEvidence(client, appEntityNames, solutionPluginStepIds, limitations),
    collectWebResourceEvidence(client, solutionWebResourceIds, limitations),
    collectCustomApiEvidence(client, solutionComponentIds, limitations),
  ]);

  const appComponentCount = type => appComponentItems.filter(component => Number(component.componenttype) === type).length;
  const solutionPluginStepsOnAppTables = pluginStepEvidence.solutionSteps.filter(step => {
    const primaryObject = step.primaryObject;
    return primaryObject && appEntityNames.some(name => name.toLowerCase() === String(primaryObject).toLowerCase());
  });
  const metrics = {
    appComponents: appComponentItems.length,
    appTables: appEntities.length,
    forms: appComponentCount(24) + appComponentCount(60) || formEvidence.total,
    views: appComponentCount(26),
    dashboards: appComponentCount(59),
    sitemaps: appComponentCount(62) + (sitemap.hasSitemap ? 1 : 0),
    ribbonCommands: appComponentCount(48),
    conditionalForms: formEvidence.withConditionalVisibility,
    javascriptForms: formEvidence.withJavaScript,
    formPcfControls: formEvidence.withPcfOrCustomControl,
    customTables: appEntities.filter(entity => entity.isCustomEntity).length,
    customColumns: appEntities.reduce((sum, entity) => sum + entity.customColumns.length, 0),
    customRelationships: appEntities.reduce((sum, entity) => sum + entity.customRelationships.length, 0),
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
  if (req.method === "GET" && pathname === "/api/clients") {
    sendJson(res, 200, { clients: await listClients() });
    return;
  }
  if (req.method === "GET" && pathname === "/api/skills") {
    sendJson(res, 200, { skills: await listSkills() });
    return;
  }
  if (req.method === "GET" && pathname === "/api/powerplatform/solutions") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const client = parsed.searchParams.get("client") || "";
    sendJson(res, 200, { solutions: await listSolutionsForClient(client) });
    return;
  }
  if (req.method === "GET" && pathname === "/api/powerplatform/apps") {
    const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const client = parsed.searchParams.get("client") || "";
    sendJson(res, 200, { apps: await listAppsForClient(client) });
    return;
  }
  if (req.method === "POST" && pathname === "/api/skills/run") {
    sendJson(res, 200, await runSkill(await readBody(req)));
    return;
  }
  if (req.method === "POST" && pathname === "/api/powerplatform/flow-health") {
    sendJson(res, 200, await generateFlowHealth(await readBody(req)));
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
  console.log(`Assurance app running at http://127.0.0.1:${DEFAULT_PORT}`);
  console.log(`Workspace: ${ROOT}`);
});
