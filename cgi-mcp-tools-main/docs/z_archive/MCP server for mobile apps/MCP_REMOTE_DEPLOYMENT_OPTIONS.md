# MCP Remote Deployment: Options & Architecture Guide

**Purpose:** Comprehensive guide for deploying MCP servers remotely for mobile/remote access
**Audience:** CTO, Sales Leadership, Solution Architects, Developers
**Last Updated:** 2025-12-26
**POC Status:** Validated with Cloudflare Tunnel

---

## Executive Summary (For CTO & Sales)

### What This Enables

Remote MCP deployment allows clients to access their PowerPlatform/Dynamics 365 data through AI assistants (Claude, etc.) from **anywhere**—mobile devices, remote offices, or partner systems—without requiring local software installation.

### Client Value Proposition

| Benefit               | Description                                              |
|-----------------------|----------------------------------------------------------|
| **Mobile Access**     | Query CRM data from Claude Mobile while traveling        |
| **No Local Install**  | Access via URL, no desktop software required             |
| **Secure by Default** | HTTPS, API key auth, service principal isolation         |
| **Multi-Tenant Ready**| Each client gets isolated endpoint with their credentials|
| **Pay-Per-Use**       | Scale-to-zero options minimize costs during idle periods |

### Deployment Options at a Glance

| Option                     | Monthly Cost          | Uptime            | Complexity | Best For                      |
|----------------------------|-----------------------|-------------------|------------|-------------------------------|
| **A. Client-Hosted VM**    | $0 (existing infra)   | 24/7              | Low        | Clients with Azure VMs        |
| **B. Container Apps**      | ~$1-5                 | On-demand         | Medium     | Cost-sensitive, light usage   |
| **C. Alternative Clouds**  | $3.50-10              | 24/7              | Low        | Clients without Azure         |
| **D. On-Premise Gateway**  | $0 + hardware         | 24/7              | Medium     | Security-sensitive clients    |

### Recommended Client Conversations

**For Enterprise Clients (High Usage):**
> "We deploy a dedicated container in your Azure subscription. It runs 24/7, you control the credentials, and we can add monitoring through your existing Application Insights."

**For SMB Clients (Light Usage):**
> "We can deploy with scale-to-zero capability—the service starts when you use it and shuts down when idle. Typical monthly cost is under $5 for occasional use."

**For Security-Conscious Clients:**
> "The MCP server can run inside your network perimeter. We use Cloudflare Tunnel for secure ingress—no public IP required, no firewall changes needed."

**For Clients Without Azure:**
> "We can host this on any cloud platform—AWS, GCP, DigitalOcean—or even on-premise hardware. The server is just a Docker container."

---

## Current POC Status

We have validated the HTTP/SSE MCP server with Cloudflare Tunnel for HTTPS access:

| Component                | Status         | Details                                           |
|--------------------------|----------------|---------------------------------------------------|
| HTTP/SSE MCP Server      | ✅ Complete    | `packages/powerplatform/src/http-server.ts`       |
| Docker Image (AMD64)     | ✅ Complete    | Available on Docker Hub                           |
| API Key Authentication   | ✅ Complete    | Via `x-api-key` header or `?api_key=` query param |
| HTTPS via Cloudflare     | ✅ Working     | Quick tunnel tested successfully                  |
| Permanent HTTPS URL      | 🔄 Pending     | Requires named tunnel or custom domain            |
| User OAuth               | ❌ Not Started | Future enhancement                                |
| Container Apps           | ❌ Blocked     | Subscription-level restrictions (see Known Issues)|

---

## Detailed Deployment Options

### Option A: Client-Hosted VM with Cloudflare Tunnel

**Best for:** Clients with existing Azure infrastructure

