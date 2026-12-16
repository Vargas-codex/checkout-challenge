import { z } from 'zod';

export const IdSchema = z.string().min(1).max(64);
export type Id = z.infer<typeof IdSchema>;

export const CurrencySchema = z.literal('COP');
export type Currency = z.infer<typeof CurrencySchema>;

export const AmountInCentsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export type AmountInCents = z.infer<typeof AmountInCentsSchema>;

export const IsoDateTimeSchema = z.iso.datetime();
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

/** 13 or more digits, optionally split by single spaces or dashes: the shape of a card number. */
const CARD_NUMBER_RE = /\d(?:[ -]?\d){12,}/;

export const CARD_NUMBER_MESSAGE = 'must not contain a card number';

/** True when the value carries something shaped like a PAN (never accepted by any contract). */
export const containsCardNumber = (value: string): boolean => CARD_NUMBER_RE.test(value);

/** Refinement for free text that must never carry a card number. */
export const hasNoCardNumber = (value: string): boolean => !containsCardNumber(value);

/** Trimmed free text (names, addresses) that can never carry a card number. */
export const freeText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine(hasNoCardNumber, { message: CARD_NUMBER_MESSAGE });

/** Per-order unit cap shared by the web form and the api domain. */
export const MAX_UNITS_PER_ORDER = 5;
