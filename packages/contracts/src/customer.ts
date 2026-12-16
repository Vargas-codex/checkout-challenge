import { z } from 'zod';
import { IdSchema } from './common.js';

export const PhoneSchema = z.string().regex(/^\+?\d{7,15}$/);

export const DocumentTypeSchema = z.enum(['CC', 'CE', 'NIT', 'PP', 'TI']);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

export const CustomerInputSchema = z
  .object({
    email: z.email().max(254),
    fullName: z.string().trim().min(2).max(120),
    phone: PhoneSchema,
    documentType: DocumentTypeSchema,
    documentNumber: z.string().regex(/^[A-Za-z0-9]{5,20}$/),
  })
  .strict();
export type CustomerInput = z.infer<typeof CustomerInputSchema>;

export const CustomerResponseSchema = CustomerInputSchema.extend({ id: IdSchema });
export type CustomerResponse = z.infer<typeof CustomerResponseSchema>;