**Architecture:**
```
┌──────────────┐     ┌─────────────────┐     ┌─────────────┐     ┌─────────┐
│ Claude/Mobile│────▶│ Cloudflare Edge │────▶│ Client VM   │────▶│ CRM     │
│              │     │ (HTTPS + Zero   │     │ (cloudflared│     │         │
│              │     │  Trust optional)│     │  + MCP)     │     │         │
└──────────────┘     └─────────────────┘     └─────────────┘     └─────────┘
```

**Cost:** $0 additional (uses existing VM)
**Setup Time:** 30-60 minutes
**Uptime:** Same as existing VM

**Pros:**
- No additional Azure resources needed
- Client controls all credentials
- No public IP exposure
- Can add Cloudflare Access for SSO

**Cons:**
- Requires existing VM
- Client manages updates

---

### Option B: Azure Container Apps (Scale-to-Zero)

**Best for:** Cost-sensitive clients with intermittent usage

**Architecture:**
```
┌──────────────┐     ┌─────────────────────────────────────────┐     ┌─────────┐
│ Claude/Mobile│────▶│ Azure Container Apps                    │────▶│ CRM     │
│              │     │ - Managed HTTPS (built-in)              │     │         │
│              │     │ - Scale 0→N automatically               │     │         │
│              │     │ - ~3-5s cold start                      │     │         │
└──────────────┘     └─────────────────────────────────────────┘     └─────────┘
```

**Cost:** ~$1-5/month (light usage)
**Setup Time:** 30-60 minutes
**Uptime:** On-demand with automatic scaling

**Pros:**
- Minimal cost when idle (scale-to-zero)
- Built-in HTTPS (no tunnel needed)
- Automatic scaling
- Managed platform (no VM maintenance)

