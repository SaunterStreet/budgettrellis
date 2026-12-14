'use client';

import { useActionState } from 'react';
import { planQueueAction } from '@/app/actions/pins';

export function PlanQueueButton() {
  const [state, action, pending] = useActionState(
    async (_prev: { message?: string; error?: string } | null) => planQueueAction(),
    null,
  );
  return (
    <div className="flex items-center gap-3">
      {state?.message ? (
        <p className="text-sm font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? <p className="text-sm font-medium text-danger-warm">{state.error}</p> : null}
      <form action={action}>
        <button type="submit" disabled={pending} className="admin-btn-primary">
          {pending ? 'Planning…' : 'Plan today\u2019s pins'}
        </button>
      </form>
    </div>
  );
}
