import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate, formatDateTime } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Input, SelectNative, Textarea } from '@/src/components/ui/inputs';
import { PriorityText, StatusText } from '@/src/components/StatusText';
import type { Asset, Complaint, ComplaintEvent, SimilarComplaint, UserProfile, Ward } from '@/src/types';

const CATEGORIES = [
  'No water supply',
  'Low water pressure',
  'Pipeline leakage',
  'Contaminated water',
  'Irregular water supply',
  'Pump failure',
  'Delayed maintenance',
];

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'in_review', label: 'In Review' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' },
];

export function ComplaintsPage({ currentUser }: { currentUser: UserProfile }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [total, setTotal] = useState(0);
  const [wards, setWards] = useState<Ward[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [wardFilter, setWardFilter] = useState('');
  const [sort, setSort] = useState('newest');
  const [search, setSearch] = useState('');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newCategory, setNewCategory] = useState(CATEGORIES[0]);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newWardId, setNewWardId] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newAssetId, setNewAssetId] = useState('');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Detail modal
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [events, setEvents] = useState<ComplaintEvent[]>([]);
  const [similarComplaints, setSimilarComplaints] = useState<SimilarComplaint[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');
  const [updatePriority, setUpdatePriority] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [updateErr, setUpdateErr] = useState<string | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const loadMetadata = useCallback(async () => {
    try {
      const [wRes, aRes] = await Promise.all([
        apiRequest<{ wards: Ward[] }>('/meta/wards'),
        apiRequest<{ assets: Asset[] }>('/meta/assets'),
      ]);
      setWards(wRes.wards);
      setAssets(aRes.assets);
      if (wRes.wards.length > 0 && !newWardId) {
        setNewWardId(String(currentUser.ward_id || wRes.wards[0].id));
      }
    } catch {
      // handled gracefully
    }
  }, [currentUser.ward_id, newWardId]);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        category: categoryFilter,
        sort,
        limit: '75',
      });
      if (wardFilter) params.set('ward_id', wardFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{ complaints: Complaint[]; total: number }>(
        `/complaints?${params.toString()}`
      );
      setComplaints(res.complaints);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, wardFilter, sort, search]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    const t = setTimeout(loadComplaints, 180);
    return () => clearTimeout(t);
  }, [loadComplaints]);

  async function openDetail(c: Complaint) {
    setSelected(c);
    setUpdateStatus(c.status);
    setUpdatePriority(c.priority);
    setUpdateNote('');
    setUpdateErr(null);
    setUpdateMsg(null);
    setSimilarComplaints([]);
    setDetailLoading(true);
    try {
      const [detailRes, simRes] = await Promise.all([
        apiRequest<{ complaint: Complaint; events: ComplaintEvent[] }>(`/complaints/${c.id}`),
        apiRequest<{ similar: SimilarComplaint[] }>(`/complaints/${c.id}/similar`).catch(() => ({
          similar: [] as SimilarComplaint[],
        })),
      ]);
      setSelected(detailRes.complaint);
      setEvents(detailRes.events);
      setSimilarComplaints(simRes.similar);
    } catch (err) {
      setUpdateErr(err instanceof Error ? err.message : 'Unable to load complaint history.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleCreateComplaint(e: React.FormEvent) {
    e.preventDefault();
    setSubmitErr(null);
    if (newTitle.trim().length < 5) {
      setSubmitErr('Headline must be at least 5 characters.');
      return;
    }
    if (newDesc.trim().length < 10) {
      setSubmitErr('Description must be at least 10 characters.');
      return;
    }
    if (newLocation.trim().length < 4) {
      setSubmitErr('Street or landmark must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ complaint: Complaint; similar_recent_count?: number }>('/complaints', {
        method: 'POST',
        body: JSON.stringify({
          category: newCategory,
          title: newTitle.trim(),
          description: newDesc.trim(),
          ward_id: Number(newWardId),
          location_detail: newLocation.trim(),
          asset_id: newAssetId ? Number(newAssetId) : null,
          priority: newPriority,
        }),
      });
      setCreateOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNewLocation('');
      setNewAssetId('');
      setBannerMsg(
        `Complaint ${res.complaint.complaint_code} logged` +
          (res.similar_recent_count
            ? ` · ${res.similar_recent_count} similar recent reports detected in this ward.`
            : '.')
      );
      loadComplaints();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateComplaint(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setUpdating(true);
    setUpdateErr(null);
    setUpdateMsg(null);
    try {
      await apiRequest(`/complaints/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: updateStatus,
          priority: updatePriority,
          note: updateNote.trim(),
        }),
      });
      await openDetail(selected);
      setUpdateMsg('Complaint triage status updated and logged.');
      loadComplaints();
    } catch (err) {
      setUpdateErr(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setUpdating(false);
    }
  }

  const canManageComplaints = currentUser.role === 'admin' || currentUser.role === 'officer';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Complaint Management</h1>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Showing {complaints.length} of {total} records · Search, filter by ward/category, and inspect TF-IDF similarity
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Complaint
        </Button>
      </div>

      {bannerMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-4">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#09101E] border border-slate-800 w-fit">
          {STATUS_TABS.map((t) => (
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

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-3" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search complaint ID, keywords, or street..."
              className="pl-9"
            />
          </div>
          <div className="md:col-span-3">
            <SelectNative value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </SelectNative>
          </div>
          <div className="md:col-span-2">
            <SelectNative value={wardFilter} onChange={(e) => setWardFilter(e.target.value)}>
              <option value="">All Wards</option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  Ward {w.ward_number} · {w.name}
                </option>
              ))}
            </SelectNative>
          </div>
          <div className="md:col-span-2">
            <SelectNative value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="priority">Highest Priority</option>
            </SelectNative>
          </div>
        </div>
      </Card>

      {/* Complaints Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 rounded-lg bg-slate-800/50 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="p-8 text-center text-sm text-red-400">{error}</div>
          ) : complaints.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-300 font-medium">No complaints match your current filters.</p>
              <p className="text-xs text-slate-400 mt-1">Clear filters or submit a new water grievance.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-3 px-4 font-medium">ID</th>
                    <th className="py-3 px-3 font-medium">Complaint Summary</th>
                    <th className="py-3 px-3 font-medium">Ward & Asset</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {complaints.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => openDetail(c)}
                      className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-cyan-300 whitespace-nowrap">
                        {c.complaint_code}
                      </td>
                      <td className="py-3 px-3 max-w-md">
                        <div className="font-medium text-slate-100 line-clamp-1">{c.title}</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {c.category} · {c.department_name}
                          {c.is_repeat ? ' · Repeat Issue' : ''}
                          {c.is_demo ? ' · Synthetic Demo' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                        <div>Ward {c.ward_number} · {c.ward_name}</div>
                        <div className="text-slate-500 font-mono">{c.asset_code || 'Unlinked asset'}</div>
                      </td>
                      <td className="py-3 px-3">
                        <PriorityText priority={c.priority} />
                      </td>
                      <td className="py-3 px-3">
                        <StatusText status={c.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap">
                        {formatDate(c.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Complaint Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Municipal Water Complaint</DialogTitle>
            <DialogDescription>
              Complaint ID and responsible department are assigned automatically on submission.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateComplaint} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
                <SelectNative value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
                <SelectNative
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as 'low' | 'medium' | 'high' | 'critical')}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </SelectNative>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Issue Headline</label>
              <Input
                required
                minLength={5}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Feeble tap flow in morning slot near Sector B lane"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Detailed Description</label>
              <Textarea
                required
                minLength={10}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe symptom duration, timing, water appearance, or affected houses..."
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Bhopal Ward</label>
                <SelectNative value={newWardId} onChange={(e) => setNewWardId(e.target.value)}>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      Ward {w.ward_number} · {w.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Related Infrastructure Asset (Optional)
                </label>
                <SelectNative value={newAssetId} onChange={(e) => setNewAssetId(e.target.value)}>
                  <option value="">Unknown / Not Listed</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.asset_code} · {a.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Street / Landmark</label>
              <Input
                required
                minLength={4}
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="e.g. Near Sarvadharam Bridge, Lane 3, Kolar Road"
              />
            </div>

            {submitErr && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {submitErr}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Complaint'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Complaint Detail & History Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <div className="text-xs font-mono text-cyan-300">
                  {selected.complaint_code} · {selected.category}
                  {selected.is_demo ? ' · Synthetic Demo Record' : ''}
                </div>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>
                  Ward {selected.ward_number} ({selected.ward_name}) · {selected.location_detail}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                <div className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span>Department: <strong className="text-slate-200">{selected.department_name}</strong></span>
                    <span>Asset: <strong className="text-slate-200 font-mono">{selected.asset_code || 'Unlinked'}</strong></span>
                    <StatusText status={selected.status} />
                    <PriorityText priority={selected.priority} />
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed pt-1">{selected.description}</p>
                </div>

                {canManageComplaints && (
                  <form
                    onSubmit={handleUpdateComplaint}
                    className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-3"
                  >
                    <div className="text-xs font-semibold text-slate-200">
                      Officer Triage & Status Update
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Status</label>
                        <SelectNative value={updateStatus} onChange={(e) => setUpdateStatus(e.target.value)}>
                          <option value="open">Open</option>
                          <option value="in_review">In Review</option>
                          <option value="assigned">Assigned</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </SelectNative>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Priority</label>
                        <SelectNative value={updatePriority} onChange={(e) => setUpdatePriority(e.target.value)}>
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="critical">Critical</option>
                        </SelectNative>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Audit Note</label>
                      <Input
                        value={updateNote}
                        onChange={(e) => setUpdateNote(e.target.value)}
                        placeholder="Reason for status or priority change..."
                      />
                    </div>
                    {updateErr && (
                      <div className="text-xs text-red-400">{updateErr}</div>
                    )}
                    {updateMsg && (
                      <div className="text-xs text-emerald-400">{updateMsg}</div>
                    )}
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" disabled={updating}>
                        {updating ? 'Saving...' : 'Save Update'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* AI Similarity Matches */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-300 mb-2">
                    AI Similar Complaints (TF-IDF Cosine + Spatial Match)
                  </h4>
                  {detailLoading ? (
                    <div className="text-xs text-slate-400">Computing lexical similarity...</div>
                  ) : similarComplaints.length === 0 ? (
                    <div className="rounded-lg border border-slate-800/80 bg-[#09101E] px-3.5 py-2.5 text-xs text-slate-400">
                      No strong TF-IDF lexical or ward-category matches found above similarity threshold.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {similarComplaints.map((sim) => (
                        <div
                          key={sim.id}
                          className="rounded-lg border border-slate-800/80 bg-[#09101E] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-cyan-300">
                              {sim.complaint_code} · Ward {sim.ward_number}
                            </span>
                            <span className="font-mono tabular-nums text-teal-300 font-semibold">
                              {Math.round(sim.similarity_score * 100)}% match
                            </span>
                          </div>
                          <div className="text-slate-200 font-medium mt-1">{sim.title}</div>
                          <div className="text-slate-400 mt-0.5">
                            {sim.category}
                            {sim.asset_code ? ` · ${sim.asset_code}` : ''}
                            {sim.matched_terms.length > 0
                              ? ` · Shared tokens: ${sim.matched_terms.join(', ')}`
                              : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-300 mb-2.5">
                    Complaint Event Timeline
                  </h4>
                  {detailLoading ? (
                    <div className="text-xs text-slate-400">Loading history...</div>
                  ) : events.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Logged on {formatDateTime(selected.created_at)} · No additional status events yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {events.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-slate-800/80 bg-[#09101E] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between text-slate-400">
                            <span className="font-medium text-slate-200">{ev.actor_name}</span>
                            <span className="font-mono tabular-nums">{formatDateTime(ev.created_at)}</span>
                          </div>
                          <div className="text-slate-300 mt-1">{ev.note}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
