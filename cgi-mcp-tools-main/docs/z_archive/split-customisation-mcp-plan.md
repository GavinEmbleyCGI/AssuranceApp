# Split powerplatform-customization MCP Server

> **DECISION: NOT IMPLEMENTED**
>
> After analysis, decided not to proceed with this split. Reasons:
> - 63 tools is manageable for a single focused package
> - Cross-domain work (schema + flows + plugins) is common, split would require multiple servers
> - Maintenance overhead of 3 packages outweighs marginal LLM performance benefit
> - Solution tools would need duplication across all 3 packages
>
> Revisit if package grows significantly larger (150+ tools) or clear user demand emerges.
>
> — 2026-01-22

**Created:** 2026-01-22
**Status:** Archived - Not Implemented
**Target:** ~~Next release cycle~~

## Executive Summary

Split the existing `@mcp-consultant-tools/powerplatform-customization` package (63 tools) into three focused packages to reduce tool count per server and improve discoverability.

## Decisions

| Decision | Resolution |
|----------|------------|
| **Package naming** | Use `powerplatform-customization-*` prefix to clearly indicate these are customization packages |
| **Original package** | Deprecate with warning, keep available until new packages are fully tested |
| **Meta package** | Include all 3 new packages (meta is "everything included") |
| **Versioning** | Start fresh at v1.0.0 for all new packages |
| **Timeline** | Next release cycle; goal is eventual removal of original package |

---

## Current State

The `powerplatform-customization` package contains 63 tools across multiple domains:

| Domain | Tools | Description |
|--------|-------|-------------|
| Entities | 3 | Create, update, delete tables |
| Attributes | 3 | Create, update, delete columns |
| Relationships | 4 | 1:N and N:N relationship management |
| Option Sets | 6 | Global option set CRUD and ordering |
| Forms | 5 | Form lifecycle and XML management |
| Views | 5 | View CRUD with FetchXML/LayoutXML |
| Entity Icons | 1 | Fluent UI icon assignment |
| Web Resources | 3 | JS/CSS/HTML/Image management |
| Model-Driven Apps | 3 | App entity management and publishing |
| Plugins | 6 | Assembly upload, step/image registration |
| Power Automate Flows | 11 | Flow CRUD, runs, templates |
| Classic Workflows | 5 | Workflow lifecycle and documentation |
| Solutions & Packaging | 8 | Publisher, solution, component management |
| **Total** | **63** | |

---

## Proposed Split

### Package 1: `@mcp-consultant-tools/powerplatform-customization-dataverse`

**Binary:** `mcp-pp-custom-dataverse`

**Purpose:** Schema and metadata customization for Dataverse tables, columns, relationships, and UI components.

| Domain | Tools | Notes |
|--------|-------|-------|
| Entities | 3 | |
| Attributes | 3 | |
| Relationships | 4 | |
| Option Sets | 6 | |
| Forms | 5 | |
| Views | 5 | |
| Entity Icons | 1 | |
| Web Resources | 3 | |
| Model-Driven Apps | 3 | Apps are entity-centric |
| Publishing | 2 | `publish-customizations`, `publish-entity` |
| Solutions | 8 | Duplicated for standalone use |
| **Total** | **~43** | |

**Use Cases:**
- Creating new entities/tables
- Adding columns with proper data types
- Setting up relationships
- Designing forms and views
- App configuration

---

### Package 2: `@mcp-consultant-tools/powerplatform-customization-automate`

**Binary:** `mcp-pp-custom-automate`

**Purpose:** Power Automate flows and classic workflow management.

| Domain | Tools | Notes |
|--------|-------|-------|
| Flow Lifecycle | 5 | create, clone, delete, activate, deactivate |
| Flow Definitions | 3 | templates, create-from-definition, update-definition |
| Flow Operations | 3 | get-runs, cancel-run, resubmit-run |
| Flow Documentation | 1 | update-flow-description |
| Workflow Lifecycle | 2 | activate-workflow, deactivate-workflow |
| Workflow Documentation | 3 | update-workflow-description, document-automation, document-workflow-safe |
| Solutions | 8 | Duplicated for standalone use |
| **Total** | **~25** | |

**Use Cases:**
- Creating flows from templates
- Updating flow definitions
- Monitoring and resubmitting failed runs
- Documenting automation with YAML metadata
- Managing classic workflow state

---

