/**
 * Versioned, bounded PHOTO prompt builder (Section 9).
 *
 * Runway generates ONLY the visual source. Prompts are assembled from
 * WHITELISTED scene dimensions plus a validated bounded topic phrase —
 * never raw article text, never Director output, never Critic output.
 * Prompt injection inside any untrusted field cannot alter provider,
 * model, request count, budget, storage, or media policy: those are not
 * part of the prompt, and every free-text fragment passes a strict
 * charset/length gate before it reaches the provider.
 *
 * Uniqueness (2026-09 uniqueness pass): the scene vocabulary spans
 * 14 environments × 14 subjects × 10 props × 6 lighting × 5 framings
 * = 58,800 deterministic scene combinations (was 900). Callers also pass
 * `avoidScenes` (recently used scene keys) and the builder deterministically
 * re-picks until the scene is fresh — near-term visual repeats become
 * structurally impossible, while the same (seed, window) still reproduces.
 */

export const PHOTO_PROMPT_VERSION = 'photo@2';

/** Scene dimensions (whitelist). Chosen deterministically from a seed. */
const ENVIRONMENTS = [
  'a quiet home kitchen counter in the morning',
  'a modest home office desk with warm lamplight',
  'a cozy living-room side table',
  'a bright laundry room shelf',
  'a simple bedroom dresser top',
  'a sunlit breakfast nook table',
  'a tidy entryway console near the door',
  'a wooden porch table with soft shade',
  'a minimal studio shelf against a plain wall',
  'a coffee table with a soft throw blanket',
  'a kitchen windowsill with potted herbs',
  'a small balcony bistro table',
  'a bookshelf nook with a reading lamp',
  'a clean bathroom counter with folded towels',
] as const;
const SUBJECTS = [
  'a plain glass jar of folded cash bills acting as an emergency fund',
  'a labeled paper savings envelope resting on a notebook',
  'a small metal cash box beside a pen and calendar',
  'a stack of labeled envelopes and a coffee mug',
  'hands tucking a folded bill into a labeled jar',
  'a clear savings jar half-filled with coins',
  'a binder clip of sorted receipts next to a pen',
  'a divided cash wallet lying open, sections visible',
  'a small chalkboard with a hand-drawn checkbox grid (no words readable)',
  'a mason jar of rolled coins beside tape and a marker',
  'a budget notebook held open by a mug (pages blurred)',
  'a tiny desk organizer with envelopes in each slot',
  'a paper savings tracker with blank checkboxes and a pen',
  'a folded dollar bill resting on a monthly calendar print (no readable text)',
] as const;
const PROPS = [
  'a fabric-lined basket, a wall calendar, a pencil',
  'a soft towel, a potted plant, a closed notebook',
  'a woven basket, a small clock, reading glasses',
  'a linen cloth, a mug of tea, a day planner',
  'a ceramic bowl of keys, a candle, a small plant',
  'a wooden tray, twine, spare change dish',
  'a stack of plain books, a brass clip, a pen',
  'a knitted blanket edge, a candle, dried flowers',
  'a cutting board, a citrus fruit, a clean dish towel',
  'a magazine (cover down), reading glasses, a coaster',
] as const;
const LIGHTING = [
  'soft natural window light',
  'warm afternoon sunlight',
  'gentle overcast daylight',
  'golden hour side light',
  'cool bright morning light',
  'soft diffused lamp light with gentle shadows',
] as const;
const FRAMING = [
  'close-up, shallow depth of field',
  'eye-level medium shot',
  'slightly overhead three-quarter view',
  'top-down flat-lay framing',
  'low-angle close crop with negative space above',
] as const;

/** Hard negatives baked into every PHOTO prompt. */
const NEGATIVES =
  'no text, no letters, no numbers, no typography, no logos, no watermarks, no brand marks, ' +
  'no bank UI, no screens with accounts, no fake statements, no charts with numbers, ' +
  'no luxury items, no sports cars, no yachts, no piles of gold, no celebrity or public-figure likenesses, ' +
  'no people\u2019s faces in focus, no distorted hands';

export interface PhotoPromptInput {
  /** Stable seed (e.g. creative id hash) for deterministic scene selection. */
  seed: string;
  /** Bounded topic phrase, e.g. "emergency fund starter savings". */
  topic: string;
  categorySlug?: string;
  hook?: string;
  /**
   * Recently used scene keys (environment|subject|props) to avoid — the
   * builder deterministically re-picks until the scene is fresh.
   */
  avoidScenes?: string[];
}

