"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  UniversalNotificationBell,
  type UniversalActivityNotification,
} from "@/components/UniversalNotificationBell";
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
  created_at?: string | null;
  updated_at?: string | null;
}

interface InterventionCountRow {
  ticket_id: string;
  entry_type?: string | null;
  created_at?: string | null;
}

interface QaNotificationRow {
  id: number | string;
  ticket_id: string;
  coaching_status?: string | null;
  message?: string | null;
  target_role?: string | null;
  actor_name?: string | null;
  created_at?: string | null;
}

type DatePeriodFilter = "all" | "week" | "month" | "year";

const DATE_PERIOD_OPTIONS: Array<{ value: DatePeriodFilter; label: string }> = [
  { value: "all", label: "All Time" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
];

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
  alk: "AMC",
  alaska: "AMC",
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

function isWithinDatePeriod(
  dateInput: string | null | undefined,
  period: DatePeriodFilter
): boolean {
  if (period === "all") return true;
  if (!dateInput) return false;
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return false;

  const now = new Date();
  if (period === "year") {
    return parsed.getFullYear() === now.getFullYear();
  }
  if (period === "month") {
    return (
      parsed.getFullYear() === now.getFullYear() &&
      parsed.getMonth() === now.getMonth()
    );
  }
  // Start of current week (Monday 00:00)
  const startOfWeek = new Date(now);
  const day = startOfWeek.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  startOfWeek.setDate(startOfWeek.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);
  return parsed.getTime() >= startOfWeek.getTime();
}

function isRelevantToTrainingManager(params: {
  text: string;
  targetRole?: string | null;
}): boolean {
  const role = (params.targetRole || "").trim().toLowerCase();
  if (
    role === "management" ||
    role === "training_manager" ||
    role === "senior_training_manager" ||
    role === "training" ||
    role === "all"
  ) {
    return true;
  }

  const lower = params.text.toLowerCase();
  const relevantKeywords = [
    "coaching",
    "approved",
    "declined",
    "update requested",
    "redo",
    "forwarded to qa",
    "escalat",
    "training supervisor",
    "senior training manager",
    "intervention",
    "reopen",
    "closed",
    "validated",
    "tat",
    "overdue",
    "breach",
    "acknowledge",
    "high priority",
    "urgent",
  ];
  return relevantKeywords.some((kw) => lower.includes(kw));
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
    return "bg-emerald-500/15 text-emerald-900 border-emerald-300/80";
  }
  if (status === "Overdue") {
    return "bg-rose-500/15 text-rose-900 border-rose-300/80";
  }
  return "bg-amber-500/15 text-amber-950 border-amber-300/80";
}

function DashboardReviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const [displayName, setDisplayName] = useState("Training Manager");
  const [roleLabel, setRoleLabel] = useState("Training Manager");
  const [logs, setLogs] = useState<CoachingLogForReview[]>([]);
  const [tickets, setTickets] = useState<TicketSlaSource[]>([]);
  const [interventionRows, setInterventionRows] = useState<
    InterventionCountRow[]
  >([]);
  const [notificationRows, setNotificationRows] = useState<QaNotificationRow[]>(
    []
  );
  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const [datePeriod, setDatePeriod] = useState<DatePeriodFilter>("all");
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  const isTrainingManagement = useMemo(() => {
    const email = (activeOperator?.email || authEmail || "")
      .trim()
      .toLowerCase();
    return TRAINING_MANAGEMENT_EMAILS.has(email);
  }, [activeOperator?.email, authEmail]);

  const managerDepartmentAccounts = useMemo(() => {
    const rawAccounts = activeOperator?.accounts;
    if (!Array.isArray(rawAccounts) || rawAccounts.length === 0) {
      return new Set<string>();
    }
    const normalized = rawAccounts
      .map((acc) => normalizeDisplayAccount(String(acc)).toLowerCase())
      .filter((acc) => acc && acc !== "all" && acc !== "general");
    return new Set(normalized);
  }, [activeOperator?.accounts]);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  useEffect(() => {
    if (isTrainingManagement) {
      setScopeMode("all");
    }
  }, [isTrainingManagement]);

  useEffect(() => {
    if (searchParams.get("view") === "sla") {
      setSlaModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const onOpenSlaModal = () => setSlaModalOpen(true);
    window.addEventListener("pulse:open-trainer-sla", onOpenSlaModal);
    return () => {
      window.removeEventListener("pulse:open-trainer-sla", onOpenSlaModal);
    };
  }, []);

  const closeSlaModal = useCallback(() => {
    setSlaModalOpen(false);
    if (searchParams.get("view") === "sla") {
      router.replace("/dashboard/review", { scroll: false });
    }
  }, [router, searchParams]);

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
        .select("ticket_id, entry_type, created_at");
      setInterventionRows((intData as InterventionCountRow[]) || []);
    } catch {
      setInterventionRows([]);
    }

    try {
      const { data: notifData } = await supabase
        .from("qa_notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60);
      setNotificationRows((notifData as QaNotificationRow[]) || []);
    } catch {
      setNotificationRows([]);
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
        {
          ticket_id: updated.ticket_id,
          coaching_status: updated.review_status,
          message: enrichedMessage,
          target_role: "management",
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

  const trainingManagerNotifications = useMemo<
    UniversalActivityNotification[]
  >(() => {
    const ticketAccountById = new Map<string, string>();
    for (const t of tickets) {
      ticketAccountById.set(
        t.ticket_id,
        normalizeDisplayAccount(t.account_code || t.account)
      );
    }

    const matchesDepartment = (accountName: string): boolean => {
      if (managerDepartmentAccounts.size === 0) return true;
      const key = normalizeDisplayAccount(accountName).toLowerCase();
      if (key === "general") return true;
      return managerDepartmentAccounts.has(key);
    };

    const dbItems: UniversalActivityNotification[] = notificationRows
      .filter((row) => {
        const acct =
          ticketAccountById.get(row.ticket_id) ||
          ticketMetaById[row.ticket_id]?.account ||
          "General";
        if (!matchesDepartment(acct)) return false;

        return isRelevantToTrainingManager({
          text: `${row.coaching_status || ""} ${row.message || ""}`,
          targetRole: row.target_role,
        });
      })
      .map((row): UniversalActivityNotification => {
        const status = row.coaching_status || "Department Update";
        const lower = `${status} ${row.message || ""}`.toLowerCase();
        const category: UniversalActivityNotification["category"] =
          lower.includes("reopen")
            ? "Reopen"
            : lower.includes("intervention")
              ? "Intervention"
              : lower.includes("approved") ||
                  lower.includes("declined") ||
                  lower.includes("update requested")
                ? "Review Action"
                : lower.includes("coaching")
                  ? "Coaching Update"
                  : "Audit Created";

        const acct =
          ticketAccountById.get(row.ticket_id) ||
          ticketMetaById[row.ticket_id]?.account ||
          "General";

        return {
          id: `tm-notif-${row.id}`,
          dbId: row.id,
          ticketId: row.ticket_id,
          account: acct,
          actorName: row.actor_name || "Team Member",
          actorRole: "Department Activity",
          category,
          title: `${row.ticket_id} · ${status}`,
          detail: row.message || "Department activity update.",
          createdAt: row.created_at || new Date().toISOString(),
          targetPath: "/dashboard/review",
          source: "notification",
        };
      });

    const seenTicketIds = new Set(dbItems.map((i) => i.ticketId));
    const logFallbackItems: UniversalActivityNotification[] = logs
      .filter((l) => {
        if (seenTicketIds.has(l.ticket_id)) return false;
        const acct = normalizeDisplayAccount(
          l.account ||
            l.account_code ||
            ticketAccountById.get(l.ticket_id) ||
            "General"
        );
        return matchesDepartment(acct);
      })
      .slice(0, 20)
      .map((l): UniversalActivityNotification => {
        const acct = normalizeDisplayAccount(
          l.account ||
            l.account_code ||
            ticketAccountById.get(l.ticket_id) ||
            "General"
        );
        return {
          id: `tm-log-${l.id}`,
          ticketId: l.ticket_id,
          account: acct,
          actorName: l.trainer_name || l.reviewed_by || "Trainer",
          actorRole: "Trainer",
          category:
            l.review_status && l.review_status !== "Pending Review"
              ? "Review Action"
              : "Coaching Update",
          title: `${l.ticket_id} · ${l.review_status || "Pending Review"}`,
          detail: `Trainer ${l.trainer_name || "Assigned"} logged coaching (${l.coaching_status}) on ${l.coaching_date}.`,
          createdAt:
            l.reviewed_at || l.coaching_date || new Date().toISOString(),
          targetPath: "/dashboard/review",
          source: "ticket",
        };
      });

    return [...dbItems, ...logFallbackItems].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [
    tickets,
    ticketMetaById,
    managerDepartmentAccounts,
    notificationRows,
    logs,
  ]);

  const visibleLogs = useMemo(() => {
    const lowerName = (activeOperator?.full_name || displayName)
      .trim()
      .toLowerCase();

    return logs.filter((l) => {
      if (
        scopeMode === "mine" &&
        (l.reviewed_by || "").trim().toLowerCase() !== lowerName
      ) {
        return false;
      }

      const logTimestamp = l.reviewed_at || l.coaching_date || null;
      return isWithinDatePeriod(logTimestamp, datePeriod);
    });
  }, [logs, scopeMode, activeOperator?.full_name, displayName, datePeriod]);

  const visibleTickets = useMemo(() => {
    const allowedTicketIds =
      scopeMode === "mine"
        ? new Set(visibleLogs.map((l) => l.ticket_id))
        : null;
    const logDateByTicket = new Map<string, string>();
    for (const l of logs) {
      if (!logDateByTicket.has(l.ticket_id)) {
        const ts = l.reviewed_at || l.coaching_date;
        if (ts) logDateByTicket.set(l.ticket_id, ts);
      }
    }

    return tickets.filter((t) => {
      if (allowedTicketIds && !allowedTicketIds.has(t.ticket_id)) {
        return false;
      }
      const ticketTimestamp =
        t.created_at ||
        t.updated_at ||
        t.acknowledged_at ||
        logDateByTicket.get(t.ticket_id) ||
        null;
      return isWithinDatePeriod(ticketTimestamp, datePeriod);
    });
  }, [tickets, visibleLogs, logs, scopeMode, datePeriod]);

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

    const visibleTicketIds = new Set(visibleTickets.map((t) => t.ticket_id));
    for (const row of interventionRows) {
      if (!visibleTicketIds.has(row.ticket_id)) continue;
      if (row.created_at && !isWithinDatePeriod(row.created_at, datePeriod)) {
        continue;
      }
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
  }, [visibleTickets, interventionRows, visibleLogs, datePeriod]);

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
    <div className="min-h-screen p-2 text-slate-900 md:p-4">
      <div className="mx-auto max-w-6xl rounded-3xl border border-white/85 bg-white/30 backdrop-blur-2xl">
        <main className="sroci-fade-panel space-y-6 px-4 py-6 sm:px-6 sm:py-8">
          <section className="glass-card sroci-liquid-card sroci-liquid-elevated p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#6b3be0]">
                  Active Session
                </p>
                <h2 className="mt-1 text-2xl font-bold text-slate-900">
                  Welcome, {activeReviewerName}
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  Review trainer coaching logs, monitor turnaround time against QA
                  SLAs, and export review or SLA compliance reports.
                </p>
              </div>

              <UniversalNotificationBell
                activities={trainingManagerNotifications}
                defaultPath="/dashboard/review"
                onSelectActivity={(item) => {
                  setScopeMode("all");
                  setDatePeriod("all");
                  router.replace(
                    `/dashboard/review?ticket=${encodeURIComponent(item.ticketId)}`,
                    { scroll: false }
                  );
                }}
              />
            </div>
          </section>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="glass-card inline-flex items-center rounded-2xl p-1">
                  <button
                    type="button"
                    onClick={() => setScopeMode("mine")}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      scopeMode === "mine"
                        ? "bg-[#7e4cf6] text-white shadow-sm"
                        : "text-slate-700 hover:text-slate-900"
                    }`}
                  >
                    My Reviewed Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setScopeMode("all")}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      scopeMode === "all"
                        ? "bg-[#7e4cf6] text-white shadow-sm"
                        : "text-slate-700 hover:text-slate-900"
                    }`}
                  >
                    All Account Logs
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="Filter logs and counters by date period"
                  className="glass-card inline-flex items-center rounded-2xl p-1"
                >
                  {DATE_PERIOD_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDatePeriod(option.value)}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                        datePeriod === option.value
                          ? "bg-[#7e4cf6] text-white shadow-sm"
                          : "text-slate-700 hover:text-slate-900"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <span className="text-xs text-slate-700">
                Viewing as <strong>{activeReviewerName}</strong>
              </span>
            </div>

            <section
              aria-label="Training Management Ticket Summary"
              className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
            >
              {[
                ["Total Tickets", summaryStats.totalTickets, "text-slate-900"],
                ["Open", summaryStats.open, "text-amber-800"],
                ["In Progress", summaryStats.inProgress, "text-[#6b3be0]"],
                ["Closed", summaryStats.closed, "text-emerald-800"],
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
                  className="glass-card sroci-liquid-card p-3.5"
                >
                  <div className="text-[11px] font-medium text-slate-600">
                    {label}
                  </div>
                  <div className={`mt-1 text-xl font-bold ${valueClass}`}>
                    {value}
                  </div>
                </div>
              ))}
            </section>
          </div>

          <section className="glass-card sroci-liquid-card tab-panel-animate p-6 sm:p-8">
            <div className="mb-6 flex flex-col gap-3 border-b border-white/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-slate-900">
                  Coaching Log Reviews ({visibleLogs.length})
                </h3>
                <p className="mt-1 text-xs text-slate-700">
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
                    className="glass-btn sroci-alive-btn rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50"
                  >
                    Export .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => exportCoachingLogsToPdf(coachingExportRows)}
                    disabled={coachingExportRows.length === 0}
                    className="sroci-alive-btn rounded-xl bg-[#7e4cf6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6b3be0] disabled:opacity-50"
                  >
                    Export PDF
                  </button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Opens in Excel, Excel on the web, or Google Sheets.
                </p>
              </div>
            </div>

            {loading ? (
              <p className="text-sm text-slate-700">Loading coaching logs...</p>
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

      {slaModalOpen && (
        <div
          onClick={closeSlaModal}
          role="dialog"
          aria-modal="true"
          aria-label="Trainer SLA Compliance Report"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sroci-liquid-elevated tab-panel-animate max-h-[88vh] w-full max-w-5xl space-y-5 overflow-y-auto rounded-3xl p-6 sm:p-8"
          >
            <div className="flex flex-col gap-3 border-b border-white/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-slate-900">
                  Trainer SLA Compliance Report ({trainerSlaRows.length})
                </h3>
                <p className="mt-1 text-xs text-slate-700">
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
                    className="glass-btn sroci-alive-btn rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50"
                  >
                    Export SLA .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => exportTrainerSlaToPdf(trainerSlaRows)}
                    disabled={trainerSlaRows.length === 0}
                    className="sroci-alive-btn rounded-xl bg-[#7e4cf6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6b3be0] disabled:opacity-50"
                  >
                    Export SLA PDF
                  </button>
                  <button
                    type="button"
                    onClick={closeSlaModal}
                    className="glass-btn rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    Close
                  </button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Opens in Excel, Excel on the web, or Google Sheets.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="glass-card p-3.5">
                <div className="text-[11px] font-bold uppercase text-slate-600">
                  Tracked QA Tickets
                </div>
                <div className="mt-0.5 text-xl font-bold text-slate-900">
                  {trainerSlaRows.length}
                </div>
              </div>
              <div className="glass-card p-3.5">
                <div className="text-[11px] font-bold uppercase text-slate-600">
                  Both TATs Met
                </div>
                <div className="mt-0.5 text-xl font-bold text-emerald-800">
                  {metBothCount}
                </div>
              </div>
              <div className="glass-card p-3.5">
                <div className="text-[11px] font-bold uppercase text-slate-600">
                  Overdue / TAT Breached
                </div>
                <div className="mt-0.5 text-xl font-bold text-rose-800">
                  {overdueCount}
                </div>
              </div>
            </div>

            {loading ? (
              <p className="text-sm text-slate-700">
                Loading Trainer SLA report...
              </p>
            ) : trainerSlaRows.length === 0 ? (
              <div className="sroci-light-edge rounded-2xl py-8 text-center text-sm text-slate-700">
                No QA tickets available for SLA tracking yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-white/75 bg-white/45">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/70 bg-white/55 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      <th className="px-3 py-2.5">Ticket ID</th>
                      <th className="px-3 py-2.5">Account / Agent</th>
                      <th className="px-3 py-2.5">Priority</th>
                      <th className="px-3 py-2.5">Trainer</th>
                      <th className="px-3 py-2.5">Ack SLA</th>
                      <th className="px-3 py-2.5">Intervention SLA</th>
                      <th className="px-3 py-2.5">Escalation Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/60">
                    {trainerSlaRows.map((row) => (
                      <tr key={row.ticketId} className="hover:bg-white/40">
                        <td className="px-3 py-2.5 font-mono font-bold text-[#6b3be0]">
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
                        <td className="px-3 py-2.5 text-slate-700">
                          {row.escalationStage}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardReviewPage() {
  return (
    <React.Suspense fallback={null}>
      <DashboardReviewContent />
    </React.Suspense>
  );
}