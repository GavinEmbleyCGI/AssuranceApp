# Remote MCP Deployment Guide

**Purpose:** Deploy PowerPlatform MCP server for remote access (e.g., Claude Mobile)
**Last Updated:** 2025-12-26
**Status:** Working (ACI + Cloudflare Tunnel)

## What We've Built

| Component | Status | Notes |
|-----------|--------|-------|
| HTTP/SSE MCP Server | ✅ Complete | `packages/powerplatform/src/http-server.ts` |
| Docker Image (AMD64) | ✅ Complete | `klemensms/powerplatform-mcp-http:latest` on Docker Hub |
| Azure Container Instance | ✅ Running | `powerplatform-mcp-aci.uksouth.azurecontainer.io:3000` |
| API Key Authentication | ✅ Complete | Via `x-api-key` header or `?api_key=` query param |
| HTTPS via Cloudflare Tunnel | ✅ Working | Temporary quick tunnel tested successfully |
| Permanent HTTPS URL | 🔄 Pending | Requires named tunnel setup |
| User Authentication (OAuth) | ❌ Not Implemented | See [Future Enhancements](#future-enhancements) |
| Scale-to-Zero | ❌ Blocked | Container Apps subscription issue |
| Cloudflared Sidecar in ACI | 🔄 On Hold | ROI concern for personal use |

## Current Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐     ┌──────────────┐
│  Claude Mobile  │────▶│  Cloudflare      │────▶│  Azure ACI      │────▶│  Dynamics    │
│  (HTTPS)        │     │  Tunnel          │     │  (HTTP:3000)    │     │  365 CRM     │
└─────────────────┘     │  (your laptop)   │     │                 │     └──────────────┘
                        └──────────────────┘     │  - MCP Server   │
                                                 │  - API Key Auth │
                                                 └─────────────────┘
```

## Quick Start (Temporary URL)

This approach gives you a random `*.trycloudflare.com` URL that changes on restart.

```bash
# Install cloudflared
brew install cloudflared

# Start tunnel (URL printed in output)
cloudflared tunnel --url http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000

# Use the printed URL in Claude Mobile:
# https://random-words.trycloudflare.com/mcp?api_key=YOUR_API_KEY
```

**Limitations:**
- URL changes every restart
- Stops when terminal closes or laptop sleeps
- No uptime guarantee

---

## Permanent URL Options

### Option A: Named Tunnel on Local Machine (Recommended for Personal Use)

**Requirements:** Cloudflare account, domain on Cloudflare
**Cost:** Free
**Uptime:** When your machine is running

```bash
# 1. Login to Cloudflare
cloudflared tunnel login

# 2. Create a named tunnel
cloudflared tunnel create powerplatform-mcp

# 3. Route your subdomain to the tunnel
cloudflared tunnel route dns powerplatform-mcp mcp.yourdomain.com

# 4. Create config file ~/.cloudflared/config.yml
cat > ~/.cloudflared/config.yml << 'EOF'
tunnel: powerplatform-mcp
credentials-file: /Users/YOUR_USER/.cloudflared/TUNNEL_ID.json

ingress:
  - hostname: mcp.yourdomain.com
    service: http://powerplatform-mcp-aci.uksouth.azurecontainer.io:3000
  - service: http_status:404
EOF

# 5. Run the tunnel
cloudflared tunnel run powerplatform-mcp

# 6. (Optional) Run as service on boot
brew services start cloudflared
```

**Your permanent URL:** `https://mcp.yourdomain.com/mcp?api_key=YOUR_API_KEY`

### Option B: Dedicated Local Server (Laptop/Raspberry Pi)

**Requirements:** Always-on device, Cloudflare account, domain
**Cost:** Electricity (~$5-10/year)
**Uptime:** 24/7 (if device stays on)

Same setup as Option A, but on dedicated hardware:
- Old laptop
- Raspberry Pi 4 ($35-55)
- Mac Mini
- Intel NUC

**Setup:**
1. Install cloudflared on the device
2. Configure as per Option A
3. Set cloudflared to run on boot:
   ```bash
   # macOS
   brew services start cloudflared

   # Linux
   sudo cloudflared service install
   sudo systemctl enable cloudflared
   ```

### Option C: Cloudflared Sidecar in ACI

**Status:** 🔄 On Hold (ROI concern for personal use)

Run cloudflared alongside MCP server in the same ACI container group.

**Requirements:** Cloudflare account, domain, tunnel token
**Cost:** ~$3/month additional (for cloudflared container)
**Uptime:** 24/7

Would require:
1. Create named tunnel in Cloudflare dashboard
2. Get tunnel token
3. Redeploy ACI with two containers (MCP + cloudflared)

**Pros:** No local machine needed, always on
**Cons:** Extra complexity, monthly cost

### Option D: Azure VM + Cloudflare Tunnel

**Cost:** ~$5-15/month (B1s VM)
**Uptime:** 24/7

```bash
# Create small VM
az vm create \
  --resource-group rg-powerplatform-mcp \
  --name vm-cloudflared \
  --image Ubuntu2204 \
  --size Standard_B1s \
  --admin-username azureuser \
  --generate-ssh-keys

# SSH in and install cloudflared
ssh azureuser@<vm-ip>
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o cloudflared
chmod +x cloudflared
sudo mv cloudflared /usr/local/bin/

# Configure tunnel (same as Option A)
```

### Option E: Alternative Cloud Platforms

| Platform | Free Tier | Notes |
|----------|-----------|-------|
| **Fly.io** | Yes (limited) | Supports containers, has built-in HTTPS |
| **Railway.app** | $5 credit/month | Easy Docker deploy, HTTPS included |
| **Render.com** | Yes (limited) | Free tier sleeps after inactivity |
| **DigitalOcean** | $4/month | Droplet with cloudflared |
| **AWS Lightsail** | $3.50/month | Cheapest always-on option |

---

## Known Issues & Blockers

### Container Apps Blocked

Azure Container Apps in subscription `85a0b452-f8a1-4a9f-bd84-d8e7a871d277` cannot pull images from external registries.

**Errors:**
- ACR: `ImagePullUnauthorized`
- Docker Hub: `image not found`
- ACR Tasks: `TasksOperationsNotAllowed`

**Workaround:** Using ACI instead (works with Docker Hub)
**Resolution:** File Azure support ticket or try different subscription

### No Scale-to-Zero

ACI doesn't support scale-to-zero. Container runs 24/7.

**Cost impact:** ~$25-30/month vs ~$1/month with Container Apps
**Resolution:** Fix Container Apps issue, or accept ACI cost

---

## Security Considerations

### Current Security

| Layer | Implementation | Status |
|-------|---------------|--------|
| Transport | HTTPS via Cloudflare | ✅ |
| API Authentication | Static API key | ✅ |
| CRM Authentication | Service Principal | ✅ |
| Network | ACI has no public IP (via tunnel) | ✅ |

### Not Implemented

| Feature | Description | Effort |
|---------|-------------|--------|
| **User OAuth** | Authenticate users via Azure AD/Google | Medium |
| **Per-user API keys** | Different keys for different users | Low |
| **Rate limiting** | Prevent abuse | Low |
| **Cloudflare Access** | Zero-trust authentication layer | Low |
| **Audit logging** | Log all MCP requests | Medium |

### Adding Cloudflare Access (Recommended)

Cloudflare Access adds a login page before accessing your MCP endpoint:

1. Go to Cloudflare Zero Trust dashboard
2. Create an Access Application for `mcp.yourdomain.com`
3. Set authentication (email OTP, Google, Azure AD, etc.)
4. Users must authenticate before reaching MCP

**Benefit:** Even if API key leaks, attackers can't access without authenticating.

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `POWERPLATFORM_URL` | Yes | CRM environment URL |
| `POWERPLATFORM_CLIENT_ID` | Yes | Azure AD app client ID |
| `POWERPLATFORM_CLIENT_SECRET` | Yes | Azure AD app client secret |
| `POWERPLATFORM_TENANT_ID` | Yes | Azure AD tenant ID |
| `MCP_API_KEY` | Yes | API key for MCP authentication |
| `HTTP_PORT` | No | Port (default: 3000) |

---

## Updating the Deployment

### Update MCP Server Code

```bash
# 1. Build new image (from packages/powerplatform)
docker build --platform linux/amd64 -f Dockerfile.http -t klemensms/powerplatform-mcp-http:latest .

# 2. Push to Docker Hub
docker push klemensms/powerplatform-mcp-http:latest

# 3. Restart ACI to pull new image
az container restart \
  --name powerplatform-mcp-aci \
  --resource-group rg-powerplatform-mcp
```

### Update Environment Variables

```bash
# Delete and recreate ACI with new env vars
az container delete --name powerplatform-mcp-aci --resource-group rg-powerplatform-mcp --yes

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

---

## Cost Summary

| Component | Monthly Cost | Notes |
|-----------|-------------|-------|
| Azure ACI | ~$25-30 | 0.5 vCPU, 1GB, always running |
| Cloudflare Tunnel | Free | With Cloudflare account |
| Docker Hub | Free | Public repository |
| **Total (current)** | **~$25-30** | |
| | | |
| *With Container Apps (if fixed)* | *~$1-5* | *Scale-to-zero* |

---

## Troubleshooting

### Tunnel not connecting

```bash
# Check cloudflared logs
cloudflared tunnel run powerplatform-mcp --loglevel debug
```

### ACI not responding

```bash
# Check container logs
az container logs --name powerplatform-mcp-aci --resource-group rg-powerplatform-mcp

# Check container status
az container show --name powerplatform-mcp-aci --resource-group rg-powerplatform-mcp --query instanceView.state
```

### API key rejected

- Ensure key is passed as `x-api-key` header or `?api_key=` query param
- Check the key matches `MCP_API_KEY` env var in ACI

---

## Related Files

- `packages/powerplatform/Dockerfile.http` - Docker build file
- `packages/powerplatform/src/http-server.ts` - HTTP server implementation
- `docs/current-plans/azure-container-apps-deployment.md` - Detailed deployment history
