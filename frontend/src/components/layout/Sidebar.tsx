import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Sparkles,
  TrendingUp,
  Compass,
  GitCompare,
  Lightbulb,
  FolderKanban,
  Plug,
  Settings,
  X,
} from 'lucide-react';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/discover', label: 'Discover', icon: Sparkles },
  { to: '/trends', label: 'Trends', icon: TrendingUp },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/compare', label: 'Compare', icon: GitCompare },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
  { to: '/workspace', label: 'Workspace', icon: FolderKanban },
  { to: '/integrations', label: 'Integrations', icon: Plug },
];

export const Sidebar: React.FC<SidebarProps> = ({ open, onClose }) => {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
      isActive
        ? 'bg-[#171B26] text-white border border-[#282F40]'
        : 'text-gray-400 hover:bg-[#131620] hover:text-gray-200 border border-transparent'
    }`;

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-[#1F2430] bg-[#0B0D13] transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#1F2430] px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-indigo-500/40 bg-indigo-600/20 text-xs font-bold tracking-tight text-indigo-300">
              TX
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-tight text-white">TRENX</span>
                <span className="rounded border border-[#252B3B] bg-[#141720] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-gray-400">
                  INGSOL
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-gray-400 hover:bg-[#161922] hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
            Intelligence
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={linkClass}
                onClick={onClose}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#1F2430] p-3">
          <NavLink to="/settings" className={linkClass} onClick={onClose}>
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings & Auth</span>
          </NavLink>
          <p className="mt-3 px-3 text-[11px] leading-relaxed text-gray-500">
            See What&apos;s Trending.
            <br />
            Know What&apos;s Next.
          </p>
        </div>
      </aside>
    </>
  );
};
