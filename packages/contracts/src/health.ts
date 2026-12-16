import { z } from 'zod';
import { IsoDateTimeSchema } from './common.js';

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  timestamp: IsoDateTimeSchema,
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
