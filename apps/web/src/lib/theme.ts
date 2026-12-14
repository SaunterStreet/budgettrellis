/**
 * Theme preference model (LIGHT / DARK / SYSTEM) — shared by public site and
 * admin. SYSTEM follows prefers-color-scheme. The explicit choice persists
 * in localStorage; the resolved theme is applied to <html class="dark"> by
 * a tiny pre-paint inline script in the root layout (no flash, no auth, no
 * analytics).
 */

export const THEME_STORAGE_KEY = 'bt-theme';
export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'system'];

/** Parse any stored value into a valid preference; anything else -> system. */
export function parseThemePreference(raw: unknown): ThemePreference {
  return THEME_PREFERENCES.includes(raw as ThemePreference) ? (raw as ThemePreference) : 'system';
}

export const DEFAULT_THEME: ThemePreference = 'system';

/** Resolve the effective theme (what the page should render) for a preference. */
export function resolveTheme(pref: ThemePreference, systemPrefersDark: boolean): 'light' | 'dark' {
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

/** The pre-paint script: must stay tiny and dependency-free. */
export const THEME_BOOT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var v=localStorage.getItem(k);var p=(v==='light'||v==='dark'||v==='system')?v:'system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');document.documentElement.dataset.themePref=p;}catch(e){}})();`;
