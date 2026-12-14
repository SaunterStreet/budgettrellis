'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { markPinsReadyAction } from '@/app/actions/pins';

export function BatchPinForm({ pins }: { pins: { id: string; title: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  if (pins.length === 0) return null;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <form
      className="rounded-xl border border-line-soft bg-surface p-4 shadow-soft"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        for (const id of selected) fd.append('pinId', id);
        start(async () => {
          await markPinsReadyAction(fd);
          setSelected(new Set());
          router.refresh();
        });
      }}
    >
      <p className="mb-2 text-sm font-semibold text-fg">
        Draft pins ({selected.size}/{pins.length} selected)
      </p>
      <div className="flex flex-wrap gap-2">
        {pins.map((p) => (
          <label
            key={p.id}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              selected.has(p.id)
                ? 'border-brand-deep bg-ok/15 text-brand-strong'
                : 'border-line-soft text-fg-muted'
            }`}
          >
            <input
              type="checkbox"
              checked={selected.has(p.id)}
              onChange={() => toggle(p.id)}
              className="accent-moss-deep"
            />
            {p.title.slice(0, 40)}
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSelected(new Set(pins.map((p) => p.id)))}
          className="rounded px-2 py-1 text-xs font-semibold text-brand hover:bg-ok/15"
        >
          Select all
        </button>
        <button
          type="submit"
          disabled={pending || selected.size === 0}
          className="admin-btn-primary admin-btn-sm"
        >
          Mark {selected.size} ready
        </button>
      </div>
    </form>
  );
}
