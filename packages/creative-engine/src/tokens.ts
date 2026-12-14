/**
 * Creative design system.
 *
 * Pinterest creatives use a related but distinct system from the website:
 * same family of colors (off-white, deep greens, warm amber), but higher
 * contrast and larger type for 2:3 mobile rendering. No random colors —
 * every template draws from these controlled palettes.
 */

export interface Palette {
  id: string;
  bg: string;
  bgAlt: string;
  ink: string;
  inkSoft: string;
  accent: string;
  accentDeep: string;
  accentSoft: string;
  panel: string;
  panelBorder: string;
  onAccent: string;
}

export const PALETTES: Record<string, Palette> = {
  sage: {
    id: 'sage',
    bg: '#F6F3EA',
    bgAlt: '#EBE6D6',
    ink: '#22301F',
    inkSoft: '#57624F',
    accent: '#2E5E42',
    accentDeep: '#1F4430',
    accentSoft: '#CFE0CB',
    panel: '#FFFFFF',
    panelBorder: '#DDD6C2',
    onAccent: '#F8F6EE',
  },
  forest: {
    id: 'forest',
    bg: '#1F4430',
    bgAlt: '#173626',
    ink: '#F4F1E4',
    inkSoft: '#BCCBB7',
    accent: '#E9B44C',
    accentDeep: '#DCA94E',
    accentSoft: '#2E5E42',
    panel: '#2A5540',
    panelBorder: '#3C6B52',
    onAccent: '#22301F',
  },
  terracotta: {
    id: 'terracotta',
    bg: '#F8EFE6',
    bgAlt: '#F0E0D2',
    ink: '#3A2A22',
    inkSoft: '#7A6455',
    accent: '#B4552D',
    accentDeep: '#93401F',
    accentSoft: '#F0CDB8',
    panel: '#FFFFFF',
    panelBorder: '#E4D2C4',
    onAccent: '#FDF6EF',
  },
  butter: {
    id: 'butter',
    bg: '#FBF3DB',
    bgAlt: '#F4E8C2',
    ink: '#3B3418',
    inkSoft: '#71683F',
    accent: '#4F6A19',
    accentDeep: '#55731B',
    accentSoft: '#E3EDC8',
    panel: '#FFFFFF',
    panelBorder: '#E0D9B8',
    onAccent: '#FDFBF2',
  },
  slate: {
    id: 'slate',
    bg: '#EEF2F4',
    bgAlt: '#DEE6EA',
    ink: '#1F2A33',
    inkSoft: '#55636E',
    accent: '#2C6E8F',
    accentDeep: '#205670',
    accentSoft: '#C9E0EA',
    panel: '#FFFFFF',
    panelBorder: '#D2DCE1',
    onAccent: '#F2F7F9',
  },
  rose: {
    id: 'rose',
    bg: '#F9EDEA',
    bgAlt: '#F1DDD7',
    ink: '#3A2622',
    inkSoft: '#7A5A52',
    accent: '#9C4A3C',
    accentDeep: '#7E3A2F',
    accentSoft: '#EFCFC7',
    panel: '#FFFFFF',
    panelBorder: '#E5D0C9',
    onAccent: '#FBF3F0',
  },
  // ---------------------------------------------------------------------------
  // V4 curated palette library (2026). Each palette is an intentional
  // editorial finance treatment over the same semantic roles; contrast is
  // machine-certified (v4/palette-certification.ts). MACHINE_VALID only
  // until the operator certifies the production pool.
  // ---------------------------------------------------------------------------
  navy: {
    id: 'navy',
    bg: '#F4F1E8',
    bgAlt: '#E9E4D6',
    ink: '#1C2733',
    inkSoft: '#4E5A68',
    accent: '#27496D',
    accentDeep: '#1B3550',
    accentSoft: '#C9D4E0',
    panel: '#FFFFFF',
    panelBorder: '#D6D0C0',
    onAccent: '#F4F1E8',
  },
  navygold: {
    id: 'navygold',
    bg: '#1F2A3A',
    bgAlt: '#18212E',
    ink: '#F0EBDD',
    inkSoft: '#B4B0A4',
    accent: '#C9A227',
    accentDeep: '#C29833',
    accentSoft: '#2E3C50',
    panel: '#28354A',
    panelBorder: '#3A4A63',
    onAccent: '#1F2A3A',
  },
  burgundy: {
    id: 'burgundy',
    bg: '#F7EFEA',
    bgAlt: '#EFE1D9',
    ink: '#332028',
    inkSoft: '#6E5560',
    accent: '#6D2E3F',
    accentDeep: '#552231',
    accentSoft: '#E3C6CD',
    panel: '#FFFFFF',
    panelBorder: '#DFCCC3',
    onAccent: '#F9F2EE',
  },
  teal: {
    id: 'teal',
    bg: '#F3EEE3',
    bgAlt: '#E7DFCE',
    ink: '#1E2B29',
    inkSoft: '#51615E',
    accent: '#1F5F5B',
    accentDeep: '#174845',
    accentSoft: '#C4D8D3',
    panel: '#FFFFFF',
    panelBorder: '#D3CBB8',
    onAccent: '#F2F0E7',
  },
  tealrust: {
    id: 'tealrust',
    bg: '#F0E7D8',
    bgAlt: '#E4D7C2',
    ink: '#22302E',
    inkSoft: '#57665F',
    accent: '#9E4F26',
    accentDeep: '#8F4523',
    accentSoft: '#E8D3C4',
    panel: '#FFFFFF',
    panelBorder: '#D9CBB6',
    onAccent: '#FBF4EA',
  },
  chocolate: {
    id: 'chocolate',
    bg: '#F3EBDD',
    bgAlt: '#E8DCC8',
    ink: '#2E241B',
    inkSoft: '#66584A',
    accent: '#5C4331',
    accentDeep: '#46321F',
    accentSoft: '#DCCFC0',
    panel: '#FFFFFF',
    panelBorder: '#D6C8B4',
    onAccent: '#F6EFE4',
  },
  slateblue: {
    id: 'slateblue',
    bg: '#F2F1EC',
    bgAlt: '#E4E3DB',
    ink: '#232B36',
    inkSoft: '#586172',
    accent: '#4A6FA5',
    accentDeep: '#37567F',
    accentSoft: '#CBD6E4',
    panel: '#FFFFFF',
    panelBorder: '#D3D2C8',
    onAccent: '#F5F4EF',
  },
  olive: {
    id: 'olive',
    bg: '#F4EFE0',
    bgAlt: '#EAE2CC',
    ink: '#2A2E1E',
    inkSoft: '#5F6549',
    accent: '#6B703F',
    accentDeep: '#525629',
    accentSoft: '#DDE0C4',
    panel: '#FFFFFF',
    panelBorder: '#D8D1BA',
    onAccent: '#F7F3E6',
  },
  charcoal: {
    id: 'charcoal',
    bg: '#F4F2ED',
    bgAlt: '#E7E4DC',
    ink: '#26262A',
    inkSoft: '#5B5B60',
    accent: '#3A3A40',
    accentDeep: '#26262A',
    accentSoft: '#D8D5CC',
    panel: '#FFFFFF',
    panelBorder: '#D6D3CA',
    onAccent: '#F5F3EE',
  },
  mustard: {
    id: 'mustard',
    bg: '#2B2823',
    bgAlt: '#22201C',
    ink: '#F2EDE2',
    inkSoft: '#B7B0A0',
    accent: '#D9A441',
    accentDeep: '#C2953A',
    accentSoft: '#3D3930',
    panel: '#37332C',
    panelBorder: '#4A453B',
    onAccent: '#2B2823',
  },
  dustyblue: {
    id: 'dustyblue',
    bg: '#EFF1EE',
    bgAlt: '#DFE3DE',
    ink: '#25303C',
    inkSoft: '#5A6875',
    accent: '#5C7186',
    accentDeep: '#47596B',
    accentSoft: '#D2DAE2',
    panel: '#FFFFFF',
    panelBorder: '#D2D5CE',
    onAccent: '#F4F6F3',
  },
  plum: {
    id: 'plum',
    bg: '#F5EEF0',
    bgAlt: '#EADFE3',
    ink: '#2E2229',
    inkSoft: '#655560',
    accent: '#5E3D51',
    accentDeep: '#482D3E',
    accentSoft: '#DCCBD2',
    panel: '#FFFFFF',
    panelBorder: '#D9CCD1',
    onAccent: '#F8F1F3',
  },
  espresso: {
    id: 'espresso',
    bg: '#F1E9DE',
    bgAlt: '#E4D7C6',
    ink: '#2C211A',
    inkSoft: '#635349',
    accent: '#7A4A2B',
    accentDeep: '#5F3820',
    accentSoft: '#E0CBBC',
    panel: '#FFFFFF',
    panelBorder: '#D5C7B6',
    onAccent: '#F7F0E7',
  },
  midnight: {
    id: 'midnight',
    bg: '#20293E',
    bgAlt: '#192234',
    ink: '#EDEFF4',
    inkSoft: '#A9B0BF',
    accent: '#8FB3D9',
    accentDeep: '#6E93BC',
    accentSoft: '#2C3852',
    panel: '#2A3450',
    panelBorder: '#3D4A6B',
    onAccent: '#1B2334',
  },
  sandstone: {
    id: 'sandstone',
    bg: '#F6EFE2',
    bgAlt: '#EDE2CD',
    ink: '#322920',
    inkSoft: '#6A5D4D',
    accent: '#95552A',
    accentDeep: '#87512A',
    accentSoft: '#E7D2BC',
    panel: '#FFFFFF',
    panelBorder: '#DCD0BC',
    onAccent: '#FAF4E9',
  },
};

