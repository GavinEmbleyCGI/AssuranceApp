Create or extend a package in this monorepo for: $ARGUMENTS

Follow all conventions below exactly. Reference `packages/powerplatform/` as the canonical example.

---

## Naming

- **Package**: `@assurance/assurance-{name}` (scope `@assurance`, prefix `assurance-`)
- **Binaries** in `package.json` `bin`:
  - MCP server: `assurance-{name}-mcp` → `build/index.js`
  - CLI: `assurance-{abbrev}` → `build/cli.js` (short alias, e.g. `assurance-pp`)
- **Files**: kebab-case throughout (`entity-service.ts`, `entity-tools.ts`, `entity-commands.ts`)
- **Services**: `{Domain}Service` class, file `{domain}-service.ts`
- **Tools**: `register{Domain}Tools` function, file `{domain}-tools.ts`
- **Prompts**: `register{Domain}Prompts` function, file `{domain}-prompts.ts`
- **CLI commands**: `register{Domain}Commands` function, file `{domain}-commands.ts`
- **MCP tool IDs**: kebab-case verb-noun (`get-entity-metadata`, `export-solution`)

## Directory Structure

```
packages/{name}/
  src/
    index.ts              # MCP server entry (#!/usr/bin/env node)
    cli.ts                # CLI entry (#!/usr/bin/env node)
    {name}-client.ts      # Authenticated HTTP client
    types.ts              # ServiceContext interface
    models/
      index.ts            # Barrel export
      *.ts                # Shared response types (e.g. ApiCollectionResponse<T>)
    services/
      index.ts            # Barrel export
      {domain}-service.ts # One service per domain
    tools/
      index.ts            # Barrel + registerAllTools()
      {domain}-tools.ts   # MCP tool registrations
    prompts/
      index.ts            # Barrel + registerAllPrompts()
      templates.ts        # Prompt template strings
      {domain}-prompts.ts # MCP prompt registrations
    cli/
      context.ts          # createCliContext() → ServiceContext
      output.ts           # outputResult() with file caching
      commands/
        index.ts          # registerAllCommands()
        {domain}-commands.ts
    __tests__/
      test-helpers.ts     # Shared client + service factories, hasCredentials()
      {domain}-service.integration.test.ts
  package.json
  tsconfig.json
  vitest.config.ts
  Dockerfile              # MCP server image
  Dockerfile.cli          # CLI image
  .env.example
  .gitignore
  README.md
```

## Architecture — Service-Tool-Prompt-CLI Pattern

### Layer 1: Client (`{name}-client.ts`)
- Handles authentication (token caching, early refresh)
- Exposes generic `get<T>(endpoint)` and `post<T>(endpoint, data?)` methods
- Services depend on client via constructor injection

### Layer 2: Services (`services/`)
- All business logic lives here — one class per domain
- Constructor takes the client: `constructor(private client: {Name}Client) {}`
- Returns typed data, no MCP or CLI concerns
- Used by tools, prompts, CLI commands, and tests

### Layer 3a: MCP Tools (`tools/`)
- Thin wrappers: `function register{Domain}Tools(server: McpServer, ctx: ServiceContext): void`
- Each tool calls `server.registerTool(id, config, handler)`
- Input schemas use Zod 4 (`z.string().describe(...)`)
- Return both `structuredContent` and `content` (text fallback)
- Error handling: catch, log to stderr, return error text in content

### Layer 3b: MCP Prompts (`prompts/`)
- Template strings in `templates.ts` with `{{placeholder}}` markers
- Registration functions replace placeholders with live data from services
- Return `{ messages: [{ role: "assistant", content: { type: "text", text } }] }`

### Layer 3c: CLI Commands (`cli/commands/`)
- Uses `commander` package
- Each function: `register{Domain}Commands(program: Command, ctx: ServiceContext): void`
- Calls `outputResult({ fileName, data, summary })` — saves full JSON to `.{abbrev}-cache/`, prints summary

### Dependency Injection: ServiceContext (`types.ts`)
- Interface with lazy getter per service: `get{Domain}Service: () => {Domain}Service`
- `index.ts` (MCP) creates context with explicit lazy-init closures
- `cli/context.ts` creates context using `??=` pattern
- Both share the same `ServiceContext` type — services are identical across MCP and CLI

### Barrel Files (`index.ts` in each folder)
- Export all public symbols
- Tools/prompts barrels also export `registerAll{Tools|Prompts|Commands}()` aggregator

## MCP Server Entry (`index.ts`)

```typescript
#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({ name: "{name}-mcp", version: "1.0.0" });
// Build ServiceContext with lazy getters
// registerAllTools(server, ctx);
// registerAllPrompts(server, ctx);
const transport = new StdioServerTransport();
await server.connect(transport);
```

