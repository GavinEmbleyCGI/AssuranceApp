# Plan: Teams MCP Server for Release Announcements

## Overview

Build a minimal Teams MCP server focused on **sending messages and adaptive cards to Teams channels** for release announcements. This is a stripped-down alternative to `@floriscornel/teams-mcp` (19 tools) with only the essential posting functionality (2-4 tools).

---

## Critical Review of Existing Teams MCP

### What They Did Well
1. **Strong TypeScript configuration** - Strict mode, exactOptionalPropertyTypes
2. **Zod validation** - Input validation on all tools
3. **Markdown support** - `marked` + `dompurify` for safe HTML conversion
4. **Mention handling** - User lookup and @mention resolution
5. **Image hosting** - Uploads images as Teams hosted content

### What We Should Avoid

| Issue | Impact | Our Approach |
|-------|--------|--------------|
| **Plain-text token storage** | Security risk - tokens stored unencrypted in `~/.msgraph-mcp-auth.json` | Use environment variables or OS keychain |
| **OAuth Device Code Flow** | Requires interactive login, not suitable for automation | Use Client Credentials flow (app-only auth) |
| **19 tools, 838-line files** | Bloated, hard to maintain | 2-4 focused tools, <300 lines each |
| **No adaptive cards** | Can't send rich formatted cards | First-class adaptive card support |
| **No rate limiting** | Could hit Microsoft throttling | Add retry logic with exponential backoff |
| **No token refresh** | Manual re-auth required | Auto-refresh with MSAL |

### Key Architectural Mistake

Their OAuth Device Code flow requires a human to authenticate interactively. For automated release announcements, we need **Client Credentials (App-Only)** authentication - no human in the loop.

---

## Requirements

### Must Have (MVP)
1. Send plain text message to Teams channel
2. Send adaptive card to Teams channel
3. Client Credentials authentication (app-only, no user interaction)
4. Environment variable configuration

### Should Have
5. Markdown-to-HTML conversion for messages
6. Message importance levels (normal, high, urgent)
7. Retry logic with exponential backoff

### Won't Have (Not in Scope)
- Reading messages (we only post)
- Chat support (channels only)
- User search/mentions (complexity for MVP)
- File attachments
- Interactive auth flows

---

## Authentication Strategy

### Why Client Credentials?

| Auth Method | Use Case | User Required? |
|-------------|----------|----------------|
| Device Code | Interactive apps | Yes - human login |
| Client Credentials | Automated/daemon apps | No - app identity |
| **Our Choice** | Release announcements | **No** |

### Required Azure AD Setup

```
Azure Portal → App Registrations → New Registration
├── Name: "Teams Release Bot"
├── Supported accounts: Single tenant
├── Application permissions (NOT delegated):
│   ├── ChannelMessage.Send            # Send channel messages
│   └── Group.Read.All                 # List teams/channels
└── Admin consent: Required
```

### Environment Variables

```bash
# Required
TEAMS_TENANT_ID=your-tenant-id
TEAMS_CLIENT_ID=your-app-client-id
TEAMS_CLIENT_SECRET=your-client-secret

# Optional
TEAMS_DEFAULT_TEAM_ID=team-guid         # Default team for posting
TEAMS_DEFAULT_CHANNEL_ID=channel-guid   # Default channel for posting
```

---

## Technical Design

### Package Structure

```
packages/teams/
├── package.json
├── CLAUDE.md
├── src/
│   ├── index.ts              # MCP server + tool registration (~150 lines)
│   ├── TeamsService.ts       # Graph API client (~200 lines)
│   ├── tools/
│   │   ├── send-message.ts   # send-channel-message tool (~80 lines)
│   │   └── send-card.ts      # send-adaptive-card tool (~100 lines)
│   ├── cards/
│   │   └── templates.ts      # Pre-built release card templates (~100 lines)
│   └── types.ts              # TypeScript interfaces (~50 lines)
└── docs/
    └── SETUP.md              # Azure AD setup guide
```

**Total estimated: ~680 lines** (well under limits)

### Dependencies

```json
{
  "dependencies": {
    "@azure/identity": "^4.0.0",
    "@azure/msal-node": "^2.0.0",
    "@microsoft/microsoft-graph-client": "^3.0.0",
    "@modelcontextprotocol/sdk": "^1.0.0",
    "zod": "^3.22.0"
  }
}
```

**Note:** Using `@azure/msal-node` for Client Credentials flow instead of `@azure/identity` DeviceCodeCredential.

### TeamsService Class

