'use client';

import { useActionState } from 'react';
import { savePalettePolicyAction } from '@/app/actions/creative-v4';

export function PalettePolicyToggle({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(
    async (_p: { error?: string; message?: string } | undefined, fd: FormData) =>
      savePalettePolicyAction(fd),
    undefined,
  );
  return (
    <form action={action} className="flex items-center gap-2">
      <input
        type="checkbox"
        name="enabled"
        defaultChecked={enabled}
        id="palettes-enabled"
        className="hidden"
      />
      <button
        type="submit"
        disabled={pending}
        onClick={() => {
          const box = document.getElementById('palettes-enabled') as HTMLInputElement | null;
          if (box) box.checked = !enabled;
        }}
        className={
          enabled
            ? 'admin-btn border border-line-soft bg-surface text-xs text-fg-muted'
            : 'admin-btn-primary text-xs'
        }
      >
        {pending
          ? 'Saving…'
          : enabled
            ? 'Disable palette diversity (sage only)'
            : 'Enable palette diversity (approved pool)'}
      </button>
      {state?.message ? <span className="text-xs text-brand-strong">{state.message}</span> : null}
      {state?.error ? <span className="text-xs text-danger-warm">{state.error}</span> : null}
    </form>
  );
}
