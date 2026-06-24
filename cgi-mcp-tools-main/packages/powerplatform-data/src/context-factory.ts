/**
 * Shared service context factory - used by both MCP server and CLI.
 */
import { PowerPlatformService, PowerPlatformConfig } from './PowerPlatformService.js';
import type { ServiceContext } from './types.js';

export type { ServiceContext } from './types.js';

export function createServiceContext(service?: PowerPlatformService): ServiceContext {
  let ppService: PowerPlatformService | null = service || null;

  function getPowerPlatformService(): PowerPlatformService {
    if (!ppService) {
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
        clientSecret: process.env.POWERPLATFORM_CLIENT_SECRET,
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
