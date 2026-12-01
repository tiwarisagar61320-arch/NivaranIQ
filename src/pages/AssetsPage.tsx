import React, { useCallback, useEffect, useState } from 'react';
import { Gauge, Info, Plus, Waves } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Input, SelectNative } from '@/src/components/ui/inputs';
import { StatusText } from '@/src/components/StatusText';
import type { Asset, Department, UserProfile, Ward } from '@/src/types';

export function AssetsPage({ currentUser }: { currentUser: UserProfile }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [typeFilter, setTypeFilter] = useState('all');
  const [wardFilter, setWardFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  // Form
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [assetType, setAssetType] = useState<'pipeline' | 'pump' | 'tank'>('pipeline');
  const [wardId, setWardId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [status, setStatus] = useState<'operational' | 'degraded' | 'critical' | 'maintenance'>('operational');
  const [installedYear, setInstalledYear] = useState('2018');
  const [capacityLabel, setCapacityLabel] = useState('200mm DI');
  const [locationLabel, setLocationLabel] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [pageNotice, setPageNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('asset_type', typeFilter);
      if (wardFilter) params.set('ward_id', wardFilter);
      const [aRes, wRes, dRes] = await Promise.all([
        apiRequest<{ assets: Asset[] }>(`/meta/assets?${params.toString()}`),
        apiRequest<{ wards: Ward[] }>('/meta/wards'),
        apiRequest<{ departments: Department[] }>('/meta/departments'),
      ]);
      setAssets(aRes.assets);
      setWards(wRes.wards);
      setDepartments(dRes.departments);
      if (wRes.wards.length > 0 && !wardId) setWardId(String(wRes.wards[0].id));
      if (dRes.departments.length > 0 && !deptId) setDeptId(String(dRes.departments[0].id));
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load infrastructure assets.',
      });
    } finally {
      setLoading(false);
    }
  }, [typeFilter, wardFilter, wardId, deptId]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  async function handleStatusChange(id: number, nextStatus: string) {
    setPageNotice(null);
    try {
      await apiRequest(`/assets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setPageNotice({ type: 'success', text: `Asset status updated to ${nextStatus}.` });
      loadAssets();
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Permission denied or unable to update asset status.',
      });
    }
  }

  async function handleCreateAsset(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    try {
      await apiRequest('/assets', {
        method: 'POST',
        body: JSON.stringify({
          asset_code: assetCode,
          name,
          asset_type: assetType,
          ward_id: Number(wardId),
          department_id: Number(deptId),
          status,
          installed_year: Number(installedYear),
          capacity_label: capacityLabel,
          location_label: locationLabel,
        }),
      });
      setCreateOpen(false);
      setAssetCode('');
      setName('');
      setLocationLabel('');
      loadAssets();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to register demo asset.');
    }
  }

  const canCreate = currentUser.role === 'admin' || currentUser.role === 'officer';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Infrastructure Asset Registry</h1>
          <p className="text-xs text-slate-400 mt-1">
            Simulated Bhopal municipal water pipelines, booster pumps, and overhead tanks
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Register Demo Asset
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-4 py-3 text-xs text-cyan-200 flex items-center gap-2.5">
        <Info className="h-4 w-4 shrink-0 text-cyan-400" />
        <span>
          <strong>Synthetic Asset Disclaimer:</strong> All asset IDs (<span className="font-mono">DEMO-PIPE-*</span>, <span className="font-mono">DEMO-PUMP-*</span>, <span className="font-mono">DEMO-TANK-*</span>) are simulated demonstration records and do not represent official Bhopal Municipal Corporation asset inventories.
        </span>
      </div>

      {pageNotice && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-4 ${
            pageNotice.type === 'error'
              ? 'border-red-500/40 bg-red-500/10 text-red-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          <span>{pageNotice.text}</span>
          <button
            type="button"
            onClick={() => setPageNotice(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1628] border border-slate-800">
          {[
            { key: 'all', label: 'All Assets' },
            { key: 'pipeline', label: 'Pipelines' },
            { key: 'pump', label: 'Pumps' },
            { key: 'tank', label: 'Water Tanks' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTypeFilter(t.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                typeFilter === t.key
                  ? 'bg-cyan-500/15 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="w-64">
          <SelectNative value={wardFilter} onChange={(e) => setWardFilter(e.target.value)}>
            <option value="">All Bhopal Wards</option>
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                Ward {w.ward_number} · {w.name}
              </option>
            ))}
          </SelectNative>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 rounded-lg bg-slate-800/50 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-medium">Demo Asset ID</th>
                    <th className="py-3 px-3 font-medium">Asset Name & Location</th>
                    <th className="py-3 px-3 font-medium">Type / Spec</th>
                    <th className="py-3 px-3 font-medium">Ward</th>
                    <th className="py-3 px-3 font-medium text-right">Linked Complaints</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Inspected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {assets.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono text-xs text-cyan-300 whitespace-nowrap">
                        {a.asset_code}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-100">{a.name}</div>
                        <div className="text-xs text-slate-400">{a.location_label}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300">
                        <div className="inline-flex items-center gap-1 capitalize">
                          {a.asset_type === 'pump' ? (
                            <Gauge className="h-3.5 w-3.5 text-cyan-400" />
                          ) : (
                            <Waves className="h-3.5 w-3.5 text-teal-400" />
                          )}
                          {a.asset_type} · {a.capacity_label}
                        </div>
                        <div className="text-slate-500 font-mono">Installed {a.installed_year}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                        Ward {a.ward_number} · {a.ward_name}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <span className="text-slate-100">{a.linked_complaints ?? 0}</span>
                        <span className="text-slate-500"> ({a.open_complaints ?? 0} open)</span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <StatusText status={a.status} />
                          <select
                            aria-label={`Update status for ${a.asset_code}`}
                            value={a.status}
                            onChange={(e) => handleStatusChange(a.id, e.target.value)}
                            className="ml-1 rounded border border-slate-700 bg-[#09101E] px-1.5 py-0.5 text-[11px] text-slate-300"
                          >
                            <option value="operational">Operational</option>
                            <option value="degraded">Degraded</option>
                            <option value="critical">Critical</option>
                            <option value="maintenance">Maintenance</option>
                          </select>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatDate(a.last_inspected_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register Simulated Infrastructure Asset</DialogTitle>
            <DialogDescription>
              Use a simulated ID prefix such as DEMO-PIPE-011 for demonstration tracking.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateAsset} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Simulated Asset Code</label>
                <Input
                  required
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                  placeholder="DEMO-PIPE-011"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Asset Type</label>
                <SelectNative
                  value={assetType}
                  onChange={(e) => setAssetType(e.target.value as 'pipeline' | 'pump' | 'tank')}
                >
                  <option value="pipeline">Water Pipeline</option>
                  <option value="pump">Booster Pump</option>
                  <option value="tank">Water Tank / OHT</option>
                </SelectNative>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Asset Name</label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Kolar Sector-D Sub-Feeder (Demo)"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Ward</label>
                <SelectNative value={wardId} onChange={(e) => setWardId(e.target.value)}>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      Ward {w.ward_number} · {w.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                <SelectNative value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Status</label>
                <SelectNative
                  value={status}
                  onChange={(e) => setStatus(e.target.value as typeof status)}
                >
                  <option value="operational">Operational</option>
                  <option value="degraded">Degraded</option>
                  <option value="critical">Critical</option>
                  <option value="maintenance">Maintenance</option>
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Installed Year</label>
                <Input
                  type="number"
                  required
                  value={installedYear}
                  onChange={(e) => setInstalledYear(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Capacity / Spec</label>
                <Input
                  required
                  value={capacityLabel}
                  onChange={(e) => setCapacityLabel(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Location Landmark</label>
              <Input
                required
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Near Kolar Main Crossing"
              />
            </div>
            {formErr && <div className="text-xs text-red-400">{formErr}</div>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Register Asset</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
