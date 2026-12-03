import type { z } from 'zod';
import type { Logger } from 'pino';
import type { Artifact, Role, UserContext } from '@shoppulse/shared';
import type { Queryable } from '../../db/index.js';
import type { ResultStore } from '../resultStore.js';

/** What a handler can use. `db` is the read-only pool; `appDb` is only for the reports row. */
export interface ToolContext {
  user: UserContext;
  db: Queryable;
  appDb: Queryable;
  results: ResultStore;
  conversationId: string;
  signal: AbortSignal;
  log: Logger;
}

export interface ToolOutput {
  /** JSON-serializable value the model sees. Keep it small (plan §10.1). */
  forModel: unknown;
  /** Sent to the UI as `artifact` events; never shown to the model. */
  artifacts?: Artifact[];
}

export interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  roles: readonly Role[];
  /** Overrides the default tool timeout (for slow tools such as PDF reports). */
  timeoutMs?: number;
  handler(args: z.output<S>, ctx: ToolContext): Promise<ToolOutput>;
}

/** A tool as the registry and the loop see it: input is still unvalidated. */
export interface RegisteredTool {
  name: string;
  description: string;
  roles: readonly Role[];
  timeoutMs?: number;
  /** JSON Schema sent to the model (derived from the Zod schema, D7). */
  inputSchema: { type: 'object'; properties?: unknown; required?: string[] };
  /** Validates `input` with the Zod schema, then runs the handler. Throws ZodError on bad input. */
  execute(input: unknown, ctx: ToolContext): Promise<ToolOutput>;
}
