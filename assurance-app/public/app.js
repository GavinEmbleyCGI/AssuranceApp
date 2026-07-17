const clientSelect = document.querySelector("#clientSelect");
const environmentSelect = document.querySelector("#environmentSelect");
const authenticationPanel = document.querySelector("#authenticationPanel");
const authenticationMethod = document.querySelector("#authenticationMethod");
const userAuthenticationArea = document.querySelector("#userAuthenticationArea");
const userAuthenticationStatus = document.querySelector("#userAuthenticationStatus");
const signInUser = document.querySelector("#signInUser");
const signOutUser = document.querySelector("#signOutUser");
const deviceCodeArea = document.querySelector("#deviceCodeArea");
const deviceCodeValue = document.querySelector("#deviceCodeValue");
const deviceCodeLink = document.querySelector("#deviceCodeLink");
const copyDeviceCode = document.querySelector("#copyDeviceCode");
const deviceCodeMessage = document.querySelector("#deviceCodeMessage");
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
let userAuthState = { authenticated: false, account: null, pending: null };
let authPollTimer = null;

function setStatus(message) {
  statusLine.textContent = message;
}

function selectedClient() {
  return clients.find(item => item.name === clientSelect.value);
}

function selectedEnvironment() {
  const client = selectedClient();
  return client?.environments?.find(item => item.ref === environmentSelect.value);
}

function selectedSkill() {
  return skills.find(item => item.id === skillSelect.value);
}

function selectedAuthMethod() {
  return authenticationMethod.value === "user" ? "user" : "appreg";
}

