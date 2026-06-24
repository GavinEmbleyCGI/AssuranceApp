const clientSelect = document.querySelector("#clientSelect");
const clientFacts = document.querySelector("#clientFacts");
const refreshClients = document.querySelector("#refreshClients");
const runSkillButton = document.querySelector("#runSkill");
const skillSelect = document.querySelector("#skillSelect");
const skillDescription = document.querySelector("#skillDescription");
const solutionSourceSelect = document.querySelector("#solutionSourceSelect");
const solutionSourceField = document.querySelector("#solutionSourceField");
const localSolutionPath = document.querySelector("#localSolutionPath");
const localSolutionField = document.querySelector("#localSolutionField");
const solutionSelect = document.querySelector("#solutionSelect");
const solutionField = document.querySelector("#solutionField");
const solutionMultiSelect = document.querySelector("#solutionMultiSelect");
const solutionMultiField = document.querySelector("#solutionMultiField");
const appSelect = document.querySelector("#appSelect");
const appField = document.querySelector("#appField");
const daysInput = document.querySelector("#daysInput");
const reportingWindowField = document.querySelector("#reportingWindowField");
const statusLine = document.querySelector("#statusLine");
const results = document.querySelector("#results");
const resultTitle = document.querySelector("#resultTitle");
const summaryHead = document.querySelector("#summaryHead");
const summaryBody = document.querySelector("#summaryBody");
const reportPath = document.querySelector("#reportPath");
const outputGrid = document.querySelector("#outputGrid");
const outputBody = document.querySelector("#outputBody");

let clients = [];
let skills = [];
let solutions = [];
let apps = [];
let isRunning = false;

function setStatus(message) {
  statusLine.textContent = message;
}

function selectedClient() {
  return clients.find(item => item.name === clientSelect.value);
}

function selectedSkill() {
  return skills.find(item => item.id === skillSelect.value);
}

function supportsReportingWindow(skill) {
  return Boolean(skill?.parameters?.reportingWindow?.enabled);
}

function requiresSolution(skill) {
  return Boolean(skill?.requiresSolution);
}

function requiresSolutionMulti(skill) {
  return Boolean(skill?.requiresSolutions || skill?.parameters?.solutions?.enabled);
}

function requiresApp(skill) {
  return Boolean(skill?.requiresApp);
}

function supportsLocalSolution(skill) {
  return Boolean(skill?.supportsLocalSolution);
}

function usingLocalSolutionSource() {
  return supportsLocalSolution(selectedSkill()) && solutionSourceSelect.value === "local";
}

function selectedSolutionNames() {
  return [...solutionMultiSelect.selectedOptions].map(option => option.value).filter(Boolean);
}

function appendDetailList(container, title, items) {
  if (!Array.isArray(items) || !items.length) return;

  const section = document.createElement("div");
  const heading = document.createElement("span");
  const list = document.createElement("ul");

  section.className = "skill-detail-section";
  heading.textContent = title;
  list.className = "skill-detail-list";

  for (const item of items) {
    const listItem = document.createElement("li");
    listItem.textContent = item;
    list.append(listItem);
  }

  section.append(heading, list);
  container.append(section);
}

function updateRunButtonState() {
  const client = selectedClient();
  const skill = selectedSkill();
  const localSource = usingLocalSolutionSource();
  const missingLocalSolution = localSource && !localSolutionPath.value.trim();
  const missingSolution = !localSource && requiresSolution(skill) && !solutionSelect.value;
  const missingSolutions = !localSource && requiresSolutionMulti(skill) && !selectedSolutionNames().length;
  const missingApp = !localSource && requiresApp(skill) && !appSelect.value;
  const missingPowerPlatform = Boolean(!localSource && skill?.requiresPowerPlatform && client && !client.hasPowerPlatform);

  runSkillButton.textContent = isRunning ? "Running..." : (skill?.runLabel || "Run Skill");
  runSkillButton.disabled = Boolean(
    isRunning ||
    !client ||
    !skill ||
    !skill.available ||
    missingLocalSolution ||
    missingSolution ||
    missingSolutions ||
    missingApp ||
    missingPowerPlatform
  );
}

