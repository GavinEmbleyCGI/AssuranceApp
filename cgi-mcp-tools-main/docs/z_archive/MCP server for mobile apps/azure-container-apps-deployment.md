# Azure Container Deployment Plan

**Status:** ✅ DEPLOYED (using ACI)
**Priority:** High
**Last Updated:** 2025-12-25
**Goal:** Deploy PowerPlatform MCP HTTP server to Azure for Claude Mobile access

## Current Status

✅ **Successfully deployed to Azure Container Instances (ACI)**

- **URL:** `http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000`
- **Health Check:** `http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000/health`
- **MCP Endpoint:** `http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000/mcp`
- **Image:** `klemensms/powerplatform-mcp-http:latest` (Docker Hub, public, AMD64)

⚠️ **Note:** Container Apps was blocked due to subscription restrictions. ACI works but does **not** support scale-to-zero. See [Known Issue](#known-issue-container-apps-blocked) for details.

## Quick Start

### Test the Deployed Endpoint

```bash
# Health check
curl http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000/health

# List available tools (requires API key)
curl -X POST http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000/mcp \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

### Configure Claude Mobile

Add to your Claude Mobile MCP configuration:
```
URL: http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000/mcp?api_key=YOUR_API_KEY
```

## Overview

Deploy the PowerPlatform MCP server as an HTTP/SSE endpoint on Azure Container Apps, enabling:
- Access from Claude Mobile (and other remote MCP clients)
- Scale-to-zero for minimal costs when idle
- API key authentication for security
- Service Principal auth for CRM access (no browser popup needed)

## Architecture

```
┌─────────────────┐     ┌────────────────────────────────────┐     ┌──────────────┐
│  Claude Mobile  │────▶│  Azure Container Apps              │────▶│  Dynamics    │
│  (+ API Key)    │     │  (scale to zero)                   │     │  365 CRM     │
└─────────────────┘     │                                    │     └──────────────┘
                        │  - HTTPS (managed cert)            │
                        │  - API Key validation              │
                        │  - Service Principal auth          │
                        └────────────────────────────────────┘
```

## Cost Analysis

### Current Deployment (ACI - No Scale-to-Zero)

| Resource | Cost |
|----------|------|
| ACI (0.5 vCPU, 1GB) | ~$25-30/month (always running) |

### Future (Container Apps - When Fixed)

| State | Cost |
|-------|------|
| Idle (scaled to 0) | £0 |
| Cold start | ~3-5 seconds |
| Active (per vCPU-second) | ~£0.000012 |
| **Estimated monthly (light use)** | **< £1** |

## Prerequisites

1. Azure subscription
2. Azure CLI installed (`az`)
3. Docker installed (for local testing)
4. PowerPlatform app registration with:
   - Client ID
   - Client Secret
   - Tenant ID
   - Dynamics CRM API permission (user_impersonation)
   - Application User created in PowerPlatform Admin Center

## Implementation Steps

### Phase 1: Prepare Docker Image

**Files created:**
- `packages/powerplatform/Dockerfile.http` - Multi-stage build (builds TypeScript in container)
- `packages/powerplatform/.dockerignore` - Excludes unnecessary files
- `packages/powerplatform/deploy-container-apps.sh` - Automated deployment script

**Tasks:**
1. [x] Create multi-stage Dockerfile for HTTP server
2. [x] Create .dockerignore for faster builds
3. [x] Create automated deployment script
4. [x] Create standalone tsconfig for Docker builds
5. [x] Test Docker build locally
6. [x] Test container runs correctly with health check
7. [x] Verify API key protection (401 on missing/wrong key)
8. [x] Verify MCP tools endpoint returns tool list

**Local testing commands:**
```bash
cd packages/powerplatform

# Build image
docker build -f Dockerfile.http -t powerplatform-mcp-http .

# Test locally
docker run -p 3000:3000 \
  -e POWERPLATFORM_URL="https://your-env.crm.dynamics.com" \
  -e POWERPLATFORM_CLIENT_ID="your-client-id" \
  -e POWERPLATFORM_CLIENT_SECRET="your-secret" \
  -e POWERPLATFORM_TENANT_ID="your-tenant-id" \
  -e MCP_API_KEY="test-key" \
  powerplatform-mcp-http

# Test endpoint
curl http://localhost:3000/health
curl -H "x-api-key: test-key" http://localhost:3000/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

### Phase 2: Azure Infrastructure Setup

**Status:** ✅ COMPLETED

**Tasks:**
1. [x] Create resource group (`rg-powerplatform-mcp`)
2. [x] Create Container Apps environment (`env-powerplatform-mcp`)
3. [x] Register Microsoft.OperationalInsights provider (required)
4. [x] Generate secure API key
5. [x] Create Azure Container Registry (`ppmcp2353`)
6. [x] Push Docker image to ACR

**Created Resources:**
- Resource Group: `rg-powerplatform-mcp` (UK South)
- Container Apps Environment: `env-powerplatform-mcp`
- Container Registry: `ppmcp2353.azurecr.io`
- Log Analytics Workspace: auto-generated

**Commands used:**
```bash
# Login
az login

# Register required provider
az provider register -n Microsoft.OperationalInsights --wait

# Create resource group
az group create \
  --name rg-powerplatform-mcp \
  --location uksouth

# Create Container Apps environment
az containerapp env create \
  --name env-powerplatform-mcp \
  --resource-group rg-powerplatform-mcp \
  --location uksouth

# Create ACR
az acr create \
  --resource-group rg-powerplatform-mcp \
  --name ppmcp2353 \
  --sku Basic \
  --admin-enabled true

# Push image to ACR
az acr login --name ppmcp2353
docker tag powerplatform-mcp-http:latest ppmcp2353.azurecr.io/powerplatform-mcp-http:latest
docker push ppmcp2353.azurecr.io/powerplatform-mcp-http:latest

# Generate API key
openssl rand -hex 32
```

### Phase 3: Deploy (ACI - Current Solution)

**Status:** ✅ COMPLETED

Azure Container Instances was used as a workaround for Container Apps restrictions.

**Deployment command:**
```bash
az container create \
  --resource-group rg-powerplatform-mcp \
  --name powerplatform-mcp-aci \
  --image klemensms/powerplatform-mcp-http:latest \
  --dns-name-label powerplatform-mcp-aci \
  --ports 3000 \
  --environment-variables \
    POWERPLATFORM_URL="https://your-env.crm.dynamics.com/" \
    POWERPLATFORM_CLIENT_ID="your-client-id" \
    POWERPLATFORM_TENANT_ID="your-tenant-id" \
  --secure-environment-variables \
    POWERPLATFORM_CLIENT_SECRET="your-secret" \
    MCP_API_KEY="your-api-key" \
  --location uksouth \
  --os-type Linux \
  --cpu 0.5 \
  --memory 1
```

**Important:** The Docker image must be built for `linux/amd64` (not ARM64):
```bash
docker build --platform linux/amd64 -f Dockerfile.http -t klemensms/powerplatform-mcp-http:latest .
docker push klemensms/powerplatform-mcp-http:latest
```

### Phase 3b: Deploy Container App (BLOCKED)

**Status:** ❌ BLOCKED - See [Known Issue](#known-issue-container-apps-blocked)

**Tasks:**
1. [x] Create Container App with environment variables
2. [x] Configure scale-to-zero
3. [x] Verify public images work (quickstart image succeeded)
4. [ ] ❌ Custom image from ACR fails with `ImagePullUnauthorized`

**What was attempted:**
- Container App created at: `powerplatform-mcp.jollymoss-8a8be6fb.uksouth.azurecontainerapps.io`
- Public quickstart image (`mcr.microsoft.com/k8se/quickstart:latest`) works correctly
- Custom image from ACR fails despite correct credentials

**Commands:**
```bash
cd packages/powerplatform

# Deploy (builds and deploys in one step)
az containerapp up \
  --name powerplatform-mcp \
  --resource-group rg-powerplatform-mcp \
  --environment env-powerplatform-mcp \
  --dockerfile Dockerfile.http \
  --ingress external \
  --target-port 3000 \
  --env-vars \
    POWERPLATFORM_URL="https://your-environment.crm.dynamics.com" \
    POWERPLATFORM_CLIENT_ID="your-client-id" \
    POWERPLATFORM_CLIENT_SECRET="your-client-secret" \
    POWERPLATFORM_TENANT_ID="your-tenant-id" \
    MCP_API_KEY="your-generated-api-key"

# Configure scale to zero
az containerapp update \
  --name powerplatform-mcp \
  --resource-group rg-powerplatform-mcp \
  --min-replicas 0 \
  --max-replicas 1

# Get the URL
az containerapp show \
  --name powerplatform-mcp \
  --resource-group rg-powerplatform-mcp \
  --query properties.configuration.ingress.fqdn \
  --output tsv
```

### Phase 4: Configure Claude Mobile

**Tasks:**
1. [ ] Add custom connector in Claude Mobile
2. [ ] Test connection
3. [ ] Test MCP tools

**Configuration:**
```
URL: https://powerplatform-mcp.<random>.uksouth.azurecontainerapps.io/mcp?api_key=YOUR_API_KEY
```

### Phase 5: Verification

**Tasks:**
1. [ ] Verify cold start time is acceptable (~3-5 seconds)
2. [ ] Verify tools work from Claude Mobile
3. [ ] Verify scale-to-zero works (check Azure portal after 5 min idle)
4. [ ] Test API key rejection (wrong key should get 401)

**Test commands:**
```bash
# Get your URL
URL=$(az containerapp show --name powerplatform-mcp --resource-group rg-powerplatform-mcp --query properties.configuration.ingress.fqdn --output tsv)

# Test health (no API key needed)
curl https://$URL/health

# Test with API key
curl -H "x-api-key: YOUR_API_KEY" https://$URL/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# Test query (replace with your entity)
curl -H "x-api-key: YOUR_API_KEY" https://$URL/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get-entity-metadata","arguments":{"entityName":"account"}}}'
```

## Security Checklist

- [ ] API key is 32+ bytes of random hex
- [ ] API key stored securely (not in source control)
- [ ] HTTPS enforced (Container Apps provides this automatically)
- [ ] Client secret stored as Container App secret (not env var visible in portal)
- [ ] Application User in CRM has minimal required permissions

## Rollback Plan

If issues occur:
```bash
# Delete the container app
az containerapp delete \
  --name powerplatform-mcp \
  --resource-group rg-powerplatform-mcp

# Or delete everything
az group delete --name rg-powerplatform-mcp
```

## Future Enhancements

1. **Custom domain** - Add your own domain instead of Azure-generated URL
2. **Monitoring** - Add Application Insights for logging
3. **CI/CD** - GitHub Actions for automated deployments
4. **Multi-environment** - Separate deployments for dev/prod CRMs

## Environment Variables Reference

| Variable | Required | Description |
|----------|----------|-------------|
| `POWERPLATFORM_URL` | Yes | CRM environment URL |
| `POWERPLATFORM_CLIENT_ID` | Yes | Azure AD app client ID |
| `POWERPLATFORM_CLIENT_SECRET` | Yes | Azure AD app client secret |
| `POWERPLATFORM_TENANT_ID` | Yes | Azure AD tenant ID |
| `MCP_API_KEY` | Yes | API key for authenticating requests |
| `HTTP_PORT` | No | Port to listen on (default: 3000) |

## Estimated Timeline

| Phase | Duration |
|-------|----------|
| Phase 1: Docker prep | 15 min |
| Phase 2: Azure setup | 10 min |
| Phase 3: Deploy | 10 min |
| Phase 4: Claude config | 5 min |
| Phase 5: Verification | 10 min |
| **Total** | **~50 min** |

## Related Files

- `packages/powerplatform/deploy-container-apps.sh` - **Automated deployment script (run this!)**
- `packages/powerplatform/Dockerfile.http` - Multi-stage Docker build file
- `packages/powerplatform/tsconfig.docker.json` - Standalone TypeScript config for Docker builds
- `packages/powerplatform/.dockerignore` - Docker build exclusions
- `packages/powerplatform/src/http-server.ts` - HTTP server implementation
- `docs/documentation/POWERPLATFORM.md` - User documentation

---

## Known Issue: Container Apps Blocked

### Problem Description

Container Apps in subscription `85a0b452-f8a1-4a9f-bd84-d8e7a871d277` cannot pull images from **any** external registry (ACR, Docker Hub, GHCR). This appears to be a subscription-level restriction.

**Errors observed:**
- ACR: `ImagePullUnauthorized`
- Docker Hub: `image not found` (even for public repos)
- ACR Tasks: `TasksOperationsNotAllowed`

**Workaround:** Using Azure Container Instances (ACI) instead, which successfully pulls from Docker Hub.

### What Works

| Component | Status |
|-----------|--------|
| Docker build locally | ✅ Works |
| Container runs locally | ✅ Works (health check passes) |
| Docker Hub push | ✅ Works |
| **ACI → Docker Hub pull** | ✅ Works |
| Container Apps environment | ✅ Created successfully |
| Public images (mcr.microsoft.com) | ✅ Works in Container Apps |
| ACR image push | ✅ Works |
| `docker login` to ACR | ✅ Works with admin credentials |
| ACR Tasks (`az acr build`) | ❌ "TasksOperationsNotAllowed" |
| Container Apps → ACR pull | ❌ ImagePullUnauthorized |
| Container Apps → Docker Hub pull | ❌ "image not found" |

### What Was Tried

1. **Admin credentials (username/password)**
   - Created ACR with `--admin-enabled true`
   - Used `az containerapp registry set` with admin password
   - Result: ImagePullUnauthorized

2. **Managed Identity**
   - Assigned system-assigned identity to Container App
   - Granted `AcrPull` role to the managed identity
   - Configured registry with `--identity system`
   - Result: ImagePullUnauthorized

3. **Multiple ACRs**
   - Tried `ppmpacr2024` and `ppmcp2353`
   - Both have same issue
   - Result: ImagePullUnauthorized

4. **Secret refresh**
   - Regenerated ACR passwords
   - Updated Container App secrets
   - Restarted revisions
   - Result: ImagePullUnauthorized

5. **Network verification**
   - ACR has `publicNetworkAccess: Enabled`
   - No network restrictions
   - Result: Still fails

### Root Cause Hypothesis

The subscription has restrictions on ACR operations:
- `az acr build` fails with "TasksOperationsNotAllowed"
- This suggests subscription-level policies affecting ACR
- Container Apps may use similar mechanisms for image pulls

### Options to Resolve

#### Option 1: Use Docker Hub (Quickest)

Push the image to Docker Hub (public or private) instead of ACR.

```bash
# Tag and push to Docker Hub
docker tag powerplatform-mcp-http:latest yourusername/powerplatform-mcp-http:latest
docker push yourusername/powerplatform-mcp-http:latest

# Update Container App
az containerapp update \
  --name powerplatform-mcp \
  --resource-group rg-powerplatform-mcp \
  --image yourusername/powerplatform-mcp-http:latest
```

**Pros:** Works around ACR issue
**Cons:** Requires Docker Hub account, public or paid private repos

#### Option 2: Use GitHub Container Registry (ghcr.io)

Push to GitHub's container registry.

```bash
# Login to ghcr.io
echo $GITHUB_PAT | docker login ghcr.io -u USERNAME --password-stdin

# Tag and push
docker tag powerplatform-mcp-http:latest ghcr.io/username/powerplatform-mcp-http:latest
docker push ghcr.io/username/powerplatform-mcp-http:latest
```

**Pros:** Free for public repos, integrates with GitHub
**Cons:** Requires GitHub PAT setup

#### Option 3: File Azure Support Ticket

Request investigation of "TasksOperationsNotAllowed" and ACR pull failures.

**Key information for ticket:**
- Subscription ID: `85a0b452-f8a1-4a9f-bd84-d8e7a871d277`
- ACR: `ppmcp2353.azurecr.io`
- Container App: `powerplatform-mcp`
- Error: `ImagePullUnauthorized`
- Related error: `TasksOperationsNotAllowed` on ACR Tasks

**Pros:** May resolve underlying issue
**Cons:** Takes time, no guaranteed resolution

#### Option 4: Try Different Azure Region

Create Container Apps environment in a different region (e.g., West Europe).

```bash
az containerapp env create \
  --name env-powerplatform-mcp-weu \
  --resource-group rg-powerplatform-mcp \
  --location westeurope
```

**Pros:** May avoid regional restrictions
**Cons:** Higher latency to UK CRM

#### Option 5: Use Azure Container Instances (ACI)

Deploy to ACI instead of Container Apps. Simpler service, may not have same ACR issues.

```bash
az container create \
  --resource-group rg-powerplatform-mcp \
  --name powerplatform-mcp \
  --image ppmcp2353.azurecr.io/powerplatform-mcp-http:latest \
  --registry-login-server ppmcp2353.azurecr.io \
  --registry-username ppmcp2353 \
  --registry-password <password> \
  --dns-name-label powerplatform-mcp \
  --ports 3000
```

**Pros:** Different service, may work
**Cons:** No scale-to-zero, always running = more cost

### Recommended Next Step

**Option 1 (Docker Hub)** is the fastest workaround if you have a Docker Hub account.

**Option 3 (Azure Support)** is recommended in parallel to understand why ACR is restricted in this subscription.

### Current Azure Resources

| Resource | Name | Status |
|----------|------|--------|
| Resource Group | rg-powerplatform-mcp | Active |
| **Container Instance** | **powerplatform-mcp-aci** | **✅ Running** |
| Container Apps Env | env-powerplatform-mcp | Active (unused) |
| ACR | ppmcp2353 | Active (unused) |
| ACR | ppmpacr2024 | Active (unused) |
| Log Analytics | auto-generated | Active |

**To clean up unused resources:**
```bash
# Delete unused ACRs (optional - saves cost)
az acr delete --name ppmcp2353 --yes
az acr delete --name ppmpacr2024 --yes

# Delete everything (including working ACI)
az group delete --name rg-powerplatform-mcp --yes
```
