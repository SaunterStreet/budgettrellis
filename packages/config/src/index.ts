/**
 * Per-project configuration for the Publisher Factory platform.
 *
 * This is the single place where BudgetTrellis-specific strings live.
 * A future project (new domain/brand/niche) creates a new ProjectConfig
 * instance and database `Project` row — the rest of the platform is
 * project-agnostic and reads everything from here or from `SiteSetting`.
 */

export interface CategoryConfig {
  name: string;
  slug: string;
  description: string;
}

export interface BoardSeedConfig {
  name: string;
  slug: string;
  description: string;
}

export interface PlannerConfig {
  /** Pins to publish per day (target). */
  dailyPinTarget: number;
  /** Original articles to produce per week. */
  articlesPerWeek: number;
  /** Share (0..1) of daily pins allocated to experimental creative families. */
  experimentalCreativeShare: number;
  /** Share (0..1) allocated to established/developing families. */
  establishedCreativeShare: number;
  /** Max pins per article per day (diversity rule). */
  maxPinsPerArticlePerDay: number;
  /** Max pins per creative family per day (diversity rule). */
  maxPinsPerFamilyPerDay: number;
  /** Max pins sharing the same hook type per day (diversity rule). */
  maxPinsPerHookPerDay: number;
  /** Display timezone used to build publishing schedules. */
  timezone: string;
  /** Hours (local) between which pins are spread, inclusive start. */
  scheduleStartHour: number;
  scheduleEndHour: number;
}

export interface ProjectConfig {
  /** Stable key used in the database (Project.key). */
  key: string;
  brandName: string;
  domain: string;
  tagline: string;
  locale: string;
  timezone: string;
  currency: string;
  audience: string;
  tone: string[];
  categories: CategoryConfig[];
  boards: BoardSeedConfig[];
  planner: PlannerConfig;
  contactEmail: string;
}

export const budgetTrellis: ProjectConfig = {
  key: 'budgettrellis',
  brandName: 'BudgetTrellis',
  domain: 'budgettrellis.com',
  tagline: 'Simple systems to make your money grow.',
  locale: 'en-US',
  timezone: 'America/New_York',
  currency: 'USD',
  audience: 'Young adults who want budgeting to feel simple rather than intimidating.',
  tone: ['friendly', 'clear', 'practical', 'non-judgmental', 'concise'],
  contactEmail: 'hello@budgettrellis.com',
  categories: [
    {
      name: 'Budgeting',
      slug: 'budgeting',
      description: 'Simple budgeting systems that actually stick.',
    },
    {
      name: 'Saving Money',
      slug: 'saving-money',
      description: 'Practical ways to keep more of every paycheck.',
    },
    {
      name: 'Savings Challenges',
      slug: 'savings-challenges',
      description: 'Fun, structured challenges that make saving automatic.',
    },
    {
      name: 'Paycheck Planning',
      slug: 'paycheck-planning',
      description: 'Plan around how and when you actually get paid.',
    },
    {
      name: 'Frugal Living',
      slug: 'frugal-living',
      description: 'Cut costs without feeling deprived.',
    },
    {
      name: 'Emergency Funds',
      slug: 'emergency-funds',
      description: 'Build a cushion before life happens.',
    },
    {
      name: 'Sinking Funds',
      slug: 'sinking-funds',
      description: 'Save ahead for expenses you know are coming.',
    },
    {
      name: 'Cheap Living',
      slug: 'cheap-living',
      description: 'Big-quality life on a small budget.',
    },
  ],
  boards: [
    {
      name: 'Budgeting Tips',
      slug: 'budgeting-tips',
      description: 'Simple budgeting systems and tips.',
    },
    { name: 'Saving Money', slug: 'saving-money', description: 'Everyday ways to save money.' },
    {
      name: 'Savings Challenges',
      slug: 'savings-challenges',
      description: 'Printable-friendly savings challenges.',
    },
    {
      name: 'Paycheck Budgeting',
      slug: 'paycheck-budgeting',
      description: 'Budgeting by paycheck, not by month.',
    },
    { name: 'Frugal Living', slug: 'frugal-living', description: 'Frugal swaps that feel good.' },
    {
      name: 'Emergency Fund Tips',
      slug: 'emergency-fund-tips',
      description: 'Start and grow an emergency fund.',
    },
    {
      name: 'Sinking Funds',
      slug: 'sinking-funds',
      description: 'Sinking fund ideas and trackers.',
    },
    {
      name: 'Money Saving Ideas',
      slug: 'money-saving-ideas',
      description: 'Quick wins and money saving ideas.',
    },
  ],
  planner: {
    dailyPinTarget: 10,
    articlesPerWeek: 3,
    experimentalCreativeShare: 0.25,
    establishedCreativeShare: 0.75,
    maxPinsPerArticlePerDay: 3,
    maxPinsPerFamilyPerDay: 2,
    maxPinsPerHookPerDay: 3,
    timezone: 'America/New_York',
    scheduleStartHour: 8,
    scheduleEndHour: 21,
  },
};

/** The active project for this deployment (single-project V1). */
export const project = budgetTrellis;

/** Site URL from env with a sane local default. */
export function siteUrl(): string {
  const raw = process.env['NEXT_PUBLIC_SITE_URL'] ?? 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}