function percent(part, total) {
  if (!total) return "n/a";
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function renderClients() {
  clientSelect.innerHTML = "";
  for (const client of clients) {
    const option = document.createElement("option");
    option.value = client.name;
    option.textContent = client.name;
    clientSelect.append(option);
  }
  renderClientFacts();
}

function renderSkills() {
  skillSelect.innerHTML = "";
  for (const skill of skills) {
    const option = document.createElement("option");
    option.value = skill.id;
    option.textContent = skill.available ? skill.displayName : `${skill.displayName} (unavailable)`;
    option.disabled = !skill.available;
    skillSelect.append(option);
  }
  if (!selectedSkill()?.available) {
    const firstAvailable = skills.find(skill => skill.available);
    if (firstAvailable) {
      skillSelect.value = firstAvailable.id;
    }
  }
  renderSkillDetails();
}

function renderSkillDetails() {
  const skill = selectedSkill();
  skillDescription.innerHTML = "";
  skillDescription.classList.toggle("skill-unavailable", Boolean(skill && !skill.available));

  if (!skill) {
    solutionSourceField.hidden = true;
    solutionSourceSelect.disabled = true;
    localSolutionField.hidden = true;
    localSolutionPath.disabled = true;
    solutionField.hidden = true;
    solutionSelect.disabled = true;
    solutionMultiField.hidden = true;
    solutionMultiSelect.disabled = true;
    appField.hidden = true;
    appSelect.disabled = true;
    reportingWindowField.hidden = true;
    daysInput.disabled = true;
    updateRunButtonState();
    return;
  }

  const header = document.createElement("div");
  const summary = document.createElement("strong");
  const meta = document.createElement("span");
  const description = document.createElement("p");

  header.className = "skill-detail-header";
  summary.textContent = skill.summary || skill.displayName;
  meta.textContent = [skill.type, skill.availabilityLabel].filter(Boolean).join(" · ");
  description.textContent = skill.description || "";

  header.append(summary, meta);
  skillDescription.append(header, description);
  appendDetailList(skillDescription, "Outputs", skill.outputs);

  if (skill.availabilityMessage) {
    const availability = document.createElement("p");
    availability.className = "availability-note";
    availability.textContent = skill.availabilityMessage;
    skillDescription.append(availability);
  }

  const localSourceSupported = supportsLocalSolution(skill);
  const localSource = usingLocalSolutionSource();
  solutionSourceField.hidden = !localSourceSupported;
  solutionSourceSelect.disabled = !localSourceSupported;
  localSolutionField.hidden = !localSourceSupported || !localSource;
  localSolutionPath.disabled = !localSourceSupported || !localSource;

  const windowConfig = skill.parameters?.reportingWindow || {};
  reportingWindowField.hidden = !supportsReportingWindow(skill);
  daysInput.disabled = !supportsReportingWindow(skill);
  if (supportsReportingWindow(skill)) {
    daysInput.innerHTML = "";
    for (const option of windowConfig.options || []) {
      const choice = document.createElement("option");
      choice.value = option.value;
      choice.textContent = option.label;
      daysInput.append(choice);
    }
    if (windowConfig.defaultDays) {
      daysInput.value = String(windowConfig.defaultDays);
    }
  }

  solutionField.hidden = localSource || !requiresSolution(skill);
  solutionSelect.disabled = localSource || !requiresSolution(skill) || !solutions.length;
  solutionMultiField.hidden = localSource || !requiresSolutionMulti(skill);
  solutionMultiSelect.disabled = localSource || !requiresSolutionMulti(skill) || !solutions.length;
  appField.hidden = localSource || !requiresApp(skill);
  appSelect.disabled = localSource || !requiresApp(skill) || !apps.length;

  updateRunButtonState();
}

function renderSolutions() {
  solutionSelect.innerHTML = "";
  solutionMultiSelect.innerHTML = "";
  for (const solution of solutions) {
    const option = document.createElement("option");
    option.value = solution.uniqueName;
    option.textContent = `${solution.friendlyName} (${solution.uniqueName})`;
    solutionSelect.append(option);

    const multiOption = document.createElement("option");
    multiOption.value = solution.uniqueName;
    multiOption.textContent = `${solution.friendlyName} (${solution.uniqueName})`;
    solutionMultiSelect.append(multiOption);
  }
  const testSolution = [...solutionSelect.options].find(option => option.value === "TestSolution");
  if (testSolution) {
    solutionSelect.value = "TestSolution";
  }
  solutionSelect.disabled = !requiresSolution(selectedSkill()) || !solutions.length;
  solutionMultiSelect.disabled = !requiresSolutionMulti(selectedSkill()) || !solutions.length;
  if (usingLocalSolutionSource()) {
    solutionSelect.disabled = true;
    solutionMultiSelect.disabled = true;
  }
  updateRunButtonState();
}

function renderApps() {
  appSelect.innerHTML = "";
  for (const app of apps) {
    const option = document.createElement("option");
    option.value = app.appId;
    option.textContent = app.uniqueName ? `${app.name} (${app.uniqueName})` : app.name;
    appSelect.append(option);
  }
  appSelect.disabled = usingLocalSolutionSource() || !requiresApp(selectedSkill()) || !apps.length;
  updateRunButtonState();
}

function renderClientFacts() {
  const client = selectedClient();
  if (!client) {
    clientFacts.innerHTML = "";
    updateRunButtonState();
    return;
  }
  clientFacts.innerHTML = `
    <div><dt>Power Platform</dt><dd>${client.hasPowerPlatform ? "Configured" : "Missing config"}</dd></div>
    <div><dt>Environment</dt><dd>${client.environmentUrl || "Not set"}</dd></div>
    <div><dt>Tenant ID</dt><dd>${client.tenantId || "Not set"}</dd></div>
  `;
  updateRunButtonState();
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

async function loadClients() {
  setStatus("Loading clients...");
  const [clientData, skillData] = await Promise.all([
    fetchJson("/api/clients"),
    fetchJson("/api/skills"),
  ]);
  clients = clientData.clients || [];
  skills = skillData.skills || [];
  renderClients();
  renderSkills();
  if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill()))) {
    await loadSolutions();
  }
  if (!usingLocalSolutionSource() && requiresApp(selectedSkill())) {
    await loadApps();
  }
  setStatus(clients.length ? "Ready." : "No configured clients found.");
}

