import { describe, expect, it } from 'vitest';
import {
  parseThemePreference,
  resolveTheme,
  DEFAULT_THEME,
  THEME_BOOT_SCRIPT,
  THEME_STORAGE_KEY,
} from './theme';

describe('theme preference model', () => {
  it('valid preferences parse; everything else falls back to system', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('BLUE')).toBe('system');
    expect(parseThemePreference(null)).toBe('system');
    expect(parseThemePreference(undefined)).toBe('system');
    expect(parseThemePreference(42)).toBe('system');
    expect(DEFAULT_THEME).toBe('system');
  });

  it('SYSTEM resolves through prefers-color-scheme; explicit prefs do not', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('pre-paint script is dependency-free, reads the exact storage key, and defaults to system', () => {
    expect(THEME_BOOT_SCRIPT).toContain(`'${THEME_STORAGE_KEY}'`);
    expect(THEME_BOOT_SCRIPT).toContain('localStorage.getItem');
    expect(THEME_BOOT_SCRIPT).toContain('prefers-color-scheme: dark');
    expect(THEME_BOOT_SCRIPT).toContain("classList.add('dark')");
    // safe fallback: wraps everything in try/catch
    expect(THEME_BOOT_SCRIPT.startsWith('(function(){try{')).toBe(true);
    expect(THEME_BOOT_SCRIPT.includes('catch(e){}})();')).toBe(true);
    // no external calls
    expect(THEME_BOOT_SCRIPT).not.toContain('fetch(');
  });
});
