# Wiki Page File Sync Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two MCP tools (`save-wiki-page-to-file` and `upload-wiki-page-from-file`) that let agents download wiki pages as local markdown files and upload edited files back to ADO, avoiding full-content round-trips through the context window.

**Architecture:** Two new service methods on `WikiService`, two new tool registrations in `wiki-tools.ts`, two new CLI commands in `wiki-commands.ts`, and tool examples in `tool-examples.ts`. Files use YAML frontmatter for round-trip metadata (project, wikiId, pagePath, version).

**Tech Stack:** TypeScript, Zod, Node.js fs, Commander.js

---

## File Map

| Action | File | Responsibility |
|--------|------|----------------|
| Modify | `packages/azure-devops/src/services/wiki-service.ts` | Add `saveWikiPageToFile()` and `uploadWikiPageFromFile()` |
| Modify | `packages/azure-devops/src/tools/wiki-tools.ts` | Register 2 new MCP tools |
| Modify | `packages/azure-devops/src/cli/commands/wiki-commands.ts` | Add 2 CLI commands |
| Modify | `packages/azure-devops/src/tool-examples.ts` | Add `WIKI_FILE_SYNC_EXAMPLES` |
| Modify | `packages/azure-devops/src/tools/index.ts` | Update tool count comment |

---

## Task 1: Add service methods to WikiService

**Files:**
- Modify: `packages/azure-devops/src/services/wiki-service.ts`

- [ ] **Step 1: Add `saveWikiPageToFile()` method**

Add this method after the `deleteWikiPage` method (line ~370), before the attachment section:

```typescript
async saveWikiPageToFile(
  project: string,
  wikiId: string,
  pagePath: string,
  outputPath?: string
): Promise<{ filePath: string; pagePath: string; project: string; wikiId: string }> {
  this.client.validateProject(project);

  // Fetch page with content
  const page = await this.getWikiPage(project, wikiId, pagePath, true);

  // Determine output path
  const resolvedPath = outputPath
    || path.join('docs', 'wiki-pages', pagePath.replace(/^\//, '').replace(/\//g, '-') + '.md');

  // Ensure directory exists
  const dir = path.dirname(resolvedPath);
  fs.mkdirSync(dir, { recursive: true });

  // Build frontmatter + content
  const frontmatter = [
    '---',
    `project: ${project}`,
    `wikiId: ${wikiId}`,
    `pagePath: "${page.path || pagePath}"`,
    `version: "${page.version || ''}"`,
    `lastDownloaded: "${new Date().toISOString()}"`,
    '---',
    '',
  ].join('\n');

  const fileContent = frontmatter + (page.content || '');
  fs.writeFileSync(resolvedPath, fileContent, 'utf-8');

  return {
    filePath: resolvedPath,
    pagePath: page.path || pagePath,
    project,
    wikiId,
  };
}
```

- [ ] **Step 2: Add `uploadWikiPageFromFile()` method**

Add immediately after `saveWikiPageToFile`:

```typescript
async uploadWikiPageFromFile(
  filePath: string
): Promise<{ filePath: string; pagePath: string; project: string; wikiId: string; id?: number }> {
  if (!this.client.config.enableWikiWrite) {
    throw new Error('Wiki write operations are disabled. Set AZUREDEVOPS_ENABLE_WIKI_WRITE=true to enable.');
  }

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const raw = fs.readFileSync(filePath, 'utf-8');

  // Parse YAML frontmatter
  const frontmatterMatch = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!frontmatterMatch) {
    throw new Error(`File is missing YAML frontmatter (---). Expected frontmatter with project, wikiId, pagePath. File: ${filePath}`);
  }

  const frontmatterBlock = frontmatterMatch[1];
  const body = raw.slice(frontmatterMatch[0].length);

  // Simple YAML parsing (no dependency needed for flat key-value)
  const meta: Record<string, string> = {};
  for (const line of frontmatterBlock.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim();
      let value = line.slice(colonIdx + 1).trim();
      // Strip surrounding quotes
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      meta[key] = value;
    }
  }

  const project = meta['project'];
  const wikiId = meta['wikiId'];
  const pagePath = meta['pagePath'];
  const version = meta['version'] || undefined;

  if (!project || !wikiId || !pagePath) {
    throw new Error(`Frontmatter missing required fields (project, wikiId, pagePath). Found: ${JSON.stringify(meta)}`);
  }

  this.client.validateProject(project);

  const result = await this.updateWikiPage(project, wikiId, pagePath, body, version);

  return {
    filePath,
    pagePath,
    project,
    wikiId,
    id: result.id,
  };
}
```

