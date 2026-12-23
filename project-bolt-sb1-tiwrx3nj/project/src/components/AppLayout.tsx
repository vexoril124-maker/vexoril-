import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Hexagon,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Mic,
  ImageIcon,
  Settings,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSubscription } from '@/lib/saas';

const NAV_ITEMS = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/chat', label: 'AI Chat', icon: MessageSquare },
  { to: '/app/voice', label: 'AI Voice', icon: Mic },
  { to: '/app/image', label: 'Image Studio', icon: ImageIcon },
  { to: '/app/editor', label: 'Image Editor', icon: Wand2 },
  { to: '/app/premium', label: 'Premium', icon: Sparkles },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export function AppLayout() {
  const { user, signOut } = useAuth();
  const { subscription } = useSubscription(user?.id);
  const navigate = useNavigate();
  const isPremium = subscription && subscription.plan !== 'free';

  return (
    <div className="flex min-h-screen aurora">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-white/10 bg-ink-950/70 backdrop-blur-xl md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent-600 to-primary-600 shadow-glow-accent">
            <Hexagon size={18} className="text-white" />
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-wide text-white">
              VEXORIL <span className="text-accent-300">AI</span>
            </p>
            <p className="text-[9px] uppercase tracking-[0.2em] text-ink-500">Beyond Limits</p>
          </div>
        </div>

        <nav className="mt-2 flex-1 space-y-1 px-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  isActive
                    ? 'bg-gradient-to-r from-accent-600/25 to-primary-600/15 text-white'
                    : 'text-ink-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-accent-600 to-primary-600 text-xs font-bold text-white">
              {(user?.email ?? '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-white">{user?.email}</p>
              <p className={`text-[10px] font-semibold uppercase tracking-wider ${isPremium ? 'text-accent-300' : 'text-ink-500'}`}>
                {isPremium ? 'Premium' : 'Free'}
              </p>
            </div>
          </div>
          <button
            onClick={async () => {
              await signOut();
              navigate('/auth');
            }}
            className="btn-ghost w-full justify-start"
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </aside>

      {/* mobile top bar */}
      <div className="flex min-h-screen w-full flex-col md:pl-60">
        <header className="glass sticky top-0 z-20 flex items-center justify-between border-x-0 border-t-0 px-4 py-3 md:hidden">
          <NavLink to="/app" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent-600 to-primary-600">
              <Hexagon size={16} className="text-white" />
            </div>
            <span className="font-display text-sm font-bold text-white">VEXORIL AI</span>
          </NavLink>
          <div className="flex gap-1 overflow-x-auto">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `rounded-lg p-2 ${isActive ? 'bg-accent-500/20 text-accent-300' : 'text-ink-400'}`
                }
                aria-label={label}
              >
                <Icon size={17} />
              </NavLink>
            ))}
          </div>
        </header>

        <main className="flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