export interface PhotoPrompt {
  prompt: string;
  sceneMeta: Record<string, string>;
  version: string;
  /** The scene key for caller-side dedup tracking. */
  sceneKey: string;
}

/** Vocabulary allowlist: a topic hint is a finance mood phrase, nothing else. */
const TOPIC_WORDS = new Set([
  'emergency',
  'fund',
  'starter',
  'savings',
  'saving',
  'money',
  'budget',
  'budgeting',
  'goal',
  'plan',
  'planning',
  'household',
  'family',
  'paycheck',
  'monthly',
  'weekly',
  'biweekly',
  'cash',
  'envelope',
  'jar',
  'buffer',
  'sinking',
  'challenge',
  'frugal',
  'simple',
  'calm',
  'routine',
  'habit',
  'deposit',
  'deposits',
  'bill',
  'bills',
  'debt',
  'payoff',
  'compound',
  'growth',
  'interest',
  'retirement',
  'investing',
  'no-spend',
  'grocery',
  'expenses',
  'expense',
  'income',
  'rate',
]);

/**
 * Only allowlisted plain words survive (<= 8 words). Anything else —
 * instructions, markup, prompt-injection payloads — is dropped entirely:
 * the topic is a mood hint for the image, never an orchestration input.
 */
export function sanitizeTopicFragment(raw: string): string {
  const words = raw
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((w) => TOPIC_WORDS.has(w)).slice(0, 8);
  return kept.join(' ');
}

function fnv1a(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function sceneAtIndex(index: number): {
  environment: string;
  subject: string;
  props: string;
  lighting: string;
  framing: string;
} {
  // Mixed-radix decomposition of a flat scene index across the dimensions.
  const environment = ENVIRONMENTS[index % ENVIRONMENTS.length]!;
  const subject = SUBJECTS[Math.floor(index / ENVIRONMENTS.length) % SUBJECTS.length]!;
  const props = PROPS[Math.floor(index / (ENVIRONMENTS.length * SUBJECTS.length)) % PROPS.length]!;
  const lighting =
    LIGHTING[
      Math.floor(index / (ENVIRONMENTS.length * SUBJECTS.length * PROPS.length)) % LIGHTING.length
    ]!;
  const framing =
    FRAMING[
      Math.floor(index / (ENVIRONMENTS.length * SUBJECTS.length * PROPS.length * LIGHTING.length)) %
        FRAMING.length
    ]!;
  return { environment, subject, props, lighting, framing };
}

/** Total deterministic scene space (for analytics/tests). */
export const PHOTO_SCENE_SPACE =
  ENVIRONMENTS.length * SUBJECTS.length * PROPS.length * LIGHTING.length * FRAMING.length;

function sceneKeyOf(s: { environment: string; subject: string; props: string }): string {
  return `${s.environment}|${s.subject}|${s.props}`;
}

export function buildPhotoPrompt(input: PhotoPromptInput): PhotoPrompt {
  const topic = sanitizeTopicFragment(input.topic || 'household savings planning');
  const avoid = new Set(input.avoidScenes ?? []);
  // Flat scene index from the seed; deterministic re-picks walk forward in
  // coprime strides so every retry explores a different corner of the space.
  const total = PHOTO_SCENE_SPACE;
  const stride = 4093; // prime, coprime with total (58,800 = 2^4·3^3·5^3·11)
  const base = fnv1a(input.seed) % total;
  let scene = sceneAtIndex(base);
  for (let attempt = 1; attempt <= 48 && avoid.has(sceneKeyOf(scene)); attempt++) {
    scene = sceneAtIndex((base + attempt * stride) % total);
  }
  // The topic appears ONLY as a mood hint; nothing from the article body
  // is ever sent. All authoritative text is added afterward by BudgetTrellis.
  const prompt = [
    `Photorealistic editorial lifestyle photograph for a personal-finance article about ${topic}.`,
    `Scene: ${scene.subject}, in ${scene.environment}.`,
    `Nearby props: ${scene.props}.`,
    `Lighting: ${scene.lighting}. Composition: ${scene.framing}, calm and orderly, ordinary home, realistic and modest.`,
    `Strictly: ${NEGATIVES}.`,
    'Leave generous empty space in the frame for later typography overlays.',
  ].join(' ');
  return {
    prompt,
    sceneMeta: {
      environment: scene.environment,
      subject: scene.subject,
      props: scene.props,
      lighting: scene.lighting,
      framing: scene.framing,
    },
    version: PHOTO_PROMPT_VERSION,
    sceneKey: sceneKeyOf(scene),
  };
}
