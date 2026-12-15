"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePulseTheme } from "./ThemeProvider";
import { useActiveOperator } from "./ActiveOperatorProvider";
import { createClient } from "@/lib/supabase/client";

export type QaManagerSection = "audits" | "rosters" | "sla_report";
export type SeniorAdminSection = "none" | "managers" | "trainers";

export interface PulseNotificationItem {
  id: string | number;
  ticket_id?: string | null;
  coaching_status?: string | null;
  message?: string | null;
  target_role?: string | null;
  actor_name?: string | null;
  is_read?: boolean | null;
  created_at?: string | null;
  target_path?: string | null;
  focus_action?: string | null;
}

export interface PulseSidePanelProps {
  activeRoleLabel?: string;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  onOpenAgentProfiles?: () => void;
  onOpenTrainerSlaReport?: () => void;
  showTrainerSlaReport?: boolean;
  onSignOut: () => void;
  isQaManager?: boolean;
  activeManagerSection?: QaManagerSection;
  onSelectManagerSection?: (section: QaManagerSection) => void;
  isSeniorManager?: boolean;
  activeSeniorSection?: SeniorAdminSection;
  onSelectSeniorSection?: (section: SeniorAdminSection) => void;
  children?: React.ReactNode;
  // Compatibility aliases from earlier dashboard versions.
  activeSection?: "audits" | "roster" | "sla";
  onSelectSection?: (section: "audits" | "roster" | "sla") => void;
  isQaTeamLeader?: boolean;
  onOpenQaIntake?: () => void;
}