```typescript
class TeamsService {
  private client: Client;
  private accessToken: string | null = null;
  private tokenExpiry: Date | null = null;

  constructor(
    private tenantId: string,
    private clientId: string,
    private clientSecret: string
  ) {}

  // Auto-refresh token when expired
  private async getAccessToken(): Promise<string> {
    if (this.accessToken && this.tokenExpiry && this.tokenExpiry > new Date()) {
      return this.accessToken;
    }
    // Use MSAL ConfidentialClientApplication
    const result = await this.msalClient.acquireTokenByClientCredential({
      scopes: ['https://graph.microsoft.com/.default']
    });
    this.accessToken = result.accessToken;
    this.tokenExpiry = result.expiresOn;
    return this.accessToken;
  }

  async sendChannelMessage(teamId: string, channelId: string, content: string, contentType: 'text' | 'html' = 'html'): Promise<string>;
  async sendAdaptiveCard(teamId: string, channelId: string, card: AdaptiveCard): Promise<string>;
}
```

---

## MCP Tools

### Tool 1: `send-channel-message`

**Purpose:** Send text or HTML message to a Teams channel

```typescript
{
  name: "send-channel-message",
  description: "Send a message to a Microsoft Teams channel",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string", description: "Team ID (or use default)" },
      channelId: { type: "string", description: "Channel ID (or use default)" },
      message: { type: "string", description: "Message content (text or markdown)" },
      format: {
        type: "string",
        enum: ["text", "markdown"],
        default: "markdown"
      },
      importance: {
        type: "string",
        enum: ["normal", "high", "urgent"],
        default: "normal"
      }
    },
    required: ["message"]
  }
}
```

### Tool 2: `send-adaptive-card`

**Purpose:** Send an Adaptive Card to a Teams channel

```typescript
{
  name: "send-adaptive-card",
  description: "Send an Adaptive Card to a Microsoft Teams channel",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string" },
      channelId: { type: "string" },
      card: {
        type: "object",
        description: "Adaptive Card JSON payload"
      },
      // OR use a template
      template: {
        type: "string",
        enum: ["release-announcement", "beta-release", "hotfix"],
        description: "Use a pre-built card template"
      },
      templateData: {
        type: "object",
        description: "Data to fill template (version, changes, etc.)"
      }
    },
    required: [] // Either card or template+templateData
  }
}
```

### Tool 3 (Optional): `list-channels`

**Purpose:** Discover available channels for posting

```typescript
{
  name: "list-channels",
  description: "List channels in a team to find posting targets",
  inputSchema: {
    type: "object",
    properties: {
      teamId: { type: "string", description: "Team ID to list channels for" }
    },
    required: ["teamId"]
  }
}
```

---

## Adaptive Card Templates

### Release Announcement Template

```json
{
  "type": "AdaptiveCard",
  "version": "1.4",
  "body": [
    {
      "type": "Container",
      "style": "emphasis",
      "items": [
        {
          "type": "TextBlock",
          "text": "🚀 New Release: ${packageName} v${version}",
          "size": "large",
          "weight": "bolder"
        }
      ]
    },
    {
      "type": "TextBlock",
      "text": "${summary}",
      "wrap": true
    },
    {
      "type": "FactSet",
      "facts": [
        { "title": "Version", "value": "${version}" },
        { "title": "Released", "value": "${date}" },
        { "title": "Type", "value": "${releaseType}" }
      ]
    },
    {
      "type": "TextBlock",
      "text": "**Changes:**",
      "weight": "bolder"
    },
    {
      "type": "TextBlock",
      "text": "${changes}",
      "wrap": true
    }
  ],
  "actions": [
    {
      "type": "Action.OpenUrl",
      "title": "View Release Notes",
      "url": "${releaseNotesUrl}"
    },
    {
      "type": "Action.OpenUrl",
      "title": "npm Package",
      "url": "https://www.npmjs.com/package/${packageName}"
    }
  ]
}
```

### Usage Example

```typescript
// Claude can call:
send-adaptive-card({
  template: "release-announcement",
  templateData: {
    packageName: "@mcp-consultant-tools/azure-devops",
    version: "27.0.0",
    summary: "New work item sync tools for efficient editing",
    date: "2025-01-16",
    releaseType: "Minor Release",
    changes: "- Added sync-work-item-to-file\n- Added sync-work-item-from-file\n- Added check-work-item-markdown",
    releaseNotesUrl: "https://github.com/org/repo/releases/tag/v27.0.0"
  }
})
```

---

## Implementation Steps

### Phase 1: Core Infrastructure (2-3 hours)
1. Create `packages/teams/` directory structure
2. Set up package.json with dependencies
3. Implement `TeamsService` with Client Credentials auth
4. Add token caching and auto-refresh
5. Write basic connection test

