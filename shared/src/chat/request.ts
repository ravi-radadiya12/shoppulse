import { z } from 'zod';

export const MAX_MESSAGE_CHARS = 1000;

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid(),
  message: z.string().min(1).max(MAX_MESSAGE_CHARS),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatFeedbackRequestSchema = z.object({
  conversationId: z.string().uuid(),
  messageId: z.string().uuid(),
  rating: z.enum(['up', 'down']),
});
export type ChatFeedbackRequest = z.infer<typeof chatFeedbackRequestSchema>;
