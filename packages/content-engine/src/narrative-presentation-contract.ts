import type { ContentPackage } from './content-package';
type Output = NonNullable<ContentPackage['narrativeOutput']>;
type Contract = {
  sourceDesignVersion?: 'package-design@3' | 'package-design@4';
  literalReaderCta: boolean;
  coherentUtilityCopy?: boolean;
  sourceBodySpacing?: boolean;
};
const legacy: Contract = { literalReaderCta: false },
  source3: Contract = { sourceDesignVersion: 'package-design@3', literalReaderCta: false },
  typed3: Contract = { sourceDesignVersion: 'package-design@3', literalReaderCta: true },
  typed4: Contract = { sourceDesignVersion: 'package-design@4', literalReaderCta: true },
  paragraph4: Contract = { ...typed4, coherentUtilityCopy: true };
/** Every admitted authoring version has an explicit presentation contract.
 * Exhaustive typing prevents a new writer silently missing adapter lists.
 * Historical mappings, including the characterized16 omission, stay frozen. */
export const NARRATIVE_PRESENTATION_CONTRACTS = {
  'plain-slot@1': legacy,
  'plain-slot@2': legacy,
  'plain-slot@3': source3,
  'plain-slot@4': typed3,
  'plain-slot@5': typed4,
  'plain-slot@6': typed4,
  'plain-slot@7': typed4,
  'plain-slot@8': typed4,
  'plain-slot@9': typed4,
  'plain-slot@10': legacy,
  'plain-slot@11': typed4,
  'plain-slot@12': typed4,
  'plain-slot@13': typed4,
  'plain-slot@14': typed4,
  'plain-slot@15': typed4,
  'plain-slot@16': legacy,
  'plain-slot@17': typed4,
  'plain-slot@18': typed4,
  'plain-slot@19': paragraph4,
  'plain-slot@20': paragraph4,
  'plain-slot@21': paragraph4,
  'plain-slot@22': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@23': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@24': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@25': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@26': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@27': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@28': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@29': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@30': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@31': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@32': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@33': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@34': { ...paragraph4, sourceBodySpacing: true },
  'plain-slot@35': { ...paragraph4, sourceBodySpacing: true },
} satisfies Record<Output, Contract>;
export function narrativePresentationContract(output: Output | undefined): Contract {
  return output ? NARRATIVE_PRESENTATION_CONTRACTS[output] : legacy;
}
