import { describe, expect, it } from 'vitest';
import { isValidSlug, slugify } from './slugify';

describe('slugify', () => {
  it('converts typical article titles', () => {
    expect(slugify('How to Save $5,000 in a Year')).toBe('how-to-save-5000-in-a-year');
    expect(slugify('50/30/20 Budget Examples')).toBe('503020-budget-examples');
    expect(slugify('30-Day No-Spend Challenge!')).toBe('30-day-no-spend-challenge');
  });

  it('handles percentages and currency symbols safely', () => {
    expect(slugify('Save 20% Faster')).toBe('save-20-percent-faster');
    expect(slugify('$3,000 Savings Challenge')).toBe('3000-savings-challenge');
  });

  it('transliterates accents', () => {
    expect(slugify('Café budget')).toBe('cafe-budget');
    expect(slugify('Señor savings')).toBe('senor-savings');
  });

  it('collapses whitespace and hyphens', () => {
    expect(slugify('a   b\t c')).toBe('a-b-c');
    expect(slugify('a--b__c')).toBe('a-b-c');
  });

  it('caps length and trims trailing hyphens', () => {
    const long = 'a'.repeat(200);
    expect(slugify(long)).toHaveLength(80);
    expect(slugify('word ' + 'x'.repeat(100)).endsWith('-')).toBe(false);
  });

  it('returns empty for symbol-only input (percent spelled out)', () => {
    expect(slugify('$ !!!')).toBe('');
    expect(slugify('%')).toBe('percent');
  });
});

describe('isValidSlug', () => {
  it('accepts good slugs', () => {
    expect(isValidSlug('how-to-save-5000-in-a-year')).toBe(true);
    expect(isValidSlug('a')).toBe(true);
  });

  it('rejects bad slugs', () => {
    expect(isValidSlug('')).toBe(false);
    expect(isValidSlug('Has-Capitals')).toBe(false);
    expect(isValidSlug('with space')).toBe(false);
    expect(isValidSlug('with$sign')).toBe(false);
    expect(isValidSlug('double--hyphen')).toBe(false);
    expect(isValidSlug('a'.repeat(81))).toBe(false);
  });
});
