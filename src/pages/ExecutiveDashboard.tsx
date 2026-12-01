import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate } from '@/src/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Button } from '@/src/components/ui/button';
import { PriorityText, StatusText } from '@/src/components/StatusText';
import type { Complaint } from '@/src/types';

interface DashboardSummary {
  totals: {
    total_complaints: number;
    open_complaints: number;
    resolved_complaints: number;
    repeat_complaints: number;
    high_priority_complaints: number;
  };
  trends: Array<{ week_label: string; week_start: string; total: number; repeats: number; resolved: number }>;
  wardDistribution: Array<{ id: number; ward_number: number; name: string; total: number; open_count: number; repeat_count: number }>;
  departmentPerformance: Array<{
    id: number;
    code: string;
    name: string;
    sla_hours: number;
    total: number;
    resolved: number;
    active: number;
    avg_resolution_hours: number | null;
  }>;
  categoryBreakdown: Array<{ category: string; count: number; repeat_count: number }>;
  recentActivity: Complaint[];
  aiMetrics: {
    total_clusters: number;
    verified_clusters: number;
    pending_approvals: number;
    completed_actions: number;
  } | null;
}

export function ExecutiveDashboard({
  onNavigate,
}: {
  onNavigate: (tab: string) => void;
}) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadSummary() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardSummary>('/dashboard/summary');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard summary.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSummary();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
          ))}
        </div>
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
          <div className="lg:col-span-5 h-80 rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-red-400">{error || 'Unable to load dashboard.'}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={loadSummary}>
          Retry
        </Button>
      </Card>
    );
  }

  const { totals } = data;
  const repeatRate = totals.total_complaints
    ? Math.round((totals.repeat_complaints / totals.total_complaints) * 100)
    : 0;
  const resolutionRate = totals.total_complaints
    ? Math.round((totals.resolved_complaints / totals.total_complaints) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Executive Overview</h1>
          <p className="text-xs text-slate-400 mt-1">
            Live database metrics across synthetic Bhopal municipal water supply records · Updated from SQL store
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadSummary}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => onNavigate('intelligence')}>
            Inspect AI Clusters
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* 5-KPI Executive Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <Card className="p-5">
          <div className="text-xs text-slate-400">Total Complaints</div>
          <div className="mt-2 text-3xl font-bold text-white font-mono tabular-nums">
            {totals.total_complaints}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">All Bhopal demo wards</div>
        </Card>

        <Card className="p-5">
          <div className="text-xs text-slate-400">Open / Active</div>
          <div className="mt-2 text-3xl font-bold text-amber-400 font-mono tabular-nums">
            {totals.open_complaints}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">Awaiting resolution</div>
        </Card>

        <Card className="p-5">
          <div className="text-xs text-slate-400">Resolved</div>
          <div className="mt-2 text-3xl font-bold text-emerald-400 font-mono tabular-nums">
            {totals.resolved_complaints}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">{resolutionRate}% closure rate</div>
        </Card>

        <Card className="p-5">
          <div className="text-xs text-slate-400">Repeat Complaints</div>
          <div className="mt-2 text-3xl font-bold text-cyan-300 font-mono tabular-nums">
            {totals.repeat_complaints}
          </div>
          <div className="mt-1.5 text-xs text-slate-400 tabular-nums">{repeatRate}% recurrence share</div>
        </Card>

        <Card className="p-5 col-span-2 md:col-span-1">
          <div className="text-xs text-slate-400">High & Critical</div>
          <div className="mt-2 text-3xl font-bold text-red-400 font-mono tabular-nums">
            {totals.high_priority_complaints}
          </div>
          <div className="mt-1.5 text-xs text-slate-400">
            {data.aiMetrics ? `${data.aiMetrics.total_clusters} AI clusters active` : 'Priority queue'}
          </div>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Weekly Complaint & Repeat Volume</CardTitle>
            <CardDescription>
              Total grievances vs recurring submissions across the 90-day synthetic window
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradRepeat" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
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
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="Total Complaints"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    fill="url(#gradTotal)"
                  />
                  <Area
                    type="monotone"
                    dataKey="repeats"
                    name="Repeat Complaints"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fill="url(#gradRepeat)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Ward-Wise Complaint Distribution</CardTitle>
            <CardDescription>
              Simulated Bhopal wards ranked by total and repeat complaints
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.wardDistribution.slice(0, 8)}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1324',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" name="Total" fill="#0891b2" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="repeat_count" name="Repeat" fill="#14b8a6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Department Performance & Category Breakdown */}
      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Department SLA & Resolution Performance</CardTitle>
            <CardDescription>Calculated directly from stored complaint resolution timestamps</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Department</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right">Active</th>
                    <th className="py-2.5 px-3 font-medium text-right">Resolved</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Avg Time / SLA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.departmentPerformance.map((dept) => (
                    <tr key={dept.id} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-100">{dept.name}</div>
                        <div className="text-xs text-slate-400 font-mono">{dept.code}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                        {dept.total}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-400">
                        {dept.active}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">
                        {dept.resolved}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums text-slate-300">
                        {dept.avg_resolution_hours ? `${dept.avg_resolution_hours}h` : '—'} / {dept.sla_hours}h
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Complaint Categories</CardTitle>
            <CardDescription>Volume and repeat recurrence by issue type</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.categoryBreakdown.map((cat) => {
                const pct = totals.total_complaints
                  ? Math.round((cat.count / totals.total_complaints) * 100)
                  : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200 font-medium">{cat.category}</span>
                      <span className="text-slate-400 font-mono tabular-nums">
                        {cat.count} total · {cat.repeat_count} repeat ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-teal-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Complaint Activity</CardTitle>
            <CardDescription>Latest incoming municipal water supply grievances</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onNavigate('complaints')}>
            View All Complaints
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Complaint ID</th>
                  <th className="py-2.5 px-3 font-medium">Issue & Category</th>
                  <th className="py-2.5 px-3 font-medium">Ward</th>
                  <th className="py-2.5 px-3 font-medium">Priority</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Logged</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.recentActivity.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-300 whitespace-nowrap">
                      {item.complaint_code}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-100 line-clamp-1">{item.title}</div>
                      <div className="text-xs text-slate-400">
                        {item.category}
                        {item.asset_code ? ` · ${item.asset_code}` : ''}
                        {item.is_demo ? ' · Demo' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                      Ward {item.ward_number} · {item.ward_name}
                    </td>
                    <td className="py-3 px-3">
                      <PriorityText priority={item.priority} />
                    </td>
                    <td className="py-3 px-3">
                      <StatusText status={item.status} />
                    </td>
                    <td className="py-3 pl-3 text-right text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatDate(item.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
