import { z } from 'zod';

export const knowledgeChunkSchema = z.object({
  index: z.number().int().nonnegative(),
  section: z.string(),
  content: z.string(),
});

export const knowledgeDocSchema = z.object({
  name: z.string(),
  title: z.string(),
  accessLevel: z.enum(['public', 'internal']),
  chunks: z.array(knowledgeChunkSchema),
});
export type KnowledgeDoc = z.infer<typeof knowledgeDocSchema>;

export const knowledgeResponseSchema = z.object({
  items: z.array(knowledgeDocSchema),
  embeddingModel: z.string().nullable(),
});
export type KnowledgeResponse = z.infer<typeof knowledgeResponseSchema>;