### Phase 2: Message Tools (1-2 hours)
6. Implement `send-channel-message` tool
7. Add markdown-to-HTML conversion (reuse `marked` + `dompurify`)
8. Implement importance levels
9. Add retry logic with exponential backoff

### Phase 3: Adaptive Cards (1-2 hours)
10. Implement `send-adaptive-card` tool
11. Create release announcement template
12. Create beta release template
13. Add template variable substitution

### Phase 4: Integration (1 hour)
14. Add to meta package
15. Update root package.json workspaces
16. Add CLAUDE.md for package
17. Add setup documentation

### Phase 5: Testing & Docs (1 hour)
18. Write unit tests for TeamsService
19. Test against real Teams channel
20. Document Azure AD setup steps
21. Add MCP config examples

---

## Azure AD Setup Documentation

### Step-by-Step Guide

```markdown
## Setting Up Azure AD App for Teams MCP

### 1. Register Application
1. Go to [Azure Portal](https://portal.azure.com) → Azure Active Directory
2. App registrations → New registration
3. Name: "MCP Teams Release Bot"
4. Supported account types: "Accounts in this organizational directory only"
5. Click Register

### 2. Configure API Permissions
1. API permissions → Add a permission
2. Microsoft Graph → Application permissions
3. Add these permissions:
   - `ChannelMessage.Send` - Send channel messages
   - `Group.Read.All` - Read group/team info (to list channels)
4. Click "Grant admin consent for [Org]"

### 3. Create Client Secret
1. Certificates & secrets → New client secret
2. Description: "MCP Teams Integration"
3. Expiration: 24 months (recommended)
4. Copy the secret value immediately (shown only once!)

### 4. Get IDs
Copy these values:
- **Tenant ID**: Overview → Directory (tenant) ID
- **Client ID**: Overview → Application (client) ID
- **Client Secret**: From step 3

### 5. Find Team and Channel IDs
Option A - Teams Admin Center:
1. Go to Teams Admin Center
2. Teams → Manage teams → Select team → Copy Team ID
3. Click team → Channels → Copy Channel ID from URL

Option B - Use list-channels tool:
1. Configure MCP with credentials
2. Call `list-channels` with team name
```

---

## Risk Assessment

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Azure AD setup complexity | Medium | High | Detailed docs + screenshots |
| Token expiration issues | Low | Medium | MSAL handles auto-refresh |
| Rate limiting | Low | Low | Retry logic + backoff |
| Adaptive Card schema errors | Medium | Low | Validate against schema |
| Wrong channel posts | Low | High | Default channel + confirmation |

---

## Success Criteria

1. ✅ Can send plain text message to Teams channel without human interaction
2. ✅ Can send adaptive card with release info to Teams channel
3. ✅ Runs in automated pipelines (no interactive auth)
4. ✅ Token auto-refreshes on expiration
5. ✅ Clear error messages on auth failure
6. ✅ <700 lines of code total
7. ✅ Works with Claude Code for posting release announcements

---

## Comparison: Our Approach vs Existing

| Aspect | @floriscornel/teams-mcp | Our Teams MCP |
|--------|------------------------|---------------|
| **Tools** | 19 | 2-3 |
| **Lines of Code** | ~7,300 | ~680 |
| **Auth Method** | Device Code (interactive) | Client Credentials (automated) |
| **Token Storage** | Plain-text file | Environment variables |
| **Token Refresh** | Manual | Automatic (MSAL) |
| **Adaptive Cards** | No | Yes (first-class) |
| **Use Case** | General Teams access | Release announcements |
| **Human Required** | Yes (initial login) | No |

---

## Post-MVP: Future Feature Roadmap

> **Reference Implementation:** https://github.com/floriscornel/teams-mcp
>
> The features below are based on the floriscornel/teams-mcp project (19 tools, ~7,300 lines).
> These are **NOT in scope for MVP** but documented here for future expansion.

### Phase 6: Channel Operations (Post-MVP)

**Tools to add:**
| Tool | Description | Permissions Required |
|------|-------------|---------------------|
| `list-teams` | Get user's joined teams | `Team.ReadBasic.All` |
| `get-channel-messages` | Retrieve channel message history | `ChannelMessage.Read.All` |
| `reply-to-channel-message` | Reply to specific message thread | `ChannelMessage.Send` |
| `get-channel-message-replies` | Get replies in a thread | `ChannelMessage.Read.All` |
| `list-team-members` | List members of a team | `TeamMember.Read.All` |

**Use cases:**
- Monitor channel for responses to release announcements
- Thread replies to existing announcements
- Discover teams/channels dynamically

