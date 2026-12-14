'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const GROUPS: { label: string; links: { href: string; label: string }[] }[] = [
  {
    label: 'Overview',
    links: [
      { href: '/admin', label: 'Dashboard' },
      { href: '/admin/pipeline', label: 'Pipeline' },
    ],
  },
  {
    label: 'Content',
    links: [
      { href: '/admin/topics', label: 'Topics' },
      { href: '/admin/articles', label: 'Articles' },
      { href: '/admin/queue', label: 'Jobs' },
    ],
  },
  {
    label: 'Creative',
    links: [
      { href: '/admin/studio', label: 'Studio' },
      { href: '/admin/publishing', label: 'Publishing' },
      { href: '/admin/pins', label: 'Pins' },
    ],
  },
  {
    label: 'Business',
    links: [
      { href: '/admin/analytics', label: 'Analytics' },
      { href: '/admin/revenue', label: 'Revenue' },
      { href: '/admin/costs', label: 'Costs' },
    ],
  },
  {
    label: 'System',
    links: [
      { href: '/admin/settings', label: 'Settings' },
      { href: '/admin/health', label: 'Health' },
    ],
  },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Admin"
      className="flex gap-3 overflow-x-auto pb-2 lg:sticky lg:top-[76px] lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0"
    >
      {GROUPS.map((group) => (
        <div key={group.label} className="shrink-0 lg:w-full">
          <p className="admin-section-title mb-1 hidden px-2 lg:block">{group.label}</p>
          <div className="flex gap-0.5 lg:flex-col">
            {group.links.map((link) => {
              const active =
                link.href === '/admin' ? pathname === '/admin' : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-all duration-150 ${
                    active
                      ? 'bg-brand-strong font-bold text-page shadow-[0_1px_3px_rgb(26_38_32/0.15)]'
                      : 'font-medium text-fg-muted hover:bg-surface-alt hover:text-brand-strong'
                  }`}
                >
                  {/* Active indicator dot */}
                  <span
                    aria-hidden="true"
                    className={`hidden h-1.5 w-1.5 rounded-full transition-all duration-150 lg:block ${
                      active ? 'bg-brand-soft' : 'bg-line-strong group-hover:bg-brand'
                    }`}
                  />
                  {link.label}
                </Link>
              );
            })}
          </div>
          <div aria-hidden="true" className="mt-2 hidden border-t border-line-soft lg:block" />
        </div>
      ))}
    </nav>
  );
}
