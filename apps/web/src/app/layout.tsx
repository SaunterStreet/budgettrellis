import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import { project, siteUrl } from '@budgettrellis/config';
import '../styles/globals.css';
import { THEME_BOOT_SCRIPT } from '@/lib/theme';

const fraunces = Fraunces({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-fraunces',
});

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${project.brandName} — ${project.tagline}`,
    template: `%s | ${project.brandName}`,
  },
  description: `Friendly, practical budgeting and money-saving guides for young adults. Calculators, savings challenges, and simple systems from ${project.brandName}.`,
  applicationName: project.brandName,
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#faf8f2',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        {/* GA4 moved to the public layout's AnalyticsIntegrations component
            (settings-driven with env fallback — business loop Part 7). */}
      </body>
    </html>
  );
}
