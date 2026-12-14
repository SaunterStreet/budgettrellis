/** Creative families (kept in sync with the Prisma enum by seed/tests). */
export type CreativeFamilyId =
  | 'LISTICLE'
  | 'CALCULATOR'
  | 'CHECKLIST'
  | 'SAVINGS_CHALLENGE'
  | 'CURIOSITY'
  | 'PROBLEM_SOLUTION'
  | 'MISTAKES'
  | 'COMPARISON'
  | 'STEP_BY_STEP'
  | 'NUMBER_HOOK'
  | 'MINIMAL_TYPOGRAPHY'
  | 'INFOGRAPHIC'
  | 'TABLE'
  | 'EDITORIAL'
  | 'ILLUSTRATION';

export const CREATIVE_FAMILIES: CreativeFamilyId[] = [
  'LISTICLE',
  'CALCULATOR',
  'CHECKLIST',
  'SAVINGS_CHALLENGE',
  'CURIOSITY',
  'PROBLEM_SOLUTION',
  'MISTAKES',
  'COMPARISON',
  'STEP_BY_STEP',
  'NUMBER_HOOK',
  'MINIMAL_TYPOGRAPHY',
  'INFOGRAPHIC',
  'TABLE',
  'EDITORIAL',
  'ILLUSTRATION',
];

export type HookType =
  | 'NUMBER'
  | 'QUESTION'
  | 'CURIOSITY'
  | 'BENEFIT'
  | 'PROBLEM'
  | 'HOW_TO'
  | 'LIST'
  | 'WARNING'
  | 'COMPARISON'
  | 'CHALLENGE';

export interface CreativeNumber {
  value: string;
  label: string;
}

/** Treatment is visual art direction, never structural recipe identity. */
export interface VisualTreatment {
  id: 'budgettrellis@1';
  palette: 'sage';
  typography: 'budgettrellis-approved';
  surface: 'flat-paper';
  line: 'semantic';
  illustration: 'vector';
}
export interface CreativeConceptData {
  artifact?: import('./artifact/model').VisualArtifact;
  artifactArticle?: import('./artifact/model').ArtifactArticle;
  presentation?: 'OBJECT' | 'REFERENCE';
  /** Offline relationship compiler pilot; normal generation never selects it. */
  relationshipScene?: import('./v4/concept/relational-scene').RelationshipSelection;
  golden?: {
    designVersion: 'golden@1';
    goalDollars: number;
    context: 'savings' | 'emergency' | 'bills';
    treatmentId: VisualTreatment['id'];
  };
  recipeId?: string;
  grammarVersion?: string;
  badge?: string;
  items?: string[];
  numbers?: CreativeNumber[];
  rows?: [string, string][];
  progress?: { label: string; percent: number }[];
  bigValue?: string;
  caption?: string;
  vs?: { left: string; right: string; leftLabel: string; rightLabel: string; verdict: string };
  /** AI-assisted source imagery: data-URI embedded so renders are self-contained. */
  backgroundImage?: string;
  /** Visual strategy that produced this creative (CODE_* or RUNWAY_*). */
  visualStrategy?: string;
  /** CODE vs RUNWAY visual mode (learning metadata). */
  visualMode?: 'CODE' | 'RUNWAY';
  /** Intentional density class for batch diversity + learning. */
  density?: 'LOW' | 'MEDIUM' | 'HIGH';
  /** Scroll-stop mechanism classification (learning metadata). */
  scrollStopMechanism?: string;
  /** Runway scene dimensions used for the background (learning metadata). */
  sceneMeta?: Record<string, string>;
  /** V4.3 concept layer: the validated ConceptPlan carried by the spec. */
  concept?: unknown;
  /** V4.3: deterministic fact-sheet snapshot the plan renders against. */
  facts?: unknown;
  /** V4.3: information topology of the concept (semantic QA key). */
  topology?: string;
  /** V4.3: composition archetype of the concept. */
  composition?: string;
  /** V4.3: per-article variation salt for in-territory micro-layout. */
  conceptSalt?: string;
}

/** Everything needed to render one Pin — deterministic, serializable. */
export interface CreativeSpec {
  family: CreativeFamilyId;
  templateKey: string;
  layout: string;
  hookType: HookType;
  headline: string;
  subtitle: string;
  cta: string;
  data: CreativeConceptData;
  palette: string;
}

export interface ConceptInput {
  title: string;
  slug: string;
  categoryName: string;
  /** Headings/lists extracted from the article for content-grounded items. */
  articleItems?: string[];
  /** Goal figures for topics that contain them ("Save $5,000 in a year"). */
  goal?: { goalDollars: number; months: number } | null;
}