### Package 3: `@mcp-consultant-tools/powerplatform-customization-plugins`

**Binary:** `mcp-pp-custom-plugins`

**Purpose:** Plugin assembly deployment and step registration.

| Domain | Tools | Notes |
|--------|-------|-------|
| Assembly Management | 2 | create-plugin-assembly, update-plugin-assembly |
| Step Registration | 2 | register-plugin-step, register-plugin-image |
| Orchestration | 1 | deploy-plugin-complete |
| Status | 1 | get-plugin-deployment-status |
| Solutions | 8 | Duplicated for standalone use |
| **Total** | **~14** | |

**Use Cases:**
- Uploading compiled plugin DLLs
- Registering plugin steps on messages
- Configuring pre/post images
- End-to-end deployment automation
- Deployment verification

---

## Pros and Cons

### Pros

| Benefit | Description |
|---------|-------------|
| **Reduced tool count** | 63 tools → 14-43 per package. LLMs work better with fewer, focused tools |
| **Clearer purpose** | Each package has a specific domain, easier to understand and document |
| **Selective installation** | Users can install only what they need (e.g., just flows for automation work) |
| **Improved discoverability** | Smaller tool lists are easier to scan and choose from |
| **Security boundaries** | Can grant different access levels (e.g., flows but not schema changes) |
| **Focused documentation** | Each package gets targeted docs for its domain |
| **Independent versioning** | Can release flow fixes without touching plugin code |
| **Clear naming** | `powerplatform-customization-*` makes it obvious these are for customization work |

### Cons

| Drawback | Description |
|----------|-------------|
| **Solution tool duplication** | 8 solution tools duplicated across 3 packages (~16 extra tools total) |
| **Multi-package workflows** | Users who need cross-domain work need multiple servers configured |
| **Maintenance overhead** | 3 packages to maintain instead of 1 (builds, releases, dependencies) |
| **Shared code complexity** | Need to ensure `powerplatform-core` has all shared services |
| **Documentation duplication** | Some concepts (authentication, solutions) documented in multiple places |
| **Migration effort** | Users on current package need to update their configs |

### Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Breaking existing users | Keep `powerplatform-customization` deprecated but functional until new packages proven stable |
| Code duplication | Keep all services in `powerplatform-core`, packages are thin wrappers |
| Documentation drift | Use includes/links to single-source shared concepts |

---

## Implementation Plan

### Phase 1: Preparation

- [ ] **1.1** Audit `powerplatform-core` for all required services
- [ ] **1.2** Identify any code currently in `powerplatform-customization/src` that should move to `powerplatform-core`
- [ ] **1.3** Move shared services to core if needed

### Phase 2: Package Creation

- [ ] **2.1** Create `packages/powerplatform-customization-dataverse/` structure
  - [ ] package.json with binary `mcp-pp-custom-dataverse`
  - [ ] src/index.ts registering dataverse tools
  - [ ] CLAUDE.md with package-specific guidance
  - [ ] tsconfig.json extending base

- [ ] **2.2** Create `packages/powerplatform-customization-automate/` structure
  - [ ] package.json with binary `mcp-pp-custom-automate`
  - [ ] src/index.ts registering flow/workflow tools
  - [ ] CLAUDE.md with package-specific guidance
  - [ ] tsconfig.json extending base

- [ ] **2.3** Create `packages/powerplatform-customization-plugins/` structure
  - [ ] package.json with binary `mcp-pp-custom-plugins`
  - [ ] src/index.ts registering plugin tools
  - [ ] CLAUDE.md with package-specific guidance
  - [ ] tsconfig.json extending base

### Phase 3: Tool Migration

- [ ] **3.1** Extract dataverse tools from `powerplatform-customization/src/index.ts` to new package
- [ ] **3.2** Extract flow/workflow tools to automate package
- [ ] **3.3** Extract plugin tools to plugins package
- [ ] **3.4** Add solution tools to all three packages
- [ ] **3.5** Verify each package builds and runs independently

### Phase 4: Testing

- [ ] **4.1** Test dataverse package: entity create/update, attribute create, relationship create
- [ ] **4.2** Test automate package: flow create, flow runs, workflow documentation
- [ ] **4.3** Test plugins package: assembly upload, step registration, deployment status
- [ ] **4.4** Test solution tools work in each package

### Phase 5: Documentation Updates

