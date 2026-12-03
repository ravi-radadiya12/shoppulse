import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { getTopProducts } from './getTopProducts.js';
import type { RegisteredTool } from './types.js';

/** The tool registry. Later sessions add their tools here. */
export const defaultTools: readonly RegisteredTool[] = [getTopProducts];

export function toolMap(tools: readonly RegisteredTool[]): Map<string, RegisteredTool> {
  return new Map(tools.map((t) => [t.name, t]));
}

/** Tool definitions in the shape the Messages API expects. */
export function toolDefinitionsForModel(tools: readonly RegisteredTool[] = defaultTools): Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));
}
