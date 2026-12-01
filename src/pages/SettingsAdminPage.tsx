import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Save, ShieldAlert } from 'lucide-react';
import { apiRequest } from '@/src/lib/api';
import { formatDateTime } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input, SelectNative } from '@/src/components/ui/inputs';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import type { AuditLog, Department, UserProfile, UserRole, Ward } from '@/src/types';

export function SettingsAdminPage({
  currentUser,
  onProfileUpdated,
}: {
  currentUser: UserProfile;
  onProfileUpdated: (user: UserProfile) => void;
}) {
  const isAdmin = currentUser.role === 'admin';

  // Profile self-service
  const [fullName, setFullName] = useState(currentUser.full_name);
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [wardId, setWardId] = useState(currentUser.ward_id ? String(currentUser.ward_id) : '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Admin datasets
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // New department form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptHead, setDeptHead] = useState('');
  const [deptSla, setDeptSla] = useState('36');
  const [deptDesc, setDeptDesc] = useState('');

  // New ward form
  const [wNum, setWNum] = useState('');
  const [wName, setWName] = useState('');
  const [wZone, setWZone] = useState('Zone 4 · Kolar');
  const [wPop, setWPop] = useState('25000');
  const [wHours, setWHours] = useState('2.5');
  const [adminErr, setAdminErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setAdminErr(null);
    try {
      const [wRes, dRes] = await Promise.all([
        apiRequest<{ wards: Ward[] }>('/meta/wards'),
        apiRequest<{ departments: Department[] }>('/meta/departments'),
      ]);
      setWards(wRes.wards);
      setDepartments(dRes.departments);

      if (isAdmin) {
        const [uRes, aRes] = await Promise.all([
          apiRequest<{ users: UserProfile[] }>('/admin/users'),
          apiRequest<{ logs: AuditLog[] }>('/admin/audit-logs'),
        ]);
        setUsers(uRes.users);
        setAuditLogs(aRes.logs);
      }
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'Unable to load settings metadata.');
    }
  }, [isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    if (fullName.trim().length < 2) {
      setProfileErr('Full name must be at least 2 characters.');
      return;
    }
    try {
      const res = await apiRequest<{ user: UserProfile }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          ward_id: wardId ? Number(wardId) : null,
        }),
      });
      onProfileUpdated(res.user);
      setProfileMsg('Profile updated.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  }

  async function handleUpdateUserRole(u: UserProfile, nextRole: UserRole, nextActive: boolean) {
    setAdminErr(null);
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: nextRole,
          department_id: u.department_id,
          ward_id: u.ward_id,
          is_active: nextActive,
        }),
      });
      loadData();
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'Unable to update user.');
    }
  }

  async function handleAddDepartment(e: React.FormEvent) {
    e.preventDefault();
    setAdminErr(null);
    try {
      await apiRequest('/admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          code: deptCode,
          name: deptName,
          head_name: deptHead,
          sla_hours: Number(deptSla),
          description: deptDesc,
        }),
      });
      setDeptCode('');
      setDeptName('');
      setDeptHead('');
      setDeptDesc('');
      loadData();
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'Failed to create department.');
    }
  }

  async function handleAddWard(e: React.FormEvent) {
    e.preventDefault();
    setAdminErr(null);
    try {
      await apiRequest('/admin/wards', {
        method: 'POST',
        body: JSON.stringify({
          ward_number: Number(wNum),
          name: wName,
          zone: wZone,
          population_est: Number(wPop),
          water_supply_hours: Number(wHours),
        }),
      });
      setWNum('');
      setWName('');
      loadData();
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'Failed to create ward.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold font-display text-white">
          {isAdmin ? 'User, Organization & Audit Settings' : 'Profile Settings'}
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          {isAdmin
            ? 'Manage RBAC roles, municipal water departments, Bhopal wards, and security audit trails'
            : 'Update your personal profile and default ward preference'}
        </p>
      </div>

      <Tabs defaultValue={isAdmin ? 'users' : 'profile'}>
        <TabsList className="flex-wrap">
          {isAdmin && <TabsTrigger value="users">Users & Roles</TabsTrigger>}
          {isAdmin && <TabsTrigger value="departments">Departments</TabsTrigger>}
          {isAdmin && <TabsTrigger value="wards">Bhopal Wards</TabsTrigger>}
          {isAdmin && <TabsTrigger value="audit">Audit History</TabsTrigger>}
          <TabsTrigger value="profile">My Profile</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>Personal Profile</CardTitle>
              <CardDescription>
                Signed in as {currentUser.email} · Role: <span className="capitalize text-cyan-300">{currentUser.role}</span>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Phone</label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Default Ward</label>
                    <SelectNative value={wardId} onChange={(e) => setWardId(e.target.value)}>
                      <option value="">None</option>
                      {wards.map((w) => (
                        <option key={w.id} value={w.id}>
                          Ward {w.ward_number} · {w.name}
                        </option>
                      ))}
                    </SelectNative>
                  </div>
                </div>
                {profileErr && <div className="text-xs text-red-400">{profileErr}</div>}
                {profileMsg && <div className="text-xs text-emerald-400">{profileMsg}</div>}
                <Button type="submit" size="sm">
                  <Save className="h-3.5 w-3.5" />
                  Save Profile
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {isAdmin && (
          <>
            <TabsContent value="users">
              <Card>
                <CardHeader>
                  <CardTitle>Role-Based Access Control (Users)</CardTitle>
                  <CardDescription>
                    Server-enforced permissions across Admin, Officer, Engineer, and Citizen accounts
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {adminErr && (
                    <div className="mx-5 mb-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                      {adminErr}
                    </div>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2.5 px-4 font-medium">User</th>
                          <th className="py-2.5 px-3 font-medium">Department / Ward</th>
                          <th className="py-2.5 px-3 font-medium">Role</th>
                          <th className="py-2.5 px-4 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {users.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-800/30">
                            <td className="py-3 px-4">
                              <div className="font-medium text-slate-100">{u.full_name}</div>
                              <div className="font-mono text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-3 px-3 text-slate-300">
                              {u.department_name || '—'}
                              {u.ward_number ? ` · Ward ${u.ward_number}` : ''}
                            </td>
                            <td className="py-3 px-3">
                              <select
                                aria-label={`Role for ${u.email}`}
                                value={u.role}
                                onChange={(e) =>
                                  handleUpdateUserRole(u, e.target.value as UserRole, Boolean(u.is_active))
                                }
                                className="rounded border border-slate-700 bg-[#09101E] px-2 py-1 text-xs text-slate-200"
                              >
                                <option value="admin">Admin</option>
                                <option value="officer">Officer</option>
                                <option value="engineer">Engineer</option>
                                <option value="citizen">Citizen</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleUpdateUserRole(u, u.role, !u.is_active)}
                                className={`text-xs font-medium cursor-pointer ${
                                  u.is_active ? 'text-emerald-400' : 'text-red-400'
                                }`}
                              >
                                {u.is_active ? 'Active (Disable)' : 'Disabled (Enable)'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="departments">
              <div className="grid lg:grid-cols-12 gap-6 items-start">
                <Card className="lg:col-span-7">
                  <CardHeader>
                    <CardTitle>Municipal Water Departments ({departments.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="divide-y divide-slate-800">
                    {departments.map((d) => (
                      <div key={d.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-white">{d.name}</span>
                          <span className="font-mono text-xs text-cyan-300">{d.code} · {d.sla_hours}h SLA</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">{d.description}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Head: {d.head_name}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5">
                  <CardHeader>
                    <CardTitle>Add Department</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleAddDepartment} className="space-y-3">
                      <Input required placeholder="Code (e.g. DEPT-SCADA)" value={deptCode} onChange={(e) => setDeptCode(e.target.value)} />
                      <Input required placeholder="Department Name" value={deptName} onChange={(e) => setDeptName(e.target.value)} />
                      <div className="grid grid-cols-2 gap-2">
                        <Input required placeholder="Head Name" value={deptHead} onChange={(e) => setDeptHead(e.target.value)} />
                        <Input type="number" required placeholder="SLA Hours" value={deptSla} onChange={(e) => setDeptSla(e.target.value)} />
                      </div>
                      <Input required placeholder="Scope description" value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} />
                      <Button type="submit" size="sm" className="w-full">
                        <Plus className="h-3.5 w-3.5" />
                        Create Department
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="wards">
              <div className="grid lg:grid-cols-12 gap-6 items-start">
                <Card className="lg:col-span-8">
                  <CardHeader>
                    <CardTitle>Bhopal Wards Registry ({wards.length})</CardTitle>
                    <CardDescription>Synthetic ward attributes for demo routing</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-2.5 px-4 font-medium">Ward</th>
                            <th className="py-2.5 px-3 font-medium">Zone</th>
                            <th className="py-2.5 px-3 font-medium text-right">Est. Pop</th>
                            <th className="py-2.5 px-3 font-medium text-right">Supply Hrs</th>
                            <th className="py-2.5 px-4 font-medium text-right">Complaints</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {wards.map((w) => (
                            <tr key={w.id}>
                              <td className="py-2.5 px-4 font-medium text-slate-100">
                                Ward {w.ward_number} · {w.name}
                              </td>
                              <td className="py-2.5 px-3 text-slate-400">{w.zone}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                                {w.population_est.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                                {w.water_supply_hours}h/day
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                                {w.complaint_count ?? 0}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-4">
                  <CardHeader>
                    <CardTitle>Add Bhopal Ward</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleAddWard} className="space-y-3">
                      <Input type="number" required placeholder="Ward Number (e.g. 72)" value={wNum} onChange={(e) => setWNum(e.target.value)} />
                      <Input required placeholder="Ward Name (e.g. Ayodhya Nagar)" value={wName} onChange={(e) => setWName(e.target.value)} />
                      <Input required placeholder="Zone" value={wZone} onChange={(e) => setWZone(e.target.value)} />
                      <div className="grid grid-cols-2 gap-2">
                        <Input type="number" required placeholder="Pop Est." value={wPop} onChange={(e) => setWPop(e.target.value)} />
                        <Input type="number" step="0.5" required placeholder="Supply Hrs" value={wHours} onChange={(e) => setWHours(e.target.value)} />
                      </div>
                      <Button type="submit" size="sm" className="w-full">
                        <Plus className="h-3.5 w-3.5" />
                        Add Ward
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="audit">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-cyan-400" />
                    Security & Action Audit Trail
                  </CardTitle>
                  <CardDescription>Immutable log of authentications, RBAC changes, AI verifications, and approvals</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2.5 px-4 font-medium">Timestamp</th>
                          <th className="py-2.5 px-3 font-medium">Actor</th>
                          <th className="py-2.5 px-3 font-medium">Action</th>
                          <th className="py-2.5 px-3 font-medium">Entity</th>
                          <th className="py-2.5 px-4 font-medium">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                              {formatDateTime(log.created_at)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                              {log.actor_email} <span className="text-slate-500">({log.actor_role})</span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-cyan-300 whitespace-nowrap">
                              {log.action}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                              {log.entity_type} · {log.entity_id}
                            </td>
                            <td className="py-2.5 px-4 text-slate-400">{log.details}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
