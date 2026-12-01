import { useState } from 'react';
import {
  Activity,
  BrainCircuit,
  ClipboardList,
  Database,
  Droplets,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { AuthScreen } from '@/src/components/AuthScreen';
import { setApiToken } from '@/src/lib/api';
import { AssetsPage } from '@/src/pages/AssetsPage';
import { CitizenPortalPage } from '@/src/pages/CitizenPortalPage';
import { ComplaintsPage } from '@/src/pages/ComplaintsPage';
import { ExecutiveDashboard } from '@/src/pages/ExecutiveDashboard';
import { MonitoringPage } from '@/src/pages/MonitoringPage';
import { PreventionCenterPage } from '@/src/pages/PreventionCenterPage';
import { RootCausePage } from '@/src/pages/RootCausePage';
import { SettingsAdminPage } from '@/src/pages/SettingsAdminPage';
import type { UserProfile } from '@/src/types';

type NavKey =
  | 'dashboard'
  | 'complaints'
  | 'intelligence'
  | 'assets'
  | 'prevention'
  | 'monitoring'
  | 'citizen'
  | 'settings';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  function handleAuthenticated(profile: UserProfile) {
    setUser(profile);
    if (profile.role === 'citizen') {
      setActiveTab('citizen');
    } else if (profile.role === 'engineer') {
      setActiveTab('prevention');
    } else {
      setActiveTab('dashboard');
    }
  }

  function handleSignOut() {
    setApiToken(null);
    setUser(null);
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const isCitizen = user.role === 'citizen';

  const navItems: Array<{
    key: NavKey;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
  }> = [
    { key: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard, visible: !isCitizen },
    { key: 'complaints', label: 'Complaints', icon: ClipboardList, visible: !isCitizen },
    { key: 'intelligence', label: 'AI Root-Cause', icon: BrainCircuit, visible: !isCitizen },
    { key: 'assets', label: 'Water Assets', icon: Database, visible: !isCitizen },
    { key: 'prevention', label: 'Prevention Center', icon: ShieldCheck, visible: !isCitizen },
    { key: 'monitoring', label: 'Repeat Monitoring', icon: Activity, visible: !isCitizen },
    { key: 'citizen', label: 'Citizen Portal', icon: UserCheck, visible: isCitizen },
    {
      key: 'settings',
      label: user.role === 'admin' ? 'Admin & Settings' : 'Profile Settings',
      icon: Settings,
      visible: true,
    },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  const currentLabel = visibleNav.find((n) => n.key === activeTab)?.label || 'Workspace';

  const avatarFallback =
    user.role === 'engineer'
      ? '/src/assets/images/avatar_engineer_1796102411621.jpg'
      : '/src/assets/images/avatar_officer_1796102410409.jpg';

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/90 bg-[#091121]">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800/80">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <Droplets className="h-4 w-4" />
          </div>
          <span className="text-lg font-bold tracking-tight font-display text-white">
            NivaranIQ
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={user.avatar_url || avatarFallback}
              alt={user.full_name}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover border border-slate-700 bg-slate-800 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100 truncate">{user.full_name}</div>
              <div className="text-[11px] text-cyan-300 capitalize">
                {user.role}
                {user.department_name ? ` · ${user.department_name.split(' ')[0]}` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-800 bg-[#0D1628] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/80"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 bg-[#091121] border-r border-slate-800 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <span className="text-base font-bold font-display text-white">NivaranIQ</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 sticky top-0 z-30 border-b border-slate-800/80 bg-[#070D19]/90 backdrop-blur-sm px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-xs text-slate-400 truncate">
              <span>NivaranIQ</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-slate-100 font-medium">{currentLabel}</span>
            </div>
          </div>

          <div className="text-xs text-slate-400 whitespace-nowrap shrink-0 hidden sm:block">
            Bhopal Water Supply · Synthetic Demo Data
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'dashboard' && !isCitizen && (
            <ExecutiveDashboard onNavigate={(k) => setActiveTab(k as NavKey)} />
          )}
          {activeTab === 'complaints' && !isCitizen && <ComplaintsPage currentUser={user} />}
          {activeTab === 'intelligence' && !isCitizen && <RootCausePage currentUser={user} />}
          {activeTab === 'assets' && !isCitizen && <AssetsPage currentUser={user} />}
          {activeTab === 'prevention' && !isCitizen && <PreventionCenterPage currentUser={user} />}
          {activeTab === 'monitoring' && !isCitizen && <MonitoringPage />}
          {activeTab === 'citizen' && isCitizen && <CitizenPortalPage currentUser={user} />}
          {activeTab === 'settings' && (
            <SettingsAdminPage currentUser={user} onProfileUpdated={setUser} />
          )}
        </main>
      </div>
    </div>
  );
}
