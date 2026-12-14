import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { v4PolicySchema, photoSettingsSchema } from './contracts';
import {
  normalizePhotoPolicy,
  DEFAULT_PHOTO_POLICY,
  planPhotoMix,
  studioMediaLabel,
} from './photo-policy';

/**
 * Regression: production hotfix 2026-09-22 — saving V4.1 PHOTO settings
 * wrote creativeV4.photo, and the STRICT v4PolicySchema (unknown key
 * 'photo') crashed every getV4Policy() consumer, including the /admin/settings
 * server render (digest 956283830). These tests pin the exact persisted
 * production shapes so schema drift can never crash the page again.
 */

const PERSISTED_PROD = {
  photo: {
    enabled: true,
    maxPhotoPerBatch: 2,
    runwayBudgetCapUsd: 0.5,
    maxRunwayPurchasesPerBatch: 2,
  },
  critic: true,
  grammar: true,
  dailyUsd: 1,
  director: true,
  monthlyUsd: 20,
  perRequestUsd: 0.05,
  maxCriticPasses: 2,
  maxRepairPasses: 1,
  explorationShare: 0.3,
  directionsPerBatch: 12,
  maxDirectorCallsPerBatch: 1,
};

describe('v4PolicySchema × persisted V4.1 PHOTO configurations', () => {
  it('EXACT production configuration that crashed Settings now parses', () => {
    const parsed = v4PolicySchema.parse(PERSISTED_PROD);
    expect(parsed.photo).toEqual({
      enabled: true,
      maxPhotoPerBatch: 2,
      maxRunwayPurchasesPerBatch: 2,
      runwayBudgetCapUsd: 0.5,
    });
    expect(parsed.grammar).toBe(true);
    expect(parsed.critic).toBe(true);
    expect(parsed.director).toBe(true);
  });

  it('pre-V4.1 settings with NO photo node parse with safe defaults', () => {
    const parsed = v4PolicySchema.parse({ grammar: true, director: true, critic: true });
    expect(parsed.photo).toEqual({
      enabled: false,
      maxPhotoPerBatch: 2,
      maxRunwayPurchasesPerBatch: 2,
      runwayBudgetCapUsd: 0.5,
    });
  });

  it('empty/absent settings parse to fully-default policy', () => {
    expect(v4PolicySchema.parse({}).photo.enabled).toBe(false);
  });

  it('PHOTO enabled with valid max/cap parses; invalid values are operator-readable errors', () => {
    expect(
      v4PolicySchema.parse({
        photo: {
          enabled: true,
          maxPhotoPerBatch: 1,
          maxRunwayPurchasesPerBatch: 1,
          runwayBudgetCapUsd: 0.02,
        },
      }).photo.enabled,
    ).toBe(true);
    const bad = (() => {
      try {
        v4PolicySchema.parse({ photo: { enabled: true, maxPhotoPerBatch: 5 } });
        return null;
      } catch (e) {
        return e as z.ZodError;
      }
    })();
    expect(bad).not.toBeNull();
    expect(bad!.issues.some((i) => i.path.join('.').startsWith('photo'))).toBe(true);
  });

  it('schema stays STRICT about unknown keys (drift surfaces instead of silently passing)', () => {
    expect(() => v4PolicySchema.parse({ surprise: 1 })).toThrow();
  });

  it('unrelated ads/analytics/V4 values survive a photo save round-trip', () => {
    const round = v4PolicySchema.parse({ ...PERSISTED_PROD, photo: { enabled: false } });
    expect(round.monthlyUsd).toBe(20);
    expect(round.explorationShare).toBe(0.3);
    expect(round.photo.enabled).toBe(false);
  });
});

describe('policy consumers tolerate provider/pricing states', () => {
  it('photoSettingsSchema + normalizePhotoPolicy agree on defaults', () => {
    expect(photoSettingsSchema.parse({})).toEqual(DEFAULT_PHOTO_POLICY);
    expect(normalizePhotoPolicy(undefined)).toEqual(DEFAULT_PHOTO_POLICY);
    expect(normalizePhotoPolicy({ enabled: 'yes' })).toEqual(DEFAULT_PHOTO_POLICY);
  });

  it('planning/labels work for unconfigured and configured Runway alike', () => {
    const enabled = { ...DEFAULT_PHOTO_POLICY, enabled: true };
    const unconfigured = planPhotoMix(
      {
        policy: enabled,
        candidates: [{ id: 'a', photoSuitable: true }],
        runwayAvailable: false,
        costPerPurchaseUsd: 0.01,
      },
      6,
    );
    expect(unconfigured.photoIds).toEqual([]);
    expect(unconfigured.reason).toContain('Runway unavailable');
    const configured = planPhotoMix(
      {
        policy: enabled,
        candidates: [
          { id: 'a', photoSuitable: true },
          { id: 'b', photoSuitable: true },
        ],
        runwayAvailable: true,
        costPerPurchaseUsd: 0.01,
      },
      6,
    );
    expect(configured.photoIds).toHaveLength(2);
    expect(studioMediaLabel(enabled, 'muse_image', 0.01)).toContain('Runway purchases');
    expect(studioMediaLabel({ ...DEFAULT_PHOTO_POLICY }, 'muse_image', 0.01)).toBe('CODE only');
  });
});

describe('v4PolicySchema × palette settings (2026-09-23 Studio/Settings crash)', () => {
  it('EXACT persisted production shape with palettes.enabled=true parses (digest 2564575742 regression)', () => {
    const persisted = {
      palettes: {
        enabled: true,
        certifiedPool: [
          'sage',
          'forest',
          'terracotta',
          'butter',
          'slate',
          'rose',
          'navy',
          'navygold',
          'burgundy',
          'teal',
          'tealrust',
          'chocolate',
          'slateblue',
          'olive',
          'charcoal',
          'mustard',
          'dustyblue',
          'plum',
          'espresso',
          'midnight',
          'sandstone',
        ],
      },
      photo: {
        enabled: true,
        maxPhotoPerBatch: 2,
        runwayBudgetCapUsd: 0.5,
        maxRunwayPurchasesPerBatch: 2,
      },
      critic: true,
      grammar: true,
      director: true,
      dailyUsd: 1,
      monthlyUsd: 20,
      perRequestUsd: 0.05,
      maxCriticPasses: 2,
      maxRepairPasses: 1,
      explorationShare: 0.3,
      directionsPerBatch: 12,
      maxDirectorCallsPerBatch: 1,
    };
    const parsed = v4PolicySchema.parse(persisted);
    expect(parsed.palettes.enabled).toBe(true);
    expect(parsed.palettes.certifiedPool).toHaveLength(21);
    expect(parsed.photo.enabled).toBe(true);
  });

  it('settings without palettes parse to disabled defaults', () => {
    expect(v4PolicySchema.parse({ grammar: true }).palettes).toEqual({
      enabled: false,
      certifiedPool: [],
    });
  });

  it('invalid palette shapes surface as operator-readable issues, not page crashes', () => {
    const bad = (() => {
      try {
        v4PolicySchema.parse({ palettes: { enabled: 'yes' } });
        return null;
      } catch (e) {
        return e as z.ZodError;
      }
    })();
    expect(bad?.issues.some((i) => i.path.join('.').startsWith('palettes'))).toBe(true);
  });
});
