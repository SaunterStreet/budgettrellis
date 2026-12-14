import { z } from 'zod';

export const calculationLabelsSchema = z
  .object({
    value: z
      .string()
      .min(3)
      .max(48)
      .regex(/^[A-Za-z][A-Za-z '-]+$/),
    total: z
      .string()
      .min(3)
      .max(48)
      .regex(/^[A-Za-z][A-Za-z '-]+$/),
    percent: z
      .string()
      .min(3)
      .max(48)
      .regex(/^[A-Za-z][A-Za-z '-]+$/),
  })
  .strict();