async function loadSolutions() {
  const client = clientSelect.value;
  solutions = [];
  renderSolutions();
  if (!client) return;
  if (usingLocalSolutionSource()) return;
  if (!requiresSolution(selectedSkill()) && !requiresSolutionMulti(selectedSkill())) return;
  if (selectedClient()?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this client.");
    return;
  }
  setStatus("Loading solutions...");
  const data = await fetchJson(`/api/powerplatform/solutions?client=${encodeURIComponent(client)}`);
  solutions = data.solutions || [];
  renderSolutions();
  setStatus("Ready.");
}

async function loadApps() {
  const client = clientSelect.value;
  apps = [];
  renderApps();
  if (!client) return;
  if (usingLocalSolutionSource()) return;
  if (!requiresApp(selectedSkill())) return;
  if (selectedClient()?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this client.");
    return;
  }
  setStatus("Loading Dynamics apps...");
  const data = await fetchJson(`/api/powerplatform/apps?client=${encodeURIComponent(client)}`);
  apps = data.apps || [];
  renderApps();
  setStatus("Ready.");
}

function appendTextCell(row, value, className = "") {
  const cell = document.createElement("td");
  cell.textContent = value ?? "";
  if (className) cell.className = className;
  row.append(cell);
  return cell;
}

function renderConnectionSummary(data) {
  summaryHead.innerHTML = `
    <th>Account</th>
    <th>Account ID</th>
    <th>Account Number</th>
    <th>Owner</th>
    <th>Modified On</th>
  `;
  summaryBody.innerHTML = "";
  for (const account of data.accounts || []) {
    const row = document.createElement("tr");
    appendTextCell(row, account.name);
    appendTextCell(row, account.accountId, "path-cell");
    appendTextCell(row, account.accountNumber);
    appendTextCell(row, account.owner);
    appendTextCell(row, account.modifiedOn);
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No accounts returned");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    summaryBody.append(row);
  }
}

