import { z } from 'zod';
import { artifactSchema } from './artifacts.js';

export const textEventSchema = z.object({ type: z.literal('text'), delta: z.string() });
export const toolStartEventSchema = z.object({
  type: z.literal('tool_start'),
  id: z.string(),
  name: z.string(),
});
export const toolEndEventSchema = z.object({
  type: z.literal('tool_end'),
  id: z.string(),
  ok: z.boolean(),
  ms: z.number().min(0),
});
export const artifactEventSchema = z.object({
  type: z.literal('artifact'),
  artifact: artifactSchema,
});
export const traceEventSchema = z.object({
  type: z.literal('trace'),
  step: z.number().int().min(1),
  model: z.string(),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  durationMs: z.number().min(0),
  toolNames: z.array(z.string()),
  /** Optional detail for the trace panel (D-S11-1): PII-free argument summaries and step cost. */
  tools: z
    .array(
      z.object({
        name: z.string(),
        args: z.string(),
        ok: z.boolean(),
        ms: z.number().min(0),
        errorCode: z.string().optional(),
      }),
    )
    .optional(),
  costUsd: z.number().min(0).optional(),
  /** Why the model stopped this step (e.g. tool_use, end_turn, max_tokens). */
  stopReason: z.string().nullable().optional(),
});
export const errorEventSchema = z.object({
  type: z.literal('error'),
  code: z.string(),
  message: z.string(),
});
export const doneEventSchema = z.object({
  type: z.literal('done'),
  conversationId: z.string().uuid(),
  usage: z.object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0) }),
  costUsd: z.number().min(0),
});

export const chatEventSchema = z.discriminatedUnion('type', [
  textEventSchema,
  toolStartEventSchema,
  toolEndEventSchema,
  artifactEventSchema,
  traceEventSchema,
  errorEventSchema,
  doneEventSchema,
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;
export type ChatEventType = ChatEvent['type'];