**Cons:**
- ⚠️ **Currently blocked** in some subscriptions (see [Known Issues](#known-issues--blockers))
- 3-5 second cold start delay on first request
- More complex troubleshooting

---

### Option C: Alternative Cloud Platforms

**Best for:** Clients without Azure or preferring other clouds

| Platform          | Free Tier | Monthly Cost | HTTPS     | Notes                         |
|-------------------|-----------|--------------|-----------|-------------------------------|
| **Fly.io**        | Limited   | $5-10        | Built-in  | Simple CLI, good DX           |
| **Railway.app**   | $5 credit | ~$5          | Built-in  | One-click Docker deploy       |
| **Render.com**    | Limited   | $7           | Built-in  | Free tier sleeps after 15min  |
| **DigitalOcean**  | No        | $4           | Via proxy | Droplet + cloudflared         |
| **AWS Lightsail** | No        | $3.50        | Via proxy | Cheapest always-on option     |

**Recommended:** Fly.io or Railway for simplicity (built-in HTTPS, easy deploys)

---

### Option D: On-Premise Gateway

**Best for:** High-security clients, regulated industries

**Architecture:**
```
┌──────────────┐     ┌─────────────────┐     ┌─────────────────────┐     ┌─────────┐
│ Claude/Mobile│────▶│ Cloudflare      │────▶│ On-Premise Server   │────▶│ CRM     │
│              │     │ Tunnel          │     │ (Raspberry Pi, VM,  │     │         │
│              │     │                 │     │  or dedicated box)  │     │         │
└──────────────┘     └─────────────────┘     └─────────────────────┘     └─────────┘
```

**Cost:** Hardware only (~$50 one-time for Raspberry Pi)
**Setup Time:** 1-2 hours
**Uptime:** Depends on hardware reliability

**Pros:**
- Data never leaves client network
- No cloud dependency
- Full client control
- No recurring cloud costs

**Cons:**
- Requires hardware management
- Client responsible for uptime
- Power/network reliability concerns

---

## Security Architecture

### Security Layers

| Layer                   | Implementation                        | Status     |
|-------------------------|---------------------------------------|------------|
| **Transport**           | HTTPS via Cloudflare or cloud platform| ✅ Active  |
| **API Authentication**  | Static API key per deployment         | ✅ Active  |
| **CRM Authentication**  | Service Principal (no user passwords) | ✅ Active  |
| **Network Isolation**   | No public IP on container (tunnel)    | ✅ Active  |

### Available Security Enhancements

| Feature                | Description                     | Effort | Cost             |
|------------------------|---------------------------------|--------|------------------|
| **Cloudflare Access**  | SSO login before MCP access     | Low    | Free             |
| **Per-User API Keys**  | Different keys per user         | Low    | None             |
| **OAuth Integration**  | Azure AD/Google auth            | Medium | None             |
| **IP Allowlisting**    | Restrict source IPs             | Low    | None             |
| **Audit Logging**      | Log all MCP requests            | Medium | App Insights     |
| **Rate Limiting**      | Prevent abuse                   | Low    | None             |

### Recommended Minimum Security

For any client deployment:

1. ✅ HTTPS (via Cloudflare or cloud platform)
2. ✅ API key authentication
3. ✅ Service Principal with minimal CRM permissions
4. 🔄 Cloudflare Access (recommended for production)

---

## Known Issues & Blockers

### Container Apps Image Pull Failure

**Status:** ❌ Blocked in certain Azure subscriptions

**Problem:** Azure Container Apps in some subscriptions cannot pull images from ACR or Docker Hub.

**Errors observed:**
- ACR: `ImagePullUnauthorized`
- Docker Hub: `image not found`
- ACR Tasks: `TasksOperationsNotAllowed`

**What We Tried (All Failed):**
1. Admin credentials (username/password)
2. Managed Identity with AcrPull role
3. Multiple ACRs in same subscription
4. Different regions (UK South, West Europe)
5. Public images from Docker Hub

**What Works:**
- Public Microsoft images work (`mcr.microsoft.com/...`)
- Alternative platforms (Fly.io, Railway) work without issues

**Resolution Options:**
1. **File Azure support ticket** - investigate subscription restrictions
2. **Use different subscription** - may not have same restrictions
3. **Use alternative platform** (Fly.io, Railway, etc.) - recommended workaround

---

## Technical Implementation Guide

### Prerequisites

1. Azure subscription (or alternative cloud account)
2. Docker installed locally (for building images)
3. Cloudflare account (free tier sufficient) - if using tunnel approach
4. PowerPlatform app registration with:
   - Client ID, Client Secret, Tenant ID
   - Dynamics CRM API permission (`user_impersonation`)
   - Application User created in PowerPlatform Admin Center

### Environment Variables

| Variable                       | Required | Description                                      |
|--------------------------------|----------|--------------------------------------------------|
| `POWERPLATFORM_URL`            | Yes      | CRM URL (e.g., `https://org.crm.dynamics.com`)   |
| `POWERPLATFORM_CLIENT_ID`      | Yes      | Azure AD app client ID                           |
| `POWERPLATFORM_CLIENT_SECRET`  | Yes      | Azure AD app client secret                       |
| `POWERPLATFORM_TENANT_ID`      | Yes      | Azure AD tenant ID                               |
| `MCP_API_KEY`                  | Yes      | API key for MCP authentication                   |
| `HTTP_PORT`                    | No       | Port to listen on (default: 3000)                |

### Building the Docker Image

```bash
# From packages/powerplatform directory
cd packages/powerplatform

# Build for AMD64 (required for cloud deployment)
docker build --platform linux/amd64 -f Dockerfile.http -t yourusername/powerplatform-mcp-http:latest .

# Push to Docker Hub (or your preferred registry)
docker push yourusername/powerplatform-mcp-http:latest
```

### Deploy to Fly.io (Recommended Alternative)

```bash
# Install flyctl
brew install flyctl

# Login
fly auth login

# Create app (from packages/powerplatform directory)
fly launch --no-deploy

# Set secrets
fly secrets set \
  POWERPLATFORM_URL="https://your-env.crm.dynamics.com/" \
  POWERPLATFORM_CLIENT_ID="your-client-id" \
  POWERPLATFORM_CLIENT_SECRET="your-secret" \
  POWERPLATFORM_TENANT_ID="your-tenant-id" \
  MCP_API_KEY="$(openssl rand -hex 32)"

# Deploy
fly deploy

# Get URL
fly status
# Your app is available at: https://your-app-name.fly.dev
```

### Deploy to Railway

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and create project
railway login
railway init

# Link to existing project or create new
railway link

# Set environment variables via dashboard or CLI
railway variables set POWERPLATFORM_URL="https://your-env.crm.dynamics.com/"
# ... set other variables

# Deploy
railway up
```

### Cloudflare Tunnel Setup (For VM/On-Premise)

```bash
# 1. Install cloudflared
brew install cloudflared  # macOS
# or: curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o cloudflared

# 2. Quick test (temporary URL - for POC only)
cloudflared tunnel --url http://localhost:3000
# Use the printed https://random-words.trycloudflare.com URL

# 3. For permanent URL, login and create named tunnel
cloudflared tunnel login
cloudflared tunnel create powerplatform-mcp
cloudflared tunnel route dns powerplatform-mcp mcp.yourdomain.com

# 4. Create config file
cat > ~/.cloudflared/config.yml << 'EOF'
tunnel: powerplatform-mcp
credentials-file: /path/to/.cloudflared/TUNNEL_ID.json

ingress:
  - hostname: mcp.yourdomain.com
    service: http://localhost:3000
  - service: http_status:404
EOF

# 5. Run tunnel (or install as service)
cloudflared tunnel run powerplatform-mcp

# 6. (Optional) Install as system service
sudo cloudflared service install
sudo systemctl enable cloudflared
```

### Testing the Deployment

```bash
# Health check (no auth required)
curl https://your-deployment-url/health

# List tools (requires API key)
curl -X POST https://your-deployment-url/mcp \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# Test a tool
curl -X POST https://your-deployment-url/mcp \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get-entity-metadata","arguments":{"entityName":"account"}}}'
```

---

## Future Enhancements

| Feature              | Priority | Effort | Description                                    |
|----------------------|----------|--------|------------------------------------------------|
| User OAuth           | High     | Medium | Azure AD/Google authentication for end users   |
| Audit Logging        | High     | Medium | Log all requests to Application Insights       |
| Multi-Tenant         | Medium   | High   | Single deployment serving multiple CRMs        |
| Custom Domains       | Medium   | Low    | Client-branded URLs                            |
| Rate Limiting        | Medium   | Low    | Prevent API abuse                              |
| WebSocket Support    | Low      | Medium | Real-time updates instead of SSE               |

---

## Related Files

| File                                           | Purpose                              |
|------------------------------------------------|--------------------------------------|
| `packages/powerplatform/Dockerfile.http`       | Docker build file for HTTP server    |
| `packages/powerplatform/src/http-server.ts`    | HTTP/SSE MCP server implementation   |
| `packages/powerplatform/.dockerignore`         | Docker build exclusions              |
| `packages/powerplatform/tsconfig.docker.json`  | TypeScript config for Docker builds  |

---

## Decision Matrix for Solution Architects

| Client Requirement     | Recommended Option               | Rationale                         |
|------------------------|----------------------------------|-----------------------------------|
| "Minimize cost"        | Container Apps or Fly.io         | Scale-to-zero capability          |
| "Maximum uptime"       | Fly.io or Railway (always-on)    | Managed platform, auto-recovery   |
| "Highest security"     | On-premise + Cloudflare Access   | Data in client network, SSO       |
| "Simplest setup"       | Railway or Fly.io                | One-click deploys, built-in HTTPS |
| "Use existing Azure"   | Client VM + cloudflared          | Zero additional cost              |
| "No Azure"             | Fly.io or Railway                | Simple, managed platforms         |
| "Regulated industry"   | On-premise + audit logging       | Full compliance control           |