- [ ] **Step 3: Build and verify no compilation errors**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Build succeeds with no errors

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/services/wiki-service.ts
git commit -m "feat(azure-devops): add saveWikiPageToFile and uploadWikiPageFromFile service methods"
```

---

## Task 2: Add tool examples

**Files:**
- Modify: `packages/azure-devops/src/tool-examples.ts`

- [ ] **Step 1: Add wiki file sync examples**

Add after the `ATTACHMENT_PATH_EXAMPLES` block (around line 155):

```typescript
// ========================================
// Wiki Page File Sync Examples
// ========================================

export const WIKI_SAVE_TO_FILE_EXAMPLES = [
  { label: "Save to specific path", value: 'outputPath: "./docs/wiki/auth-guide.md"' },
  { label: "Save with default naming", value: 'project: "MyProject", wikiId: "MyProject.wiki", pagePath: "/Setup/Authentication"' },
];

export const WIKI_UPLOAD_FROM_FILE_EXAMPLES = [
  { label: "Upload edited wiki page", value: 'filePath: "./docs/wiki/auth-guide.md"' },
  { label: "Upload from project folder", value: 'filePath: "docs/wiki-pages/Setup-Authentication.md"' },
];
```

- [ ] **Step 2: Commit**

```bash
git add packages/azure-devops/src/tool-examples.ts
git commit -m "feat(azure-devops): add wiki file sync tool examples"
```

---

## Task 3: Register MCP tools

**Files:**
- Modify: `packages/azure-devops/src/tools/wiki-tools.ts`
- Modify: `packages/azure-devops/src/tools/index.ts`

- [ ] **Step 1: Add imports to wiki-tools.ts**

Update the import line at the top:

```typescript
import { descWithExamples, ATTACHMENT_PATH_EXAMPLES, WIKI_SAVE_TO_FILE_EXAMPLES, WIKI_UPLOAD_FROM_FILE_EXAMPLES } from '../tool-examples.js';
```

- [ ] **Step 2: Add `save-wiki-page-to-file` tool registration**

Add before the closing `}` of `registerWikiTools` (after `download-wiki-page-attachments` tool):

```typescript
  server.tool(
    "save-wiki-page-to-file",
    descWithExamples(
      "Download an ADO wiki page and save it as a local markdown file with frontmatter metadata. The agent can then edit the file locally with the Edit tool and upload it back with upload-wiki-page-from-file. Token-efficient alternative to get-wiki-page + update-wiki-page.",
      WIKI_SAVE_TO_FILE_EXAMPLES
    ),
    {
      project: z.string().describe("The project name"),
      wikiId: z.string().describe("The wiki identifier (ID or name)"),
      pagePath: z.string().describe("The wiki page path (e.g., '/Setup/Authentication')"),
      outputPath: z.string().optional().describe("Local file path to save to. Default: docs/wiki-pages/{flattened-path}.md"),
    },
    async ({ project, wikiId, pagePath, outputPath }: any) => {
      try {
        const result = await ctx.wiki.saveWikiPageToFile(project, wikiId, pagePath, outputPath);
        return {
          content: [{ type: "text", text: `Saved wiki page to local file:\n\n${JSON.stringify(result, null, 2)}\n\nEdit the file with the Edit tool, then use upload-wiki-page-from-file to push changes back.` }],
        };
      } catch (error: any) {
        console.error("Error saving wiki page to file:", error);
        return { content: [{ type: "text", text: `Failed to save wiki page to file: ${error.message}` }], isError: true };
      }
    }
  );

  server.tool(
    "upload-wiki-page-from-file",
    descWithExamples(
      "Upload a local markdown file back to ADO wiki. Reads frontmatter metadata (project, wikiId, pagePath, version) from the file to determine the target. Uses stored etag for optimistic concurrency. Requires AZUREDEVOPS_ENABLE_WIKI_WRITE=true.",
      WIKI_UPLOAD_FROM_FILE_EXAMPLES
    ),
    {
      filePath: z.string().describe("Path to the local markdown file with frontmatter (created by save-wiki-page-to-file)"),
    },
    async ({ filePath }: any) => {
      try {
        const result = await ctx.wiki.uploadWikiPageFromFile(filePath);
        return {
          content: [{ type: "text", text: `Uploaded wiki page from file:\n\n${JSON.stringify(result, null, 2)}` }],
        };
      } catch (error: any) {
        console.error("Error uploading wiki page from file:", error);
        return { content: [{ type: "text", text: `Failed to upload wiki page from file: ${error.message}` }], isError: true };
      }
    }
  );