export const PALETTE_IDS = Object.keys(PALETTES);

export function palette(id: string | undefined): Palette {
  return PALETTES[id ?? 'sage'] ?? PALETTES['sage']!;
}

/** Pinterest canvas constants. */
export const CANVAS = {
  width: 1000,
  height: 1500,
  /** Safe margin on all sides (mobile UI crop protection). */
  margin: 70,
  get safeWidth() {
    return this.width - this.margin * 2;
  },
  get safeHeight() {
    return this.height - this.margin * 2;
  },
} as const;

export const FONT = {
  display: `Georgia, 'Times New Roman', 'Liberation Serif', serif`,
  sans: `'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif`,
};

/** Escape text for safe HTML interpolation (creatives render local strings only). */
export function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Subtle trellis-lattice background motif (brand signature). */
export function latticeSvg(p: Palette, opacity = 0.05): string {
  const step = 125;
  const lines: string[] = [];
  for (let x = step; x < CANVAS.width; x += step) {
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${CANVAS.height}"/>`);
  }
  for (let y = step; y < CANVAS.height; y += step) {
    lines.push(`<line x1="0" y1="${y}" x2="${CANVAS.width}" y2="${y}"/>`);
  }
  return `<svg class="lattice" width="${CANVAS.width}" height="${CANVAS.height}" viewBox="0 0 ${CANVAS.width} ${CANVAS.height}" xmlns="http://www.w3.org/2000/svg"><g stroke="${p.ink}" stroke-width="1.5" opacity="${opacity}">${lines.join('')}</g></svg>`;
}

/** Small trellis-sprout brand mark. */
export function brandMarkSvg(p: Palette, size = 44): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
  <rect x="4" y="4" width="40" height="40" rx="10" fill="${p.accent}"/>
  <path d="M24 36 V18" stroke="${p.onAccent}" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M24 24 C24 18 19 15 14 15 C14 21 18 24 24 24 Z" fill="${p.onAccent}"/>
  <path d="M24 21 C24 16 28 13 33 13 C33 19 30 21 24 21 Z" fill="${p.onAccent}" opacity="0.85"/>
</svg>`;
}
