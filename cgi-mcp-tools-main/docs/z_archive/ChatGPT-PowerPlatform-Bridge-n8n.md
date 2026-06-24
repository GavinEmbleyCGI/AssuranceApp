# ChatGPT PowerPlatform Bridge via n8n

**Status:** WORKING ✅
**Created:** 2025-12-28
**Purpose:** Enable ChatGPT to access PowerPlatform/Dataverse via REST API bridge

---

## How It Works

We are running the `powerplatform-data` MCP server locally on an M1 MacBook. The server uses an Azure AD App Registration for authentication, so all CRM interactions happen in the context of that App Registration (not individual user credentials).

A Cloudflare tunnel exposes the local MCP server via HTTPS, which works for Claude Desktop and Claude iOS app (they speak MCP protocol natively).

ChatGPT doesn't support the MCP protocol, so we've created an n8n webhook bridge. Each MCP tool is exposed as a REST endpoint, and a Custom GPT with an OpenAPI Action schema allows ChatGPT to call these endpoints.

**Security Model:**

| Access Level                | Who Controls It                              |
|-----------------------------|----------------------------------------------|
| CRM data access             | App Registration permissions (Azure AD)      |
| Which tools are available   | OpenAPI schema in Custom GPT                 |
| Who can use it              | Custom GPT sharing settings                  |
| API key to MCP              | Embedded in n8n workflow (hidden from users) |

**Key implications:**
- **Shared identity:** All users of the Custom GPT share the same App Registration identity
- **No per-user audit:** CRM operations appear as the App Registration, not individual users
- **Full CRUD access:** Anyone with the GPT can create, update, delete records
- **Public webhooks:** n8n webhooks are currently unauthenticated

---

## Architecture

```
Co-worker's ChatGPT → Custom GPT Action → n8n webhooks → MCP Server → App Registration → Dynamics 365
```

ChatGPT's Custom GPT Actions only support REST APIs with OpenAPI schemas - they don't support the MCP protocol (JSON-RPC over SSE). This bridge uses n8n webhooks to translate REST requests into MCP calls, enabling ChatGPT to use our PowerPlatform MCP server.

---

## Available Endpoints (All 8 Tools)

| Endpoint                                          | Method | Description                           |
|---------------------------------------------------|--------|---------------------------------------|
| `https://n8n.stelk-consulting.uk/webhook/pp/tools`              | GET    | List all available tools              |
| `https://n8n.stelk-consulting.uk/webhook/pp/query`              | POST   | Query Dataverse records               |
| `https://n8n.stelk-consulting.uk/webhook/pp/get-record`         | POST   | Get a specific record by ID           |
| `https://n8n.stelk-consulting.uk/webhook/pp/get-entity-metadata`| POST   | Get entity metadata (plural names)    |
| `https://n8n.stelk-consulting.uk/webhook/pp/get-lookup-target`  | POST   | Get lookup field target info          |
| `https://n8n.stelk-consulting.uk/webhook/pp/create-record`      | POST   | Create a new record                   |
| `https://n8n.stelk-consulting.uk/webhook/pp/update-record`      | POST   | Update an existing record             |
| `https://n8n.stelk-consulting.uk/webhook/pp/delete-record`      | POST   | Delete a record                       |
| `https://n8n.stelk-consulting.uk/webhook/pp/execute-action`     | POST   | Execute Custom API/Action             |

---

## n8n Workflow Details

**Workflow Name:** ChatGPT PowerPlatform Bridge
**Workflow ID:** dVpo8ewUCCCP4xSE
**Status:** Active
**Nodes:** 27 (9 webhook triggers × 3 nodes each)

Each tool follows this pattern:
1. **Webhook** - Receives REST POST request from ChatGPT
2. **HTTP Request** - Translates to MCP JSON-RPC call to `http://host.docker.internal:3001/mcp`
3. **Respond to Webhook** - Returns MCP result as JSON response

---

## OpenAPI Schema for ChatGPT

Use this schema in ChatGPT's Custom GPT → Actions → Create new action:

