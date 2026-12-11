"use client";

import React from "react";
import { usePulseTheme } from "./ThemeProvider";
import { useActiveOperator } from "./ActiveOperatorProvider";

interface PulseSidePanelProps {
  activeRoleLabel?: string;
  unreadCount?: number;
  onOpenNotifications: () => void;
  onOpenAgentProfiles: () => void;
  onSignOut: () => void;
  children?: React.ReactNode;
}

function Icon({ name, className = "w-4 h-4" }: { name: "sun" | "moon" | "bell" | "users" | "signout"; className?: string }) {
  const common = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2 };
  if (name === "sun") return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l1.41-1.41m11.32-11.32 1.41-1.41" /></svg>;
  if (name === "moon") return <svg {...common}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" /></svg>;
  if (name === "bell") return <svg {...common}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
  if (name === "users") return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
  return <svg {...common}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>;
}

export function PulseSidePanel({
  activeRoleLabel,
  unreadCount = 0,
  onOpenNotifications,
  onOpenAgentProfiles,
  onSignOut,
  children,
}: PulseSidePanelProps) {
  const { theme, toggleTheme } = usePulseTheme();
  const { activeOperator, matchingProfiles, openPicker } =
    useActiveOperator();

  const handleSignOutClick = () => {
    window.sessionStorage.removeItem("pulse_active_operator_v1");
    onSignOut();
  };

  return (
    <aside className="w-64 shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between p-4 select-none">
      <div className="space-y-5 overflow-y-auto pr-0.5">
        <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <img
              src="/gicf-pulse-logo.png"
              alt="GICF Pulse - TQ Feedback Loop"
              className="h-10 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">Pulse</div>
              <div className="text-[10px] font-bold tracking-wider uppercase text-indigo-600 dark:text-indigo-400 truncate">TQ Feedback Loop</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {activeRoleLabel && (
              <span className="inline-block rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {activeRoleLabel}
              </span>
            )}
            {matchingProfiles.length > 1 && (
              <button
                type="button"
                onClick={openPicker}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                Switch User
              </button>
            )}
          </div>
          {activeOperator && (
            <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700/80 dark:bg-slate-800/70">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Active Operator
              </div>
              <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                {activeOperator.full_name}
              </div>
            </div>
          )}
        </div>
        <nav className="space-y-1.5">
          <button type="button" onClick={onOpenNotifications} className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            <span className="flex items-center gap-2.5"><Icon name="bell" className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />Notifications</span>
            {unreadCount > 0 && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">{unreadCount}</span>}
          </button>
          <button type="button" onClick={onOpenAgentProfiles} className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            <Icon name="users" className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />Agent Profiles
          </button>
        </nav>
        {children && <div className="pt-2 border-t border-slate-100 dark:border-slate-800">{children}</div>}
      </div>
      <div className="pt-3 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <button type="button" onClick={toggleTheme} aria-label="Toggle dark and light mode" className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
          <span className="flex items-center gap-2"><Icon name={theme === "dark" ? "sun" : "moon"} className={`w-4 h-4 ${theme === "dark" ? "text-amber-400" : "text-slate-700"}`} />{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          <span className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-500 dark:text-slate-400"><Icon name="sun" className="w-3 h-3 text-amber-500" /><Icon name="moon" className="w-3 h-3 text-indigo-400" /></span>
        </button>
        <button type="button" onClick={handleSignOutClick} className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition">
          <Icon name="signout" className="w-4 h-4" />Sign out
        </button>
      </div>
    </aside>
  );
}
