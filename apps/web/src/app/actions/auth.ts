'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { login, logout } from '@/lib/auth';

const credentials = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
});

export async function loginAction(formData: FormData): Promise<{ error?: string }> {
  const parsed = credentials.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) return { error: 'Enter a valid email and password.' };
  const result = await login(parsed.data.email, parsed.data.password);
  if (!result.ok) return { error: result.error };
  redirect('/admin');
}

export async function logoutAction(): Promise<void> {
  await logout();
  redirect('/admin/login');
}