```yaml
openapi: 3.1.0
info:
  title: PowerPlatform Dataverse API
  description: Query and manage Microsoft Dataverse/Dynamics 365 records
  version: 1.0.0
servers:
  - url: https://n8n.stelk-consulting.uk/webhook
paths:
  /pp/tools:
    get:
      operationId: listTools
      summary: List all available PowerPlatform tools
      responses:
        '200':
          description: List of tools with their schemas

  /pp/get-entity-metadata:
    post:
      operationId: getEntityMetadata
      summary: Get entity metadata including plural name for API
      description: Use this to discover the EntitySetName (plural name) for any entity before querying
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [entityLogicalName]
              properties:
                entityLogicalName:
                  type: string
                  description: "Logical name of entity (e.g., 'account', 'contact', 'opportunity')"
      responses:
        '200':
          description: Entity metadata including EntitySetName

  /pp/get-lookup-target:
    post:
      operationId: getLookupTarget
      summary: Get lookup field target entity information
      description: Returns EntitySetName needed for @odata.bind syntax when setting lookups
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [entityLogicalName, lookupAttributeName]
              properties:
                entityLogicalName:
                  type: string
                  description: "Entity containing the lookup (e.g., 'opportunity')"
                lookupAttributeName:
                  type: string
                  description: "Lookup field name (e.g., 'parentaccountid')"
      responses:
        '200':
          description: Lookup target entity details

  /pp/query:
    post:
      operationId: queryRecords
      summary: Query Dataverse records with OData filter
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [entityNamePlural, filter]
              properties:
                entityNamePlural:
                  type: string
                  description: "Plural entity name (e.g., 'accounts', 'contacts')"
                filter:
                  type: string
                  description: "OData filter (e.g., \"statecode eq 0\", \"name eq 'Acme'\")"
                select:
                  type: array
                  items:
                    type: string
                  description: "Columns to return (e.g., ['name', 'accountid'])"
                maxRecords:
                  type: integer
                  description: "Max records to return (default 50, max 5000)"
      responses:
        '200':
          description: Query results

  /pp/get-record:
    post:
      operationId: getRecord
      summary: Get a specific record by ID
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [entityNamePlural, recordId]
              properties:
                entityNamePlural:
                  type: string
                  description: "Plural entity name (e.g., 'accounts')"
                recordId:
                  type: string
                  description: "GUID of the record"
      responses:
        '200':
          description: Record data

  /pp/create-record:
    post:
      operationId: createRecord
      summary: Create a new record in Dataverse
      description: "Creates a new record. Pass entityNamePlural plus field values directly (name, telephone1, etc)."
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - entityNamePlural
                - name
              properties:
                entityNamePlural:
                  type: string
                  description: "Plural entity name (e.g., 'accounts', 'contacts')"
                name:
                  type: string
                  description: "Record name (required for most entities)"
                description:
                  type: string
                  description: "Record description"
                telephone1:
                  type: string
                  description: "Primary phone number"
                emailaddress1:
                  type: string
                  description: "Primary email address"
                websiteurl:
                  type: string
                  description: "Website URL"
                address1_line1:
                  type: string
                  description: "Street address line 1"
                address1_city:
                  type: string
                  description: "City"
                address1_postalcode:
                  type: string
                  description: "Postal/ZIP code"
                address1_country:
                  type: string
                  description: "Country"
      responses:
        '200':
          description: Created record ID and data

  /pp/update-record:
    post:
      operationId: updateRecord
      summary: Update an existing record
      description: "Updates specific fields on an existing record. Pass entityNamePlural, recordId, plus fields to change."
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - entityNamePlural
                - recordId
              properties:
                entityNamePlural:
                  type: string
                  description: "Plural entity name (e.g., 'accounts')"
                recordId:
                  type: string
                  description: "GUID of record to update"
                name:
                  type: string
                  description: "Record name"
                description:
                  type: string
                  description: "Record description"
                telephone1:
                  type: string
                  description: "Primary phone number"
                emailaddress1:
                  type: string
                  description: "Primary email address"
                websiteurl:
                  type: string
                  description: "Website URL"
                statecode:
                  type: integer
                  description: "State code (0=Active, 1=Inactive)"
      responses:
        '200':
          description: Update confirmation

  /pp/delete-record:
    post:
      operationId: deleteRecord
      summary: Delete a record (permanent)
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [entityNamePlural, recordId]
              properties:
                entityNamePlural:
                  type: string
                recordId:
                  type: string
                confirm:
                  type: boolean
                  description: "Must be true to confirm deletion"
      responses:
        '200':
          description: Deletion confirmation

  /pp/execute-action:
    post:
      operationId: executeAction
      summary: Execute a Custom API or Action
      description: "Execute unbound Dataverse actions like WhoAmI. For bound actions, use boundEntityNamePlural and boundRecordId."
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - actionName
              properties:
                actionName:
                  type: string
                  description: "Action name (e.g., 'WhoAmI', 'new_MyCustomAction')"
                boundEntityNamePlural:
                  type: string
                  description: "For bound actions: plural entity name (e.g., 'opportunities')"
                boundRecordId:
                  type: string
                  description: "For bound actions: GUID of the record"
      responses:
        '200':
          description: Action result
```