#### Root Documentation
- [ ] **5.1** Update `README.md`
  - Add 3 new packages to package list
  - Update tool counts table
  - Add configuration examples for new packages
  - Mark `powerplatform-customization` as deprecated

- [ ] **5.2** Update `CLAUDE.md`
  - Add new packages to monorepo architecture diagram
  - Update "Package to Binary Mapping" table with new binaries:
    - `@mcp-consultant-tools/powerplatform-customization-dataverse` → `mcp-pp-custom-dataverse`
    - `@mcp-consultant-tools/powerplatform-customization-automate` → `mcp-pp-custom-automate`
    - `@mcp-consultant-tools/powerplatform-customization-plugins` → `mcp-pp-custom-plugins`
  - Update tool counts

#### Package Documentation
- [ ] **5.3** Create `packages/powerplatform-customization-dataverse/CLAUDE.md`
  - Environment variables (same as current PP packages)
  - Tool categories and usage guidance
  - Cross-reference to technical docs

- [ ] **5.4** Create `packages/powerplatform-customization-automate/CLAUDE.md`
  - Flow-specific guidance
  - Template usage examples
  - Workflow documentation best practices

- [ ] **5.5** Create `packages/powerplatform-customization-plugins/CLAUDE.md`
  - Plugin deployment workflow
  - Step registration guidance
  - Image configuration patterns

#### User Documentation
- [ ] **5.6** Create `docs/documentation/powerplatform-customization-dataverse/`
  - Getting started guide
  - Tool reference
  - Common workflows (create entity with columns, add lookup, etc.)

- [ ] **5.7** Create `docs/documentation/powerplatform-customization-automate/`
  - Getting started guide
  - Flow templates reference
  - Workflow documentation guide

- [ ] **5.8** Create `docs/documentation/powerplatform-customization-plugins/`
  - Getting started guide
  - Plugin deployment workflow
  - Troubleshooting guide

- [ ] **5.9** Update `docs/documentation/powerplatform-customization/`
  - Add deprecation notice at top
  - Point to new packages as replacements
  - Keep existing content for users still on old package

#### Technical Documentation
- [ ] **5.10** Update `docs/technical/POWERPLATFORM_TECHNICAL.md`
  - Document new package structure
  - Update service layer diagram
  - Add migration guide from old package

### Phase 6: Deprecation of Original Package

- [ ] **6.1** Add deprecation warning to `powerplatform-customization`
  - Console warning on startup: "This package is deprecated. Please migrate to powerplatform-customization-dataverse, powerplatform-customization-automate, or powerplatform-customization-plugins"
  - npm deprecation message

- [ ] **6.2** Update `powerplatform-customization` package.json
  - Add `deprecated` field
  - Update description to mention deprecation

### Phase 7: Release

- [ ] **7.1** Publish beta versions (all starting at v1.0.0-beta.1)
  - `@mcp-consultant-tools/powerplatform-customization-dataverse@1.0.0-beta.1`
  - `@mcp-consultant-tools/powerplatform-customization-automate@1.0.0-beta.1`
  - `@mcp-consultant-tools/powerplatform-customization-plugins@1.0.0-beta.1`

- [ ] **7.2** Test beta versions via npx
- [ ] **7.3** Update `meta` package dependencies to include all 3 new packages
- [ ] **7.4** Create release notes for each package
- [ ] **7.5** Publish production versions (v1.0.0)
- [ ] **7.6** Publish deprecation update to `powerplatform-customization`

### Phase 8: Communication

- [ ] **8.1** Post Teams announcement about new packages
  - Explain the split and reasoning
  - Provide migration guidance
  - Announce deprecation timeline

- [ ] **8.2** Update any skills that reference `powerplatform-customization`
  - Search for skill files referencing the old package
  - Update to reference appropriate new package(s)

### Phase 9: Future - Remove Original (After Validation)

- [ ] **9.1** Monitor for issues with new packages (minimum 2 release cycles)
- [ ] **9.2** Confirm all users migrated
- [ ] **9.3** Remove `powerplatform-customization` from monorepo
- [ ] **9.4** Update all documentation to remove references

---

## Configuration Examples

### Before (Single Package - Deprecated)

