import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, ShieldCheck, XCircle } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate, formatDateTime, humanizeLabel } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Input, SelectNative, Textarea } from '@/src/components/ui/inputs';
import { PriorityText, StatusText } from '@/src/components/StatusText';
import type { ActionUpdate, Asset, CorrectiveAction, Department, UserProfile, Ward } from '@/src/types';

interface EngineerOption {
  id: number;
  full_name: string;
  email: string;
  department_name: string | null;
}

export function PreventionCenterPage({ currentUser }: { currentUser: UserProfile }) {
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [engineers, setEngineers] = useState<EngineerOption[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  // Selected action detail
  const [selected, setSelected] = useState<CorrectiveAction | null>(null);
  const [updates, setUpdates] = useState<ActionUpdate[]>([]);
  const [assignEngineerId, setAssignEngineerId] = useState('');
  const [approvalNote, setApprovalNote] = useState('');
  const [progressPct, setProgressPct] = useState('50');
  const [progressStatus, setProgressStatus] = useState<'assigned' | 'in_progress' | 'completed'>('in_progress');
  const [progressNote, setProgressNote] = useState('');
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [pageNotice, setPageNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [actionType, setActionType] = useState<'inspection' | 'repair' | 'replacement' | 'pressure_tuning' | 'chlorination'>('inspection');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [wardId, setWardId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10));
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const isOfficerOrAdmin = currentUser.role === 'admin' || currentUser.role === 'officer';

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const reqs: Promise<unknown>[] = [
        apiRequest<{ actions: CorrectiveAction[] }>(`/actions?${params.toString()}`),
        apiRequest<{ wards: Ward[] }>('/meta/wards'),
        apiRequest<{ departments: Department[] }>('/meta/departments'),
        apiRequest<{ assets: Asset[] }>('/meta/assets'),
      ];
      if (isOfficerOrAdmin) {
        reqs.push(apiRequest<{ engineers: EngineerOption[] }>('/admin/engineers'));
      }

      const [actRes, wRes, dRes, aRes, engRes] = await Promise.all(reqs) as [
        { actions: CorrectiveAction[] },
        { wards: Ward[] },
        { departments: Department[] },
        { assets: Asset[] },
        { engineers: EngineerOption[] } | undefined,
      ];

      setActions(actRes.actions);
      setWards(wRes.wards);
      setDepartments(dRes.departments);
      setAssets(aRes.assets);
      if (engRes) {
        setEngineers(engRes.engineers);
        if (engRes.engineers.length > 0 && !assignEngineerId) {
          setAssignEngineerId(String(engRes.engineers[0].id));
        }
      }
      if (wRes.wards.length > 0 && !wardId) setWardId(String(wRes.wards[0].id));
      if (dRes.departments.length > 0 && !deptId) setDeptId(String(dRes.departments[0].id));
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load prevention tasks.',
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, isOfficerOrAdmin, assignEngineerId, wardId, deptId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function openDetail(a: CorrectiveAction) {
    setSelected(a);
    setActionErr(null);
    setActionMsg(null);
    setApprovalNote('');
    setProgressNote('');
    setProgressPct(String(a.latest_progress ?? 50));
    setProgressStatus(a.status === 'completed' ? 'completed' : 'in_progress');
    if (a.assigned_engineer_id) {
      setAssignEngineerId(String(a.assigned_engineer_id));
    }
    try {
      const res = await apiRequest<{ action: CorrectiveAction; updates: ActionUpdate[] }>(`/actions/${a.id}`);
      setSelected(res.action);
      setUpdates(res.updates);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to load action details.');
    }
  }

  async function handleApproval(decision: 'approved' | 'rejected') {
    if (!selected) return;
    setActionErr(null);
    setActionMsg(null);
    try {
      await apiRequest(`/actions/${selected.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          assigned_engineer_id: decision === 'approved' && assignEngineerId ? Number(assignEngineerId) : null,
          note: approvalNote.trim(),
        }),
      });
      await openDetail(selected);
      setActionMsg(
        decision === 'approved'
          ? 'Action authorized and dispatched to assigned field engineer.'
          : 'Action proposal rejected.'
      );
      loadAll();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Approval action failed.');
    }
  }

  async function handlePostUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setActionErr(null);
    setActionMsg(null);
    if (progressNote.trim().length < 5) {
      setActionErr('Please enter a field inspection or repair note (min 5 characters).');
      return;
    }
    try {
      await apiRequest(`/actions/${selected.id}/updates`, {
        method: 'POST',
        body: JSON.stringify({
          status: progressStatus,
          progress_pct: progressStatus === 'completed' ? 100 : Number(progressPct),
          update_note: progressNote.trim(),
        }),
      });
      await openDetail(selected);
      setActionMsg('Field progress logged and synced to Repeat Monitoring.');
      loadAll();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Progress update failed.');
    }
  }

  async function handleCreateAction(e: React.FormEvent) {
    e.preventDefault();
    setCreateErr(null);
    if (title.trim().length < 5 || desc.trim().length < 10) {
      setCreateErr('Please enter a title (min 5 chars) and scope description (min 10 chars).');
      return;
    }
    setCreating(true);
    try {
      const res = await apiRequest<{ id: number; action_code: string }>('/actions', {
        method: 'POST',
        body: JSON.stringify({
          ward_id: Number(wardId),
          department_id: Number(deptId),
          asset_id: assetId ? Number(assetId) : null,
          title: title.trim(),
          description: desc.trim(),
          action_type: actionType,
          priority,
          due_date: dueDate,
        }),
      });
      setCreateOpen(false);
      setTitle('');
      setDesc('');
      setPageNotice({
        type: 'success',
        text: `Proposed corrective action ${res.action_code} (Pending Approval).`,
      });
      loadAll();
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Unable to propose corrective action.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Prevention Center</h1>
          <p className="text-xs text-slate-400 mt-1">
            {currentUser.role === 'engineer'
              ? 'Your assigned field inspection & repair work orders'
              : 'Corrective action lifecycle · Requires authorized Officer/Admin approval prior to field execution'}
          </p>
        </div>
        {isOfficerOrAdmin && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Propose Corrective Action
          </Button>
        )}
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

      {/* Status Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0D1628] border border-slate-800 w-fit">
        {[
          { key: 'all', label: 'All Tasks' },
          { key: 'pending_approval', label: 'Pending Approval' },
          { key: 'assigned', label: 'Assigned' },
          { key: 'in_progress', label: 'In Progress' },
          { key: 'completed', label: 'Completed' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setStatusFilter(t.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === t.key
                ? 'bg-cyan-500/15 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 rounded-lg bg-slate-800/50 animate-pulse" />
              ))}
            </div>
          ) : actions.length === 0 ? (
            <div className="p-10 text-center">
              <ClipboardCheck className="h-8 w-8 text-slate-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-300">No corrective actions in this queue.</p>
              <p className="text-xs text-slate-400 mt-1">
                {currentUser.role === 'engineer'
                  ? 'Tasks assigned to your engineer profile will appear here.'
                  : 'Create preventive tasks from the AI Root-Cause Intelligence screen or above.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-medium">Action ID</th>
                    <th className="py-3 px-3 font-medium">Corrective Work Order</th>
                    <th className="py-3 px-3 font-medium">Ward & Asset</th>
                    <th className="py-3 px-3 font-medium">Assigned Engineer</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Due Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {actions.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => openDetail(a)}
                      className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-cyan-300 whitespace-nowrap">
                        {a.action_code}
                      </td>
                      <td className="py-3 px-3 max-w-md">
                        <div className="font-medium text-slate-100 line-clamp-1">{a.title}</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {humanizeLabel(a.action_type)}
                          {a.cluster_code ? ` · Linked ${a.cluster_code}` : ''}
                          {a.latest_progress !== null ? ` · ${a.latest_progress}% complete` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                        <div>Ward {a.ward_number} · {a.ward_name}</div>
                        <div className="text-slate-500 font-mono">{a.asset_code || 'Ward-wide'}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                        {a.assigned_engineer_name || 'Unassigned'}
                      </td>
                      <td className="py-3 px-3">
                        <PriorityText priority={a.priority} />
                      </td>
                      <td className="py-3 px-3">
                        <StatusText status={a.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap">
                        {a.due_date}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Action Detail & Approval / Progress Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <div className="text-xs font-mono text-cyan-300">
                  {selected.action_code} · {humanizeLabel(selected.action_type)} · Ward {selected.ward_number}
                </div>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>
                  Department: {selected.department_name} · Due: {selected.due_date}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                <div className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <StatusText status={selected.status} />
                    <PriorityText priority={selected.priority} />
                    <span className="text-slate-400">
                      Engineer: <strong className="text-slate-200">{selected.assigned_engineer_name || 'Pending assignment'}</strong>
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed pt-1">{selected.description}</p>
                  {updates.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Execution Progress</span>
                        <span className="font-mono tabular-nums text-cyan-300">{updates[0].progress_pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                          style={{ width: `${Math.min(100, Math.max(0, updates[0].progress_pct))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {actionMsg && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    {actionMsg}
                  </div>
                )}

                {/* Human Approval Gate for Officer / Admin */}
                {isOfficerOrAdmin && (selected.status === 'pending_approval' || selected.status === 'approved') && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                    <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4" />
                      Authorized Human Approval & Engineer Dispatch
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Assign Field Engineer</label>
                        <SelectNative value={assignEngineerId} onChange={(e) => setAssignEngineerId(e.target.value)}>
                          {engineers.map((eng) => (
                            <option key={eng.id} value={eng.id}>
                              {eng.full_name}
                            </option>
                          ))}
                        </SelectNative>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Authorization Note</label>
                        <Input
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="Safety clearance / work instruction..."
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="teal" onClick={() => handleApproval('approved')}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve & Assign Engineer
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleApproval('rejected')}>
                        <XCircle className="h-3.5 w-3.5" />
                        Reject Action
                      </Button>
                    </div>
                  </div>
                )}

                {/* Progress Update Form (for Assigned Engineer or Officer/Admin on approved tasks) */}
                {selected.status !== 'pending_approval' && selected.status !== 'rejected' && (
                  <form
                    onSubmit={handlePostUpdate}
                    className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-3"
                  >
                    <div className="text-xs font-semibold text-slate-200">Post Field Progress Update</div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Task Status</label>
                        <SelectNative
                          value={progressStatus}
                          onChange={(e) => setProgressStatus(e.target.value as typeof progressStatus)}
                        >
                          <option value="assigned">Assigned</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </SelectNative>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Completion %</label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={progressStatus === 'completed' ? '100' : progressPct}
                          onChange={(e) => setProgressPct(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Field Inspection / Repair Log</label>
                      <Textarea
                        required
                        minLength={5}
                        value={progressNote}
                        onChange={(e) => setProgressNote(e.target.value)}
                        placeholder="Describe physical findings, parts replaced, or pressure test readings..."
                      />
                    </div>
                    {actionErr && <div className="text-xs text-red-400">{actionErr}</div>}
                    <div className="flex justify-end">
                      <Button type="submit" size="sm">
                        Save Field Update
                      </Button>
                    </div>
                  </form>
                )}

                {actionErr && selected.status === 'pending_approval' && (
                  <div className="text-xs text-red-400">{actionErr}</div>
                )}

                <div>
                  <h4 className="text-xs font-semibold text-slate-300 mb-2">Execution Log</h4>
                  <div className="space-y-2">
                    {updates.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-lg border border-slate-800 bg-[#09101E] px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-medium text-slate-200">
                            {u.actor_name} · {u.progress_pct}%
                          </span>
                          <span className="font-mono tabular-nums">{formatDateTime(u.created_at)}</span>
                        </div>
                        <div className="text-slate-300 mt-1">{u.update_note}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Propose New Action Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Propose Corrective Action</DialogTitle>
            <DialogDescription>
              Requires authorized Officer or Admin approval before field dispatch.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateAction} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Action Title</label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Replace leaking sluice gland in Ward 37" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Description</label>
              <Textarea required value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Scope of work and verification requirements..." />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Type</label>
                <SelectNative value={actionType} onChange={(e) => setActionType(e.target.value as typeof actionType)}>
                  <option value="inspection">Inspection</option>
                  <option value="repair">Repair</option>
                  <option value="replacement">Replacement</option>
                  <option value="pressure_tuning">Pressure Tuning</option>
                  <option value="chlorination">Chlorination</option>
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
                <SelectNative value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </SelectNative>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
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
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Due Date</label>
                <Input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Demo Asset (Optional)</label>
              <SelectNative value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">None / Ward-wide</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.asset_code} · {a.name}
                  </option>
                ))}
              </SelectNative>
            </div>
            {createErr && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {createErr}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Submitting...' : 'Submit for Approval'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
