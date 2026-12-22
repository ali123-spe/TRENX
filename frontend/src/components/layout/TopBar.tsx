import React from 'react';
import { Menu, LogOut, UserCheck, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useProject } from '../../contexts/ProjectContext';

interface TopBarProps {
  onMenuClick: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onMenuClick }) => {
  const { user, signOut, isConfigured } = useAuth();
  const { projects, activeProjectId, setActiveProjectId } = useProject();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#1F2430] bg-[#090A0F]/90 px-4 backdrop-blur-md lg:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="rounded-md border border-[#1F2430] p-1.5 text-gray-400 hover:bg-[#161922] hover:text-white lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">Project:</span>
          <select
            value={activeProjectId ?? ''}
            onChange={(e) => setActiveProjectId(e.target.value || null)}
            className="h-8 rounded-md border border-[#252B3B] bg-[#101218] px-2.5 text-xs font-medium text-gray-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {!isConfigured && (
          <span className="hidden items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 sm:inline-flex">
            <ShieldAlert className="h-3.5 w-3.5" />
            Supabase env not configured
          </span>
        )}
        {user ? (
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 text-xs text-gray-300 sm:inline-flex">
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
              {user.email}
            </span>
            <button
              onClick={() => signOut()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#252B3B] bg-[#101218] px-2.5 py-1 text-xs text-gray-300 hover:bg-[#161922] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        ) : (
          <a
            href="/settings"
            className="rounded-md border border-[#252B3B] bg-[#101218] px-3 py-1 text-xs font-medium text-gray-300 hover:bg-[#161922] hover:text-white"
          >
            Sign in
          </a>
        )}
      </div>
    </header>
  );
};
