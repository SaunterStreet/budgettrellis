'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { project } from '@budgettrellis/config';
import { SearchBar } from './SearchBar';
import { ThemeToggle } from '@/components/ThemeToggle';

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const close = () => setOpen(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the mobile menu on route change
  useEffect(() => setOpen(false), [pathname]);

  const navLink = (href: string, label: string) => {
    const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
    return (
      <Link
        href={href}
        onClick={close}
        aria-current={active ? 'page' : undefined}
        className={`group relative inline-flex min-h-11 items-center text-sm font-semibold transition-colors ${
          active ? 'text-brand-strong' : 'text-fg-muted hover:text-brand-strong'
        }`}
      >
        {label}
        <span
          aria-hidden="true"
          className={`absolute inset-x-0 bottom-2 h-[2px] origin-left rounded-full bg-brand transition-transform duration-200 ease-out ${
            active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
          }`}
        />
      </Link>
    );
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[box-shadow,border-color,background-color] duration-200 ${
        scrolled ? 'border-line-soft shadow-[0_1px_3px_rgb(26_38_32/0.05)]' : 'border-transparent'
      } bg-page/90 backdrop-blur-md`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          close();
          toggle.current?.focus();
        }
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:gap-6 sm:px-6">
        <Link
          href="/"
          onClick={close}
          className="group flex min-h-11 shrink items-center gap-2.5"
          aria-label={`${project.brandName} home`}
        >
          <svg
            width="32"
            height="32"
            viewBox="0 0 48 48"
            aria-hidden="true"
            className="shrink-0 transition-transform duration-200 group-hover:scale-[1.06]"
          >
            <rect x="4" y="4" width="40" height="40" rx="11" fill="var(--bt-brand-strong)" />
            <path d="M24 36 V18" stroke="var(--bt-page)" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M24 24 C24 18 19 15 14 15 C14 21 18 24 24 24 Z" fill="var(--bt-page)" />
            <path d="M24 21 C24 16 28 13 33 13 C33 19 30 21 24 21 Z" fill="var(--bt-accent)" />
          </svg>
          <span className="truncate font-display text-lg font-bold tracking-tight text-brand-strong sm:text-xl">
            {project.brandName}
          </span>
        </Link>

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
          {navLink('/articles', 'Articles')}
          {navLink('/calculators', 'Calculators')}
          {navLink('/about', 'About')}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden w-60 xl:block">
            <SearchBar />
          </div>
          <ThemeToggle compact />
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-line-soft text-brand-strong transition-colors hover:border-brand lg:hidden"
          >
            <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
              style={{ display: open ? 'none' : 'block' }}
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
              style={{ display: open ? 'block' : 'none' }}
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>

      <nav aria-label="Topics" className="hidden border-t border-line-soft lg:block">
        <div className="mx-auto flex max-w-6xl items-center gap-7 px-6 text-sm text-fg-muted">
          <span className="eyebrow py-0.5 text-fg-subtle">Explore</span>
          {project.categories.slice(0, 4).map((c) => (
            <Link
              key={c.slug}
              href={`/category/${c.slug}`}
              className={`inline-flex min-h-10 items-center whitespace-nowrap transition-colors ${
                pathname === `/category/${c.slug}`
                  ? 'font-semibold text-brand-strong'
                  : 'hover:text-brand-strong'
              }`}
            >
              {c.name}
            </Link>
          ))}
        </div>
      </nav>

      <div
        id="mobile-navigation"
        hidden={!open}
        className="max-h-[calc(100dvh-70px)] overflow-y-auto border-t border-line-soft px-4 py-5 sm:px-6 lg:hidden"
      >
        <SearchBar id="mobile-search" onSearch={close} />
        <nav
          aria-label="Mobile main"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a')) close();
          }}
        >
          <div className="mt-4 grid grid-cols-3 gap-2 border-b border-line-soft pb-4">
            {[
              { href: '/articles', label: 'Articles' },
              { href: '/calculators', label: 'Calculators' },
              { href: '/about', label: 'About' },
            ].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="flex min-h-11 items-center justify-center rounded-lg bg-surface-alt text-sm font-semibold text-brand-strong transition-colors hover:bg-ok-soft"
              >
                {l.label}
              </Link>
            ))}
          </div>
          <p className="eyebrow mt-5 mb-2 text-fg-subtle">Explore the topics</p>
          <div className="grid gap-1 sm:grid-cols-2">
            {project.categories.map((c) => (
              <Link
                key={c.slug}
                href={`/category/${c.slug}`}
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-alt hover:text-brand-strong"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </header>
  );
}
