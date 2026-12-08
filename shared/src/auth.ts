import { z } from 'zod';

// [FLOW 4.15] shared auth contracts, imported by both sides: role drives masking (services) and route gating (RequireAuth); loginRequestSchema is validated in backend auth/routes.ts (4.6),
// loginResponseSchema is checked in dev by frontend apiFetch (4.3.4); userContextSchema also validates the user restored from sessionStorage (lib/session.ts:loadSession)
export const roleSchema = z.enum(['admin', 'analyst']);
export type Role = z.infer<typeof roleSchema>;

export const userContextSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: roleSchema,
});
export type UserContext = z.infer<typeof userContextSchema>;

export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const loginResponseSchema = z.object({
  token: z.string().min(1),
  user: userContextSchema,
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;
