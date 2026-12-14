import { isRepairDesign } from '../design-lab/repair-contracts';
/** Production selection admits explicit operator decisions and separately authorized repair-design certifications whose canonical
 * reference design identity still matches. Pending Golden reworks are excluded. */
import { GOLDEN_RECIPES, goldenFamily, goldenDesignApproved } from './golden-recipes';
export const CERTIFIED_RECIPE_IDS: readonly string[] = Object.freeze(
  GOLDEN_RECIPES.filter((r) => goldenDesignApproved(goldenFamily(r.id)!)).map((r) => r.id),
);

/** Repair expansion does not silently enlarge the one-call Director prompt envelope.
 * Generation keeps its reviewed eight-slot vocabulary; repair can use all certified ids. */
export const DIRECTOR_RECIPE_IDS = Object.freeze(
  CERTIFIED_RECIPE_IDS.filter((id) => !isRepairDesign(goldenFamily(id)!)),
);
