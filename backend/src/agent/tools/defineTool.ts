import { z } from 'zod';
import type { RegisteredTool, ToolDef } from './types.js';

/** Turns a typed ToolDef into a registry entry (JSON Schema from Zod, validation in `execute`). */
export function defineTool<S extends z.ZodType>(def: ToolDef<S>): RegisteredTool {
  const json = z.toJSONSchema(def.schema, { io: 'input', target: 'draft-2020-12' });
  const { properties, required } = json as { properties?: unknown; required?: string[] };
  return {
    name: def.name,
    description: def.description,
    roles: def.roles,
    ...(def.timeoutMs !== undefined ? { timeoutMs: def.timeoutMs } : {}),
    inputSchema: { type: 'object', properties, ...(required ? { required } : {}) },
    // [FLOW 1.8.4] execute = what loop.ts runTool calls. The model's JSON args are Zod-parsed
    // [FLOW 1.8.4]   here, so bad/missing args throw BEFORE any SQL runs (the error text goes
    // [FLOW 1.8.4]   back to the model, which can retry with fixed args). Then the handler runs
    // [FLOW 1.8.4]   (e.g. getTopProducts.ts, FLOW 1.8.5). The same wrapper serves the MCP server.
    // Always a promise, so a synchronous throw (bad input) rejects like any other failure.
    execute: (input, ctx) =>
      Promise.resolve().then(() => def.handler(def.schema.parse(input), ctx)),
  };
}
