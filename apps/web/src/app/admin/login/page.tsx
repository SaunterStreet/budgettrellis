import type { Metadata } from 'next';
import { project } from '@budgettrellis/config';
import { LoginForm } from '@/components/admin/LoginForm';

export const metadata: Metadata = {
  title: 'Admin login',
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return (
    <div className="lattice-bg flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="font-display text-2xl font-bold text-brand-strong">{project.brandName}</p>
          <p className="text-sm text-fg-muted">Admin sign-in</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