```

- [ ] **Step 3: Update tool count in tools/index.ts**

Update the comment on line 25:

```typescript
  // 1 config + 11 wiki + 10 work-item + 6 PR-read + 3 build + 2 variable-group + 8 sync + 8 checklist = 49
  const baseToolsCount = 49;
```

- [ ] **Step 4: Build and verify**

Run: `npm run build --workspace=packages/azure-devops`
Expected: Build succeeds

- [ ] **Step 5: Commit**

```bash
git add packages/azure-devops/src/tools/wiki-tools.ts packages/azure-devops/src/tools/index.ts
git commit -m "feat(azure-devops): register save-wiki-page-to-file and upload-wiki-page-from-file MCP tools"
```

---

## Task 4: Add CLI commands

**Files:**
- Modify: `packages/azure-devops/src/cli/commands/wiki-commands.ts`

- [ ] **Step 1: Add `save-to-file` CLI command**

Add after the `download-page-attachments` command (before the closing `}` of `registerWikiCommands`):

```typescript
  wiki
    .command('save-to-file')
    .description('Download a wiki page to a local markdown file')
    .argument('<project>', 'Project name')
    .argument('<wikiId>', 'Wiki identifier (ID or name)')
    .argument('<pagePath>', 'Wiki page path (e.g., /Setup/Authentication)')
    .option('-o, --output <path>', 'Output file path (default: docs/wiki-pages/{path}.md)')
    .action(async (project: string, wikiId: string, pagePath: string, opts: any) => {
      try {
        const result = await ctx.wiki.saveWikiPageToFile(project, wikiId, pagePath, opts.output);
        outputResult(
          { fileName: `wiki-saved-${pagePath.replace(/\//g, '-')}`, data: result, summary: `Saved wiki page '${pagePath}' to '${result.filePath}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'save wiki page to file'); }
    });

  wiki
    .command('upload-from-file')
    .description('Upload a local markdown file to ADO wiki (requires AZUREDEVOPS_ENABLE_WIKI_WRITE=true)')
    .argument('<filePath>', 'Path to local markdown file with frontmatter')
    .action(async (filePath: string) => {
      try {
        const result = await ctx.wiki.uploadWikiPageFromFile(filePath);
        outputResult(
          { fileName: `wiki-uploaded-${result.pagePath.replace(/\//g, '-')}`, data: result, summary: `Uploaded '${filePath}' to wiki page '${result.pagePath}'` },
          getGlobalFlags(program)
        );
      } catch (error) { handleCliError(error, 'upload wiki page from file'); }
    });
```

- [ ] **Step 2: Update file header comment**

Change line 1:

```typescript
/**
 * Wiki CLI Commands - 11 commands mapping to wiki MCP tools
 */
```

- [ ] **Step 3: Build and verify CLI help**

Run: `npm run build --workspace=packages/azure-devops && node packages/azure-devops/build/cli.js wiki --help`
Expected: Shows `save-to-file` and `upload-from-file` in command list

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/cli/commands/wiki-commands.ts
git commit -m "feat(azure-devops): add wiki save-to-file and upload-from-file CLI commands"
```

---

## Task 5: Update documentation

**Files:**
- Modify: `packages/azure-devops/CLAUDE.md`
- Modify: `packages/azure-devops/src/tools/wiki-tools.ts` (header comment)

- [ ] **Step 1: Update wiki-tools.ts header comment**

Change line 1 of `wiki-tools.ts`:

```typescript
/**
 * Wiki Tools - 11 tools for wiki operations
 */
```

- [ ] **Step 2: Update CLAUDE.md Wiki section**

In `packages/azure-devops/CLAUDE.md`, in the "Key Implementation Details" section, add a new subsection after the "String Replacement Tool" subsection:

```markdown
### Wiki Page File Sync

`save-wiki-page-to-file` and `upload-wiki-page-from-file` provide token-efficient wiki editing:
- Download: saves wiki page as local `.md` file with YAML frontmatter
- Edit: agent uses Edit tool on the local file
- Upload: reads frontmatter metadata and pushes content back to ADO

```bash
# 1. Download wiki page to local file
save-wiki-page-to-file(project, wikiId, "/Setup/Auth", "./wiki-auth.md")

# 2. Edit locally with Edit tool...

# 3. Upload back to ADO
upload-wiki-page-from-file("./wiki-auth.md")
```

Frontmatter includes: project, wikiId, pagePath, version (etag), lastDownloaded.
```

- [ ] **Step 3: Build full project**

Run: `npm run build`
Expected: All packages build successfully

- [ ] **Step 4: Commit**

```bash
git add packages/azure-devops/src/tools/wiki-tools.ts packages/azure-devops/CLAUDE.md
git commit -m "docs(azure-devops): document wiki page file sync tools"
```