function renderOotbColumnsSummary(data) {
  summaryHead.innerHTML = `
    <th>Table</th>
    <th>Type</th>
    <th>OOTB Columns</th>
    <th>Lookup Fields</th>
    <th>Included Relationships</th>
    <th>Dependency Items</th>
  `;
  summaryBody.innerHTML = "";
  for (const table of data.tables || []) {
    const row = document.createElement("tr");
    appendTextCell(row, `${table.displayName} (${table.logicalName})`);
    appendTextCell(row, table.isCustomEntity ? "Custom" : "OOTB");
    appendTextCell(row, table.ootbColumnCount);
    appendTextCell(row, table.lookupColumnCount, table.lookupColumnCount ? "lookup-count" : "");
    appendTextCell(row, table.includedRelationshipCount);
    appendTextCell(row, table.dependencyCount);
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No OOTB columns found in reviewed solution table components");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    summaryBody.append(row);
  }
}

function renderCustomisationSummary(data) {
  summaryHead.innerHTML = `
    <th>Area</th>
    <th>Score</th>
    <th>Level</th>
    <th>Threshold</th>
    <th>Interpretation</th>
    <th>Evidence</th>
  `;
  summaryBody.innerHTML = "";
  for (const area of data.areas || []) {
    const row = document.createElement("tr");
    const levelClass = area.level?.startsWith("High")
      ? "Unhealthy"
      : area.level?.startsWith("Medium")
        ? "Warning"
        : "Healthy";
    appendTextCell(row, area.area);
    appendTextCell(row, area.score ?? "");
    const levelCell = document.createElement("td");
    levelCell.innerHTML = `<span class="pill ${levelClass}">${area.level}</span>`;
    row.append(levelCell);
    appendTextCell(row, area.threshold || "");
    appendTextCell(row, area.interpretation);
    appendTextCell(row, (area.evidence || []).join("; "));
    summaryBody.append(row);
  }
}

