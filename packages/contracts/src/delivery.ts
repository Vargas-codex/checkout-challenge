import { z } from 'zod';
import {
  CARD_NUMBER_MESSAGE,
  freeText,
  hasNoCardNumber,
  IdSchema,
  IsoDateTimeSchema,
} from './common.js';
import { PhoneSchema } from './customer.js';

export const DeliveryInputSchema = z
  .object({
    addressLine1: freeText(5, 200),
    addressLine2: z
      .string()
      .max(200)
      .refine(hasNoCardNumber, { message: CARD_NUMBER_MESSAGE })
      .optional(),
    department: freeText(1, 100),
    city: freeText(1, 100),
    postalCode: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    recipientName: freeText(2, 120),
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
