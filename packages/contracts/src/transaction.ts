import { z } from 'zod';
import {
  AmountInCentsSchema,
  CurrencySchema,
  IdSchema,
  IsoDateTimeSchema,
  MAX_UNITS_PER_ORDER,
} from './common.js';
import { CustomerInputSchema } from './customer.js';
import { DeliveryInputSchema } from './delivery.js';
import { TransactionStatusSchema } from './transaction-status.js';

export const CardBrandSchema = z.enum(['VISA', 'MASTERCARD']);
export type CardBrand = z.infer<typeof CardBrandSchema>;

/** Strict on purpose: PAN, CVC and expiry never reach the backend. */
export const CardTokenInputSchema = z
  .object({
    token: z.string().min(1).max(200),
    brand: CardBrandSchema,
    last4: z.string().regex(/^\d{4}$/),
  })
  .strict();
export type CardTokenInput = z.infer<typeof CardTokenInputSchema>;

export const CreateTransactionRequestSchema = z
  .object({
    productId: IdSchema,
    quantity: z.number().int().min(1).max(MAX_UNITS_PER_ORDER),
    customer: CustomerInputSchema,
    delivery: DeliveryInputSchema,
    card: CardTokenInputSchema,
    installments: z.number().int().min(1).max(36),
  })
  .strict();
export type CreateTransactionRequest = z.infer<typeof CreateTransactionRequestSchema>;

export const PriceBreakdownSchema = z.object({
  productInCents: AmountInCentsSchema,
  baseFeeInCents: AmountInCentsSchema,
  deliveryFeeInCents: AmountInCentsSchema,
  totalInCents: AmountInCentsSchema,
});
export type PriceBreakdown = z.infer<typeof PriceBreakdownSchema>;

export const TransactionResponseSchema = z.object({
  id: IdSchema,
  reference: z.string().min(1).max(100),
  status: TransactionStatusSchema,
  productId: IdSchema,
  quantity: z.number().int().min(1).max(MAX_UNITS_PER_ORDER),
  currency: CurrencySchema,
  breakdown: PriceBreakdownSchema,
  card: z.object({ brand: CardBrandSchema, last4: z.string().regex(/^\d{4}$/) }),
  installments: z.number().int().min(1).max(36),
  customerId: IdSchema,
  deliveryId: IdSchema.nullable(),
  failureReason: z.string().max(500).nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type TransactionResponse = z.infer<typeof TransactionResponseSchema>;
