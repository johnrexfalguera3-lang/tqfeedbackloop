"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import { resolveDisplayRoleTitle } from "@/lib/accountScope";
import {
  ACCOUNT_DIRECTORY,
  QA_ROSTER,
  resolveAccountRecipients,
} from "@/lib/accountDirectory";
import { notifyPulseEvent, type PulseMentionTarget } from "@/lib/notifyLoop";
import {
  CoachingLogForReview,
  ManagerReviewMeta,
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

interface TicketSlaSource {
  ticket_id: string;
  account: string;
  account_code?: string | null;
  agent_name: string;
  agent_id?: string | null;
  priority_level: string;
  ticket_status: string;
  issue_category?: string | null;
  trigger_source?: string | null;
  qa_notes?: string | null;
  qa_name?: string | null;
  created_by_name?: string | null;
  assigned_trainer_name?: string | null;
  ack_due_at: string | null;
  intervention_due_at: string | null;
  acknowledged_at: string | null;
  escalation_stage: string | null;
  occurrence_number?: number | null;
  reopened_count?: number | null;
  intervention_required?: boolean | null;
}

interface InterventionCountRow {
  ticket_id: string;
  entry_type?: string | null;
}

const TRAINING_MANAGEMENT_EMAILS = new Set([
  "john.borromeo@gicf.ph",
  "joselorenzo.eusebio@gicf.ph",
  "mark.ignacio@gicf.ph",
]);

const ACCOUNT_CANONICAL_NAMES: Record<string, string> = {
  phc: "PhilCare",
  philcare: "PhilCare",
  laz: "Lazada PSC",
  "laz-psc": "Lazada PSC",
  "lazada psc": "Lazada PSC",
  wtsn: "Watsons",
  watsons: "Watsons",
  hw: "Healthway",
  healthway: "Healthway",
  spavi: "SPAVI",
  amber: "Amber",
  amc: "AMC",
  miravia: "Miravia",
  sroci: "Sroci",
  tmc: "TMC",
  yakap: "Yakap",
  collections: "Collections",
};

function normalizeDisplayAccount(raw?: string | null): string {
  const cleaned = (raw || "").trim();
  if (!cleaned) return "General";
  return ACCOUNT_CANONICAL_NAMES[cleaned.toLowerCase()] || cleaned;
}

function buildRoleMentions(
  accountLabel: string,
  trainerName: string,
  qaName: string
): PulseMentionTarget[] {
  const canonical = normalizeDisplayAccount(accountLabel);
  const acctEntry = ACCOUNT_DIRECTORY.find(
    (e) => e.account.toLowerCase() === canonical.toLowerCase()
  );
  const rosterQa = QA_ROSTER.filter((q) =>
    q.accounts.some(
      (a) =>
        a.toLowerCase() === canonical.toLowerCase() ||
        a.toLowerCase().includes(canonical.toLowerCase())
    )
  );

  const mentions: PulseMentionTarget[] = [
    {
      name: trainerName || acctEntry?.trainerName || `${canonical} Trainer`,
      email: acctEntry?.trainerEmail,
      role: "trainer",
    },
  ];

  if (rosterQa.length > 0) {
    for (const q of rosterQa) {
      mentions.push({
        name: q.name,
        email: q.email,
        role: "qa",
      });
    }
  } else if (acctEntry?.qaEmails && acctEntry.qaEmails.length > 0) {
    for (const qEmail of acctEntry.qaEmails) {
      mentions.push({
        name: qEmail,
        email: qEmail,
        role: "qa",
      });
    }
  } else if (qaName && qaName !== "Assigned QA") {
    mentions.push({
      name: qaName,
      role: "qa",
    });
  }

  return mentions;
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

export default function DashboardReviewPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const [displayName, setDisplayName] = useState("Training Manager");
  const [roleLabel, setRoleLabel] = useState("Training Manager");
  const [logs, setLogs] = useState<CoachingLogForReview[]>([]);
  const [tickets, setTickets] = useState<TicketSlaSource[]>([]);
  const [interventionRows, setInterventionRows] = useState<
    InterventionCountRow[]
  >([]);
  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const [nowMs, setNowMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const isTrainingManagement = useMemo(() => {
    const email = (activeOperator?.email || authEmail || "")
      .trim()
      .toLowerCase();
    return TRAINING_MANAGEMENT_EMAILS.has(email);
  }, [activeOperator?.email, authEmail]);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (isTrainingManagement) {
      setScopeMode("all");
    }
  }, [isTrainingManagement]);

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
    if (normalizedRole === "qa" || normalizedRole === "qa_team_leader") {
      router.replace("/dashboard/intake");
      return;
    }
    if (normalizedRole === "trainer") {
      router.replace("/dashboard/coaching");
      return;
    }

    const resolvedName =
      activeOperator?.full_name ||
      profile?.full_name ||
      (user.email ? user.email.split("@")[0] : "Training Manager");
    setDisplayName(resolvedName);

    const resolvedTitle = resolveDisplayRoleTitle({
      email: activeOperator?.email || authEmail || user.email,
      fullName: resolvedName,
      role: profile?.role,
      jobTitle: activeOperator?.job_title,
    });
    setRoleLabel(resolvedTitle || "Training Manager");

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

    setLogs((logsData as CoachingLogForReview[]) || []);
    setTickets((ticketsData as TicketSlaSource[]) || []);

    try {
      const { data: intData } = await supabase
        .from("qa_intervention_logs")
        .select("ticket_id, entry_type");
      setInterventionRows((intData as InterventionCountRow[]) || []);
    } catch {
      setInterventionRows([]);
    }

    setNowMs(Date.now());
    setLoading(false);
  }, [activeOperator, authEmail, router, supabase]);

  useEffect(() => {
    void loadReviewData();
  }, [loadReviewData]);

  const ticketMetaById = useMemo(() => {
    const map: Record<string, ManagerReviewMeta> = {};
    for (const t of tickets) {
      const canonicalAcct = normalizeDisplayAccount(
        t.account_code || t.account
      );
      const acctDirectoryEntry = ACCOUNT_DIRECTORY.find(
        (e) => e.account.toLowerCase() === canonicalAcct.toLowerCase()
      );
      const rosterQa = QA_ROSTER.filter((q) =>
        q.accounts.some(
          (a) =>
            a.toLowerCase() === canonicalAcct.toLowerCase() ||
            a.toLowerCase().includes(canonicalAcct.toLowerCase())
        )
      );
      const resolvedQaName =
        t.qa_name ||
        t.created_by_name ||
        (rosterQa.length > 0
          ? rosterQa.map((q) => `${q.name} (${q.email})`).join(", ")
          : acctDirectoryEntry?.qaEmails.join(", ") || "Assigned QA");

      map[t.ticket_id] = {
        trainerName:
          t.assigned_trainer_name ||
          acctDirectoryEntry?.trainerName ||
          undefined,
        qaName: resolvedQaName,
        account: canonicalAcct,
        agentName: t.agent_name || "Agent",
        agentId: t.agent_id || "",
        priorityLevel: t.priority_level || "Medium",
        ticketStatus: t.ticket_status || "Open",
        issueCategory: t.issue_category || "Process Error",
        triggerSource: t.trigger_source || "QA Audit",
        qaNotes: t.qa_notes || "—",
      };
    }
    return map;
  }, [tickets]);

  const handleReviewSaved = async (
    updated: CoachingLogForReview,
    notificationMessage?: string,
    meta?: ManagerReviewMeta
  ) => {
    setLogs((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );

    const actor = activeOperator?.full_name || displayName;
    const resolvedMeta = meta || ticketMetaById[updated.ticket_id] || {};
    const accountLabel = normalizeDisplayAccount(
      updated.account || updated.account_code || resolvedMeta.account
    );
    const { trainerName: directoryTrainer } = resolveAccountRecipients(
      accountLabel
    );
    const trainerLabel =
      updated.trainer_name ||
      resolvedMeta.trainerName ||
      directoryTrainer ||
      "Assigned Trainer";
    const qaLabel = resolvedMeta.qaName || "Assigned QA";
    const mentions = buildRoleMentions(accountLabel, trainerLabel, qaLabel);

    const enrichedMessage = notificationMessage
      ? `${notificationMessage} · Assigned Trainer: ${trainerLabel} · Assigned QA: ${qaLabel}`
      : `Coaching review "${updated.review_status || "Updated"}" for ${updated.ticket_id} by ${actor} · Assigned Trainer: ${trainerLabel} · Assigned QA: ${qaLabel}`;

    try {
      await supabase.from("qa_notifications").insert([
        {
          ticket_id: updated.ticket_id,
          coaching_status: updated.review_status,
          message: enrichedMessage,
          target_role: "trainer",
          actor_name: actor,
          is_read: false,
        },
        {
          ticket_id: updated.ticket_id,
          coaching_status: updated.review_status,
          message: enrichedMessage,
          target_role: "qa",
          actor_name: actor,
          is_read: false,
        },
      ]);
    } catch {
      // Non-blocking notification insert
    }

    try {
      await notifyPulseEvent({
        eventType: "manager_review",
        ticketId: updated.ticket_id,
        account: accountLabel,
        agentName: resolvedMeta.agentName || "Agent",
        agentId: resolvedMeta.agentId,
        priorityLevel: resolvedMeta.priorityLevel,
        actorName: actor,
        actorRole: roleLabel,
        mentions,
        headline: `Coaching Review: ${updated.review_status || "Updated"} (${updated.ticket_id}) — ${accountLabel}`,
        summary: enrichedMessage,
        details: {
          Decision: updated.review_status || "Updated",
          Reviewer: `${actor} (${roleLabel})`,
          "Assigned Trainer": trainerLabel,
          "Assigned QA": qaLabel,
          "Message / Polish Notes": updated.polish_suggestions || "—",
          "Follow-Up Required": updated.follow_up_required
            ? `Yes — ${updated.follow_up_details || "Required"}`
            : "No",
        },
        targetPath: "/dashboard/coaching",
        actionButtonLabel:
          updated.review_status === "Approved"
            ? "Close / Submit Ticket in Pulse"
            : "Redo / Revise Coaching Log in Pulse",
      });
    } catch {
      // Non-blocking webhook notification
    }
  };

  const visibleLogs = useMemo(() => {
    if (scopeMode === "all") return logs;
    const lowerName = (activeOperator?.full_name || displayName)
      .trim()
      .toLowerCase();
    return logs.filter(
      (l) => (l.reviewed_by || "").trim().toLowerCase() === lowerName
    );
  }, [logs, scopeMode, activeOperator?.full_name, displayName]);

  const visibleTickets = useMemo(() => {
    if (scopeMode === "all") return tickets;
    const allowedTicketIds = new Set(visibleLogs.map((l) => l.ticket_id));
    return tickets.filter((t) => allowedTicketIds.has(t.ticket_id));
  }, [tickets, visibleLogs, scopeMode]);

  const summaryStats = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;
    let reopenCount = 0;
    let interventionCount = 0;
    let followUpCount = 0;

    for (const t of visibleTickets) {
      const status = (t.ticket_status || "").toLowerCase();
      if (status === "closed" || status === "validated") {
        closed += 1;
      } else if (
        status.includes("progress") ||
        status.includes("acknowledged") ||
        status.includes("intervention") ||
        status.includes("coaching")
      ) {
        inProgress += 1;
      } else {
        open += 1;
      }

      if (status === "reopened" || (t.occurrence_number ?? 1) > 1) {
        reopenCount += Math.max(
          1,
          t.reopened_count ?? (t.occurrence_number ?? 1) - 1
        );
      }
      if (status.includes("intervention") || t.intervention_required) {
        interventionCount += 1;
      }
    }

    for (const row of interventionRows) {
      const entryType = (row.entry_type || "").toUpperCase();
      if (entryType.includes("INTERVENTION")) {
        interventionCount = Math.max(interventionCount, 1);
      }
      if (entryType.includes("FOLLOW")) {
        followUpCount += 1;
      }
    }

    for (const l of visibleLogs) {
      if (l.follow_up_required) {
        followUpCount += 1;
      }
    }

    return {
      totalTickets: visibleTickets.length,
      open,
      inProgress,
      closed,
      reopenCount,
      interventionCount,
      followUpCount,
    };
  }, [visibleTickets, interventionRows, visibleLogs]);

  const coachingExportRows: CoachingExportRow[] = useMemo(
    () =>
      visibleLogs.map((l) => ({
        id: l.id,
        ticketId: l.ticket_id,
        trainerName: l.trainer_name,
        coachingStatus: l.coaching_status,
        coachingDate: l.coaching_date,
        nextCoachingSession: l.next_coaching_session || undefined,
        actionPlan: l.action_plan,
        employeeCommitment: l.employee_commitment,
        supervisorCommitment: l.supervisor_commitment,
        coachingNotes: l.coaching_notes,
        reviewStatus: l.review_status,
        polishSuggestions: l.polish_suggestions || undefined,
        followUpRequired: l.follow_up_required,
        followUpDetails: l.follow_up_details || undefined,
      })),
    [visibleLogs]
  );

  const trainerSlaRows: TrainerSlaRow[] = useMemo(() => {
    const logByTicket = new Map<string, CoachingLogForReview>();
    for (const l of visibleLogs) {
      if (!logByTicket.has(l.ticket_id)) {
        logByTicket.set(l.ticket_id, l);
      }
    }

    return visibleTickets.map((t) => {
      const matchedLog = logByTicket.get(t.ticket_id);
      const coachingDate = matchedLog?.coaching_date || null;
      const ackSlaStatus = computeAckSla(
        t.ack_due_at,
        t.acknowledged_at,
        nowMs
      );
      const interventionSlaStatus = computeInterventionSla(
        t.intervention_due_at,
        coachingDate,
        t.ticket_status,
        nowMs
      );

      return {
        ticketId: t.ticket_id,
        account: t.account || "PHC",
        agentName: t.agent_name,
        priorityLevel: t.priority_level,
        trainerName: matchedLog?.trainer_name || "Unassigned / Pending",
        ticketStatus: t.ticket_status,
        ackDueAt: t.ack_due_at,
        acknowledgedAt: t.acknowledged_at,
        ackSlaStatus,
        interventionDueAt: t.intervention_due_at,
        coachingDate,
        interventionSlaStatus,
        escalationStage: t.escalation_stage || "Assigned Trainer",
      };
    });
  }, [visibleTickets, visibleLogs, nowMs]);

  const metBothCount = trainerSlaRows.filter(
    (r) => r.ackSlaStatus === "Met" && r.interventionSlaStatus === "Met"
  ).length;
  const overdueCount = trainerSlaRows.filter(
    (r) => r.ackSlaStatus === "Overdue" || r.interventionSlaStatus === "Overdue"
  ).length;

  const activeReviewerName = activeOperator?.full_name || displayName;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Session
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900">
            Welcome, {activeReviewerName}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Review trainer coaching logs, monitor turnaround time against QA
            SLAs, and export review or SLA compliance reports.
          </p>
        </section>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScopeMode("mine")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  scopeMode === "mine"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                My Reviewed Logs
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("all")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  scopeMode === "all"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All Account Logs
              </button>
            </div>

            <span className="text-xs text-slate-500">
              Viewing as <strong>{activeReviewerName}</strong>
            </span>
          </div>

          <section
            aria-label="Training Management Ticket Summary"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
          >
            {[
              ["Total Tickets", summaryStats.totalTickets, "text-slate-900"],
              ["Open", summaryStats.open, "text-amber-700"],
              ["In Progress", summaryStats.inProgress, "text-indigo-700"],
              ["Closed", summaryStats.closed, "text-emerald-700"],
              ["Reopen #", summaryStats.reopenCount, "text-slate-900"],
              [
                "Intervention #",
                summaryStats.interventionCount,
                "text-slate-900",
              ],
              ["Follow-Up #", summaryStats.followUpCount, "text-slate-900"],
            ].map(([label, value, valueClass]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="text-[11px] font-medium text-slate-500">
                  {label}
                </div>
                <div className={`mt-1 text-xl font-bold ${valueClass}`}>
                  {value}
                </div>
              </div>
            ))}
          </section>
        </div>

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-bold text-slate-900">
                Trainer SLA Compliance Report ({trainerSlaRows.length})
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Tracks trainer acknowledgment and coaching intervention
                turnaround times against QA priority TAT deadlines.
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportTrainerSlaToExcel(trainerSlaRows)}
                  disabled={trainerSlaRows.length === 0}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Export SLA .xlsx
                </button>
                <button
                  type="button"
                  onClick={() => exportTrainerSlaToPdf(trainerSlaRows)}
                  disabled={trainerSlaRows.length === 0}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  Export SLA PDF
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Opens in Excel, Excel on the web, or Google Sheets.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Tracked QA Tickets
              </div>
              <div className="mt-0.5 text-xl font-bold text-slate-900">
                {trainerSlaRows.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Both TATs Met
              </div>
              <div className="mt-0.5 text-xl font-bold text-emerald-700">
                {metBothCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Overdue / TAT Breached
              </div>
              <div className="mt-0.5 text-xl font-bold text-rose-700">
                {overdueCount}
              </div>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">
              Loading Trainer SLA report...
            </p>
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
                      <td className="px-3 py-2.5 font-mono font-bold text-indigo-700">
                        {row.ticketId}
                      </td>
                      <td className="px-3 py-2.5 text-slate-800">
                        <strong>{row.account}</strong> · {row.agentName}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">
                        {row.priorityLevel}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {row.trainerName}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${slaBadgeClass(
                            row.ackSlaStatus
                          )}`}
                        >
                          {row.ackSlaStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${slaBadgeClass(
                            row.interventionSlaStatus
                          )}`}
                        >
                          {row.interventionSlaStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {row.escalationStage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="mb-6 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-bold text-slate-900">
                Coaching Log Reviews ({visibleLogs.length})
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Approve, decline, or request updates on coaching logs with
                polish notes and required follow-ups.
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportCoachingLogsToExcel(coachingExportRows)}
                  disabled={coachingExportRows.length === 0}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Export .xlsx
                </button>
                <button
                  type="button"
                  onClick={() => exportCoachingLogsToPdf(coachingExportRows)}
                  disabled={coachingExportRows.length === 0}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  Export PDF
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Opens in Excel, Excel on the web, or Google Sheets.
              </p>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading coaching logs...</p>
          ) : (
            <ManagerReviewPanel
              logs={visibleLogs}
              reviewerName={activeReviewerName}
              reviewerRole={roleLabel}
              ticketMetaById={ticketMetaById}
              onReviewSaved={handleReviewSaved}
            />
          )}
        </section>
      </main>
    </div>
  );
}