export function PulseSidePanel({
  activeRoleLabel,
  unreadCount,
  onOpenNotifications,
  onOpenAgentProfiles,
  onOpenTrainerSlaReport,
  showTrainerSlaReport = false,
  onSignOut,
  isQaManager = false,
  activeManagerSection,
  onSelectManagerSection,
  isSeniorManager = false,
  activeSeniorSection = "none",
  onSelectSeniorSection,
  children,
  activeSection,
  onSelectSection,
  isQaTeamLeader = false,
  onOpenQaIntake,
}: PulseSidePanelProps) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const { theme, toggleTheme } = usePulseTheme();
  const { activeOperator, matchingProfiles, openPicker } = useActiveOperator();

  const [notifications, setNotifications] = useState<PulseNotificationItem[]>([]);
  const [notificationCountOverride, setNotificationCountOverride] =
    useState<number | null>(null);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  const normalizedActiveSection: QaManagerSection =
    activeManagerSection ||
    (activeSection === "roster"
      ? "rosters"
      : activeSection === "sla"
        ? "sla_report"
        : "audits");

  const showQaIntakeButton = useMemo(() => {
    if (isQaManager) {
      return false;
    }
    if (isQaTeamLeader || (pathname ?? "").startsWith("/dashboard/intake")) {
      return true;
    }
    const roleText =
      `${activeRoleLabel || ""} ${activeOperator?.role_category || ""} ${activeOperator?.job_title || ""}`.toLowerCase();
    return roleText.includes("qa");
  }, [
    isQaManager,
    isQaTeamLeader,
    pathname,
    activeRoleLabel,
    activeOperator?.role_category,
    activeOperator?.job_title,
  ]);

  const fetchNotifications = useCallback(async () => {
    setLoadingNotifs(true);
    setNotifError(null);
    try {
      const { data, error } = await supabase
        .from("qa_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(25);

      if (error) {
        setNotifError(error.message);
        setNotifications([]);
      } else {
        setNotifications((data as PulseNotificationItem[]) || []);
      }
    } catch (error) {
      setNotifError(
        error instanceof Error ? error.message : "Unable to load notifications."
      );
    } finally {
      setLoadingNotifs(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications, pathname]);

  useEffect(() => {
    const onUnreadCount = (event: Event) => {
      const customEvent = event as CustomEvent<{ count?: number }>;
      const count =
        typeof customEvent.detail?.count === "number"
          ? Math.max(0, customEvent.detail.count)
          : null;
      setNotificationCountOverride(count);
    };
    window.addEventListener(
      "pulse:notifications-unread-count",
      onUnreadCount
    );
    return () =>
      window.removeEventListener(
        "pulse:notifications-unread-count",
        onUnreadCount
      );
  }, []);

  const internalUnreadCount = useMemo(
    () => notifications.filter((item) => !item.is_read).length,
    [notifications]
  );
  const shownUnreadCount =
    notificationCountOverride ?? unreadCount ?? internalUnreadCount;

  const handleOpenNotifications = () => {
    if (onOpenNotifications) {
      onOpenNotifications();
    }
    window.dispatchEvent(new Event("pulse:open-notifications"));
    if (!onOpenNotifications) {
      setNotifModalOpen(true);
      void fetchNotifications();
    }
  };

  const handleOpenProfiles = () => {
    onSelectSeniorSection?.("none");
    window.dispatchEvent(
      new CustomEvent("pulse:open-senior-section", { detail: { section: "none" } })
    );
    if (onOpenAgentProfiles) {
      onOpenAgentProfiles();
    }
    window.dispatchEvent(new CustomEvent("pulse:open-agent-profiles"));
  };

  const handleOpenQaIntake = () => {
    onSelectSeniorSection?.("none");
    window.dispatchEvent(
      new CustomEvent("pulse:open-senior-section", { detail: { section: "none" } })
    );
    if (onOpenQaIntake) {
      onOpenQaIntake();
    }
    const currentPath = pathname || window.location.pathname;
    if (!currentPath.startsWith("/dashboard/intake")) {
      router.push("/dashboard/intake?openIntake=1");
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("openIntake", "1");
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
    window.dispatchEvent(
      new CustomEvent("pulse:open-qa-intake", { detail: { open: true } })
    );
  };

  const handleOpenTrainerSla = () => {
    onSelectSeniorSection?.("none");
    window.dispatchEvent(
      new CustomEvent("pulse:open-senior-section", { detail: { section: "none" } })
    );
    if (onOpenTrainerSlaReport) {
      onOpenTrainerSlaReport();
    }
    if (pathname !== "/dashboard/review") {
      router.push("/dashboard/review?view=sla");
      return;
    }
    window.dispatchEvent(new CustomEvent("pulse:open-trainer-sla"));
  };

  const handleSelectSeniorView = (section: "managers" | "trainers") => {
    onSelectSeniorSection?.(section);
    window.dispatchEvent(
      new CustomEvent("pulse:open-senior-section", { detail: { section } })
    );
  };

  const markNotificationRead = async (item: PulseNotificationItem) => {
    setNotifications((previous) =>
      previous.map((row) =>
        row.id === item.id ? { ...row, is_read: true } : row
      )
    );
    await supabase
      .from("qa_notifications")
      .update({ is_read: true })
      .eq("id", item.id);
  };

  const markAllNotificationsRead = async () => {
    const unreadIds = notifications
      .filter((row) => !row.is_read)
      .map((row) => row.id);
    if (unreadIds.length === 0) return;

    setNotifications((previous) =>
      previous.map((row) => ({ ...row, is_read: true }))
    );
    await supabase
      .from("qa_notifications")
      .update({ is_read: true })
      .in("id", unreadIds);
  };

  const navigateToTarget = (
    targetPath: string,
    ticketId?: string | null,
    focusAction?: string | null
  ) => {
    const cleanPath = targetPath.startsWith("/") ? targetPath : "/dashboard";
    const url = new URL(cleanPath, window.location.origin);
    if (ticketId) url.searchParams.set("ticket", ticketId);
    if (focusAction) url.searchParams.set("focus", focusAction);

    const nextPath = `${url.pathname}${url.search}`;
    setNotifModalOpen(false);

    if (url.pathname === pathname) {
      window.history.replaceState(null, "", nextPath);
      if (ticketId) {
        const row =
          (focusAction
            ? document.getElementById(`action-${focusAction}-${ticketId}`)
            : null) || document.getElementById(`ticket-row-${ticketId}`);
        row?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    router.push(nextPath);
  };

  const handleNotificationClick = async (item: PulseNotificationItem) => {
    if (!item.is_read) await markNotificationRead(item);

    if (item.target_path) {
      navigateToTarget(item.target_path, item.ticket_id, item.focus_action);
      return;
    }

    if (isQaManager) {
      onSelectManagerSection?.("audits");
      onSelectSection?.("audits");
      setNotifModalOpen(false);
      document
        .getElementById("qa-manager-audits")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    if (pathname?.startsWith("/dashboard/coaching")) {
      navigateToTarget("/dashboard/coaching", item.ticket_id, item.focus_action);
    } else if (pathname?.startsWith("/dashboard/intake")) {
      navigateToTarget("/dashboard/intake", item.ticket_id, item.focus_action);
    } else if (pathname?.startsWith("/dashboard/review")) {
      navigateToTarget("/dashboard/review", item.ticket_id, item.focus_action);
    } else {
      navigateToTarget("/dashboard", item.ticket_id, item.focus_action);
    }
  };

  const selectManagerSection = (
    section: QaManagerSection,
    elementId: string
  ) => {
    onSelectSeniorSection?.("none");
    onSelectManagerSection?.(section);
    if (section === "audits") onSelectSection?.("audits");
    if (section === "rosters") onSelectSection?.("roster");
    if (section === "sla_report") onSelectSection?.("sla");

    if (pathname !== "/dashboard") {
      const querySection =
        section === "rosters"
          ? "roster"
          : section === "sla_report"
            ? "sla"
            : "audits";
      router.push(`/dashboard?section=${querySection}`);
      return;
    }

    window.requestAnimationFrame(() => {
      document
        .getElementById(elementId)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleSignOutClick = () => {
    try {
      window.sessionStorage.removeItem("pulse_active_operator_v1");
    } catch {
      // Storage can be unavailable.
    }
    onSignOut();
  };

  return (
    <>
      <aside className="w-64 shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between p-4 select-none">
        <div className="space-y-4 overflow-y-auto pr-0.5">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src="/gicf-pulse-logo.png"
                alt="GICF Pulse - TQ Feedback Loop"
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

          <div className="space-y-1">
            <button
              type="button"
              onClick={handleOpenProfiles}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <span>Agent Profiles</span>
            </button>

            {showQaIntakeButton && (
              <button
                type="button"
                onClick={handleOpenQaIntake}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <span>QA Audit Intake</span>
              </button>
            )}

            {showTrainerSlaReport && (
              <button
                type="button"
                onClick={handleOpenTrainerSla}
                className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <span>Trainer SLA Compliance Report</span>
              </button>
            )}

            {isSeniorManager && (
              <>
                <button
                  type="button"
                  onClick={() => handleSelectSeniorView("managers")}
                  className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeSeniorSection === "managers"
                      ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <span>Managers</span>
                  <span className="rounded bg-indigo-100 dark:bg-indigo-900/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    Admin
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSeniorView("trainers")}
                  className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeSeniorSection === "trainers"
                      ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <span>Trainers</span>
                  <span className="rounded bg-indigo-100 dark:bg-indigo-900/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    Admin
                  </span>
                </button>
              </>
            )}
          </div>

          {isQaManager && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                QA Manager Controls
              </div>

              {[
                {
                  section: "audits" as const,
                  elementId: "qa-manager-audits",
                  label: "Audits",
                },
                {
                  section: "rosters" as const,
                  elementId: "qa-manager-roster",
                  label: "QA Team Leaders & Specialists",
                },
                {
                  section: "sla_report" as const,
                  elementId: "qa-manager-sla",
                  label: "QA SLA Compliance Report",
                },
              ].map((item) => (
                <button
                  key={item.section}
                  type="button"
                  onClick={() =>
                    selectManagerSection(item.section, item.elementId)
                  }
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    normalizedActiveSection === item.section &&
                    activeSeniorSection === "none"
                      ? "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {children}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {theme === "dark" ? (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={handleSignOutClick}
            className="flex-1 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition"
          >
            Sign out
          </button>
        </div>
      </aside>

      {notifModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pulse-notifications-modal-title"
          onClick={() => setNotifModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
              <div>
                <h3
                  id="pulse-notifications-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  Notifications
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {shownUnreadCount > 0
                    ? `${shownUnreadCount} unread notification${shownUnreadCount === 1 ? "" : "s"}`
                    : "All caught up"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {shownUnreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-96 space-y-2.5 overflow-y-auto">
              {loadingNotifs ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Checking notifications...
                </div>
              ) : notifError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                  {notifError}
                </div>
              ) : notifications.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    No recent notifications
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    There are no recent notifications for your workspace.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3.5 ${
                      !item.is_read
                        ? "border-indigo-200 bg-indigo-50/50 dark:border-indigo-900/70 dark:bg-indigo-950/30"
                        : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void handleNotificationClick(item)}
                        className="flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {!item.is_read && (
                            <span className="inline-block h-2 w-2 rounded-full bg-indigo-600" />
                          )}
                          {item.ticket_id && (
                            <span className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                              {item.ticket_id}
                            </span>
                          )}
                          {item.coaching_status && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {item.coaching_status}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-100">
                          {item.message || "Notification update available."}
                        </p>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.actor_name ? `${item.actor_name} · ` : ""}
                          {item.created_at
                            ? new Date(item.created_at).toLocaleString()
                            : "Recent"}
                          {" · Click to open"}
                        </div>
                      </button>

                      {!item.is_read && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(item)}
                          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}