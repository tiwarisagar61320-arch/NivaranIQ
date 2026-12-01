import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  Plus,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Input, SelectNative, Textarea } from '@/src/components/ui/inputs';
import { StatusText } from '@/src/components/StatusText';
import type {
  ClusterMemberComplaint,
  Department,
  RootCauseCluster,
  RootCauseEvidence,
  UserProfile,
} from '@/src/types';

export function RootCausePage({ currentUser }: { currentUser: UserProfile }) {
  const [clusters, setClusters] = useState<RootCauseCluster[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{
    cluster: RootCauseCluster;
    evidence: RootCauseEvidence[];
    members: ClusterMemberComplaint[];
  } | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [actionOpen, setActionOpen] = useState(false);

  // Action proposal form
  const [actTitle, setActTitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actType, setActType] = useState<'inspection' | 'repair' | 'replacement' | 'pressure_tuning' | 'chlorination'>('inspection');
  const [actPriority, setActPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [actDeptId, setActDeptId] = useState('');
  const [actDue, setActDue] = useState(() => new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10));
  const [actSaving, setActSaving] = useState(false);
  const [actErr, setActErr] = useState<string | null>(null);
  const [pageNotice, setPageNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const canVerifyOrAnalyze = currentUser.role === 'admin' || currentUser.role === 'officer';

  const loadClusters = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, dRes] = await Promise.all([
        apiRequest<{ clusters: RootCauseCluster[] }>('/clusters'),
        apiRequest<{ departments: Department[] }>('/meta/departments'),
      ]);
      setClusters(cRes.clusters);
      setDepartments(dRes.departments);
      if (dRes.departments.length > 0 && !actDeptId) {
        setActDeptId(String(dRes.departments[0].id));
      }
      if (cRes.clusters.length > 0 && !selectedId) {
        setSelectedId(cRes.clusters[0].id);
      }
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load AI root-cause clusters.',
      });
    } finally {
      setLoading(false);
    }
  }, [actDeptId, selectedId]);

  const loadClusterDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setBriefError(null);
    try {
      const res = await apiRequest<{
        cluster: RootCauseCluster;
        evidence: RootCauseEvidence[];
        members: ClusterMemberComplaint[];
      }>(`/clusters/${id}`);
      setDetail(res);
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load cluster evidence.',
      });
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClusters();
  }, [loadClusters]);

  useEffect(() => {
    if (selectedId) {
      loadClusterDetail(selectedId);
    }
  }, [selectedId, loadClusterDetail]);

  async function handleRunClustering() {
    setAnalyzing(true);
    setPageNotice(null);
    try {
      const res = await apiRequest<{ clustersCreated: number; membersLinked: number }>('/ai/analyze', {
        method: 'POST',
      });
      await loadClusters();
      if (selectedId) await loadClusterDetail(selectedId);
      setPageNotice({
        type: 'success',
        text: `TF-IDF clustering complete: ${res.clustersCreated} recurring clusters detected across ${res.membersLinked} linked complaints.`,
      });
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to execute AI pattern analysis.',
      });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleVerify(decision: 'verified' | 'rejected') {
    if (!detail) return;
    setPageNotice(null);
    try {
      await apiRequest(`/clusters/${detail.cluster.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadClusters();
      await loadClusterDetail(detail.cluster.id);
      setPageNotice({
        type: 'success',
        text: `Cluster ${detail.cluster.cluster_code} marked as ${decision}. Logged to audit trail.`,
      });
    } catch (err) {
      setPageNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update verification status.',
      });
    }
  }

  async function handleGenerateBrief() {
    if (!detail) return;
    setBriefLoading(true);
    setBriefError(null);
    try {
      await apiRequest(`/clusters/${detail.cluster.id}/ai-brief`, { method: 'POST' });
      await loadClusterDetail(detail.cluster.id);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate AI brief.');
    } finally {
      setBriefLoading(false);
    }
  }

  function openCreateAction() {
    if (!detail) return;
    setActErr(null);
    setActTitle(`Field inspection for ${detail.cluster.category} in Ward ${detail.cluster.ward_number}`);
    setActDesc(
      `Inspect ${detail.cluster.asset_code ? `${detail.cluster.asset_name} (${detail.cluster.asset_code})` : `distribution network in Ward ${detail.cluster.ward_number}`} to verify probable cause: ${detail.cluster.probable_cause}`
    );
    setActionOpen(true);
  }

  async function handleSubmitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setActErr(null);
    if (actTitle.trim().length < 5 || actDesc.trim().length < 10) {
      setActErr('Please provide a valid title (min 5 chars) and technical scope (min 10 chars).');
      return;
    }
    setActSaving(true);
    try {
      const res = await apiRequest<{ id: number; action_code: string }>('/actions', {
        method: 'POST',
        body: JSON.stringify({
          cluster_id: detail.cluster.id,
          asset_id: detail.cluster.primary_asset_id,
          ward_id: detail.cluster.primary_ward_id,
          department_id: Number(actDeptId),
          title: actTitle.trim(),
          description: actDesc.trim(),
          action_type: actType,
          priority: actPriority,
          due_date: actDue,
        }),
      });
      setActionOpen(false);
      setPageNotice({
        type: 'success',
        text: `Preventive action ${res.action_code} queued in Prevention Center (Pending Approval).`,
      });
    } catch (err) {
      setActErr(err instanceof Error ? err.message : 'Unable to submit corrective action.');
    } finally {
      setActSaving(false);
    }
  }

  const alternatives: string[] = detail
    ? (() => {
        try {
          return JSON.parse(detail.cluster.alternative_explanations || '[]');
        } catch {
          return [];
        }
      })()
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">AI Root-Cause Intelligence</h1>
          <p className="text-xs text-slate-400 mt-1">
            TF-IDF vectorization + cosine similarity clustering across complaints · Probable hypotheses require human verification
          </p>
        </div>
        {canVerifyOrAnalyze && (
          <Button onClick={handleRunClustering} disabled={analyzing}>
            <RefreshCw className={`h-4 w-4 ${analyzing ? 'animate-spin' : ''}`} />
            {analyzing ? 'Running TF-IDF Clustering...' : 'Run AI Pattern Analysis'}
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

      {loading ? (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 h-[520px] rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
          <div className="lg:col-span-8 h-[520px] rounded-xl border border-slate-800 bg-[#0D1628] animate-pulse" />
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Cluster Queue */}
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Detected Recurring Clusters ({clusters.length})</CardTitle>
              <CardDescription>Ranked by composite evidence confidence & volume</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[680px] overflow-y-auto">
              {clusters.map((c) => {
                const active = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-cyan-500/60 bg-cyan-500/10'
                        : 'border-slate-800/80 bg-[#09101E] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-cyan-300">{c.cluster_code}</span>
                      <StatusText status={c.verification_status} />
                    </div>
                    <div className="text-sm font-semibold text-slate-100 mt-1.5 line-clamp-2">
                      {c.title}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                      <span>{c.complaint_count} reports · {Math.round(c.avg_similarity * 100)}% sim</span>
                      <span className="text-slate-200">{Math.round(c.confidence_score * 100)}% conf</span>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {/* Right Deep-Dive Evidence Panel */}
          <div className="lg:col-span-8 space-y-6">
            {detailLoading || !detail ? (
              <Card className="p-8 text-center text-sm text-slate-400">
                Loading cluster evidence...
              </Card>
            ) : (
              <>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-mono text-cyan-300">
                          {detail.cluster.cluster_code} · {detail.cluster.category} · Ward {detail.cluster.ward_number} {detail.cluster.ward_name}
                        </div>
                        <CardTitle className="text-xl mt-1">{detail.cluster.title}</CardTitle>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-bold font-mono tabular-nums text-cyan-300">
                          {Math.round(detail.cluster.confidence_score * 100)}%
                        </div>
                        <div className="text-xs text-slate-400 capitalize">
                          {detail.cluster.confidence_level} confidence
                        </div>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    {/* Probable Root Cause */}
                    <div className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                          <BrainCircuit className="h-4 w-4" />
                          Probable Root-Cause Hypothesis
                        </span>
                        <StatusText status={detail.cluster.verification_status} />
                      </div>
                      <p className="text-sm text-slate-100 leading-relaxed">
                        {detail.cluster.probable_cause}
                      </p>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        <strong>Why suggested:</strong> {detail.cluster.reasoning_summary}
                      </p>
                    </div>

                    {/* Epistemic Boundary Notice */}
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                      <span>{detail.cluster.evidence_disclaimer}</span>
                    </div>

                    {/* Supporting Evidence Grid */}
                    <div>
                      <h4 className="text-xs font-semibold text-slate-300 mb-3">
                        Supporting Quantitative & Lexical Evidence
                      </h4>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {detail.evidence.map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-slate-800 bg-[#09101E] p-3.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-200">{ev.title}</span>
                              <span className="font-mono text-cyan-300 tabular-nums">{ev.metric_value}</span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{ev.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Alternative Explanations */}
                    <div>
                      <h4 className="text-xs font-semibold text-slate-300 mb-2">
                        Alternative Explanations to Rule Out
                      </h4>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-5">
                        {alternatives.map((alt, idx) => (
                          <li key={idx}>{alt}</li>
                        ))}
                      </ul>
                    </div>

                    {/* Optional Gemini Brief */}
                    {detail.cluster.ai_brief && (
                      <div className="rounded-lg border border-teal-500/30 bg-teal-500/5 p-4 space-y-2">
                        <div className="text-xs font-semibold text-teal-300 flex items-center gap-1.5">
                          <Cpu className="h-3.5 w-3.5" />
                          Evidence-Grounded AI Engineering Brief (Gemini)
                        </div>
                        <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                          {detail.cluster.ai_brief}
                        </div>
                      </div>
                    )}

                    {briefError && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        {briefError}
                      </div>
                    )}

                    {/* Officer Decision Controls */}
                    {canVerifyOrAnalyze && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="teal"
                            onClick={() => handleVerify('verified')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify Cause
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleVerify('rejected')}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject Hypothesis
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={handleGenerateBrief}
                            disabled={briefLoading}
                          >
                            <Cpu className="h-3.5 w-3.5" />
                            {briefLoading ? 'Synthesizing...' : 'Generate AI Brief'}
                          </Button>
                        </div>

                        <Button size="sm" onClick={openCreateAction}>
                          <Plus className="h-3.5 w-3.5" />
                          Create Preventive Action
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Member Complaints Table */}
                <Card>
                  <CardHeader>
                    <CardTitle>Clustered Complaints ({detail.members.length} shown)</CardTitle>
                    <CardDescription>
                      Ranked by TF-IDF cosine similarity to cluster centroid
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-2.5 px-4 font-medium">Complaint ID</th>
                            <th className="py-2.5 px-3 font-medium">Description & Matched Terms</th>
                            <th className="py-2.5 px-3 font-medium text-right">Cosine Sim</th>
                            <th className="py-2.5 px-4 font-medium text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {detail.members.map((m) => {
                            let terms: string[] = [];
                            try {
                              terms = JSON.parse(m.matched_terms || '[]');
                            } catch {
                              terms = [];
                            }
                            return (
                              <tr key={m.id} className="hover:bg-slate-800/30">
                                <td className="py-2.5 px-4 font-mono text-cyan-300 whitespace-nowrap">
                                  {m.complaint_code}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-medium text-slate-200">{m.title}</div>
                                  <div className="text-slate-400 mt-0.5 line-clamp-1">{m.description}</div>
                                  {terms.length > 0 && (
                                    <div className="text-[11px] font-mono text-teal-300/90 mt-1">
                                      Matched tokens: {terms.join(' · ')}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                                  {Math.round(m.similarity_score * 100)}%
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                  {formatDate(m.created_at)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      {/* Propose Preventive Action Modal */}
      <Dialog open={actionOpen} onOpenChange={setActionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Propose Corrective Action</DialogTitle>
            <DialogDescription>
              Created actions enter Pending Approval status and require authorized Officer/Admin sign-off before field execution.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitAction} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Action Title</label>
              <Input required value={actTitle} onChange={(e) => setActTitle(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Technical Scope</label>
              <Textarea required value={actDesc} onChange={(e) => setActDesc(e.target.value)} />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Action Type</label>
                <SelectNative
                  value={actType}
                  onChange={(e) => setActType(e.target.value as typeof actType)}
                >
                  <option value="inspection">Field Inspection</option>
                  <option value="repair">Repair</option>
                  <option value="replacement">Component Replacement</option>
                  <option value="pressure_tuning">Pressure / Valve Tuning</option>
                  <option value="chlorination">Chlorination & Flushing</option>
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
                <SelectNative
                  value={actPriority}
                  onChange={(e) => setActPriority(e.target.value as typeof actPriority)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </SelectNative>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Department</label>
                <SelectNative value={actDeptId} onChange={(e) => setActDeptId(e.target.value)}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Target Due Date</label>
                <Input type="date" required value={actDue} onChange={(e) => setActDue(e.target.value)} />
              </div>
            </div>
            {actErr && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {actErr}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setActionOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={actSaving}>
                <ShieldCheck className="h-4 w-4" />
                {actSaving ? 'Creating...' : 'Submit for Approval'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
