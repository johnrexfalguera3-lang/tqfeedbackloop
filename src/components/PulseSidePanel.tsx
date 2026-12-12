"use client";

import React from "react";
import { usePulseTheme } from "./ThemeProvider";
import { useActiveOperator } from "./ActiveOperatorProvider";

export type QaManagerSection = "audits" | "rosters" | "sla_report";

export interface PulseSidePanelProps {
  activeRoleLabel?: string;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  onOpenAgentProfiles?: () => void;
  onSignOut: () => void;
  isQaManager?: boolean;
  activeManagerSection?: QaManagerSection;
  onSelectManagerSection?: (section: QaManagerSection) => void;
  children?: React.ReactNode;
}

export function PulseSidePanel({
  activeRoleLabel,
  unreadCount = 0,
  onOpenNotifications,
  onOpenAgentProfiles,
  onSignOut,
  isQaManager = false,
  activeManagerSection = "audits",
  onSelectManagerSection,
  children,
}: PulseSidePanelProps) {
  const { theme, toggleTheme } = usePulseTheme();
  const { activeOperator, matchingProfiles, openPicker } = useActiveOperator();

  const handleSignOutClick = () => {
    try {
      window.sessionStorage.removeItem("pulse_active_operator_v1");
    } catch {
      // ignore storage errors
    }
    onSignOut();
  };

  return (
    <aside className="w-64 shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between p-4 select-none">
      <div className="space-y-4 overflow-y-auto pr-0.5">
        {/* Brand & Active Session */}
        <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <img
              src="/gicf-pulse-logo.png"
              alt="GICF Pulse — TQ Feedback Loop"
              className="h-10 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                Pulse
              </div>
              <div className="text-[10px] font-bold tracking-wider uppercase text-indigo-600 dark:text-indigo-400 truncate">
                TQ Feedback Loop
              </div>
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
                className="rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
              >
                Switch User
              </button>
            )}
          </div>

          {activeOperator && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Active Operator
              </div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {activeOperator.full_name}
              </div>
            </div>
          )}
        </div>

        {/* Core Actions: Notifications & Agent Profiles */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              if (onOpenNotifications) {
                onOpenNotifications();
              } else {
                window.dispatchEvent(new CustomEvent("pulse:open-notifications"));
              }
            }}
            className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <span className="flex items-center gap-2.5">
              <span>🔔</span>
              <span>Notifications</span>
            </span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenAgentProfiles) {
                onOpenAgentProfiles();
              } else {
                window.dispatchEvent(new CustomEvent("pulse:open-agent-profiles"));
              }
            }}
            className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <span>👥</span>
            <span>Agent Profiles</span>
          </button>
        </div>

        {/* QA Manager Side Panel Navigation */}
        {isQaManager && onSelectManagerSection && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              QA Manager Controls
            </div>

            <button
              type="button"
              onClick={() => onSelectManagerSection("audits")}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                activeManagerSection === "audits"
                  ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                  : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>📋</span>
              <span>Audits</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectManagerSection("rosters")}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                activeManagerSection === "rosters"
                  ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                  : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>🗂️</span>
              <span>QA Team Leaders &amp; Specialists</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectManagerSection("sla_report")}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                activeManagerSection === "sla_report"
                  ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                  : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span>📊</span>
              <span>QA SLA Compliance Report</span>
            </button>
          </div>
        )}

        {children}
      </div>

      {/* Bottom Theme & Sign Out */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <span>{theme === "dark" ? "☀️ Light Mode" : "🌙 Dark Mode"}</span>
          <span className="text-[10px] uppercase text-slate-400">Toggle</span>
        </button>

        <button
          type="button"
          onClick={handleSignOutClick}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition"
        >
          <span>↪</span>
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}