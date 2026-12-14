'use client';
import { useState, useTransition } from 'react';
import type { V4Policy } from '@budgettrellis/services';
import { saveCreativeAiSettings } from '@/app/actions/creative-v4';
export function CreativeAiSettings({ policy }: { policy: V4Policy }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState('');
  return (
    <form
      action={(f) =>
        start(async () => {
          const result = await saveCreativeAiSettings(f);
          setMessage(result.error ?? 'Settings saved. Human approval remains mandatory.');
        })
      }
      className="space-y-3"
    >
      <p className="text-sm text-fg-muted">
        The switches below control generation and optional AI assistance. Configure Director and
        Visual Critic provider/model in task routing below. Saving settings does not generate or
        publish content.
      </p>
      <div className="flex flex-wrap gap-4">
        {(['grammar', 'director', 'critic'] as const).map((key) => (
          <label key={key} className="text-sm">
            <input type="checkbox" name={key} defaultChecked={policy[key]} />{' '}
            {
              {
                grammar: 'Creative generation engine',
                director: 'Creative Director',
                critic: 'Visual Critic',
              }[key]
            }
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        {(
          [
            { key: 'directionsPerBatch', label: 'Directions / batch', min: 10, max: 16 },
            { key: 'maxCriticPasses', label: 'Critic passes / creative', min: 1, max: 2 },
            { key: 'maxRepairPasses', label: 'AI repair passes', min: 0, max: 1 },
            { key: 'dailyUsd', label: 'Daily estimate budget USD', min: 0, max: 100 },
            { key: 'monthlyUsd', label: 'Monthly estimate budget USD', min: 0, max: 1000 },
          ] as const
        ).map((x) => (
          <label key={x.key} className="flex flex-col text-xs">
            {x.label}
            <input
              type="number"
              step={x.key.endsWith('Usd') ? '0.01' : '1'}
              name={x.key}
              defaultValue={policy[x.key]}
              min={x.min}
              max={x.max}
              className="w-36 rounded border border-line-soft p-2"
            />
          </label>
        ))}
      </div>
      <button disabled={pending} className="rounded border border-line-soft px-3 py-2 text-sm">
        Save Creative AI settings
      </button>
      <p role="status" className="text-sm">
        {message}
      </p>
    </form>
  );
}