---

### Phase 7: User Operations (Post-MVP)

**Tools to add:**
| Tool | Description | Permissions Required |
|------|-------------|---------------------|
| `get-current-user` | Get authenticated user profile | `User.Read` |
| `search-users` | Search for users by name/email | `User.ReadBasic.All` |
| `get-user` | Get specific user by ID | `User.ReadBasic.All` |
| `search-users-for-mentions` | Find users to @mention | `User.ReadBasic.All` |

**Use cases:**
- Add @mentions to release announcements ("cc @dev-team")
- Look up user IDs for targeted notifications

---

### Phase 8: Chat Operations (Post-MVP)

**Tools to add:**
| Tool | Description | Permissions Required |
|------|-------------|---------------------|
| `list-chats` | Get user's 1:1 and group chats | `Chat.ReadBasic` |
| `get-chat-messages` | Retrieve chat message history | `Chat.Read` |
| `send-chat-message` | Send message to chat | `Chat.ReadWrite` |
| `create-chat` | Create new 1:1 or group chat | `Chat.ReadWrite` |

**Use cases:**
- Send direct notifications to specific users
- Create ad-hoc group chats for incident response

**Note:** Chat operations require **delegated permissions** (user context), not application permissions. This would require adding Device Code flow as an alternative auth method.

---

### Phase 9: Search & Discovery (Post-MVP)

**Tools to add:**
| Tool | Description | Permissions Required |
|------|-------------|---------------------|
| `search-messages` | Full-text search with KQL | `Mail.Read`, `Files.Read.All` |
| `get-recent-messages` | Get recent messages with filtering | `ChannelMessage.Read.All` |
| `get-my-mentions` | Find messages mentioning user | `ChannelMessage.Read.All` |

**Use cases:**
- Search for discussions about specific releases
- Find all mentions of a package name
- Monitor for feedback on announcements

---

### Phase 10: Rich Media (Post-MVP)

**Features to add:**
| Feature | Description | Complexity |
|---------|-------------|------------|
| Image attachments | Upload images to channel messages | Medium |
| File attachments | Attach files (PDFs, docs) to messages | Medium |
| Hosted content | Upload as Teams-hosted content | High |

**Implementation notes from floriscornel:**
- Uses `marked` + `dompurify` for markdown → HTML
- Images uploaded as "hostedContents" in Teams
- Chat messages have different attachment limitations than channels

---

### Post-MVP Permission Summary

**MVP permissions (Application):**
```
ChannelMessage.Send
Group.Read.All
```

**Full feature set (Application + Delegated):**
```
# Application permissions
ChannelMessage.Send
ChannelMessage.Read.All
Group.Read.All
Team.ReadBasic.All
TeamMember.Read.All

# Delegated permissions (requires user login)
User.Read
User.ReadBasic.All
Chat.ReadBasic
Chat.ReadWrite
Mail.Read (for Search API)
Calendars.Read (for Search API)
Files.Read.All (for Search API)
Sites.Read.All (for Search API)
```

---

### Post-MVP Architecture Changes

**Current MVP structure (~680 lines):**
```
packages/teams/src/
├── index.ts
├── TeamsService.ts
├── tools/
│   ├── send-message.ts
│   └── send-card.ts
└── cards/templates.ts
```

**Full feature structure (~2,000+ lines):**
```
packages/teams/src/
├── index.ts
├── services/
│   ├── graph.ts           # Shared Graph client
│   └── auth.ts            # Multi-auth support
├── tools/
│   ├── channels.ts        # Channel operations
│   ├── chats.ts           # Chat operations
│   ├── users.ts           # User operations
│   ├── search.ts          # Search operations
│   └── auth.ts            # Auth status tool
├── utils/
│   ├── markdown.ts        # Markdown → HTML
│   ├── attachments.ts     # Image/file handling
│   └── mentions.ts        # @mention processing
├── cards/
│   └── templates.ts
└── types.ts
```

---

### Decision: When to Expand

Expand beyond MVP when:
1. ✅ MVP is stable and tested
2. ✅ We need to read responses to announcements
3. ✅ We need @mentions in announcements
4. ✅ We need to send DMs to specific users
5. ✅ We need search capabilities

**Do NOT expand** if MVP covers our needs - simpler is better.

---

## Next Steps

1. **Approve this plan** - Review and confirm approach
2. **Azure AD Setup** - Create app registration (requires admin)
3. **Implementation** - Follow MVP phases (1-5)
4. **Testing** - Post test message to real channel
5. **Integration** - Add to meta package
6. **Evaluate** - After MVP usage, decide on Phase 6+ priorities
