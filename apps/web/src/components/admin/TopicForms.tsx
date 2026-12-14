'use client';

import { useActionState } from 'react';
import { createTopicAction } from '@/app/actions/topics';

export function TopicCreateForm({ categories }: { categories: { name: string; slug: string }[] }) {
  const [state, action, pending] = useActionState(
    async (_prev: { error?: string } | undefined, formData: FormData) =>
      createTopicAction(formData),
    undefined,
  );
  return (
    <form
      action={action}
      className="space-y-3 rounded-xl border border-line-soft bg-surface p-5 shadow-soft"
    >
      <h2 className="font-display text-lg font-bold text-brand-strong">Add topic</h2>
      <div>
        <label htmlFor="t-title" className="mb-1 block text-sm font-medium">
          Working title
        </label>
        <input
          id="t-title"
          name="title"
          required
          minLength={8}
          maxLength={160}
          placeholder="How to Save $5,000 in a Year"
          className="admin-input"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="t-cat" className="mb-1 block text-sm font-medium">
            Category
          </label>
          <select id="t-cat" name="categorySlug" className="admin-input">
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="t-prio" className="mb-1 block text-sm font-medium">
            Priority
          </label>
          <select id="t-prio" name="priority" defaultValue="3" className="admin-input">
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="t-kw" className="mb-1 block text-sm font-medium">
          Primary keyword
        </label>
        <input
          id="t-kw"
          name="primaryKeyword"
          maxLength={120}
          placeholder="how to save 5000 in a year"
          className="admin-input"
        />
      </div>
      <div>
        <label htmlFor="t-kw2" className="mb-1 block text-sm font-medium">
          Secondary keywords <span className="text-fg-muted">(comma-separated)</span>
        </label>
        <input id="t-kw2" name="secondaryKeywords" maxLength={400} className="admin-input" />
      </div>
      <div>
        <label htmlFor="t-notes" className="mb-1 block text-sm font-medium">
          Notes
        </label>
        <textarea id="t-notes" name="notes" rows={2} maxLength={2000} className="admin-input" />
      </div>
      {state?.error ? (
        <p role="alert" className="text-sm font-medium text-danger-warm">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="w-full admin-btn-primary">
        {pending ? 'Adding…' : 'Add topic'}
      </button>
    </form>
  );
}
