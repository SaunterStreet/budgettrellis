import { getDb } from '@budgettrellis/database';
import { AdminCard, MetricCard, EmptyRow } from '@/components/admin/ui';
import { costSummary } from '@budgettrellis/analytics';

export const dynamic = 'force-dynamic';

export default async function CostsPage() {
  const db = getDb();
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const todayStart = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const [costs, costs30, costsToday, revenue30] = await Promise.all([
    db.generationCost.findMany({
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { article: { select: { title: true } } },
    }),
    db.generationCost.findMany({
      where: { createdAt: { gte: since30 } },
      select: {
        estimatedCostUsd: true,
        operation: true,
        imageEvaluations: true,
        inputTokens: true,
        outputTokens: true,
        provider: true,
        model: true,
        success: true,
        tokenUsageSource: true,
      },
    }),
    db.generationCost.findMany({
      where: { createdAt: { gte: todayStart } },
      select: { estimatedCostUsd: true },
    }),
    db.revenueDaily.findMany({
      where: { date: { gte: since30 }, isDemo: false },
      select: { revenueCents: true },
    }),
  ]);

  const creativeAi30 = costs30.filter((c) =>
    ['creative_direction', 'creative_visual_qa'].includes(c.operation),
  );
  const creativeAiKnown = creativeAi30.every((c) => c.estimatedCostUsd !== null);
  const categories: Record<string, string> = {
    'article.generate': 'Article generation',
    'brief.generate': 'Article brief',
    qa_repair: 'QA repair',
    creative_direction: 'Creative Director',
    creative_visual_qa: 'Visual Critic',
    'image.generate': 'Runway image',
  };
  const groups = new Map<
    string,
    {
      label: string;
      provider: string;
      model: string;
      calls: number;
      failed: number;
      input: number;
      output: number;
      images: number;
      knownUsd: number;
      unknown: number;
      estimatedUsage: number;
    }
  >();
  for (const c of costs30) {
    const key = JSON.stringify([c.operation, c.provider, c.model]);
    const g = groups.get(key) ?? {
      label: categories[c.operation] ?? c.operation,
      provider: c.provider,
      model: c.model,
      calls: 0,
      failed: 0,
      input: 0,
      output: 0,
      images: 0,
      knownUsd: 0,
      unknown: 0,
      estimatedUsage: 0,
    };
    g.calls++;
    g.failed += Number(!c.success);
    g.input += c.inputTokens;
    g.output += c.outputTokens;
    g.images += c.imageEvaluations ?? 0;
    g.knownUsd += c.estimatedCostUsd ?? 0;
    g.unknown += Number(c.estimatedCostUsd === null);
    g.estimatedUsage += Number(c.tokenUsageSource !== 'provider');
    groups.set(key, g);
  }
  const unknown30 = costs30.filter((c) => c.estimatedCostUsd === null).length;
  const cost30 = costSummary(costs30);
  const costToday = costSummary(costsToday);
  const revenueCents = revenue30.reduce((s, r) => s + r.revenueCents, 0);
  const profitEstCents = Math.round(revenueCents - cost30 * 100);

  return (
    <div className="space-y-6">
      <div>
        <div className="admin-pagehead">
          <div>
            <h1>Generation costs</h1>
            <p>What the creative engine spends, by day and provider.</p>
          </div>
        </div>
        <p className="text-sm text-fg-muted">
          Recorded provider attempts, including failures where available. Token counts use provider
          usage when supplied, otherwise estimates. Monetary totals are estimates, not invoices; a
          configured Free Tier estimates $0. Interrupted calls may have unknown usage or cost.
          Unknown cost is excluded from the known subtotal, never treated as a confirmed free call.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="AI cost today (est.)" value={`$${costToday.toFixed(4)}`} />
        <MetricCard
          label="AI cost 30d (known est.)"
          value={`$${cost30.toFixed(4)}`}
          hint={`${unknown30} calls with unknown cost`}
        />
        <MetricCard label="Revenue 30d (real)" value={`$${(revenueCents / 100).toFixed(2)}`} />
        <MetricCard
          label="Gross profit 30d (estimate)"
          value={unknown30 ? 'Unavailable' : `$${(profitEstCents / 100).toFixed(2)}`}
          tone={profitEstCents >= 0 ? 'good' : 'bad'}
          hint="revenue − tracked generation costs"
        />
      </div>

      <AdminCard title="Creative AI — 30 days">
        <p className="text-sm">
          Director calls: {creativeAi30.filter((c) => c.operation === 'creative_direction').length}{' '}
          · Visual Critic calls:{' '}
          {creativeAi30.filter((c) => c.operation === 'creative_visual_qa').length} · Image
          evaluations: {creativeAi30.reduce((n, c) => n + (c.imageEvaluations ?? 0), 0)}
        </p>
        <p className="text-sm">
          Estimated spend:{' '}
          {creativeAiKnown
            ? `$${costSummary(creativeAi30).toFixed(4)}`
            : 'Unavailable for one or more calls'}
          . Runway is recorded separately.
        </p>
      </AdminCard>
      <AdminCard title="Operations — 30 days">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr className="border-b border-line-soft text-left text-xs text-fg-muted">
                <th className="p-2">Operation</th>
                <th className="p-2">Provider / model</th>
                <th className="p-2">Attempts</th>
                <th className="p-2">Tokens in / out</th>
                <th className="p-2">Images evaluated</th>
                <th className="p-2">Known estimate</th>
              </tr>
            </thead>
            <tbody>
              {groups.size === 0 ? (
                <EmptyRow colSpan={6}>No operations recorded.</EmptyRow>
              ) : (
                [...groups.entries()].map(([key, g]) => (
                  <tr key={key} className="border-b border-line/60 align-top">
                    <td className="p-2">{g.label}</td>
                    <td className="p-2">
                      {g.provider} / {g.model}
                    </td>
                    <td className="p-2">
                      {g.calls}
                      {g.failed > 0 && <span className="block text-xs">{g.failed} failed</span>}
                    </td>
                    <td className="p-2">
                      {g.input} / {g.output}
                      <span className="block text-xs text-fg-muted">
                        {g.estimatedUsage} attempts with estimated/unavailable usage
                      </span>
                    </td>
                    <td className="p-2">{g.images}</td>
                    <td className="p-2">
                      ${g.knownUsd.toFixed(6)}
                      {g.unknown > 0 && (
                        <span className="block text-xs">+ {g.unknown} unknown</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>
      <AdminCard title="Recent costs">
        <table className="admin-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Operation</th>
              <th>Provider / model</th>
              <th>Article</th>
              <th className="text-right">Tokens (in/out)</th>
              <th className="py-2 text-right">Est. cost</th>
            </tr>
          </thead>
          <tbody>
            {costs.length === 0 ? (
              <EmptyRow colSpan={6}>No generation costs recorded yet.</EmptyRow>
            ) : (
              costs.map((c) => (
                <tr key={c.id} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3 text-xs text-fg-muted">
                    {new Date(c.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 font-medium text-fg">{c.operation}</td>
                  <td className="py-2 pr-3 text-fg-muted">
                    {c.provider} / {c.model}
                  </td>
                  <td className="py-2 pr-3 max-w-[220px] truncate text-fg-muted">
                    {c.article?.title ?? '—'}
                  </td>
                  <td className="py-2 pr-3 text-right text-fg-muted">
                    {c.inputTokens}/{c.outputTokens}
                  </td>
                  <td className="py-2 text-right font-semibold">
                    {c.estimatedCostUsd === null
                      ? 'Unavailable'
                      : `$${c.estimatedCostUsd.toFixed(6)}`}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </AdminCard>
    </div>
  );
}
