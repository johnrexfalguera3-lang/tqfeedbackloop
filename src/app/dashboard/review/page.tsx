"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  CoachingLogForReview,
  ManagerReviewPanel,
} from "@/components/ManagerReviewPanel";
import {
  CoachingExportRow,
  TrainerSlaRow,
  exportCoachingLogsToExcel,
  exportCoachingLogsToPdf,
  exportTrainerSlaToExcel,
  exportTrainerSlaToPdf,
} from "@/lib/exportLogs";
import { notifyPulseEvent } from "@/lib/notifyLoop";
import {
  AgentProfileModal,
  AgentTicketSummary,
} from "@/components/AgentProfileModal";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import {
  QaRosterDrillDown,
  CoordinatingCountersBar,
} from "@/components/QaRosterDrillDown";
import {
  InterventionLogEntry,
  QaSpecialistRosterItem,
  computeCoordinatingCounts,
  matchesQaSpecialist,
} from "@/lib/philcareWorkflow";
import { resolveDisplayRoleTitle } from "@/lib/accountScope";

interface TicketSlaSource {
  ticket_id: string;
  account_code?: string | null;
  account?: string | null;
  agent_name: string;
  agent_id?: string | null;
  priority_level: string;
  ticket_status: string;
  ack_due_at: string | null;
  intervention_due_at: string | null;
  acknowledged_at?: string | null;
  agent_acknowledged_at?: string | null;
  escalation_stage: string | null;
  logged_by_name?: string | null;
}

function buildSpecialistRosterItem(
  specialistName: string | null
): QaSpecialistRosterItem | null {
  if (!specialistName) return null;
  const trimmed = specialistName.trim();
  return {
    name: trimmed,
    accountScope: "",
    sharedEmail: "",
    matchNames: [trimmed.toLowerCase()],
  };
}

function computeAckSla(
  ackDueAt: string | null,
  acknowledgedAt: string | null,
  nowMs: number
): "Met" | "Overdue" | "Pending" {
  if (acknowledgedAt) {
    if (!ackDueAt) return "Met";
    return new Date(acknowledgedAt).getTime() <= new Date(ackDueAt).getTime()
      ? "Met"
      : "Overdue";
  }
  if (ackDueAt && nowMs > new Date(ackDueAt).getTime()) {
    return "Overdue";
  }
  return "Pending";
}

function computeInterventionSla(
  interventionDueAt: string | null,
  coachingDate: string | null,
  ticketStatus: string,
  nowMs: number
): "Met" | "Overdue" | "In Progress" {
  if (coachingDate) {
    if (!interventionDueAt) return "Met";
    const coachedEndOfDay = new Date(`${coachingDate}T23:59:59`).getTime();
    return coachedEndOfDay <= new Date(interventionDueAt).getTime()
      ? "Met"
      : "Overdue";
  }
  if (
    ticketStatus !== "Closed" &&
    ticketStatus !== "Validated" &&
    interventionDueAt &&
    nowMs > new Date(interventionDueAt).getTime()
  ) {
    return "Overdue";
  }
  return "In Progress";
}

function slaBadgeClass(status: string) {
  if (status === "Met") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Overdue") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-amber-50 text-amber-800 border-amber-200";
}

