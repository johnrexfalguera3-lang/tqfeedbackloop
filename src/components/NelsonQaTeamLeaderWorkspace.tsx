"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import { QaRosterDrillDown } from "@/components/QaRosterDrillDown";
import {
  AgentProfileModal,
  type AgentTicketSummary,
} from "@/components/AgentProfileModal";
import {
  InterventionLogEntry,
  QaSpecialistRosterItem,
  computeCoordinatingCounts,
  matchesQaSpecialist,
} from "@/lib/philcareWorkflow";
import { exportQaTicketsToExcel, exportQaTicketsToPdf } from "@/lib/exportLogs";

type PendingReasonCode = "LEAVE" | "ABSENT" | "UNAVAILABLE" | "PENDING_ACK";

const PENDING_REASON_META: Record<
  PendingReasonCode,
  { label: string; badgeClass: string; icon: string }
> = {
  LEAVE: {
    label: "Assignee on Leave",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-800",
    icon: "🏖️",
  },
  ABSENT: {
    label: "Assignee Absent",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-800",
    icon: "🚫",
  },
  UNAVAILABLE: {
    label: "Assignee Unavailable",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-800",
    icon: "⏳",
  },
  PENDING_ACK: {
    label: "Pending Acknowledgement / Log",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-700",
    icon: "🔔",
  },
};

const PENDING_REASON_ORDER: PendingReasonCode[] = [
  "PENDING_ACK",
  "LEAVE",
  "ABSENT",
  "UNAVAILABLE",
];

interface QaSavedTicketRow {
  id: string;
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  agentTenure: string;
  triggerSource: string;
  issueCategory: string;
  priorityLevel: string;
  ticketStatus: string;
  callReference: string;
  qaNotes: string;
  loggedByName: string;
  createdAt: string;
  occurrenceNumber: number;
  correctiveActionFlag: string;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgedBy?: string | null;
  agentAcknowledgmentNote?: string | null;
  pendingReasonCode?: PendingReasonCode;
}

interface AccountNotificationItem {
  id: string;
  ticketId: string;
  account: string;
  title: string;
  detail: string;
  createdAt: string;
  isRead: boolean;
}

const PRIORITY_GUIDE: Record<
  string,
  { ackTat: string; interventionTat: string; requirement: string; action: string }
> = {
  High: {
    ackTat: "Within 1 business hour",
    interventionTat: "Within 1 business day",
    requirement:
      "Mandatory training intervention when findings reveal a critical knowledge or skill gap, recurring major errors, widespread process misunderstanding, or failure to follow established guidelines.",
    action:
      "Immediate targeted retraining, focused refresher, knowledge validation, and post-training assessment.",
  },
  Medium: {
    ackTat: "Within 1 business day",
    interventionTat: "Within 3 business days",
    requirement:
      "Training intervention when similar findings repeatedly occur, multiple agents demonstrate the same knowledge gap, or coaching alone does not improve performance.",
    action:
      "Targeted refresher session, process walkthrough, reinforcement, and knowledge checks.",
  },
  Low: {
    ackTat: "Within 2 business days",
    interventionTat: "Within 5 business days or next training batch",
    requirement:
      "Training intervention is not immediately required for isolated minor errors unless these become recurring or show an emerging trend.",
    action:
      "Individual feedback, supervisor coaching, monitoring, and trend evaluation.",
  },
};

function getTatSummary(priority: string): { ack: string; intervention: string } {
  const g = PRIORITY_GUIDE[priority] ?? PRIORITY_GUIDE.Medium;
  return { ack: g.ackTat, intervention: g.interventionTat };
}

function BellIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function NelsonQaTeamLeaderWorkspace() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const operatorName =
    activeOperator?.full_name?.trim() || "Nelson Juanerio";
  const operatorEmail = (
    activeOperator?.email ||
    authEmail ||
    "Nelson.Juanerio@gicf.ph"
  ).trim();

  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<QaSpecialistRosterItem | null>(null);

  const [intakeModalOpen, setIntakeModalOpen] = useState<boolean>(false);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState<boolean>(false);
  const [agentProfileModalOpen, setAgentProfileModalOpen] =
    useState<boolean>(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const [tickets, setTickets] = useState<QaSavedTicketRow[]>([]);
  const [interventionLogs, setInterventionLogs] = useState<
    InterventionLogEntry[]
  >([]);
  const [notifications, setNotifications] = useState<AccountNotificationItem[]>(
    []
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Intake Form Modal fields
  const [account, setAccount] = useState<string>("Philcare");
  const [agentTenure, setAgentTenure] = useState<string>("Regular");
  const [agentName, setAgentName] = useState<string>("");
  const [agentId, setAgentId] = useState<string>("");
  const [triggerSource, setTriggerSource] = useState<string>("Error");
  const [issueCategory, setIssueCategory] = useState<string>("Process Error");
  const [priorityLevel, setPriorityLevel] = useState<string>("Medium");
  const [ticketStatus, setTicketStatus] = useState<string>("Open");
  const [callReference, setCallReference] = useState<string>("");
  const [qaNotes, setQaNotes] = useState<string>("");

  const loadData = useCallback(async () => {
    try {
      const { data: rows, error } = await supabase
        .from("qa_audit_tickets")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(rows)) {
        const mapped: QaSavedTicketRow[] = rows
          .filter(
            (r) =>
              !r.account ||
              String(r.account).trim().toLowerCase() === "philcare"
          )
          .map((r, idx) => ({
            id: String(r.id ?? idx),
            ticketId: String(r.ticket_id ?? `PHC-2026-000${idx + 1}`),
            account: String(r.account ?? "Philcare"),
            agentName: String(r.agent_name ?? "Agent"),
            agentId: String(r.agent_id ?? "—"),
            agentTenure: String(r.agent_tenure ?? "Regular"),
            triggerSource: String(r.trigger_source ?? "Error"),
            issueCategory: String(r.issue_category ?? "Process Error"),
            priorityLevel: String(r.priority_level ?? "Medium"),
            ticketStatus: String(r.ticket_status ?? "Open"),
            callReference: String(r.call_reference ?? "N/A"),
            qaNotes: String(r.qa_notes ?? ""),
            loggedByName: String(r.logged_by_name ?? operatorName),
            createdAt: String(r.created_at ?? new Date().toISOString()),
            occurrenceNumber: Number(r.occurrence_number ?? 1),
            correctiveActionFlag: String(
              r.corrective_action_flag ?? "Coaching"
            ),
            agentAcknowledgedAt: r.agent_acknowledged_at ?? null,
            agentAcknowledgedBy: r.agent_acknowledged_by ?? null,
            agentAcknowledgmentNote: r.agent_acknowledgment_note ?? null,
            pendingReasonCode: "PENDING_ACK",
          }));

        setTickets(mapped);
        setNotifications((prev) => {
          const existingMap = new Map(prev.map((n) => [n.ticketId, n]));
          return mapped.map((t) => {
            const old = existingMap.get(t.ticketId);
            return {
              id: old?.id ?? `notif-${t.ticketId}`,
              ticketId: t.ticketId,
              account: t.account,
              title: `${t.ticketId} · ${t.account} (${t.agentName})`,
              detail: `Logged by ${t.loggedByName} — ${t.issueCategory} (${t.priorityLevel})`,
              createdAt: t.createdAt,
              isRead: old?.isRead ?? false,
            };
          });
        });
      }

      const { data: intRows } = await supabase
        .from("qa_intervention_logs")
        .select("*");
      if (Array.isArray(intRows)) {
        setInterventionLogs(intRows as InterventionLogEntry[]);
      }
    } catch {
      // Keep current state if offline or table empty
    }
  }, [supabase, operatorName]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Single listener for side-panel triggers
  useEffect(() => {
    const onOpenIntake = () => setIntakeModalOpen(true);
    const onOpenNotifications = () => setNotifPopoverOpen((prev) => !prev);
    const onOpenAgentProfiles = (event: Event) => {
      const custom = event as CustomEvent<{ agentId?: string }>;
      setSelectedAgentId(custom.detail?.agentId ?? tickets[0]?.agentId ?? null);
      setAgentProfileModalOpen(true);
    };

    window.addEventListener("pulse:open-qa-intake", onOpenIntake);
    window.addEventListener("pulse:open-notifications", onOpenNotifications);
    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);

    return () => {
      window.removeEventListener("pulse:open-qa-intake", onOpenIntake);
      window.removeEventListener("pulse:open-notifications", onOpenNotifications);
      window.removeEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    };
  }, [tickets]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("pulse:notifications-unread-count", {
        detail: { count: unreadCount },
      })
    );
  }, [unreadCount]);

  const visibleTickets = useMemo(() => {
    let list = tickets;
    if (scopeMode === "mine") {
      const lower = operatorName.toLowerCase();
      list = list.filter(
        (t) => (t.loggedByName || "").trim().toLowerCase() === lower
      );
    }
    if (selectedSpecialist) {
      list = list.filter((t) =>
        matchesQaSpecialist(t.loggedByName, selectedSpecialist)
      );
    }
    return list;
  }, [tickets, scopeMode, operatorName, selectedSpecialist]);

  const summary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;
    let reopenedTickets = 0;

    for (const t of visibleTickets) {
      const s = (t.ticketStatus || "").toLowerCase();
      if (s === "closed" || s === "validated") closed += 1;
      else if (
        s.includes("progress") ||
        s.includes("acknowledged") ||
        s.includes("intervention")
      ) {
        inProgress += 1;
      } else {
        open += 1;
      }
      if (s === "reopened" || t.occurrenceNumber > 1) reopenedTickets += 1;
    }

    const visibleIds = new Set(visibleTickets.map((t) => t.ticketId));
    const scopedLogs = interventionLogs.filter((l) =>
      visibleIds.has(l.ticket_id)
    );
    const coord = computeCoordinatingCounts(reopenedTickets, scopedLogs);

    return {
      totalTickets: visibleTickets.length,
      open,
      inProgress,
      closed,
      reopenCount: coord.reopenCount,
      interventionCount: coord.interventionCount,
      followUpCount: coord.followUpCount,
    };
  }, [visibleTickets, interventionLogs]);

  const profileTickets = useMemo<AgentTicketSummary[]>(
    () =>
      tickets.map((t) => ({
        ticketId: t.ticketId,
        account: t.account,
        agentName: t.agentName,
        agentId: t.agentId,
        agentTenure: t.agentTenure,
        triggerSource: t.triggerSource,
        issueCategory: t.issueCategory,
        priorityLevel: t.priorityLevel,
        ticketStatus: t.ticketStatus,
        qaNotes: t.qaNotes,
        createdAt: t.createdAt,
        occurrenceNumber: t.occurrenceNumber,
        correctiveActionFlag: t.correctiveActionFlag,
        agentAcknowledgedAt: t.agentAcknowledgedAt ?? null,
        agentAcknowledgedBy: t.agentAcknowledgedBy ?? null,
        agentAcknowledgmentNote: t.agentAcknowledgmentNote ?? null,
      })),
    [tickets]
  );

  const handleOpenNotificationTicket = (item: AccountNotificationItem) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
    );
    setNotifPopoverOpen(false);
    router.push(`/dashboard/intake?ticket=${encodeURIComponent(item.ticketId)}`);
  };

  const handleToggleNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: !n.isRead } : n))
    );
  };

  const handleCyclePendingReason = (ticketId: string) => {
    setTickets((prev) =>
      prev.map((t) => {
        if (t.ticketId !== ticketId) return t;
        const current = t.pendingReasonCode ?? "PENDING_ACK";
        const idx = PENDING_REASON_ORDER.indexOf(current);
        const next =
          PENDING_REASON_ORDER[(idx + 1) % PENDING_REASON_ORDER.length];
        return { ...t, pendingReasonCode: next };
      })
    );
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentName.trim()) return;
    setSubmitting(true);
    setFeedback(null);

    const nowIso = new Date().toISOString();
    const seq = String(tickets.length + 1).padStart(4, "0");
    const newId = `PHC-${new Date().getFullYear()}-${seq}`;

    const row: QaSavedTicketRow = {
      id: `${Date.now()}`,
      ticketId: newId,
      account,
      agentName: agentName.trim(),
      agentId: agentId.trim() || "PHC-AGENT",
      agentTenure,
      triggerSource,
      issueCategory,
      priorityLevel,
      ticketStatus,
      callReference: callReference.trim() || "N/A",
      qaNotes: qaNotes.trim(),
      loggedByName: operatorName,
      createdAt: nowIso,
      occurrenceNumber: 1,
      correctiveActionFlag: "Coaching",
      pendingReasonCode: "PENDING_ACK",
    };

    try {
      await supabase.from("qa_audit_tickets").insert({
        ticket_id: row.ticketId,
        account: row.account,
        agent_name: row.agentName,
        agent_id: row.agentId,
        agent_tenure: row.agentTenure,
        trigger_source: row.triggerSource,
        issue_category: row.issueCategory,
        priority_level: row.priorityLevel,
        ticket_status: row.ticketStatus,
        call_reference: row.callReference,
        qa_notes: row.qaNotes,
        logged_by_name: operatorName,
        created_at: nowIso,
      });
    } catch {
      // Keep local state if insert fails
    }

    setTickets((prev) => [row, ...prev]);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        ticketId: row.ticketId,
        account: row.account,
        title: `${row.ticketId} · ${row.account} (${row.agentName})`,
        detail: `Logged by ${operatorName} — ${row.issueCategory} (${row.priorityLevel})`,
        createdAt: nowIso,
        isRead: false,
      },
      ...prev,
    ]);

    setAgentName("");
    setAgentId("");
    setCallReference("");
    setQaNotes("");
    setSubmitting(false);
    setIntakeModalOpen(false);
    setFeedback(`Created ${row.ticketId} for ${row.agentName}.`);
  };

  const guide = PRIORITY_GUIDE[priorityLevel] ?? PRIORITY_GUIDE.Medium;

  return (
    <div className="space-y-6">
      {/* Top Session Header with Bell Icon directly below Reset Test Records */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              QA Team Leader Workspace
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Welcome, {operatorName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              PhilCare QA audit intake and specialist oversight ({operatorEmail})
            </p>
          </div>

          <div className="relative flex flex-col items-end gap-2 self-start">
            <button
              type="button"
              onClick={() => {
                setSelectedSpecialist(null);
                setScopeMode("all");
                void loadData();
              }}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Reset Test Records
            </button>

            <button
              type="button"
              onClick={() => setNotifPopoverOpen((prev) => !prev)}
              aria-label="PhilCare Audit Notifications"
              title="PhilCare Audit Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <BellIcon className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Compact Scrollable Notification Popover directly under Bell Icon */}
            {notifPopoverOpen && (
              <div
                role="dialog"
                aria-label="PhilCare Audit Notifications"
                className="absolute top-21 right-0 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:w-96"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      PhilCare audits — click ticket to open &amp; mark read
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifPopoverOpen(false)}
                    aria-label="Close notifications"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100"
                  >
                    ✕
                  </button>
                </div>

                <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto pr-0.5">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">
                      No audit notifications for Philcare.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-3 text-xs ${
                          n.isRead
                            ? "border-slate-200 bg-slate-50/70 text-slate-600"
                            : "border-indigo-200 bg-indigo-50/50 text-slate-900"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenNotificationTicket(n)}
                            className="text-left font-bold text-indigo-700 hover:underline"
                          >
                            {n.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleNotificationRead(n.id)}
                            className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            {n.isRead ? "Mark Unread" : "Mark Read"}
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">
                          {n.detail}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setScopeMode("mine")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                scopeMode === "mine"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              My Logs &amp; Activities
            </button>
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                scopeMode === "all"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Account Logs
            </button>
          </div>

          <div className="text-xs text-slate-500">
            Viewing as <strong>{operatorName}</strong>
            {selectedSpecialist ? ` · ${selectedSpecialist.name}` : ""}
          </div>
        </div>
      </section>

      {/* Assigned QA Specialist Roster (PhilCare) */}
      <QaRosterDrillDown
        viewerRole="qa_team_leader"
        viewerEmail={operatorEmail}
        selectedSpecialistName={selectedSpecialist?.name ?? null}
        onSelectSpecialist={(specialistName) =>
          setSelectedSpecialist(
            specialistName
              ? {
                  name: specialistName,
                  accountScope: "PhilCare",
                  sharedEmail: "",
                  matchNames: [specialistName],
                }
              : null
          )
        }
      />

      {/* Single Live Summary Counter Row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Total Tickets</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {summary.totalTickets}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Open</div>
          <div className="mt-1 text-xl font-bold text-amber-700">
            {summary.open}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">In Progress</div>
          <div className="mt-1 text-xl font-bold text-indigo-700">
            {summary.inProgress}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Closed</div>
          <div className="mt-1 text-xl font-bold text-emerald-700">
            {summary.closed}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Reopen #</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {summary.reopenCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Intervention #</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {summary.interventionCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-[11px] text-slate-500">Follow-Up #</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {summary.followUpCount}
          </div>
        </div>
      </section>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Saved Tickets Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Saved Tickets ({visibleTickets.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Most recent QA audit submissions for PhilCare
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportQaTicketsToExcel(
                  visibleTickets.map((t) => ({
                    ticketId: t.ticketId,
                    account: t.account,
                    agentName: t.agentName,
                    agentId: t.agentId,
                    agentTenure: t.agentTenure,
                    triggerSource: t.triggerSource,
                    issueCategory: t.issueCategory,
                    priorityLevel: t.priorityLevel,
                    ticketStatus: t.ticketStatus,
                    callReference: t.callReference,
                    qaNotes: t.qaNotes,
                    createdAt: t.createdAt,
                    occurrenceNumber: t.occurrenceNumber,
                    correctiveActionFlag: t.correctiveActionFlag,
                    agentAcknowledgedAt: t.agentAcknowledgedAt ?? null,
                    agentAcknowledgedBy: t.agentAcknowledgedBy ?? null,
                  }))
                )
              }
              disabled={visibleTickets.length === 0}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Export .xlsx
            </button>
            <button
              type="button"
              onClick={() =>
                exportQaTicketsToPdf(
                  visibleTickets.map((t) => ({
                    ticketId: t.ticketId,
                    account: t.account,
                    agentName: t.agentName,
                    agentId: t.agentId,
                    agentTenure: t.agentTenure,
                    triggerSource: t.triggerSource,
                    issueCategory: t.issueCategory,
                    priorityLevel: t.priorityLevel,
                    ticketStatus: t.ticketStatus,
                    callReference: t.callReference,
                    qaNotes: t.qaNotes,
                    createdAt: t.createdAt,
                    occurrenceNumber: t.occurrenceNumber,
                    correctiveActionFlag: t.correctiveActionFlag,
                    agentAcknowledgedAt: t.agentAcknowledgedAt ?? null,
                    agentAcknowledgedBy: t.agentAcknowledgedBy ?? null,
                  }))
                )
              }
              disabled={visibleTickets.length === 0}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Export PDF
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 pr-3">Ticket ID</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Agent</th>
                <th className="py-2.5 px-3">Category / Trigger</th>
                <th className="py-2.5 px-3">Priority &amp; TAT</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3">QA Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No PhilCare tickets found. Open QA Audit Intake from the side
                    panel to create one.
                  </td>
                </tr>
              ) : (
                visibleTickets.map((t) => {
                  const tat = getTatSummary(t.priorityLevel);
                  const isClosed =
                    t.ticketStatus === "Closed" || t.ticketStatus === "Validated";
                  const reasonMeta =
                    PENDING_REASON_META[t.pendingReasonCode ?? "PENDING_ACK"];

                  return (
                    <tr key={t.id || t.ticketId} className="align-top">
                      <td className="py-3 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/dashboard/intake?ticket=${encodeURIComponent(
                                t.ticketId
                              )}`
                            )
                          }
                          className="font-bold text-indigo-700 hover:underline"
                        >
                          {t.ticketId}
                        </button>
                        <div className="mt-0.5 text-[11px] text-amber-700">
                          Coaching
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">{t.account}</td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAgentId(t.agentId);
                            setAgentProfileModalOpen(true);
                          }}
                          className="font-semibold text-indigo-700 hover:underline"
                        >
                          {t.agentName}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {t.agentId} · {t.agentTenure}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">
                          {t.issueCategory}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.triggerSource}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          {t.priorityLevel}
                        </span>
                        <div className="mt-1 text-[10px] leading-tight text-slate-500">
                          <div>Ack: {tat.ack}</div>
                          <div>TAT: {tat.intervention}</div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {t.ticketStatus}
                          </span>
                          {!isClosed && (
                            <button
                              type="button"
                              onClick={() => handleCyclePendingReason(t.ticketId)}
                              title={`${reasonMeta.label} — click to switch reason indicator`}
                              aria-label={`${reasonMeta.label} — click to switch reason indicator`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md border text-xs ${reasonMeta.badgeClass}`}
                            >
                              {reasonMeta.icon}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">
                            Awaiting Trainer
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              router.push(
                                `/dashboard/intake?ticket=${encodeURIComponent(
                                  t.ticketId
                                )}&focus=intervention`
                              )
                            }
                            className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Intervention Needed
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              router.push(
                                `/dashboard/intake?ticket=${encodeURIComponent(
                                  t.ticketId
                                )}&focus=reopen`
                              )
                            }
                            className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Reopen Thread
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* QA Audit Intake Modal (Closed with X icon) */}
      {intakeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="QA Audit Intake Form"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  QA Audit Intake Form
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Log a PhilCare QA audit ticket (&lt;ACCT&gt;-YYYY-NNNN).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIntakeModalOpen(false)}
                aria-label="Close QA Audit Intake Form"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateTicket(e)}
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Account *
                  </label>
                  <select
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Philcare">Philcare</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Agent Tenure *
                  </label>
                  <select
                    value={agentTenure}
                    onChange={(e) => setAgentTenure(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Regular">Regular</option>
                    <option value="New Hire / Nesting">New Hire / Nesting</option>
                    <option value="Probationary">Probationary</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Agent Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="e.g., Juan Dela Cruz"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Agent ID *
                  </label>
                  <input
                    type="text"
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                    placeholder="e.g., 2026070051"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Trigger Source *
                  </label>
                  <select
                    value={triggerSource}
                    onChange={(e) => setTriggerSource(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Error">Error</option>
                    <option value="QA Audit">QA Audit</option>
                    <option value="Escalation / Complaint">
                      Escalation / Complaint
                    </option>
                    <option value="Follow-Up Re-Audit">Follow-Up Re-Audit</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Issue Category *
                  </label>
                  <select
                    value={issueCategory}
                    onChange={(e) => setIssueCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Process Error">Process Error</option>
                    <option value="Markdowns">Markdowns</option>
                    <option value="Complaints">Complaints</option>
                    <option value="Call-outs">Call-outs</option>
                    <option value="Charges">Charges</option>
                    <option value="Compliance">Compliance</option>
                    <option value="Documentation">Documentation</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Priority Level *
                  </label>
                  <select
                    value={priorityLevel}
                    onChange={(e) => setPriorityLevel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Ticket Status *
                  </label>
                  <select
                    value={ticketStatus}
                    onChange={(e) => setTicketStatus(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Open">Open</option>
                    <option value="Ticket Acknowledged">Ticket Acknowledged</option>
                    <option value="Ticket In Progress">Ticket In Progress</option>
                    <option value="Closed">Closed</option>
                    <option value="Validated">Validated</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-slate-800">
                <div className="font-bold uppercase text-slate-900">
                  {priorityLevel.toUpperCase()} PRIORITY — TRAINING INTERVENTION
                  GUIDE ({guide.ackTat} · {guide.interventionTat})
                </div>
                <p className="mt-1">
                  <strong>Requirement:</strong> {guide.requirement}
                </p>
                <p className="mt-1">
                  <strong>Recommended Action:</strong> {guide.action}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600">
                  Call Reference (Call ID, if available)
                </label>
                <input
                  type="text"
                  value={callReference}
                  onChange={(e) => setCallReference(e.target.value)}
                  placeholder="Call ID or N/A"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600">
                  QA Notes *
                </label>
                <textarea
                  rows={3}
                  value={qaNotes}
                  onChange={(e) => setQaNotes(e.target.value)}
                  placeholder="Audit observations and coaching focus areas..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Create QA Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Original AgentProfileModal */}
      <AgentProfileModal
        isOpen={agentProfileModalOpen}
        onClose={() => setAgentProfileModalOpen(false)}
        selectedAgentId={selectedAgentId}
        onSelectAgentId={(id) => setSelectedAgentId(id)}
        allTickets={profileTickets}
        recordedByRole="QA"
      />
    </div>
  );
}