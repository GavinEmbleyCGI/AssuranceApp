/**
 * CLI Helper Utilities
 *
 * Shared helpers for building CLI entry points across all packages.
 * Provides consistent output formatting, caching, env loading, and Commander setup.
 *
 * NOTE: We use `any` for Commander types to avoid cross-package type conflicts
 * when different versions of commander are hoisted. Each package should import
 * `Command` from its own `commander` dependency for type-safe usage.
 */

import { Command } from 'commander';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from 'dotenv';
import { resolveSecrets } from './secret-resolver.js';

export interface OutputOptions {
  /** File name (without extension) for the cached JSON */
  fileName: string;
  /** Data to output */
  data: unknown;
  /** Human-readable summary printed to stdout */
  summary: string;
  /** Cache directory name (e.g., '.mcp-ado-cache'), placed under .context/ at the repo root */
  cacheDir: string;
}

export interface GlobalFlags {
  /** Output raw JSON instead of summary */
  json: boolean;
  /** Enable caching (default: true) */
  cache: boolean;
}

/**
 * Output result to stdout and optionally cache to disk.
 *
 * - Default: prints summary to stdout, saves full JSON to `.context/{cacheDir}/`
 * - --json flag: prints full JSON to stdout
 * - --no-cache flag: skips writing cache file
 */
export function outputResult(opts: OutputOptions, flags: GlobalFlags): void {
  const jsonStr = JSON.stringify(opts.data, null, 2);

  if (flags.json) {
    process.stdout.write(jsonStr + '\n');
  } else {
    process.stdout.write(opts.summary + '\n');
  }

  if (flags.cache) {
    try {
      const cacheDir = resolve(process.cwd(), '.context', opts.cacheDir);
      if (!existsSync(cacheDir)) {
        mkdirSync(cacheDir, { recursive: true });
      }
      const filePath = join(cacheDir, `${opts.fileName}.json`);
      writeFileSync(filePath, jsonStr, 'utf-8');
      if (!flags.json) {
        process.stderr.write(`Cached: ${filePath}\n`);
      }
    } catch {
      // Silently skip cache on error (e.g., read-only filesystem)
    }
  }
}

export interface CliProgramOptions {
  name: string;
  description: string;
  version: string;
}

/**
 * Create a Commander program with standard global options.
 * Returns `any` to avoid cross-package Commander type conflicts.
 *
 * Global options added:
 * - `--json` - Output raw JSON instead of summary
 * - `--no-cache` - Skip writing cache files
 * - `--env-file <path>` - Load environment from a .env file
 * - `--mcp-config <path>` - Load environment from an MCP config file
 * - `--mcp-server <name>` - Server name in MCP config to load env from
 */
export function createCliProgram(opts: CliProgramOptions): any {
  const program = new Command(opts.name)
    .description(opts.description)
    .version(opts.version)
    .option('--json', 'Output raw JSON instead of summary', false)
    .option('--no-cache', 'Skip writing cache files')
    .option('--env-file <path>', 'Load environment variables from a .env file')
    .option('--mcp-config <path>', 'Load environment from an MCP config file (.mcp.json)')
    .option('--mcp-server <name>', 'Server name in MCP config (defaults to .mcp.json in cwd)');

  // Built-in preAction hook: load env from MCP config before per-package hooks run
  program.hook('preAction', (thisCommand: any) => {
    const cmdOpts = thisCommand.opts();
    const mcpConfig = cmdOpts.mcpConfig;
    const mcpServer = cmdOpts.mcpServer;

    if (mcpConfig || mcpServer) {
      const configPath = mcpConfig || join(process.cwd(), '.mcp.json');
      if (!mcpServer) {
        try {
          const raw = readFileSync(configPath, 'utf-8');
          const parsed = JSON.parse(raw);
          const available = Object.keys(parsed.mcpServers || {}).join(', ');
          process.stderr.write(`Error: --mcp-server required. Available: ${available}\n`);
        } catch {
          process.stderr.write('Error: --mcp-server is required when using --mcp-config\n');
        }
        process.exit(1);
      }
      loadEnvFromMcpConfig(configPath, mcpServer);
    }
  });

  return program;
}

/**
 * Load environment variables from a .env file for CLI usage.
 *
 * Unlike MCP servers (where env vars are injected by the client),
 * CLI tools need to load .env files explicitly.
 *
 * @param envFilePath Optional path to .env file. Defaults to '.env' in cwd.
 */
export function loadEnvForCli(envFilePath?: string): void {
  const path = envFilePath || join(process.cwd(), '.env');
  if (existsSync(path)) {
    config({ path });
  }
}

/**
 * Load environment variables from a .env file and resolve any op:// references
 * via the 1Password CLI. Convenience wrapper for CLI tools.
 *
 * @param envFilePath Optional path to .env file. Defaults to '.env' in cwd.
 */
export async function loadEnvAndResolve(envFilePath?: string): Promise<void> {
  loadEnvForCli(envFilePath);
  await resolveSecrets();
}

/**
 * Load environment variables from an MCP config file (.mcp.json).
 *
 * Reads the config, finds the named server entry, and sets its `env`
 * values on process.env without overwriting existing variables.
 * This lets CLI tools reuse the same credentials as MCP servers.
 */
export function loadEnvFromMcpConfig(configPath: string, serverName: string): void {
  if (!existsSync(configPath)) {
    throw new Error(`MCP config file not found: ${configPath}`);
  }

  const raw = readFileSync(configPath, 'utf-8');
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in MCP config file: ${configPath}`);
  }

  const servers = parsed.mcpServers;
  if (!servers) {
    throw new Error(`No "mcpServers" key found in ${configPath}`);
  }

  const server = servers[serverName];
  if (!server) {
    const available = Object.keys(servers).join(', ');
    throw new Error(`Server "${serverName}" not found in ${configPath}. Available: ${available}`);
  }

  const env = server.env;
  if (!env || typeof env !== 'object') {
    throw new Error(`Server "${serverName}" has no "env" configuration`);
  }

  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) {
      process.env[key] = String(value);
    }
  }
}

/**
 * Extract global flags from a Commander program's parsed options.
 * Accepts `any` to avoid cross-package Commander type conflicts.
 */
export function getGlobalFlags(program: any): GlobalFlags {
  const opts = program.opts();
  return {
    json: opts.json ?? false,
    cache: opts.cache ?? true,
  };
}

/**
 * Standard error handler for CLI commands.
 * Prints error message to stderr and exits with code 1.
 */
export function handleCliError(error: unknown, operation: string): never {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error during ${operation}: ${message}\n`);
  process.exit(1);
}
