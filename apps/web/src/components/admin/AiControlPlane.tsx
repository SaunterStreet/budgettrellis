'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  saveProviderKeyAction,
  clearProviderKeyAction,
  updateProviderConfigAction,
  setRoutingAction,
  updateBudgetsAction,
  testProviderAction,
} from '@/app/actions/ai';

/**
 * AI Control Plane UI. Provider keys are write-only: after storage the
 * server keeps only a masked hint; values never return to the browser.
 */

const PROVIDER_LABELS: Record<string, string> = {
  deepseek: 'DeepSeek',
  zai: 'Z.AI',
  gemini: 'Gemini',
};

export function ProviderCard({
  provider,
  configured,
  source,
  model,
  enabled,
  keyHint,
}: {
  provider: string;
  configured: boolean;
  source: string;
  model: string;
  enabled: boolean;
  keyHint: string;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (
    fn: (fd: FormData) => Promise<{ ok?: boolean; result?: string; error?: string }>,
    fd: FormData,
  ) =>
    start(async () => {
      const res = await fn(fd);
      setMsg(res.error ? `✗ ${res.error}` : res.result ? `✓ ${res.result}` : '✓ saved');
      router.refresh();
    });

  return (
    <div className="rounded-xl border border-line-soft bg-surface p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-bold text-brand-strong">
          {PROVIDER_LABELS[provider] ?? provider}
        </h3>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${configured ? 'bg-brand/15 text-brand-strong' : 'bg-danger-warm/10 text-danger-warm'}`}
        >
          {configured ? `configured (${source})` : 'not configured'}
        </span>
      </div>
      {keyHint ? <p className="mt-1 text-xs text-fg-muted">stored key hint: {keyHint}</p> : null}

      <form
        action={(fd) => run(saveProviderKeyAction, fd)}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="provider" value={provider} />
        <input
          type="password"
          name="apiKey"
          placeholder={configured ? 'replace stored key…' : 'paste API key'}
          autoComplete="off"
          className="w-56 rounded border border-line-soft px-2 py-1 text-sm"
        />
        <button type="submit" disabled={pending} className="admin-btn-primary admin-btn-sm">
          Save key
        </button>
        {configured && source === 'db' ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const fd = new FormData();
              fd.set('provider', provider);
              start(async () => {
                await clearProviderKeyAction(fd);
                setMsg('key cleared');
                router.refresh();
              });
            }}
            className="rounded px-2 py-1 text-xs text-danger-warm hover:underline"
          >
            clear
          </button>
        ) : null}
      </form>

      <form
        action={(fd) => run(updateProviderConfigAction as never, fd)}
        className="mt-3 flex flex-wrap items-center gap-2 text-xs"
      >
        <input type="hidden" name="provider" value={provider} />
        <label className="text-fg-muted">model</label>
        <input
          name="model"
          defaultValue={model}
          className="w-44 rounded border border-line-soft px-2 py-1 text-sm"
        />
        <label className="flex items-center gap-1 text-fg-muted">
          <input type="checkbox" name="enabled" defaultChecked={enabled} /> enabled
        </label>
        <button type="submit" disabled={pending} className="admin-btn-quiet admin-btn-sm">
          save
        </button>
      </form>

      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if (!confirm('Run a tiny live request? Paid providers may incur a small API cost.'))
            return;
          run(testProviderAction, fd);
        }}
      >
        <input type="hidden" name="provider" value={provider} />
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-warn bg-warning/15 px-3 py-1 text-xs font-semibold text-warn hover:bg-warning/25 disabled:opacity-50"
        >
          Test connection (tiny live request)
        </button>
      </form>
      {msg ? <p className="mt-2 text-xs text-fg-muted">{msg}</p> : null}
    </div>
  );
}

export function RoutingRow({
  task,
  primary,
  fallbacks,
  providers,
  model,
}: {
  task: string;
  primary: string;
  fallbacks: string[];
  providers: string[];
  model?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [error, setError] = useState('');
  const [f1, f2] = fallbacks;
  return (
    <form
      action={(fd) =>
        start(async () => {
          const result = await setRoutingAction(fd);
          setError(result.error ?? '');
          router.refresh();
        })
      }
      className="flex flex-wrap items-center gap-2 border-b border-line/60 py-2 text-sm last:border-0"
    >
      <input type="hidden" name="task" value={task} />
      {error && (
        <p role="alert" className="text-xs text-danger-warm">
          {error}
        </p>
      )}
      <span className="w-64 font-mono text-xs text-fg-muted">{task}</span>
      {task.startsWith('CREATIVE_') && (
        <input
          aria-label="Task model override"
          name="model"
          defaultValue={model ?? ''}
          placeholder="Provider default model"
          className="w-44 rounded border border-line-soft px-2 py-1 text-xs"
        />
      )}
      <select
        name="primary"
        defaultValue={primary}
        className="rounded border border-line-soft px-2 py-1 text-xs"
      >
        {providers.map((p) => (
          <option key={p} value={p}>
            {PROVIDER_LABELS[p] ?? p}
          </option>
        ))}
      </select>
      <span className="text-xs text-fg-muted">→</span>
      {['f1', 'f2'].map((slot, i) => (
        <select
          key={slot}
          name={slot}
          defaultValue={(i === 0 ? f1 : f2) ?? ''}
          className="rounded border border-line-soft px-2 py-1 text-xs"
        >
          <option value="">(none)</option>
          {providers.map((p) => (
            <option key={p} value={p}>
              {PROVIDER_LABELS[p] ?? p}
            </option>
          ))}
        </select>
      ))}
      <button type="submit" disabled={pending} className="admin-btn-quiet admin-btn-sm ml-auto">
        save
      </button>
    </form>
  );
}

export function BudgetsForm(props: {
  dailyTextBudgetUsd: number | null;
  monthlyTextBudgetUsd: number | null;
  perTaskMaxUsd: number | null;
  imageDailyLimit: number | null;
  imageMonthlyBudgetUsd: number | null;
  aiAssistedPercent: number;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const f = (label: string, name: string, value: number | null, placeholder: string) => (
    <label className="flex flex-col gap-1 text-xs text-fg-muted">
      {label}
      <input
        name={name}
        defaultValue={value ?? ''}
        placeholder={placeholder}
        inputMode="decimal"
        className="w-36 rounded border border-line-soft px-2 py-1 text-sm"
      />
    </label>
  );
  return (
    <form
      action={(fd) =>
        start(async () => {
          await updateBudgetsAction(fd);
          router.refresh();
        })
      }
      className="flex flex-wrap gap-4"
    >
      {f('Daily text budget $', 'dailyTextBudgetUsd', props.dailyTextBudgetUsd, 'e.g. 0.50')}
      {f('Monthly text budget $', 'monthlyTextBudgetUsd', props.monthlyTextBudgetUsd, 'e.g. 10')}
      {f('Per-task max $', 'perTaskMaxUsd', props.perTaskMaxUsd, 'e.g. 0.10')}
      {f('Daily image limit', 'imageDailyLimit', props.imageDailyLimit, 'e.g. 5')}
      {f('Monthly image budget $', 'imageMonthlyBudgetUsd', props.imageMonthlyBudgetUsd, 'e.g. 5')}
      {f('AI-assisted visuals %', 'aiAssistedPercent', props.aiAssistedPercent, '20')}
      <button type="submit" disabled={pending} className="self-end admin-btn-primary admin-btn-sm">
        save budgets
      </button>
    </form>
  );
}

export const RUNWAY_MODELS = [
  'muse_image',
  'gen4_image',
  'seedream5_lite',
  'gen4_image_turbo',
  'gemini_2.5_flash',
] as const;

/** Runway credential card — same encrypted store as text providers (F2). */
export function RunwayCard({
  configured,
  source,
  enabled,
  model,
  balance,
}: {
  configured: boolean;
  source: string;
  enabled: boolean;
  model: string;
  balance: number | null;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (
    fn: (fd: FormData) => Promise<{ ok?: boolean; result?: string; error?: string }>,
    fd: FormData,
  ) =>
    start(async () => {
      const res = await fn(fd);
      setMsg(res.error ? `✗ ${res.error}` : res.result ? `✓ ${res.result}` : '✓ saved');
      router.refresh();
    });

  return (
    <div className="rounded-xl border border-line-soft bg-surface p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg font-bold text-brand-strong">
          Runway <span className="text-sm font-normal text-fg-muted">(image generation)</span>
        </h3>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${configured ? 'bg-brand/15 text-brand-strong' : 'bg-danger-warm/10 text-danger-warm'}`}
        >
          {configured ? `configured (${source})` : 'not configured'}
        </span>
      </div>
      {balance != null ? (
        <p className="mt-1 text-xs text-fg-muted">
          credit balance: {balance} (${(balance * 0.01).toFixed(2)})
        </p>
      ) : null}

      <form
        action={(fd) => run(saveProviderKeyAction, fd)}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="provider" value="runway" />
        <input
          type="password"
          name="apiKey"
          placeholder={
            configured ? 'replace stored key…' : 'paste Runway API key (dev.runwayml.com)'
          }
          autoComplete="off"
          className="w-56 rounded border border-line-soft px-2 py-1 text-sm"
        />
        <button type="submit" disabled={pending} className="admin-btn-primary admin-btn-sm">
          Save key
        </button>
      </form>

      <form
        action={(fd) => run(updateProviderConfigAction as never, fd)}
        className="mt-3 flex flex-wrap items-center gap-2 text-xs"
      >
        <input type="hidden" name="provider" value="runway" />
        <label className="text-fg-muted">model</label>
        <select
          name="model"
          defaultValue={model}
          className="rounded border border-line-soft px-2 py-1 text-sm"
        >
          {RUNWAY_MODELS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-fg-muted">
          <input type="checkbox" name="enabled" defaultChecked={enabled} /> enabled
        </label>
        <button type="submit" disabled={pending} className="admin-btn-quiet admin-btn-sm">
          save
        </button>
      </form>

      <form
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if (
            !confirm(
              'Test Runway now? This makes a tiny FREE credit-balance API call (no image is generated, no credits spent).',
            )
          )
            return;
          run(testProviderAction, fd);
        }}
      >
        <input type="hidden" name="provider" value="runway" />
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-warn bg-warning/15 px-3 py-1 text-xs font-semibold text-warn hover:bg-warning/25 disabled:opacity-50"
        >
          Test Runway (free balance check — no image generated)
        </button>
      </form>
      <p className="mt-2 text-xs text-fg-muted">
        AI-assisted creatives only generate paid images per the budget policy; with Runway disabled
        or unfunded, everything renders code-only.
      </p>
      {msg ? <p className="mt-2 text-xs text-fg-muted">{msg}</p> : null}
    </div>
  );
}
