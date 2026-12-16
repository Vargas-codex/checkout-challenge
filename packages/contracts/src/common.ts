import { z } from 'zod';

export const IdSchema = z.string().min(1).max(64);
export type Id = z.infer<typeof IdSchema>;

export const CurrencySchema = z.literal('COP');
export type Currency = z.infer<typeof CurrencySchema>;

export const AmountInCentsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export type AmountInCents = z.infer<typeof AmountInCentsSchema>;

export const IsoDateTimeSchema = z.iso.datetime();
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

/** Per-order unit cap shared by the web form and the api domain. */
export const MAX_UNITS_PER_ORDER = 5;
