import { z } from 'zod';

/** Read the canonical persisted visual payload, not partial generation audit metadata. */
export function readArtifactReview(data: unknown) {
  const record = data as { artifact?: unknown; presentation?: unknown } | null;
  const value = record?.artifact as
    | {
        id?: unknown;
        kind?: unknown;
        purpose?: unknown;
        articleIdentity?: unknown;
        sources?: unknown;
        continuation?: { label?: unknown; blockIndices?: unknown };
        payload?: unknown;
      }
    | undefined;
  if (
    !value ||
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    typeof value.kind !== 'string' ||
    typeof value.purpose !== 'string' ||
    typeof value.articleIdentity !== 'string' ||
    !value.articleIdentity.trim() ||
    !Array.isArray(value.sources) ||
    value.sources.length === 0 ||
    !value.sources.every(
      (source) =>
        source &&
        typeof source === 'object' &&
        Number.isInteger(source.blockIndex) &&
        source.blockIndex >= 0 &&
        typeof source.hash === 'string' &&
        source.hash.trim().length > 0,
    ) ||
    typeof value.continuation?.label !== 'string' ||
    !Array.isArray(value.continuation.blockIndices) ||
    value.continuation.blockIndices.length === 0 ||
    !value.continuation.blockIndices.every((index) => Number.isInteger(index) && Number(index) >= 0)
  )
    return null;
  return {
    id: value.id,
    kind: value.kind,
    purpose: value.purpose,
    articleIdentity: value.articleIdentity,
    sources: value.sources as { blockIndex: number; hash: string }[],
    continuation: {
      label: value.continuation.label,
      blockIndices: value.continuation.blockIndices as number[],
    },
    presentation: typeof record?.presentation === 'string' ? record.presentation : 'Unavailable',
  };
}

/** Concise persisted content evidence; not an inferred quality or approval verdict. */
export function artifactVisibleValue(data: unknown): string | null {
  const payload = (data as { artifact?: { payload?: Record<string, unknown> } } | null)?.artifact
    ?.payload;
  if (!payload) return null;
  const parts: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (parts.length >= 5 || depth > 4) return;
    if (typeof value === 'string' && value.trim()) parts.push(value.trim());
    else if (Array.isArray(value)) value.slice(0, 5).forEach((item) => visit(item, depth + 1));
    else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (
          [
            'sourceText',
            'facts',
            'hash',
            'sourceOperation',
            'sourceOperationError',
            'planSource',
          ].includes(key)
        )
          continue;
        visit(item, depth + 1);
      }
    }
  };
  visit(payload, 0);
  return parts.length ? [...new Set(parts)].join(' · ').slice(0, 350) : null;
}

/** Audit metadata is optional display evidence, never approval authority. */
export function readArtifactDisplayMetadata(meta: unknown) {
  const text = z.string().optional().catch(undefined);
  const schema = z.object({
    artifactPresentation: z
      .object({
        id: text,
        visibleValue: text,
        saveReason: text,
        openReason: text,
        selectionReasons: z.array(z.string()).optional().catch(undefined),
      })
      .optional()
      .catch(undefined),
    artifactNovelty: z
      .object({
        result: text,
        liveRowsChecked: z.number().int().nonnegative().optional().catch(undefined),
      })
      .optional()
      .catch(undefined),
  });
  return schema.catch({}).parse(meta);
}