function userAuthenticationRequired() {
  return selectedAuthMethod() === "user" && Boolean(selectedSkill()?.requiresPowerPlatform) && !usingLocalSolutionSource();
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

function requiresLocalPath(skill) {
  return Boolean(skill?.parameters?.localPath?.enabled);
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
  const environment = selectedEnvironment();
  const skill = selectedSkill();
  const localSource = usingLocalSolutionSource();
  const localPathRequired = requiresLocalPath(skill);
  const missingLocalPath = (localSource || localPathRequired) && !localSolutionPath.value.trim();
  const missingSolution = !localSource && requiresSolution(skill) && !solutionSelect.value;
  const missingSolutions = !localSource && requiresSolutionMulti(skill) && !selectedSolutionNames().length;
  const missingApp = !localSource && requiresApp(skill) && !appSelect.value;
  const missingPowerPlatform = Boolean(!localSource && skill?.requiresPowerPlatform && environment && !environment.hasPowerPlatform);
  const missingUserAuthentication = userAuthenticationRequired() && !userAuthState.authenticated;

  runSkillButton.textContent = isRunning ? "Running..." : (skill?.runLabel || "Run Skill");
  runSkillButton.disabled = Boolean(
    isRunning ||
    !environment ||
    !skill ||
    !skill.available ||
    missingLocalPath ||
    missingSolution ||
    missingSolutions ||
    missingApp ||
    missingPowerPlatform ||
    missingUserAuthentication
  );
}

function percent(part, total) {
  if (!total) return "n/a";
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function renderClients() {
  const previousClient = clientSelect.value;
  clientSelect.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a client";
  clientSelect.append(placeholder);
  for (const client of clients) {
    const option = document.createElement("option");
    option.value = client.name;
    option.textContent = client.name;
    clientSelect.append(option);
  }
  if ([...clientSelect.options].some(option => option.value === previousClient)) {
    clientSelect.value = previousClient;
  }
  renderEnvironments();
}

function renderEnvironments() {
  const previousEnvironment = environmentSelect.value;
  const client = selectedClient();
  environmentSelect.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = client ? "Select an environment" : "Select a client first";
  environmentSelect.append(placeholder);
  for (const environment of client?.environments || []) {
    const option = document.createElement("option");
    option.value = environment.ref;
    option.textContent = environment.name;
    environmentSelect.append(option);
  }
  if ([...environmentSelect.options].some(option => option.value === previousEnvironment)) {
    environmentSelect.value = previousEnvironment;
  }
  environmentSelect.disabled = !client || !client.environments?.length;
  renderAuthentication();
  renderClientFacts();
}

function stopAuthenticationPolling() {
  if (authPollTimer) clearInterval(authPollTimer);
  authPollTimer = null;
}

function resetUserAuthenticationState() {
  stopAuthenticationPolling();
  userAuthState = { authenticated: false, account: null, pending: null };
}

function renderAuthentication() {
  const environment = selectedEnvironment();
  authenticationPanel.hidden = !environment;
  if (!environment) {
    userAuthenticationArea.hidden = true;
    deviceCodeArea.hidden = true;
    return;
  }

  const appRegOption = [...authenticationMethod.options].find(option => option.value === "appreg");
  const userOption = [...authenticationMethod.options].find(option => option.value === "user");
  if (appRegOption) appRegOption.disabled = environment.supportsAppRegistrationAuth === false;
  if (userOption) userOption.disabled = environment.supportsUserAuth === false;
  if (authenticationMethod.selectedOptions[0]?.disabled) {
    authenticationMethod.value = environment.supportsAppRegistrationAuth === false && environment.supportsUserAuth ? "user" : "appreg";
  }

  const usingUser = selectedAuthMethod() === "user";
  userAuthenticationArea.hidden = !usingUser;
  if (!usingUser) {
    deviceCodeArea.hidden = true;
    userAuthenticationStatus.textContent = "App Registration credentials will be used.";
    updateRunButtonState();
    return;
  }

  const account = userAuthState.account;
  const pending = userAuthState.pending;
  if (userAuthState.authenticated && account) {
    userAuthenticationStatus.textContent = `Signed in as ${account.name || account.username || "Microsoft user"}${account.username && account.name ? ` (${account.username})` : ""}.`;
    signInUser.textContent = "Sign in as another user";
    signOutUser.hidden = false;
    deviceCodeArea.hidden = true;
  } else if (pending?.status === "pending" || pending?.status === "starting") {
    userAuthenticationStatus.textContent = "Waiting for Microsoft sign-in to complete...";
    signInUser.textContent = "Restart sign-in";
    signOutUser.hidden = true;
    deviceCodeArea.hidden = !pending.userCode;
    deviceCodeValue.textContent = pending.userCode || "";
    deviceCodeLink.href = pending.verificationUri || "https://microsoft.com/devicelogin";
    deviceCodeMessage.textContent = pending.message || "Enter this code on Microsoft's sign-in page.";
  } else {
    userAuthenticationStatus.textContent = pending?.error || "Not signed in.";
    signInUser.textContent = "Sign in with Microsoft";
    signOutUser.hidden = true;
    deviceCodeArea.hidden = true;
  }
  updateRunButtonState();
}

async function refreshUserAuthenticationStatus(loadDependencies = false) {
  const environment = selectedEnvironment();
  if (!environment || selectedAuthMethod() !== "user") return;
  const data = await fetchJson(`/api/powerplatform/auth/status?client=${encodeURIComponent(environment.ref)}`);
  const becameAuthenticated = !userAuthState.authenticated && data.authenticated;
  userAuthState = data;
  renderAuthentication();
  renderClientFacts();
  if (data.authenticated) stopAuthenticationPolling();
  if (becameAuthenticated || (loadDependencies && data.authenticated)) {
    setStatus("Microsoft user sign-in completed.");
    if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill()))) await loadSolutions();
    if (!usingLocalSolutionSource() && requiresApp(selectedSkill())) await loadApps();
  }
}

function startAuthenticationPolling() {
  stopAuthenticationPolling();
  authPollTimer = setInterval(() => {
    refreshUserAuthenticationStatus(true).catch(error => {
      stopAuthenticationPolling();
      setStatus(error.message);
    });
  }, 2000);
}

async function startUserSignIn() {
  const environment = selectedEnvironment();
  if (!environment) return;
  signInUser.disabled = true;
  setStatus("Starting Microsoft user sign-in...");
  try {
    const pending = await fetchJson("/api/powerplatform/auth/sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client: environment.ref }),
    });
    userAuthState = { authenticated: false, account: null, pending };
    renderAuthentication();
    startAuthenticationPolling();
    setStatus("Open Microsoft sign-in and enter the displayed code.");
  } catch (error) {
    setStatus(error.message);
  } finally {
    signInUser.disabled = false;
  }
}