function renderHealthSummary(data) {
  summaryHead.innerHTML = `
    <th>Flow</th>
    <th>Runs</th>
    <th>Success</th>
    <th>Failure</th>
    <th>Run Rate</th>
    <th>Health</th>
  `;
  summaryBody.innerHTML = "";
  for (const flow of data.flows) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${flow.name}</td>
      <td>${flow.totalRuns}</td>
      <td>${percent(flow.succeeded, flow.totalRuns)}</td>
      <td>${percent(flow.failed, flow.totalRuns)}</td>
      <td>${flow.runRate}</td>
      <td><span class="pill ${flow.health}">${flow.health}</span></td>
    `;
    summaryBody.append(row);
  }
}

function baseName(filePath) {
  return String(filePath || "").split(/[\\/]/).filter(Boolean).pop() || "Output";
}

function inferOutputType(filePath) {
  const ext = baseName(filePath).toLowerCase().split(".").pop();
  if (ext === "mmd") return "Mermaid";
  if (["svg", "png", "jpg", "jpeg", "webp"].includes(ext)) return "Diagram";
  if (["doc", "docx"].includes(ext)) return "Word Doc";
  if (["md", "pdf"].includes(ext)) return "Report";
  if (ext === "json") return "Data";
  return "Output";
}

function outputFromPath(filePath) {
  return {
    name: baseName(filePath),
    type: inferOutputType(filePath),
    path: filePath,
    relativePath: filePath,
    url: `/api/outputs/file?path=${encodeURIComponent(filePath)}`,
  };
}

function normalizeOutputs(data) {
  const items = Array.isArray(data.outputs) && data.outputs.length
    ? data.outputs
    : [
      data.outputPath,
      data.reportPath,
      ...(Array.isArray(data.files) ? data.files : []),
    ].filter(Boolean);

  const seen = new Set();
  const outputs = [];
  for (const item of items) {
    const output = typeof item === "string" ? outputFromPath(item) : item;
    if (!output) continue;
    const key = String(output.path || output.url || output.name).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    outputs.push({
      name: output.name || baseName(output.path || output.url),
      type: output.type || inferOutputType(output.path || output.name),
      relativePath: output.relativePath || output.path || "",
      url: output.url || (output.path ? `/api/outputs/file?path=${encodeURIComponent(output.path)}` : ""),
      copyable: output.copyable !== false,
    });
  }
  return outputs;
}

async function writeClipboardText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.append(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

async function copyOutput(output, button) {
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Copying";

  try {
    const response = await fetch(output.url);
    if (!response.ok) throw new Error("Output could not be opened.");
    await writeClipboardText(await response.text());
    button.textContent = "Copied";
    setStatus(`Copied ${output.name}.`);
    setTimeout(() => {
      button.textContent = originalText;
      button.disabled = false;
    }, 1400);
  } catch (error) {
    button.textContent = originalText;
    button.disabled = false;
    setStatus(`Could not copy ${output.name}: ${error.message}`);
  }
}

function renderOutputs(data) {
  const outputs = normalizeOutputs(data);
  outputBody.innerHTML = "";
  outputGrid.hidden = !outputs.length;

  for (const output of outputs) {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const typeCell = document.createElement("td");
    const locationCell = document.createElement("td");
    const actionCell = document.createElement("td");
    const link = document.createElement("a");
    const copyButton = document.createElement("button");
    const actions = document.createElement("div");

    nameCell.textContent = output.name;
    typeCell.textContent = output.type;
    locationCell.textContent = output.relativePath;
    locationCell.className = "path-cell";

    link.href = output.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.className = "output-link";
    link.textContent = "Open";
    actions.className = "output-actions";
    actions.append(link);

    if (output.copyable) {
      copyButton.type = "button";
      copyButton.className = "output-link output-copy";
      copyButton.textContent = "Copy";
      copyButton.addEventListener("click", () => copyOutput(output, copyButton));
      actions.append(copyButton);
    }

    actionCell.append(actions);

    row.append(nameCell, typeCell, locationCell, actionCell);
    outputBody.append(row);
  }
}

function renderDocumentationSummary(data) {
  summaryHead.innerHTML = `
    <th>Flow</th>
    <th>State</th>
    <th>Trigger</th>
    <th>Managed</th>
  `;
  summaryBody.innerHTML = "";
  for (const flow of data.flows) {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${flow.name}</td>
      <td>${flow.state}</td>
      <td>${flow.trigger}</td>
      <td>${flow.isManaged ? "Yes" : "No"}</td>
    `;
    summaryBody.append(row);
  }
}