---

## ChatGPT Custom GPT Setup

1. Go to **ChatGPT** → **Explore GPTs** → **Create**
2. Click **Configure** tab
3. Add **Instructions** (example):
   ```
   You are a Dynamics 365/Dataverse assistant. You can query and manage records in the user's PowerPlatform environment.

   When the user asks about entities you don't know the plural name for, use getEntityMetadata first to discover the correct EntitySetName.

   When setting lookup fields, use getLookupTarget to find the correct @odata.bind syntax.

   Always confirm before creating, updating, or deleting records.
   ```
4. Scroll to **Actions** → **Create new action**
5. Paste the OpenAPI schema above
6. **Authentication:** None (API key is embedded in n8n workflow)
7. **Save** and test

---

## Testing

```bash
# List tools
curl -s https://n8n.stelk-consulting.uk/webhook/pp/tools | python3 -m json.tool

# Get entity metadata
curl -s -X POST https://n8n.stelk-consulting.uk/webhook/pp/get-entity-metadata \
  -H "Content-Type: application/json" \
  -d '{"entityLogicalName":"account"}'

# Query accounts
curl -s -X POST https://n8n.stelk-consulting.uk/webhook/pp/query \
  -H "Content-Type: application/json" \
  -d '{"entityNamePlural":"accounts","filter":"statecode eq 0","select":["name"],"maxRecords":5}'
```

---

## Security Notes

- **API Key Embedded:** The MCP API key is stored in the n8n workflow, not exposed to ChatGPT
- **No Authentication:** The n8n webhooks are currently public - consider adding Bearer auth for production
- **CRUD Enabled:** Create/Update/Delete are enabled on the MCP server (see powerplatform-data .env)
- **Audit Logging:** All operations are logged by the MCP server

---

## Related Files

- **n8n Workflow:** Accessible via n8n UI at `http://localhost:5678`
- **MCP Server:** `/Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools/packages/powerplatform-data`
- **Cloudflare Config:** `~/.cloudflared/config.yml`
- **Local Server Guide:** `docs/current-plans/local-server-implementation.md`

---

## Troubleshooting

**ChatGPT can't connect:**
- Verify n8n is running: `docker ps | grep n8n`
- Verify Cloudflare tunnel: `cloudflared tunnel info powerplatform-mcp`
- Test endpoint: `curl https://n8n.stelk-consulting.uk/webhook/pp/tools`

**MCP errors in response:**
- Check MCP server is running: `curl http://localhost:3001/health`
- Check n8n can reach MCP: n8n uses `host.docker.internal:3001`

**Empty or wrong results:**
- Verify entity plural name using `get-entity-metadata`
- Check OData filter syntax
- Verify record GUIDs are correct format

**ChatGPT "UnrecognizedKwargsError" on create/update:**
- **FIXED**: The schema now uses flat fields instead of nested `data` object
- ChatGPT's function calling doesn't support dynamic nested objects well
- The n8n workflow now transforms flat fields → nested `data` for MCP
- Re-import the updated schema from this document
- Test with curl:
  ```bash
  curl -X POST https://n8n.stelk-consulting.uk/webhook/pp/create-record \
    -H "Content-Type: application/json" \
    -d '{"entityNamePlural":"accounts","name":"Test Account","telephone1":"555-1234"}'
  ```

**Schema Design Notes:**
- The OpenAPI schema lists common fields (name, description, telephone1, etc.)
- The n8n workflow accepts ANY field, not just those in the schema
- ChatGPT will use the schema fields but can pass additional fields if instructed
- Both flat format and nested `data` format are supported by the backend