async function signOutMicrosoftUser() {
  const environment = selectedEnvironment();
  if (!environment) return;
  signOutUser.disabled = true;
  try {
    await fetchJson("/api/powerplatform/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client: environment.ref }),
    });
    resetUserAuthenticationState();
    solutions = [];
    apps = [];
    renderSolutions();
    renderApps();
    renderAuthentication();
    setStatus("Microsoft user signed out.");
  } catch (error) {
    setStatus(error.message);
  } finally {
    signOutUser.disabled = false;
  }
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
  const localPathConfig = skill.parameters?.localPath || {};
  const localPathRequired = requiresLocalPath(skill);
  const showLocalPath = (localSourceSupported && localSource) || localPathRequired;
  solutionSourceField.hidden = !localSourceSupported;
  solutionSourceSelect.disabled = !localSourceSupported;
  localSolutionField.hidden = !showLocalPath;
  localSolutionPath.disabled = !showLocalPath;
  const localPathLabel = localSolutionField.querySelector("span");
  if (localPathLabel) {
    localPathLabel.textContent = localPathRequired
      ? (localPathConfig.label || "Local folder path")
      : "Local solution path";
  }
  localSolutionPath.placeholder = localPathRequired
    ? (localPathConfig.placeholder || "C:\\path\\to\\deployed-code-folder")
    : "C:\\path\\solution.zip or extracted folder";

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

  solutionField.hidden = localSource || localPathRequired || !requiresSolution(skill);
  solutionSelect.disabled = localSource || localPathRequired || !requiresSolution(skill) || !solutions.length;
  solutionMultiField.hidden = localSource || localPathRequired || !requiresSolutionMulti(skill);
  solutionMultiSelect.disabled = localSource || localPathRequired || !requiresSolutionMulti(skill) || !solutions.length;
  appField.hidden = localSource || localPathRequired || !requiresApp(skill);
  appSelect.disabled = localSource || localPathRequired || !requiresApp(skill) || !apps.length;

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
  const environment = selectedEnvironment();
  if (!client || !environment) {
    clientFacts.innerHTML = "";
    updateRunButtonState();
    return;
  }
  clientFacts.innerHTML = `
    <div><dt>Power Platform</dt><dd>${environment.hasPowerPlatform ? "Configured" : "Missing config"}</dd></div>
    <div><dt>Authentication</dt><dd>${selectedAuthMethod() === "user" ? (userAuthState.authenticated ? "Microsoft user signed in" : "Microsoft user sign-in required") : "App Registration"}</dd></div>
    <div><dt>GitHub</dt><dd>${environment.hasGitHub ? "Configured" : "Optional"}</dd></div>
    <div><dt>Environment URL</dt><dd>${environment.environmentUrl || "Not set"}</dd></div>
    <div><dt>Tenant ID</dt><dd>${environment.tenantId || "Not set"}</dd></div>
    <div><dt>GitHub repo</dt><dd>${[environment.githubOwner, environment.githubRepo].filter(Boolean).join("/") || "Not set"}</dd></div>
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
  setStatus(clients.length ? "Choose a client." : "No configured clients found.");
}

async function loadSolutions() {
  const environment = selectedEnvironment();
  const client = environment?.ref || "";
  solutions = [];
  renderSolutions();
  if (!client) return;
  if (usingLocalSolutionSource()) return;
  if (!requiresSolution(selectedSkill()) && !requiresSolutionMulti(selectedSkill())) return;
  if (selectedAuthMethod() === "user" && !userAuthState.authenticated) {
    setStatus("Sign in with your Microsoft user account to load solutions.");
    return;
  }
  if (environment?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this environment.");
    return;
  }
  setStatus("Loading solutions...");
  const data = await fetchJson(`/api/powerplatform/solutions?client=${encodeURIComponent(client)}&authMethod=${encodeURIComponent(selectedAuthMethod())}`);
  solutions = data.solutions || [];
  renderSolutions();
  setStatus("Ready.");
}

async function loadApps() {
  const environment = selectedEnvironment();
  const client = environment?.ref || "";
  apps = [];
  renderApps();
  if (!client) return;
  if (usingLocalSolutionSource()) return;
  if (!requiresApp(selectedSkill())) return;
  if (selectedAuthMethod() === "user" && !userAuthState.authenticated) {
    setStatus("Sign in with your Microsoft user account to load Dynamics apps.");
    return;
  }
  if (environment?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this environment.");
    return;
  }
  setStatus("Loading Dynamics apps...");
  const data = await fetchJson(`/api/powerplatform/apps?client=${encodeURIComponent(client)}&authMethod=${encodeURIComponent(selectedAuthMethod())}`);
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

function renderFormCustomisationSummary(data) {
  summaryHead.innerHTML = `
    <th>Table</th>
    <th>Table Status</th>
    <th>Forms</th>
    <th>Custom Forms</th>
    <th>OOTB Forms</th>
    <th>Reviewed Forms</th>
  `;
  summaryBody.innerHTML = "";
  for (const table of data.tables || []) {
    const row = document.createElement("tr");
    const forms = (table.forms || [])
      .map(form => `${form.status} ${form.name} (${form.type})`)
      .join("; ");
    appendTextCell(row, `${table.displayName} (${table.logicalName})`);
    appendTextCell(row, table.tableStatus);
    appendTextCell(row, table.formCount);
    appendTextCell(row, table.customFormCount);
    appendTextCell(row, table.ootbFormCount);
    appendTextCell(row, forms || "No form components found");
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No OOTB Dataverse table forms found in the selected solution");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    summaryBody.append(row);
  }
}

function renderJavaScriptDocumentationSummary(data) {
  summaryHead.innerHTML = `
    <th>Web Resource</th>
    <th>Function</th>
    <th>Applied Where</th>
    <th>Explanation</th>
    <th>Fields</th>
  `;
  summaryBody.innerHTML = "";
  for (const item of data.resourceFunctions || []) {
    const row = document.createElement("tr");
    appendTextCell(row, item.webResourceName || "");
    appendTextCell(row, item.functionName || "");
    appendTextCell(row, (item.appliedWhere || []).join("; ") || "Not applied by form handler registration");
    appendTextCell(row, item.explanation || "");
    appendTextCell(row, (item.fields || []).join(", ") || "None");
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No custom JavaScript functions found in the selected solution");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    summaryBody.append(row);
  }
}

function renderPluginAssemblyStepSummary(data) {
  summaryHead.innerHTML = `
    <th>Assembly</th>
    <th>Plug-in Type</th>
    <th>Step</th>
    <th>Message</th>
    <th>Table</th>
    <th>Filtering Fields</th>
    <th>Image Fields</th>
  `;
  summaryBody.innerHTML = "";
  for (const item of data.stepRows || []) {
    const row = document.createElement("tr");
    appendTextCell(row, item.assemblyName || "");
    appendTextCell(row, item.pluginTypeName || "");
    appendTextCell(row, item.stepName || "");
    appendTextCell(row, item.messageName || "");
    appendTextCell(row, item.tableName || "");
    appendTextCell(row, item.filteringFieldsLabel || "");
    appendTextCell(row, item.imageFieldsLabel || "");
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No plug-in assembly steps found in the selected solution");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "");
    summaryBody.append(row);
  }
}

function renderCodeReviewSummary(data) {
  summaryHead.innerHTML = `
    <th>Severity</th>
    <th>Category</th>
    <th>File</th>
    <th>Finding</th>
    <th>Recommendation</th>
  `;
  summaryBody.innerHTML = "";
  for (const finding of data.findings || []) {
    const row = document.createElement("tr");
    appendTextCell(row, finding.severity || "");
    appendTextCell(row, finding.category || "");
    appendTextCell(row, finding.file || "");
    appendTextCell(row, finding.title || "");
    appendTextCell(row, finding.recommendation || "");
    summaryBody.append(row);
  }
  if (!summaryBody.children.length) {
    const row = document.createElement("tr");
    appendTextCell(row, "No findings");
    appendTextCell(row, "");
    appendTextCell(row, "");
    appendTextCell(row, "No review findings were generated for the selected folder");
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
  } else if (data.skillId === "solution-form-customisation-review") {
    resultTitle.textContent = "OOTB Table Form Review Summary";
    renderFormCustomisationSummary(data);
  } else if (data.skillId === "solution-javascript-documentation") {
    resultTitle.textContent = "Custom JavaScript Documentation Summary";
    renderJavaScriptDocumentationSummary(data);
  } else if (data.skillId === "solution-plugin-assembly-step-review") {
    resultTitle.textContent = "Plug-in Assembly Step Review Summary";
    renderPluginAssemblyStepSummary(data);
  } else if (data.skillId === "deployed-code-review") {
    resultTitle.textContent = "Deployed Code Review Summary";
    renderCodeReviewSummary(data);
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
  const environment = selectedEnvironment();
  const client = environment?.ref || "";
  const skill = selectedSkill();
  const skillId = skill?.id || "";
  const solution = solutionSelect.value;
  const solutionNames = selectedSolutionNames();
  const appId = appSelect.value;
  const localSource = usingLocalSolutionSource();
  const localPathRequired = requiresLocalPath(skill);
  if (!client || !skillId || ((localSource || localPathRequired) && !localSolutionPath.value.trim()) || (!localSource && !localPathRequired && requiresSolution(skill) && !solution) || (!localSource && !localPathRequired && requiresSolutionMulti(skill) && !solutionNames.length) || (!localSource && !localPathRequired && requiresApp(skill) && !appId)) {
    setStatus("Choose a client, environment, skill, and required options first.");
    return;
  }
  if (!skill.available) {
    setStatus(skill.availabilityMessage || "Selected skill is unavailable.");
    return;
  }
  if (!localSource && skill.requiresPowerPlatform && environment?.hasPowerPlatform === false) {
    setStatus("Power Platform config is missing for this environment.");
    return;
  }
  if (!localSource && skill.requiresPowerPlatform && selectedAuthMethod() === "user" && !userAuthState.authenticated) {
    setStatus("Sign in with your Microsoft user account before running this skill.");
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
      authMethod: selectedAuthMethod(),
    };
    if (localSource) {
      payload.solutionSource = "local";
      payload.localSolutionPath = localSolutionPath.value.trim();
    }
    if (localPathRequired) {
      payload.localPath = localSolutionPath.value.trim();
    }
    if (!localSource && !localPathRequired && requiresSolution(skill)) {
      payload.solution = solution;
    }
    if (!localSource && !localPathRequired && requiresSolutionMulti(skill)) {
      payload.solutionNames = solutionNames;
    }
    if (!localSource && !localPathRequired && requiresApp(skill)) {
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
signInUser.addEventListener("click", startUserSignIn);
signOutUser.addEventListener("click", signOutMicrosoftUser);
copyDeviceCode.addEventListener("click", async () => {
  if (!deviceCodeValue.textContent) return;
  await navigator.clipboard.writeText(deviceCodeValue.textContent);
  setStatus("Microsoft sign-in code copied.");
});
authenticationMethod.addEventListener("change", async () => {
  resetUserAuthenticationState();
  solutions = [];
  apps = [];
  renderSolutions();
  renderApps();
  renderAuthentication();
  renderClientFacts();
  if (selectedAuthMethod() === "user") {
    await refreshUserAuthenticationStatus(true).catch(error => setStatus(error.message));
  } else {
    if (!usingLocalSolutionSource() && (requiresSolution(selectedSkill()) || requiresSolutionMulti(selectedSkill()))) await loadSolutions().catch(error => setStatus(error.message));
    if (!usingLocalSolutionSource() && requiresApp(selectedSkill())) await loadApps().catch(error => setStatus(error.message));
    setStatus("Using App Registration authentication.");
  }
});
clientSelect.addEventListener("change", async () => {
  resetUserAuthenticationState();
  solutions = [];
  apps = [];
  renderSolutions();
  renderApps();
  renderEnvironments();
  setStatus(clientSelect.value ? "Choose an environment." : "Choose a client.");
});
environmentSelect.addEventListener("change", async () => {
  resetUserAuthenticationState();
  solutions = [];
  apps = [];
  renderSolutions();
  renderApps();
  renderAuthentication();
  renderClientFacts();
  if (selectedAuthMethod() === "user") {
    await refreshUserAuthenticationStatus(false).catch(error => setStatus(error.message));
  }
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
