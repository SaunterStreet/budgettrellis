import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { project } from '@budgettrellis/config';
import { getSessionUser } from '@/lib/auth';
import { AdminNav } from '@/components/admin/AdminNav';
import { ThemeToggle } from '@/components/ThemeToggle';
import { logoutAction } from '@/app/actions/auth';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s | Admin' },
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/admin/login');

  return (
    <div className="min-h-screen bg-page">
      {/* Premium header with glass effect */}
      <header className="sticky top-0 z-40 border-b border-line-soft bg-surface/90 shadow-[0_1px_3px_rgb(26_38_32/0.04)] backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-2.5 sm:px-6">
          {/* Brand */}
          <Link href="/admin" className="group flex items-center gap-2.5">
            <div className="relative">
              <svg
                width="30"
                height="30"
                viewBox="0 0 48 48"
                aria-hidden="true"
                className="transition-transform duration-200 group-hover:scale-105"
              >
                <rect x="4" y="4" width="40" height="40" rx="11" fill="var(--bt-brand-strong)" />
                <path
                  d="M24 36 V18"
                  stroke="var(--bt-page)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <path d="M24 24 C24 18 19 15 14 15 C14 21 18 24 24 24 Z" fill="var(--bt-page)" />
                <path d="M24 21 C24 16 28 13 33 13 C33 19 30 21 24 21 Z" fill="#d4933a" />
              </svg>
            </div>
            <div className="hidden sm:block">
              <span className="font-display text-base font-bold tracking-tight text-brand-strong">
                {project.brandName}
              </span>
              <span className="ml-1.5 rounded-md bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-brand uppercase">
                Admin
              </span>
            </div>
          </Link>

          {/* Header actions */}
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/"
              target="_blank"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-fg-muted transition-colors hover:bg-surface-alt hover:text-brand-strong"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <path d="M15 3h6v6" />
                <path d="M10 14L21 3" />
              </svg>
              View site
            </Link>

            {/* User avatar */}
            <div className="hidden items-center gap-2 md:flex">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-strong"
                title={user.email}
              >
                {user.email.slice(0, 1).toUpperCase()}
              </div>
            </div>

            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-lg border border-line-soft bg-surface px-3 py-1.5 text-xs font-semibold text-fg-muted transition-colors hover:border-danger-warm hover:text-danger-warm"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Content with sidebar */}
      <div className="mx-auto flex max-w-[1400px] gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-52 shrink-0 lg:block">
          <AdminNav />
        </aside>
        <main className="min-w-0 flex-1">
          <div className="mb-4 lg:hidden">
            <AdminNav />
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
