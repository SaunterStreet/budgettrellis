'use server';

import { z } from 'zod';
import { getDb } from '@budgettrellis/database';

const contactSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(200),
  message: z.string().min(10).max(4000),
});

/**
 * Contact form: validated with zod and stored as an audit-log entry
 * (type: contact.message) so nothing is lost even before a mail transport
 * is configured. Rate-limiting note: submissions are capped by body size
 * and validation; add IP throttling at the proxy (Caddy) for production.
 */
export async function submitContactMessage(input: {
  name: string;
  email: string;
  message: string;
}): Promise<{ ok: true } | { ok: false }> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  await getDb().auditLog.create({
    data: {
      action: 'contact.message',
      entityType: 'Contact',
      meta: {
        name: parsed.data.name,
        email: parsed.data.email,
        message: parsed.data.message,
      },
    },
  });
  return { ok: true };
}