function DashboardReviewPageContent() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const isTrainingManager = useMemo(() => {
    const email = (activeOperator?.email || authEmail || "").trim().toLowerCase();
    return (
      email === "john.borromeo@gicf.ph" ||
      email === "joselorenzo.eusebio@gicf.ph" ||
      email === "mark.ignacio@gicf.ph"
    );
  }, [activeOperator?.email, authEmail]);

  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const searchParams = useSearchParams();
  const ticketParam = searchParams.get("ticket");
  const focusParam = searchParams.get("focus");

  const [displayName, setDisplayName] = useState("Manager");
  const [roleLabel, setRoleLabel] = useState("MANAGER");
  const [rawUserRole, setRawUserRole] = useState("manager");
  const [logs, setLogs] = useState<CoachingLogForReview[]>([]);
  const [tickets, setTickets] = useState<TicketSlaSource[]>([]);
  const [nowMs, setNowMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<QaSpecialistRosterItem | null>(null);
  const [interventionLogs, setInterventionLogs] =
    useState<InterventionLogEntry[]>([]);

  useEffect(() => {
    setScopeMode(isTrainingManager ? "all" : "mine");
  }, [isTrainingManager]);

  const visibleLogs = useMemo(() => {
    let scopedLogs = logs;
    if (scopeMode !== "all" && activeOperator) {
      const operatorName = activeOperator.full_name.trim().toLowerCase();
      const operatorId = activeOperator.id;
      scopedLogs = logs.filter(
        (log) =>
          (operatorId != null && log.operator_profile_id === operatorId) ||
          log.logged_by_name?.trim().toLowerCase() === operatorName ||
          log.trainer_name.trim().toLowerCase() === operatorName
      );
    }
    if (!selectedSpecialist) return scopedLogs;
    const matchingTicketIds = new Set(
      tickets
        .filter((ticket) =>
          matchesQaSpecialist(ticket.logged_by_name, selectedSpecialist)
        )
        .map((ticket) => ticket.ticket_id)
    );
    return scopedLogs.filter((log) => matchingTicketIds.has(log.ticket_id));
  }, [activeOperator, logs, scopeMode, selectedSpecialist, tickets]);

  const coordinatingCounts = useMemo(() => {
    let scopedTickets = tickets;
    if (selectedSpecialist) {
      scopedTickets = tickets.filter((ticket) =>
        matchesQaSpecialist(ticket.logged_by_name, selectedSpecialist)
      );
    }
    const visibleIds = new Set(scopedTickets.map((ticket) => ticket.ticket_id));
    const scopedLogs = interventionLogs.filter((log) => visibleIds.has(log.ticket_id));
    const reopenedCount = scopedTickets
      .filter((ticket) => ticket.ticket_status === "Reopened")
      .reduce((sum, ticket) => sum + 1, 0);
    return computeCoordinatingCounts(reopenedCount, scopedLogs);
  }, [interventionLogs, selectedSpecialist, tickets]);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (!ticketParam) return;
    const timer = window.setTimeout(() => {
      const actionEl = focusParam
        ? document.getElementById(`action-${focusParam}-${ticketParam}`)
        : null;
      const rowEl = document.getElementById(`ticket-row-${ticketParam}`);
      const targetEl = actionEl || rowEl;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.classList.add("ring-2", "ring-indigo-500", "ring-offset-2");
        targetEl instanceof HTMLElement &&
          targetEl.focus({ preventScroll: true });
        window.setTimeout(() => {
          targetEl.classList.remove(
            "ring-2",
            "ring-indigo-500",
            "ring-offset-2"
          );
        }, 2600);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [ticketParam, focusParam, loading]);

  const loadReviewData = useCallback(async () => {
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, email, role")
      .eq("id", user.id)
      .maybeSingle();

    const normalizedRole = (profile?.role || "").toLowerCase().trim();
    setRawUserRole(normalizedRole || "manager");
    if (
      normalizedRole === "qa" ||
      normalizedRole === "qa_team_leader" ||
      normalizedRole === "qa_specialist"
    ) {
      router.replace("/dashboard/intake");
      return;
    }
    if (normalizedRole === "trainer") {
      router.replace("/dashboard/coaching");
      return;
    }

    setDisplayName(
      profile?.full_name || (user.email ? user.email.split("@")[0] : "Manager")
    );
    const resolvedTitle = resolveDisplayRoleTitle({
      email: activeOperator?.email || authEmail || user.email,
      fullName: activeOperator?.full_name || profile?.full_name || "",
      role: profile?.role,
      jobTitle: activeOperator?.job_title,
    });
    setRoleLabel(resolvedTitle);

    const [{ data: logsData }, { data: ticketsData }] = await Promise.all([
      supabase
        .from("trainer_coaching_logs")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("qa_audit_tickets")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    setLogs(
      ((logsData || []) as CoachingLogForReview[]).map((log) => ({
        ...log,
        review_status:
          log.review_status ||
          ("Pending Review" as CoachingLogForReview["review_status"]),
        reviewed_by: log.reviewed_by || null,
        reviewed_at: log.reviewed_at || null,
        polish_suggestions: log.polish_suggestions || null,
        follow_up_required: Boolean(log.follow_up_required),
        follow_up_details: log.follow_up_details || null,
      }))
    );
    setTickets((ticketsData as TicketSlaSource[]) || []);
    const { data: interventionData } = await supabase
      .from("ticket_intervention_logs")
      .select("*")
      .order("created_at", { ascending: false });
    setInterventionLogs((interventionData as InterventionLogEntry[]) || []);
    setNowMs(Date.now());
    setLoading(false);
  }, [
    activeOperator?.email,
    activeOperator?.full_name,
    activeOperator?.job_title,
    authEmail,
    router,
    supabase,
  ]);

  useEffect(() => {
    void loadReviewData();
  }, [loadReviewData]);

  const handleReviewSaved = async (
    updated: CoachingLogForReview,
    notificationMessage: string
  ) => {
    const reviewerName = activeOperator?.full_name || displayName;
    const stampedNotificationMessage = `${notificationMessage} (Reviewed by ${reviewerName})`;

    setLogs((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item))
    );

    await supabase.from("qa_notifications").insert({
      ticket_id: updated.ticket_id,
      coaching_status: updated.review_status,
      message: stampedNotificationMessage,
      target_role: "trainer",
      actor_name: reviewerName,
      is_read: false,
    });

    const matchedTicket = tickets.find(
      (ticket) => ticket.ticket_id === updated.ticket_id
    );

    await notifyPulseEvent({
      eventType: "manager_review",
      ticketId: updated.ticket_id,
      account: matchedTicket?.account_code || matchedTicket?.account || "General",
      agentName: matchedTicket?.agent_name || "Agent",
      agentId: matchedTicket?.agent_id || undefined,
      priorityLevel: matchedTicket?.priority_level,
      actorName: reviewerName,
      actorRole: roleLabel,
      headline: `Coaching Review: ${updated.review_status} (${updated.ticket_id})`,
      summary: notificationMessage,
      details: {
        "Review Decision": updated.review_status,
        "Reviewer Notes": updated.polish_suggestions || "None",
        "Follow-Up Required": updated.follow_up_required
          ? `Yes — ${updated.follow_up_details || "Required"}`
          : "No",
      },
      targetPath: "/dashboard/coaching",
      focusAction: "forward-qa",
      actionButtonLabel:
        updated.review_status === "Approved"
          ? "Open Coaching Log & Forward to QA"
          : "Redo / Revise Coaching Log in Pulse",
    });
  };

  const coachingExportRows: CoachingExportRow[] = useMemo(
    () =>
      visibleLogs.map((log) => ({
        id: log.id,
        ticketId: log.ticket_id,
        trainerName: log.trainer_name,
        coachingStatus: log.coaching_status,
        coachingDate: log.coaching_date,
        nextCoachingSession: log.next_coaching_session || undefined,
        actionPlan: log.action_plan,
        employeeCommitment: log.employee_commitment,
        supervisorCommitment: log.supervisor_commitment,
        coachingNotes: log.coaching_notes,
        reviewStatus: log.review_status,
        polishSuggestions: log.polish_suggestions || undefined,
        followUpRequired: log.follow_up_required,
        followUpDetails: log.follow_up_details || undefined,
      })),
    [visibleLogs]
  );

  const trainerSlaRows: TrainerSlaRow[] = useMemo(() => {
    const logByTicket = new Map<string, CoachingLogForReview>();
    for (const log of logs) {
      if (!logByTicket.has(log.ticket_id)) {
        logByTicket.set(log.ticket_id, log);
      }
    }

    return tickets.map((ticket) => {
      const matchedLog = logByTicket.get(ticket.ticket_id);
      const coachingDate = matchedLog?.coaching_date || null;
      const acknowledgedAt =
        ticket.acknowledged_at || ticket.agent_acknowledged_at || null;
      const ackSlaStatus = computeAckSla(
        ticket.ack_due_at,
        acknowledgedAt,
        nowMs
      );
      const interventionSlaStatus = computeInterventionSla(
        ticket.intervention_due_at,
        coachingDate,
        ticket.ticket_status,
        nowMs
      );

      return {
        ticketId: ticket.ticket_id,
        account: ticket.account_code || ticket.account || "Unknown",
        agentName: ticket.agent_name,
        priorityLevel: ticket.priority_level,
        trainerName: matchedLog?.trainer_name || "Unassigned / Pending",
        ticketStatus: ticket.ticket_status,
        ackDueAt: ticket.ack_due_at,
        acknowledgedAt,
        ackSlaStatus,
        interventionDueAt: ticket.intervention_due_at,
        coachingDate,
        interventionSlaStatus,
        escalationStage: ticket.escalation_stage || "Assigned Trainer",
      };
    });
  }, [tickets, logs, nowMs]);

  const metBothCount = trainerSlaRows.filter(
    (row) =>
      row.ackSlaStatus === "Met" &&
      row.interventionSlaStatus === "Met"
  ).length;
  const overdueCount = trainerSlaRows.filter(
    (row) =>
      row.ackSlaStatus === "Overdue" ||
      row.interventionSlaStatus === "Overdue"
  ).length;

  const profileTickets = useMemo<AgentTicketSummary[]>(
    () =>
      tickets.map((ticket) => ({
        ticketId: ticket.ticket_id,
        account: ticket.account_code || ticket.account || "Unknown",
        agentName: ticket.agent_name,
        agentId: ticket.agent_id || "",
        issueCategory: "Coaching",
        priorityLevel: ticket.priority_level,
        ticketStatus: ticket.ticket_status,
        createdAt: "",
      })),
    [tickets]
  );

  useEffect(() => {
    const onOpenNotifications = () => {
      document
        .getElementById("pulse-notifications-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("pulse:open-notifications", onOpenNotifications);
    return () => {
      window.removeEventListener("pulse:open-notifications", onOpenNotifications);
    };
  }, [profileTickets]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {activeOperator?.full_name || displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Review trainer coaching logs, monitor trainer turnaround time
              against QA SLAs, and export logs or SLA reports.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="text-xs font-medium text-slate-500">Role:</span>
            <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              {roleLabel}
            </span>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScopeMode("mine")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                scopeMode === "mine"
                  ? "bg-white text-indigo-700 shadow-xs dark:bg-slate-900 dark:text-indigo-300"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              My Logs &amp; Activities
            </button>
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                scopeMode === "all"
                  ? "bg-white text-indigo-700 shadow-xs dark:bg-slate-900 dark:text-indigo-300"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              All Account Logs
            </button>
          </div>
          {activeOperator && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Viewing as <strong>{activeOperator.full_name}</strong>
            </span>
          )}
        </div>

        <QaRosterDrillDown
          viewerRole={rawUserRole}
          viewerEmail={activeOperator?.email || authEmail}
          selectedSpecialistName={selectedSpecialist?.name ?? null}
          onSelectSpecialist={(specialistName) =>
            setSelectedSpecialist(buildSpecialistRosterItem(specialistName))
          }
        />
        <CoordinatingCountersBar counts={coordinatingCounts} />

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Trainer SLA Compliance Report ({trainerSlaRows.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Tracks trainer acknowledgment and coaching intervention
                turnaround times against QA priority TAT deadlines.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={() => exportTrainerSlaToExcel(trainerSlaRows)}
                  disabled={trainerSlaRows.length === 0}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Export SLA .xlsx
                </button>
                <p className="max-w-64 text-right text-[10px] leading-relaxed text-slate-500">
                  Tip: If desktop Excel prompts for a license, upload the file to Excel on the web / OneDrive or Google Sheets to edit directly in your browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportTrainerSlaToPdf(trainerSlaRows)}
                disabled={trainerSlaRows.length === 0}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                Export SLA PDF
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">Tracked QA Tickets</div>
              <div className="mt-0.5 text-xl font-bold text-slate-900">{trainerSlaRows.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">Both TATs Met</div>
              <div className="mt-0.5 text-xl font-bold text-emerald-700">{metBothCount}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">Overdue / TAT Breached</div>
              <div className="mt-0.5 text-xl font-bold text-rose-700">{overdueCount}</div>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading Trainer SLA report...</p>
          ) : trainerSlaRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center text-sm text-slate-500">
              No QA tickets available for SLA tracking yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="px-3 py-2.5">Ticket ID</th>
                    <th className="px-3 py-2.5">Account / Agent</th>
                    <th className="px-3 py-2.5">Priority</th>
                    <th className="px-3 py-2.5">Trainer</th>
                    <th className="px-3 py-2.5">Ack SLA</th>
                    <th className="px-3 py-2.5">Intervention SLA</th>
                    <th className="px-3 py-2.5">Escalation Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trainerSlaRows.map((row) => (
                    <tr key={row.ticketId} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-bold text-indigo-700">{row.ticketId}</td>
                      <td className="px-3 py-2.5 text-slate-800">
                        <strong>{row.account}</strong> · {row.agentName}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">{row.priorityLevel}</td>
                      <td className="px-3 py-2.5 text-slate-700">{row.trainerName}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${slaBadgeClass(row.ackSlaStatus)}`}>
                          {row.ackSlaStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${slaBadgeClass(row.interventionSlaStatus)}`}>
                          {row.interventionSlaStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{row.escalationStage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Coaching Log Reviews ({visibleLogs.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Approve, decline, or request updates on coaching logs with polish
                notes and required follow-ups.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={() => exportCoachingLogsToExcel(coachingExportRows)}
                  disabled={coachingExportRows.length === 0}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Export .xlsx
                </button>
                <p className="max-w-64 text-right text-[10px] leading-relaxed text-slate-500">
                  Tip: If desktop Excel prompts for a license, upload the file to Excel on the web / OneDrive or Google Sheets to edit directly in your browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportCoachingLogsToPdf(coachingExportRows)}
                disabled={coachingExportRows.length === 0}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                Export PDF
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading coaching logs...</p>
          ) : (
            <ManagerReviewPanel
              logs={visibleLogs}
              reviewerName={activeOperator?.full_name || displayName}
              reviewerRole={roleLabel}
              onReviewSaved={handleReviewSaved}
            />
          )}
        </section>
      </main>
      <AgentProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        selectedAgentId={selectedAgentId}
        onSelectAgentId={setSelectedAgentId}
        allTickets={profileTickets}
        recordedByRole="Trainer"
      />
    </div>
  );
}

export default function DashboardReviewPage() {
  return (
    <React.Suspense fallback={null}>
      <DashboardReviewPageContent />
    </React.Suspense>
  );
}