function renderSummary(data) {
  if (data.skillId === "cloud-flow-health") {
    resultTitle.textContent = "Health Summary";
    renderHealthSummary(data);
  } else if (data.skillId === "dataverse-connection-test") {
    resultTitle.textContent = "Connection Test Summary";
    renderConnectionSummary(data);
  } else if (data.skillId === "solution-ootb-columns") {
    resultTitle.textContent = "OOTB Column Review Summary";
    renderOotbColumnsSummary(data);
  } else if (data.skillId === "dynamics-app-customisation-breakdown") {
    resultTitle.textContent = "Customisation Breakdown Summary";
    renderCustomisationSummary(data);
  } else {
    resultTitle.textContent = "Documentation Summary";
    renderDocumentationSummary(data);
  }
  const primaryOutput = data.outputPath || data.reportPath || "";
  reportPath.textContent = primaryOutput ? `Primary output: ${primaryOutput}` : "";
  renderOutputs(data);
  results.hidden = false;
}

async function runSkill() {
  const client = clientSelect.value;
  const skill = selectedSkill();
  const skillId = skill?.id || "";
  const solution = solutionSelect.value;
  const solutionNames = selectedSolutionNames();
  const appId = appSelect.value;
  const localSource = usingLocalSolutionSource();
  if (!client || !skillId || (localSource && !localSolutionPath.value.trim()) || (!localSource && requiresSolution(skill) && !solution) || (!localSource && requiresSolutionMulti(skill) && !solutionNames.length) || (!localSource && requiresApp(skill) && !appId)) {
    setStatus("Choose a client, skill, and required options first.");
    return;
  }
  if (!skill.available) {
    setStatus(skill.availabilityMessage || "Selected skill is unavailable.");
    return;
  }
  if (!localSource && skill.requiresPowerPlatform && selectedClient()?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this client.");
    return;
  }

  isRunning = true;
  updateRunButtonState();
  results.hidden = true;
  outputGrid.hidden = true;
  setStatus(`Running ${skill.displayName}...`);
  try {
    const payload = {
      client,
      skillId,
    };
    if (localSource) {
      payload.solutionSource = "local";
      payload.localSolutionPath = localSolutionPath.value.trim();
    }
    if (!localSource && requiresSolution(skill)) {
      payload.solution = solution;
    }
    if (!localSource && requiresSolutionMulti(skill)) {
      payload.solutionNames = solutionNames;
    }
    if (!localSource && requiresApp(skill)) {
      payload.appId = appId;
    }
    if (supportsReportingWindow(skill)) {
      payload.days = Number(daysInput.value);
    }

    const data = await fetchJson("/api/skills/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    renderSummary(data);
    setStatus(data.message || "Skill completed.");
  } catch (error) {
    setStatus(error.message);
  } finally {
    isRunning = false;
    updateRunButtonState();
  }
}

refreshClients.addEventListener("click", loadClients);
clientSelect.addEventListener("change", async () => {
  solutions = [];
  apps = [];
  renderSolutions();
  renderApps();
  renderClientFacts();
  if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill()))) {
    await loadSolutions().catch(error => setStatus(error.message));
  }
  if (!usingLocalSolutionSource() && requiresApp(selectedSkill())) {
    await loadApps().catch(error => setStatus(error.message));
  }
});
skillSelect.addEventListener("change", async () => {
  renderSkillDetails();
  if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill())) && !solutions.length) {
    await loadSolutions().catch(error => setStatus(error.message));
  }
  if (!usingLocalSolutionSource() && requiresApp(selectedSkill()) && !apps.length) {
    await loadApps().catch(error => setStatus(error.message));
  }
});
solutionSourceSelect.addEventListener("change", async () => {
  renderSkillDetails();
  if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill())) && !solutions.length) {
    await loadSolutions().catch(error => setStatus(error.message));
  }
  if (!usingLocalSolutionSource() && requiresApp(selectedSkill()) && !apps.length) {
    await loadApps().catch(error => setStatus(error.message));
  }
});
localSolutionPath.addEventListener("input", updateRunButtonState);
solutionSelect.addEventListener("change", updateRunButtonState);
solutionMultiSelect.addEventListener("change", updateRunButtonState);
appSelect.addEventListener("change", updateRunButtonState);
runSkillButton.addEventListener("click", runSkill);

loadClients().catch(error => setStatus(error.message));
