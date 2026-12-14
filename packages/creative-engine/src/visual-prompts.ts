/**
 * Structured visual prompt builder for AI-assisted (Runway) source imagery.
 *
 * CRITICAL RULE (F5): the AI produces BACKGROUND/SCENE imagery only. All
 * typography, financial figures, CTAs, and branding are overlaid by the
 * deterministic Creative Engine — AI imagery never renders text.
 *
 * Scene diversity (Phase 6): environments, framings, props, lighting, and
 * composition are selected DETERMINISTICALLY from the concept seed, so
 * identical concepts re-request identically (fingerprint cache) while a
 * batch of different concepts gets visibly different scenes. The chosen
 * dimensions are returned as metadata for analytics.
 */

export interface VisualPromptInput {
  articleTitle: string;
  headline: string;
  angle: string;
  strategy: string; // e.g. RUNWAY_LIFESTYLE | RUNWAY_EDITORIAL | RUNWAY_OBJECT_SCENE
}

export interface VisualPromptResult {
  prompt: string;
  sceneMeta: {
    environment: string;
    framing: string;
    props: string;
    lighting: string;
    composition: string;
  };
}

const ENVIRONMENTS = [
  'kitchen table in a bright modest apartment',
  'small apartment desk by a window',
  'bedroom desk with soft morning light',
  'cafe table with a laptop and notebook',
  'tidy home office corner',
  'living room side table, lived-in and warm',
  'entryway planning station with a wall calendar',
  'sunlit breakfast nook with a carafe of coffee',
  'balcony bistro table on a calm morning',
  'bookshelf nook with a warm reading lamp',
];

const FRAMINGS = [
  'hands-only close view mid-action',
  'over-the-shoulder view of someone planning',
  'object-only still life, no people',
  'wide lifestyle scene with natural depth',
  'close editorial crop on the work surface',
  'top-down flat lay',
  'low-angle close crop with space above',
  'three-quarter view across the table',
];

const PROPS = [
  'cash envelopes and a pen',
  'open notebook with handwritten rows and a pen',
  'laptop and a printed budget sheet',
  'wall calendar with a few circled dates',
  'phone showing a banking app homescreen shape (blurred, no readable text)',
  'desktop calculator and receipts',
  'glass jar with a few folded bills',
  'sticky notes on the table edge',
  'a divided cash wallet lying open',
  'a clear jar of rolled coins',
  'a savings tracker card with blank checkboxes and a pen',
  'twine, spare change dish, and a small plant',
];

const LIGHTING = [
  'morning daylight through a window',
  'soft afternoon light',
  'warm evening practical lamp light',
  'neutral editorial studio light',
  'golden hour side light',
  'gentle overcast daylight',
];

const COMPOSITIONS = [
  'clear negative space on the upper left for typography',
  'clear negative space on the upper right for typography',
  'quiet negative space across the top third for typography',
  'subject centered with generous clean margins',
];

const STRATEGY_DIRECTIONS: Record<string, string> = {
  RUNWAY_LIFESTYLE:
    'natural lifestyle photograph of a young adult in a real moment of calm money management',
  RUNWAY_EDITORIAL:
    'clean editorial still-life composition, magazine quality, soft directional light',
  RUNWAY_OBJECT_SCENE: 'focused object scene with a clear hero subject and shallow depth of field',
  RUNWAY_DESK_SCENE: 'inviting desk scene that communicates a deliberate money routine',
  RUNWAY_MONEY_ROUTINE:
    'documentary-style photograph of a repeatable personal finance habit in progress',
  RUNWAY_HOME_BUDGETING: 'warm at-home budgeting scene that feels achievable and unstaged',
};

/** Deterministic seed from the concept so identical concepts re-request identically (F13). */
function seedFrom(input: VisualPromptInput): number {
  let h = 0;
  for (const ch of `${input.articleTitle}|${input.headline}|${input.angle}`)
    h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h;
}

export function buildVisualPrompt(input: VisualPromptInput): string {
  return buildVisualPromptWithScene(input).prompt;
}

export interface SceneDimensions {
  environment: string;
  framing: string;
  props: string;
  lighting: string;
  composition: string;
}

function sceneForSeed(input: VisualPromptInput, h: number): SceneDimensions {
  const environment = ENVIRONMENTS[h % ENVIRONMENTS.length]!;
  const framing = FRAMINGS[(h >> 3) % FRAMINGS.length]!;
  const props = PROPS[(h >> 6) % PROPS.length]!;
  const lighting = LIGHTING[(h >> 9) % LIGHTING.length]!;
  // Lifestyle scenes overlay a top-heavy headline; others vary composition.
  const composition =
    input.strategy === 'RUNWAY_LIFESTYLE'
      ? COMPOSITIONS[2]!
      : COMPOSITIONS[(h >> 12) % COMPOSITIONS.length]!;
  return { environment, framing, props, lighting, composition };
}

/**
 * Build the prompt AND return the selected scene dimensions (analytics).
 *
 * `recentScenes` is an editorial-diversity window: when the deterministic
 * pick repeats a recently used scene (same environment+framing+props combo
 * — the "woman + calculator + desk every Pin" failure mode), later seed
 * offsets are tried until the scene is fresh. Deterministic for a given
 * (concept, window) pair — identical inputs still produce identical scenes.
 */
export function buildVisualPromptWithScene(
  input: VisualPromptInput,
  opts: { recentScenes?: SceneDimensions[] } = {},
): VisualPromptResult {
  const base = seedFrom(input);
  const recent = new Set(
    (opts.recentScenes ?? []).map((s) => `${s.environment}|${s.framing}|${s.props}`),
  );
  let scene = sceneForSeed(input, base);
  for (
    let attempt = 1;
    attempt <= 24 && recent.has(`${scene.environment}|${scene.framing}|${scene.props}`);
    attempt++
  ) {
    scene = sceneForSeed(input, (base + attempt * 7919) % 100003);
  }
  const direction = STRATEGY_DIRECTIONS[input.strategy] ?? STRATEGY_DIRECTIONS['RUNWAY_LIFESTYLE']!;
  const prompt = [
    direction,
    `${scene.framing}, ${scene.environment}, with ${scene.props}`,
    scene.lighting,
    'warm realistic materials, tidy but lived-in, believable home',
    'vertical composition',
    scene.composition,
    'no text, no words, no letters, no numbers, no currency symbols, no charts, no graphs, no readable documents, no logo, no watermark, no ui elements',
  ].join(', ');
  return { prompt, sceneMeta: scene };
}
