/** Repair-oriented topology candidates. Engineering certification is recorded separately
 * from the historical operator decisions; no pending old design is silently promoted. */
export const REPAIR_DESIGNS = [
  {
    id: 'GOAL_ANNOTATION',
    job: 'EDITORIAL',
    topology: 'annotated focal number with monthly action',
  },
  {
    id: 'GOAL_ACTION_MAP',
    job: 'EDITORIAL',
    topology: 'goal center with contribution and automation evidence',
  },
  {
    id: 'MILESTONE_LADDER',
    job: 'PROGRESS',
    topology: 'ascending quarter staircase with transfer counts',
  },
  {
    id: 'CHECKPOINT_RAIL',
    job: 'PROGRESS',
    topology: 'side rail of quarter checkpoints and monthly anchor',
  },
  { id: 'PROCESS_STAGES', job: 'PROCESS', topology: 'three connected full-width action stages' },
  {
    id: 'DECISION_MATRIX',
    job: 'DECISION',
    topology: 'pay-cycle question and labeled outcome rows',
  },
  { id: 'REFERENCE_STRIP', job: 'REFERENCE', topology: 'cadence amount strip with period counts' },
  {
    id: 'REFERENCE_DIAL',
    job: 'REFERENCE',
    topology: 'goal hub with three labeled contribution spokes',
  },
  {
    id: 'CHECKLIST_PATH',
    job: 'CHECKLIST',
    topology: 'ranked checklist with grounded transfer action',
  },
] as const;
export type RepairDesign = (typeof REPAIR_DESIGNS)[number]['id'];
export const REPAIR_GOLDEN_CONTRACTS = REPAIR_DESIGNS.map((d) => ({
  id: d.id,
  purpose: d.job,
  attention: d.topology,
  dominant: d.topology,
  reading: ['headline', 'facts', 'action'],
  regions: ['HEADLINE', 'CONTENT', 'NEXT_STEP'],
  relationships: d.topology,
  stop: 'Useful grounded information with a distinct reading path.',
  save: 'Article-bound savings plan.',
  capacity: 'Annual USD goal and canonical cadence targets; bounded headline.',
  failures: [
    'clipping',
    'unsupported fact',
    'unclear relationship',
    'same geometry as existing recipe',
  ],
}));
export const isRepairDesign = (id: string): id is RepairDesign =>
  REPAIR_DESIGNS.some((d) => d.id === id);
