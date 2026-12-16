import { z } from 'zod';
import { AmountInCentsSchema, CurrencySchema, IdSchema } from './common.js';

export const ProductSchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(120),
  description: z.string().max(2000),
  priceInCents: AmountInCentsSchema,
  currency: CurrencySchema,
  stock: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  imageUrl: z.string().min(1).max(500),
});
export type Product = z.infer<typeof ProductSchema>;

export const ProductListResponseSchema = z.object({ items: z.array(ProductSchema) });
export type ProductListResponse = z.infer<typeof ProductListResponseSchema>;