```json
{
  "mcpServers": {
    "powerplatform-customization": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization", "mcp-pp-custom"],
      "env": {
        "POWERPLATFORM_URL": "https://org.crm4.dynamics.com",
        "POWERPLATFORM_TENANT_ID": "...",
        "POWERPLATFORM_CLIENT_ID": "...",
        "POWERPLATFORM_CLIENT_SECRET": "..."
      }
    }
  }
}
```

### After (Split Packages - Recommended)

```json
{
  "mcpServers": {
    "powerplatform-customization-dataverse": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization-dataverse", "mcp-pp-custom-dataverse"],
      "env": {
        "POWERPLATFORM_URL": "https://org.crm4.dynamics.com",
        "POWERPLATFORM_TENANT_ID": "...",
        "POWERPLATFORM_CLIENT_ID": "...",
        "POWERPLATFORM_CLIENT_SECRET": "..."
      }
    },
    "powerplatform-customization-automate": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization-automate", "mcp-pp-custom-automate"],
      "env": {
        "POWERPLATFORM_URL": "https://org.crm4.dynamics.com",
        "POWERPLATFORM_TENANT_ID": "...",
        "POWERPLATFORM_CLIENT_ID": "...",
        "POWERPLATFORM_CLIENT_SECRET": "..."
      }
    },
    "powerplatform-customization-plugins": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization-plugins", "mcp-pp-custom-plugins"],
      "env": {
        "POWERPLATFORM_URL": "https://org.crm4.dynamics.com",
        "POWERPLATFORM_TENANT_ID": "...",
        "POWERPLATFORM_CLIENT_ID": "...",
        "POWERPLATFORM_CLIENT_SECRET": "..."
      }
    }
  }
}
```

### Selective Installation (Common Scenarios)

**Schema work only:**
```json
{
  "mcpServers": {
    "powerplatform-customization-dataverse": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization-dataverse", "mcp-pp-custom-dataverse"],
      "env": { "..." }
    }
  }
}
```

**Automation work only:**
```json
{
  "mcpServers": {
    "powerplatform-customization-automate": {
      "command": "npx",
      "args": ["-y", "--package=@mcp-consultant-tools/powerplatform-customization-automate", "mcp-pp-custom-automate"],
      "env": { "..." }
    }
  }
}
```

---

## Appendix: Tool Assignments

### powerplatform-customization-dataverse Tools (~43)

```
# Entities
create-entity
update-entity
delete-entity

# Attributes
create-attribute
update-attribute
delete-attribute

# Relationships
create-one-to-many-relationship
create-many-to-many-relationship
delete-relationship
update-relationship

# Option Sets
create-global-optionset-attribute
update-global-optionset
add-optionset-value
update-optionset-value
delete-optionset-value
reorder-optionset-values

# Forms
create-form
update-form
delete-form
activate-form
deactivate-form

# Views
create-view
update-view
delete-view
set-default-view

# Web Resources
create-web-resource
update-web-resource
delete-web-resource

# Entity Icons
update-entity-icon

# Model-Driven Apps
add-entities-to-app
validate-app
publish-app

# Publishing
publish-customizations
publish-entity

# Solutions (duplicated)
create-publisher
create-solution
add-solution-component
remove-solution-component
export-solution
import-solution
```

### powerplatform-customization-automate Tools (~25)

```
# Flow Lifecycle
create-flow
clone-flow
delete-flow
activate-flow
deactivate-flow

# Flow Definitions
get-flow-definition-template
create-flow-from-definition
update-flow-definition
update-flow-description

# Flow Operations
cancel-flow-run
resubmit-flow-run

# Workflow Lifecycle
activate-workflow
deactivate-workflow

# Workflow Documentation
update-workflow-description
document-automation
document-workflow-safe

# Solutions (duplicated)
create-publisher
create-solution
add-solution-component
remove-solution-component
export-solution
import-solution
```

### powerplatform-customization-plugins Tools (~14)

```
# Assembly Management
create-plugin-assembly
update-plugin-assembly

# Step Registration
register-plugin-step
register-plugin-image

# Orchestration
deploy-plugin-complete

# Status
get-plugin-deployment-status

# Solutions (duplicated)
create-publisher
create-solution
add-solution-component
remove-solution-component
export-solution
import-solution
```

---

## Revision History

| Date | Author | Changes |
|------|--------|---------|
| 2026-01-22 | Claude | Initial draft |
| 2026-01-22 | Claude | Updated with approved decisions: naming convention, deprecation strategy, meta inclusion, versioning, timeline |
