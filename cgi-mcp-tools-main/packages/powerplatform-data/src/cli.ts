#!/usr/bin/env node

/**
 * @mcp-consultant-tools/powerplatform-data CLI
 *
 * Command-line interface for PowerPlatform data CRUD operations.
 * Reuses the same ServiceContext and services as the MCP server.
 */

import type { Command } from 'commander';
import { createCliProgram, loadEnvAndResolve } from '@mcp-consultant-tools/core';
import { createServiceContext } from './context-factory.js';
import { registerAllCommands } from './cli/commands/index.js';

const program = createCliProgram({
  name: 'mcp-pp-data-cli',
  description: 'PowerPlatform Data CLI - records, metadata, flows',
  version: '28.0.0-beta.8',
});

// Load env before parsing (--env-file handled by commander hook)
program.hook('preAction', async (thisCommand: Command) => {
  const opts = thisCommand.opts();
  await loadEnvAndResolve(opts.envFile);
});

const ctx = createServiceContext();
registerAllCommands(program, ctx);

program.parseAsync(process.argv).catch((error: unknown) => {
  console.error('CLI error:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
