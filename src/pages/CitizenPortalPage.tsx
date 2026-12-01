import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Droplets, Plus } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDate, formatDateTime } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/src/components/ui/dialog';
import { Input, SelectNative, Textarea } from '@/src/components/ui/inputs';
import { PriorityText, StatusText } from '@/src/components/StatusText';
import type { Complaint, ComplaintEvent, UserProfile, Ward } from '@/src/types';

const CATEGORIES = [
  'No water supply',
  'Low water pressure',
  'Pipeline leakage',
  'Contaminated water',
  'Irregular water supply',
  'Pump failure',
  'Delayed maintenance',
];

export function CitizenPortalPage({ currentUser }: { currentUser: UserProfile }) {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);

  // Submission form
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [wardId, setWardId] = useState(currentUser.ward_id ? String(currentUser.ward_id) : '');
  const [locationDetail, setLocationDetail] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [submitting, setSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{ code: string; similarCount: number } | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  // Detail modal
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [events, setEvents] = useState<ComplaintEvent[]>([]);
  const [historyErr, setHistoryErr] = useState<string | null>(null);

  const loadPersonalData = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const [cRes, wRes] = await Promise.all([
        apiRequest<{ complaints: Complaint[] }>('/complaints?limit=100'),
        apiRequest<{ wards: Ward[] }>('/meta/wards'),
      ]);
      setComplaints(cRes.complaints);
      setWards(wRes.wards);
      if (!wardId && wRes.wards.length > 0) {
        setWardId(String(currentUser.ward_id || wRes.wards[0].id));
      }
    } catch (err) {
      setLoadErr(err instanceof Error ? err.message : 'Unable to load your complaint history.');
    } finally {
      setLoading(false);
    }
  }, [currentUser.ward_id, wardId]);

  useEffect(() => {
    loadPersonalData();
  }, [loadPersonalData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitErr(null);
    setSubmittedInfo(null);

    if (title.trim().length < 5) {
      setSubmitErr('Please provide a clear summary of at least 5 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setSubmitErr('Please provide a detailed description of at least 10 characters.');
      return;
    }
    if (locationDetail.trim().length < 4) {
      setSubmitErr('Please include a street or landmark of at least 4 characters.');
      return;
    }
    if (!wardId) {
      setSubmitErr('Please select your Bhopal ward.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ complaint: Complaint; similar_recent_count?: number }>('/complaints', {
        method: 'POST',
        body: JSON.stringify({
          category,
          title: title.trim(),
          description: description.trim(),
          ward_id: Number(wardId),
          location_detail: locationDetail.trim(),
          priority,
        }),
      });
      setSubmittedInfo({
        code: res.complaint.complaint_code,
        similarCount: res.similar_recent_count ?? 0,
      });
      setTitle('');
      setDescription('');
      setLocationDetail('');
      loadPersonalData();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Unable to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  }

  async function openHistory(c: Complaint) {
    setSelected(c);
    setHistoryErr(null);
    try {
      const res = await apiRequest<{ complaint: Complaint; events: ComplaintEvent[] }>(`/complaints/${c.id}`);
      setSelected(res.complaint);
      setEvents(res.events);
    } catch (err) {
      setHistoryErr(err instanceof Error ? err.message : 'Unable to load status timeline.');
    }
  }

  const activeCount = complaints.filter((c) => c.status !== 'resolved' && c.status !== 'closed').length;
  const resolvedCount = complaints.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Citizen Water Grievance Portal</h1>
          <p className="text-xs text-slate-400 mt-1">
            Submit water supply complaints and track status updates for your account only
          </p>
        </div>
        <div className="flex items-center gap-6 text-xs">
          <div>
            <span className="text-slate-400">My Total: </span>
            <span className="font-mono font-semibold text-white tabular-nums">{complaints.length}</span>
          </div>
          <div>
            <span className="text-slate-400">Active: </span>
            <span className="font-mono font-semibold text-amber-400 tabular-nums">{activeCount}</span>
          </div>
          <div>
            <span className="text-slate-400">Resolved: </span>
            <span className="font-mono font-semibold text-emerald-400 tabular-nums">{resolvedCount}</span>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Submit Grievance Card */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-cyan-400" />
              Report a Water Supply Issue
            </CardTitle>
            <CardDescription>
              Your grievance is logged with a unique tracking ID and routed to the concerned Bhopal water department.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Issue Category</label>
                <SelectNative value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Short Summary</label>
                <Input
                  required
                  minLength={5}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. No morning water supply in Sector C"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <Textarea
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe how long the issue has persisted, supply timing, or visible leaks..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Bhopal Ward</label>
                  <SelectNative value={wardId} onChange={(e) => setWardId(e.target.value)}>
                    {wards.map((w) => (
                      <option key={w.id} value={w.id}>
                        Ward {w.ward_number} · {w.name}
                      </option>
                    ))}
                  </SelectNative>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Urgency</label>
                  <SelectNative
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as typeof priority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </SelectNative>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">House / Street / Landmark</label>
                <Input
                  required
                  minLength={4}
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="Lane 2, Near Community Park"
                />
              </div>

              {submitErr && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {submitErr}
                </div>
              )}

              {submittedInfo && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div>
                      Complaint logged successfully. Tracking ID:{' '}
                      <strong className="font-mono">{submittedInfo.code}</strong>
                    </div>
                    {submittedInfo.similarCount > 0 && (
                      <div className="text-cyan-300 mt-1">
                        Pattern notice: {submittedInfo.similarCount} similar {category.toLowerCase()} grievance
                        {submittedInfo.similarCount === 1 ? '' : 's'} logged in this ward over the past 30 days. Flagged for AI root-cause review.
                      </div>
                    )}
                  </div>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                <Plus className="h-4 w-4" />
                {submitting ? 'Submitting Complaint...' : 'Submit Water Grievance'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Personal Complaint History */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>My Submitted Complaints ({complaints.length})</CardTitle>
            <CardDescription>Click any row to view live status updates from municipal officers</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-6 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-lg bg-slate-800/50 animate-pulse" />
                ))}
              </div>
            ) : loadErr ? (
              <div className="p-8 text-center text-sm text-red-400">{loadErr}</div>
            ) : complaints.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                You have not submitted any complaints yet. Use the form on the left to log your first water grievance.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Tracking ID</th>
                      <th className="py-2.5 px-3 font-medium">Issue</th>
                      <th className="py-2.5 px-3 font-medium">Priority</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {complaints.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => openHistory(c)}
                        className="hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs text-cyan-300 whitespace-nowrap">
                          {c.complaint_code}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-100 line-clamp-1">{c.title}</div>
                          <div className="text-xs text-slate-400">
                            {c.category} · Ward {c.ward_number}
                          </div>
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
      </div>

      {/* Status Update Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <div className="text-xs font-mono text-cyan-300">
                  {selected.complaint_code} · {selected.category}
                </div>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>
                  {selected.location_detail} · Routed to {selected.department_name}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-800 bg-[#09101E] p-4 space-y-2">
                  <div className="flex items-center gap-4 text-xs">
                    <StatusText status={selected.status} />
                    <PriorityText priority={selected.priority} />
                  </div>
                  <p className="text-sm text-slate-200">{selected.description}</p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-300 mb-2">Status Updates</h4>
                  {historyErr ? (
                    <div className="text-xs text-red-400">{historyErr}</div>
                  ) : events.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Logged on {formatDateTime(selected.created_at)} · Awaiting officer review.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {events.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-slate-800 bg-[#09101E] px-3.5 py-2.5 text-xs"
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