## CLI Entry (`cli.ts`)

```typescript
#!/usr/bin/env node
import { Command } from 'commander';
import { createCliContext } from './cli/context.js';
import { registerAllCommands } from './cli/commands/index.js';

const program = new Command();
program.name('assurance-{abbrev}').description('...').version('0.1.0');
const ctx = createCliContext();
registerAllCommands(program, ctx);
program.parseAsync(process.argv);
```

## CLI Output Helper (`cli/output.ts`)

- `outputResult({ fileName, data, summary })` saves full JSON to `.{abbrev}-cache/{fileName}.json`
- Prints concise summary to stdout, full data path at the end
- Add `.{abbrev}-cache` to `.gitignore`

## TypeScript & Module Config

**tsconfig.json:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "./build",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "src/__tests__"]
}
```

- **ESM only**: `"type": "module"` in package.json
- **All local imports must use `.js` extensions** (e.g. `./services/index.js`)

## package.json

```json
{
  "name": "@assurance/assurance-{name}",
  "version": "0.1.0",
  "description": "...",
  "main": "build/index.js",
  "type": "module",
  "bin": {
    "assurance-{name}-mcp": "build/index.js",
    "assurance-{abbrev}": "build/cli.js"
  },
  "scripts": {
    "build": "tsc",
    "prepublishOnly": "npm run build",
    "start": "node build/index.js",
    "dev": "npm run build && npm run start",
    "inspector": "npm run build && dotenv -- npx @modelcontextprotocol/inspector node build/index.js",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "files": ["build", "README.md"],
  "publishConfig": {
    "registry": "https://npm.smartimpact.ghe.com",
    "access": "restricted"
  },
  "repository": {
    "type": "git",
    "url": "https://smartimpact.ghe.com/smartimpact/assurance.git",
    "directory": "packages/{name}"
  },
  "engines": { "node": ">=22.0.0 <25.0.0" },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.25.3",
    "commander": "^14.0.3",
    "zod": "^4.3.5"
  },
  "devDependencies": {
    "@types/node": "^22.13.10",
    "dotenv": "^17.2.3",
    "dotenv-cli": "^11.0.0",
    "typescript": "^5.8.2",
    "vitest": "^4.0.18"
  }
}
```

Add auth-specific deps as needed (e.g. `@azure/msal-node`, `axios`).

## Testing

- **vitest** with `vitest.config.ts` (loads `.env` via dotenv, 30s timeout)
- **Integration tests** in `src/__tests__/{domain}-service.integration.test.ts`
- **test-helpers.ts**: `hasCredentials()` check, shared client singleton, factory per service
- Tests are gated: `describe.skipIf(!hasCredentials())('...', () => { ... })`
- Tests exercise service layer directly (not tools/CLI)

## Docker Distribution

### Dockerfile (MCP server — stdio transport)
```dockerfile
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/{name}/package.json packages/{name}/
RUN npm ci --workspace=packages/{name} --include-workspace-root
COPY packages/{name}/src/ packages/{name}/src/
COPY packages/{name}/tsconfig.json packages/{name}/
RUN npm run build --workspace=packages/{name}

FROM node:22-alpine AS production
RUN addgroup -g 1001 -S mcpuser && adduser -S mcpuser -u 1001 -G mcpuser
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/{name}/package.json packages/{name}/
RUN npm ci --workspace=packages/{name} --include-workspace-root --omit=dev && npm cache clean --force
COPY --from=builder /app/packages/{name}/build/ packages/{name}/build/
USER mcpuser
ENTRYPOINT ["node", "packages/{name}/build/index.js"]
```

### Dockerfile.cli (CLI variant)
Same build stage. Production stage uses `cliuser`, creates cache dir, entrypoint is `build/cli.js`.

### npx distribution
The `bin` field in package.json enables `npx @assurance/assurance-{name}` (runs MCP server) and the CLI via the short alias after publishing.

## Checklist for New Domain Within a Package

1. Create `services/{domain}-service.ts` with class taking client in constructor
2. Create `tools/{domain}-tools.ts` with `register{Domain}Tools()`
3. Create `cli/commands/{domain}-commands.ts` with `register{Domain}Commands()`
4. Add service getter to `ServiceContext` in `types.ts`
5. Wire lazy init in `index.ts` (MCP) and `cli/context.ts`
6. Add to barrel files: `services/index.ts`, `tools/index.ts`, `cli/commands/index.ts`
7. Create `__tests__/{domain}-service.integration.test.ts`
8. Add factory to `__tests__/test-helpers.ts`
