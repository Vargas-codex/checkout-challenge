import { z } from 'zod';

export const TransactionStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'DECLINED',
  'ERROR',
  'VOIDED',
]);
export type TransactionStatus = z.infer<typeof TransactionStatusSchema>;

export const FINAL_TRANSACTION_STATUSES: readonly TransactionStatus[] = [
  'APPROVED',
  'DECLINED',
  'ERROR',
  'VOIDED',
];
