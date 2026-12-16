import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema } from './common.js';
import { PhoneSchema } from './customer.js';

export const DeliveryInputSchema = z
  .object({
    addressLine1: z.string().trim().min(5).max(200),
    addressLine2: z.string().max(200).optional(),
    department: z.string().trim().min(1).max(100),
    city: z.string().trim().min(1).max(100),
    postalCode: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    recipientName: z.string().trim().min(2).max(120),
    recipientPhone: PhoneSchema,
  })
  .strict();
export type DeliveryInput = z.infer<typeof DeliveryInputSchema>;

export const DeliveryResponseSchema = z.object({
  id: IdSchema,
  transactionId: IdSchema,
  customerId: IdSchema,
  address: DeliveryInputSchema,
  createdAt: IsoDateTimeSchema,
});
export type DeliveryResponse = z.infer<typeof DeliveryResponseSchema>;
