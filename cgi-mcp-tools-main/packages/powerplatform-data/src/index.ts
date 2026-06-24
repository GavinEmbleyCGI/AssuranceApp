#!/usr/bin/env node

/**
 * @mcp-consultant-tools/powerplatform-data
 *
 * MCP server for PowerPlatform/Dataverse data CRUD operations.
 * Entry point: MCP server startup + backward-compatible registerPowerplatformDataTools().
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';
import { createMcpServer, createEnvLoader, resolveSecrets } from '@mcp-consultant-tools/core';
import { PowerPlatformService, PowerPlatformConfig } from './PowerPlatformService.js';
import type { ServiceContext } from './types.js';
import { registerAllTools } from './tools/index.js';

/**
 * Build a ServiceContext with lazy service initialization.
 */
function createServiceContext(service?: PowerPlatformService): ServiceContext {
  let ppService: PowerPlatformService | null = service || null;

  function getPowerPlatformService(): PowerPlatformService {
    if (!ppService) {
      // CLIENT_SECRET is optional - if omitted, interactive browser auth is used
      const requiredVars = [
        'POWERPLATFORM_URL',
        'POWERPLATFORM_CLIENT_ID',
        'POWERPLATFORM_TENANT_ID'
      ];

      const missing = requiredVars.filter(v => !process.env[v]);
      if (missing.length > 0) {
        throw new Error(`Missing required PowerPlatform configuration: ${missing.join(', ')}`);
      }

      const config: PowerPlatformConfig = {
        organizationUrl: process.env.POWERPLATFORM_URL!,
        clientId: process.env.POWERPLATFORM_CLIENT_ID!,
        clientSecret: process.env.POWERPLATFORM_CLIENT_SECRET, // Optional - omit for interactive auth
        tenantId: process.env.POWERPLATFORM_TENANT_ID!,
      };

      ppService = new PowerPlatformService(config);
    }
    return ppService;
  }

  return {
    get pp() { return getPowerPlatformService(); },
    checkCreateEnabled() {
      if (process.env.POWERPLATFORM_ENABLE_CREATE !== 'true') {
        throw new Error('Create operations are disabled. Set POWERPLATFORM_ENABLE_CREATE=true to enable.');
      }
    },
    checkUpdateEnabled() {
      if (process.env.POWERPLATFORM_ENABLE_UPDATE !== 'true') {
        throw new Error('Update operations are disabled. Set POWERPLATFORM_ENABLE_UPDATE=true to enable.');
      }
    },
    checkDeleteEnabled() {
      if (process.env.POWERPLATFORM_ENABLE_DELETE !== 'true') {
        throw new Error('Delete operations are disabled. Set POWERPLATFORM_ENABLE_DELETE=true to enable.');
      }
    },
    checkActionsEnabled() {
      if (process.env.POWERPLATFORM_ENABLE_ACTIONS !== 'true') {
        throw new Error('Action execution is disabled. Set POWERPLATFORM_ENABLE_ACTIONS=true to enable.');
      }
    },
  };
}

/**
 * Register powerplatform-data tools with an MCP server.
 * Backward-compatible API for the meta package.
 * @param server - MCP server instance
 * @param service - Optional pre-initialized PowerPlatformService (for testing)
 */
export function registerPowerplatformDataTools(server: any, service?: PowerPlatformService): void {
  const ctx = createServiceContext(service);
  registerAllTools(server, ctx);
}

// Backward-compatible exports
export { PowerPlatformService } from './PowerPlatformService.js';
export type { PowerPlatformConfig } from './PowerPlatformService.js';
export type { ServiceContext } from './types.js';

/**
 * Standalone CLI server (when run directly)
 * Uses realpathSync to resolve symlinks created by npx
 */
if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const loadEnv = createEnvLoader();
  loadEnv();
  await resolveSecrets();

  const server = createMcpServer({
    name: '@mcp-consultant-tools/powerplatform-data',
    version: '1.0.0',
    capabilities: { tools: {}, prompts: {} }
  });

  registerPowerplatformDataTools(server);

  const transport = new StdioServerTransport();
  server.connect(transport).catch((error: Error) => {
    console.error('Failed to start powerplatform-data MCP server:', error);
    process.exit(1);
  });

  console.error('@mcp-consultant-tools/powerplatform-data server running on stdio');
}
