'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Block } from '@budgettrellis/content-engine';
import { saveManualEditAction } from '@/app/actions/articles';

/**
 * Structured block-by-block article editor (manual fallback for QA issues
 * the operator prefers to fix personally). Editable: title, excerpt, SEO
 * fields, and the safe text fields of each block. Calculators keep their id
 * (select from the known set), example/check math and image sources are
 * read-only (deterministic territory), and there is intentionally no raw
 * HTML anywhere — the server re-validates the canonical block schema.
 */

const CALCULATOR_IDS = ['savings-goal', 'fifty-thirty-twenty', 'emergency-fund', 'weekly-savings'];
const inputCls =
  'w-full rounded border border-line-soft px-2 py-1.5 text-sm text-fg focus:border-brand focus:outline-none';
const labelCls = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-fg-muted';

type EditorBlock = Block;

export function ArticleEditor({
  articleId,
  revisionVersion,
  initial,
}: {
  articleId: string;
  revisionVersion: number;
  initial: {
    title: string;
    excerpt: string;
    seoTitle: string;
    seoDescription: string;
    blocks: Block[];
  };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(initial.title);
  const [excerpt, setExcerpt] = useState(initial.excerpt);
  const [seoTitle, setSeoTitle] = useState(initial.seoTitle);
  const [seoDescription, setSeoDescription] = useState(initial.seoDescription);
  const [blocks, setBlocks] = useState<EditorBlock[]>(
    initial.blocks.map((b) => JSON.parse(JSON.stringify(b))),
  );

  const updateBlock = (index: number, next: EditorBlock) => {
    setBlocks((prev) => prev.map((b, i) => (i === index ? next : b)));
  };
  const removeBlock = (index: number) => setBlocks((prev) => prev.filter((_, i) => i !== index));
  const moveBlock = (index: number, delta: number) => {
    setBlocks((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [b] = copy.splice(index, 1);
      copy.splice(target, 0, b!);
      return copy;
    });
  };

  const save = () => {
    setError(null);
    const fd = new FormData();
    fd.set('articleId', articleId);
    fd.set('expectedRevisionVersion', String(revisionVersion));
    fd.set('title', title);
    fd.set('excerpt', excerpt);
    fd.set('seoTitle', seoTitle);
    fd.set('seoDescription', seoDescription);
    fd.set('blocks', JSON.stringify(blocks));
    start(async () => {
      const result = await saveManualEditAction(fd);
      if (!result.ok) {
        setError(result.reason ?? 'Save failed.');
        return;
      }
      router.push(`/admin/articles/${articleId}`);
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line-soft bg-surface p-5 shadow-soft space-y-4">
        <p className="font-semibold text-fg">Article fields</p>
        <div>
          <label className={labelCls}>Title (8–200 chars)</label>
          <input
            className={inputCls}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
          />
        </div>
        <div>
          <label className={labelCls}>Excerpt (50–300 chars, shown in lists)</label>
          <textarea
            className={inputCls}
            rows={2}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            maxLength={300}
          />
          <p className="mt-1 text-[11px] text-fg-muted">{excerpt.trim().length} chars</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>SEO title (optional)</label>
            <input
              className={inputCls}
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              maxLength={120}
            />
          </div>
          <div>
            <label className={labelCls}>SEO description (50–320 chars)</label>
            <textarea
              className={inputCls}
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              maxLength={320}
            />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <p className="font-semibold text-fg">Content blocks ({blocks.length})</p>
        {blocks.map((b, i) => (
          <div key={i} className="rounded-xl border border-line-soft bg-surface p-4 shadow-soft">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="rounded bg-surface-alt px-1.5 py-0.5 text-[10px] font-bold uppercase text-fg-muted">
                #{i} {b.type}
              </span>
              <span className="flex gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => moveBlock(i, -1)}
                  disabled={i === 0}
                  className="rounded border border-line-soft px-1.5 py-0.5 hover:border-brand disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveBlock(i, 1)}
                  disabled={i === blocks.length - 1}
                  className="rounded border border-line-soft px-1.5 py-0.5 hover:border-brand disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => removeBlock(i)}
                  className="rounded border border-line-soft px-1.5 py-0.5 text-danger-warm hover:border-danger-warm"
                >
                  remove
                </button>
              </span>
            </div>
            <BlockFields block={b} onChange={(next) => updateBlock(i, next)} />
          </div>
        ))}
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-warning/15 px-3 py-2 text-sm font-medium text-warn"
        >
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className="admin-btn-primary">
          {pending ? 'Saving…' : 'Save as new revision'}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          disabled={pending}
          className="text-sm text-fg-muted hover:text-fg"
        >
          Cancel
        </button>
        <span className="text-xs text-fg-muted">
          Saving keeps v{revisionVersion} intact and marks QA as stale.
        </span>
      </div>
    </div>
  );
}

function BlockFields({
  block,
  onChange,
}: {
  block: EditorBlock;
  onChange: (next: EditorBlock) => void;
}) {
  switch (block.type) {
    case 'heading':
      return (
        <div className="grid gap-3 sm:grid-cols-[1fr_100px]">
          <div>
            <label className={labelCls}>Heading text</label>
            <input
              className={inputCls}
              value={block.text}
              onChange={(e) => onChange({ ...block, text: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Level</label>
            <select
              className={inputCls}
              value={block.level}
              onChange={(e) => onChange({ ...block, level: Number(e.target.value) === 3 ? 3 : 2 })}
            >
              <option value={2}>h2</option>
              <option value={3}>h3</option>
            </select>
          </div>
        </div>
      );
    case 'paragraph':
      return (
        <div>
          <label className={labelCls}>
            Paragraph text (internal links as [label](/article/slug) are allowed)
          </label>
          <textarea
            className={inputCls}
            rows={4}
            value={block.text}
            onChange={(e) => onChange({ ...block, text: e.target.value })}
          />
        </div>
      );
    case 'list':
      return (
        <div className="space-y-2">
          <label className={labelCls}>Items (one per line)</label>
          <textarea
            className={inputCls}
            rows={Math.min(10, Math.max(3, block.items.length + 1))}
            value={block.items.join('\n')}
            onChange={(e) =>
              onChange({
                ...block,
                items: e.target.value
                  .split('\n')
                  .map((s) => s.trimStart())
                  .filter((s) => s.length > 0),
              })
            }
          />
          <label className="flex items-center gap-2 text-xs text-fg">
            <input
              type="checkbox"
              checked={block.ordered}
              onChange={(e) => onChange({ ...block, ordered: e.target.checked })}
            />
            ordered list
          </label>
        </div>
      );
    case 'table':
      return (
        <div className="space-y-2">
          <div>
            <label className={labelCls}>Caption</label>
            <input
              className={inputCls}
              value={block.caption ?? ''}
              onChange={(e) => onChange({ ...block, caption: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Columns (one per line)</label>
            <textarea
              className={inputCls}
              rows={Math.max(2, block.columns.length)}
              value={block.columns.join('\n')}
              onChange={(e) =>
                onChange({
                  ...block,
                  columns: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>
          <div>
            <label className={labelCls}>Rows (cells separated by |)</label>
            <textarea
              className={inputCls}
              rows={Math.min(12, Math.max(2, block.rows.length))}
              value={block.rows.map((r) => r.join(' | ')).join('\n')}
              onChange={(e) =>
                onChange({
                  ...block,
                  rows: e.target.value
                    .split('\n')
                    .filter((r) => r.trim().length > 0)
                    .map((r) => r.split('|').map((c) => c.trim())),
                })
              }
            />
          </div>
        </div>
      );
    case 'callout':
      return (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
            <div>
              <label className={labelCls}>Variant</label>
              <select
                className={inputCls}
                value={block.variant}
                onChange={(e) =>
                  onChange({ ...block, variant: e.target.value as typeof block.variant })
                }
              >
                {['tip', 'warning', 'info', 'disclaimer'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Title (optional)</label>
              <input
                className={inputCls}
                value={block.title ?? ''}
                onChange={(e) => onChange({ ...block, title: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Text</label>
            <textarea
              className={inputCls}
              rows={3}
              value={block.text}
              onChange={(e) => onChange({ ...block, text: e.target.value })}
            />
          </div>
        </div>
      );
    case 'calculator':
      return (
        <div className="space-y-2">
          <div>
            <label className={labelCls}>Calculator</label>
            <select
              className={inputCls}
              value={block.calculatorId}
              onChange={(e) =>
                onChange({ ...block, calculatorId: e.target.value as typeof block.calculatorId })
              }
            >
              {CALCULATOR_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Title (optional)</label>
            <input
              className={inputCls}
              value={block.title ?? ''}
              onChange={(e) => onChange({ ...block, title: e.target.value })}
            />
          </div>
        </div>
      );
    case 'example':
      return (
        <div className="space-y-2">
          <div>
            <label className={labelCls}>Title</label>
            <input
              className={inputCls}
              value={block.title}
              onChange={(e) => onChange({ ...block, title: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Body</label>
            <textarea
              className={inputCls}
              rows={3}
              value={block.body}
              onChange={(e) => onChange({ ...block, body: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Result (optional)</label>
            <input
              className={inputCls}
              value={block.result ?? ''}
              onChange={(e) => onChange({ ...block, result: e.target.value })}
            />
          </div>
          <p className="rounded bg-surface-alt px-2 py-1 text-[11px] text-fg-muted">
            Machine-checked math ({block.check?.kind ?? 'none'}) is read-only — QA recomputes it
            from the inputs.
          </p>
        </div>
      );
    case 'image':
      return (
        <div className="space-y-2">
          <p className="rounded bg-surface-alt px-2 py-1 text-[11px] text-fg-muted">
            Source: {block.src} (fixed)
          </p>
          <div>
            <label className={labelCls}>Alt text (required, min 5 chars)</label>
            <input
              className={inputCls}
              value={block.alt}
              onChange={(e) => onChange({ ...block, alt: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls}>Caption (optional)</label>
            <input
              className={inputCls}
              value={block.caption ?? ''}
              onChange={(e) => onChange({ ...block, caption: e.target.value })}
            />
          </div>
        </div>
      );
    case 'faq':
      return (
        <div className="space-y-2">
          {block.items.map((item, j) => (
            <div key={j} className="space-y-1.5 rounded-lg border border-line/60 p-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase text-fg-muted">Q{j + 1}</span>
                <button
                  type="button"
                  className="text-xs text-danger-warm"
                  onClick={() =>
                    onChange({ ...block, items: block.items.filter((_, k) => k !== j) })
                  }
                >
                  remove
                </button>
              </div>
              <input
                className={inputCls}
                placeholder="Question"
                value={item.q}
                onChange={(e) =>
                  onChange({
                    ...block,
                    items: block.items.map((it, k) =>
                      k === j ? { ...it, q: e.target.value } : it,
                    ),
                  })
                }
              />
              <textarea
                className={inputCls}
                rows={2}
                placeholder="Answer"
                value={item.a}
                onChange={(e) =>
                  onChange({
                    ...block,
                    items: block.items.map((it, k) =>
                      k === j ? { ...it, a: e.target.value } : it,
                    ),
                  })
                }
              />
            </div>
          ))}
          <button
            type="button"
            className="rounded border border-line-soft px-2 py-1 text-xs text-fg-muted hover:border-brand hover:text-brand"
            onClick={() => onChange({ ...block, items: [...block.items, { q: '', a: '' }] })}
          >
            + Add Q&A
          </button>
        </div>
      );
    default:
      return <p className="text-xs text-fg-muted">This block type is read-only.</p>;
  }
}
