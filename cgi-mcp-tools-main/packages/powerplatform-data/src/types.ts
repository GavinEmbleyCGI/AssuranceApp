/**
 * Service context shared between MCP server and CLI entry points.
 * Uses lazy getters to initialize the PowerPlatformService on-demand.
 */
import type { PowerPlatformService } from './PowerPlatformService.js';

export interface ServiceContext {
  readonly pp: PowerPlatformService;
  checkCreateEnabled(): void;
  checkUpdateEnabled(): void;
  checkDeleteEnabled(): void;
  checkActionsEnabled(): void;
}
