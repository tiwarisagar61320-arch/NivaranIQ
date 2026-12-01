import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, Info, RefreshCw, TrendingDown } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { StatusText } from '@/src/components/StatusText';

interface ImpactResponse {
  interventions: Array<{
    id: number;
    action_code: string;
    title: string;
    action_type: string;
    status: string;
    ward_number: number;
    ward_name: string;
    asset_code: string | null;
    pre_action_weekly_rate: number | null;
    post_action_weekly_rate: number | null;
    pre_window_count?: number;
    post_window_count?: number;
    is_demo: number;
  }>;
  wardRepeatComparison: Array<{
    ward_number: number;
    ward_name: string;
    total_complaints: number;
    repeat_complaints: number;
    last_21d_complaints: number;
    prev_21d_complaints: number;
  }>;
  assetRepeatHotspots: Array<{
    asset_code: string;
    asset_name: string;
    asset_type: string;
    status: string;
    ward_number: number;
    ward_name: string;
    total_complaints: number;
    repeat_complaints: number;
  }>;
  weeklyComparison: Array<{
    week_label: string;
    week_start: string;
    treated_wards_complaints: number;
    active_hotspot_complaints: number;
  }>;
}

export function MonitoringPage() {
  const [data, setData] = useState<ImpactResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function loadImpact() {
    setLoading(true);
    setError(null);
    apiRequest<ImpactResponse>('/monitoring/impact')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load monitoring metrics.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadImpact();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
        <div className="h-80 rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-red-400">{error || 'Unable to load monitoring metrics.'}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={loadImpact}>
          Retry
        </Button>
      </Card>
    );
  }

  const completed = data.interventions.filter(
    (i) => i.status === 'completed' && i.post_action_weekly_rate !== null
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Repeat Complaint Monitoring</h1>
          <p className="text-xs text-slate-400 mt-1">
            Before-and-after intervention tracking across Bhopal wards and simulated infrastructure assets
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadImpact}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Impact
        </Button>
      </div>

      <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-4 py-3 text-xs text-cyan-200 flex items-center gap-2.5">
        <Info className="h-4 w-4 shrink-0 text-cyan-400" />
        <span>
          <strong>Synthetic & Live Window Notice:</strong> Baseline figures reflect the 90-day synthetic demo dataset, while newly completed actions track live complaint rates recorded after officer approval.
        </span>
      </div>

      {/* Completed Intervention Effectiveness Cards */}
      <div className="grid md:grid-cols-3 gap-4">
        {completed.map((item) => {
          const pre = item.pre_action_weekly_rate ?? 0;
          const post = item.post_action_weekly_rate ?? pre;
          const dropPct = pre > 0 ? Math.round(((pre - post) / pre) * 100) : 0;
          const improved = pre > 0 && post < pre;
          return (
            <Card key={item.id} className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-cyan-300">
                    {item.action_code} · {item.is_demo ? 'Synthetic Demo' : 'Live Post-Approval'}
                  </span>
                  <StatusText status={item.status} />
                </div>
                <h3 className="text-sm font-semibold text-white mt-2 line-clamp-2">{item.title}</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Ward {item.ward_number} ({item.ward_name}) · {item.asset_code || 'Ward-level'}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-800 flex items-end justify-between">
                <div>
                  <div className="text-[11px] text-slate-400">Weekly complaints (Pre → Post)</div>
                  <div className="text-base font-mono tabular-nums text-slate-100 mt-0.5">
                    {pre}/wk → <span className="text-emerald-400 font-semibold">{post}/wk</span>
                  </div>
                  {typeof item.pre_window_count === 'number' && typeof item.post_window_count === 'number' && (
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      28d pre: {item.pre_window_count} · Post-approval: {item.post_window_count}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div
                    className={`inline-flex items-center gap-1 text-lg font-bold font-mono tabular-nums ${
                      improved ? 'text-emerald-400' : 'text-cyan-300'
                    }`}
                  >
                    {improved ? (
                      <>
                        <ArrowDownRight className="h-4 w-4" />-{dropPct}%
                      </>
                    ) : (
                      `${dropPct > 0 ? `-${dropPct}%` : 'Monitoring'}`
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {improved ? 'Appears effective' : 'Active watch'}
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Weekly Comparison Line Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-cyan-400" />
            Before vs. After Corrective Action Trajectory
          </CardTitle>
          <CardDescription>
            Weekly complaint volume in Treated Wards (completed interventions) compared with Active Unresolved Hotspots
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.weeklyComparison} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="week_start"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1324',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="treated_wards_complaints"
                  name="Treated Wards (Post-Repair Drop)"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="active_hotspot_complaints"
                  name="Active Hotspots (Pending/In Progress)"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Ward & Asset Repeat Comparisons */}
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Ward Repeat Complaint Trends (21-Day Shift)</CardTitle>
            <CardDescription>Comparing recent 21 days against prior 21 days</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Ward</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right">Repeats</th>
                    <th className="py-2.5 px-3 font-medium text-right">Prev 21d</th>
                    <th className="py-2.5 px-4 font-medium text-right">Last 21d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.wardRepeatComparison.map((w) => {
                    const delta = w.last_21d_complaints - w.prev_21d_complaints;
                    return (
                      <tr key={w.ward_number} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-medium text-slate-200">
                          Ward {w.ward_number} · {w.ward_name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                          {w.total_complaints}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-400">
                          {w.repeat_complaints}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                          {w.prev_21d_complaints}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          <span className={delta < 0 ? 'text-emerald-400' : delta > 0 ? 'text-red-400' : 'text-slate-300'}>
                            {w.last_21d_complaints} ({delta >= 0 ? `+${delta}` : delta})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>High-Recurrence Simulated Assets</CardTitle>
            <CardDescription>Demo infrastructure assets ranked by repeat complaint linkage</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Demo Asset</th>
                    <th className="py-2.5 px-3 font-medium">Ward</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Repeats / Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.assetRepeatHotspots.map((a) => (
                    <tr key={a.asset_code} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-cyan-300">{a.asset_code}</div>
                        <div className="text-slate-300 line-clamp-1">{a.asset_name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                        Ward {a.ward_number}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText status={a.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                        {a.repeat_complaints} / {a.total_complaints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
