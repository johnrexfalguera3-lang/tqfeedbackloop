"use client";

import {
  exportCoachingLogsToExcel,
  exportCoachingLogsToPdf,
} from "@/lib/exportLogs";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  CoachingStatus,
  NewTrainerCoachingLogInput,
  OpenTicketOption,
  TrainerCoachingLogForm,
} from "@/components/TrainerCoachingLogForm";
import {
  AgentProfileModal,
  AgentTicketSummary,
} from "@/components/AgentProfileModal";
import {
  ReopenTicketModal,
  ReopenableTicket,
  CorrectiveActionFlag,
} from "@/components/ReopenTicketModal";
import { notifyPulseEvent } from "@/lib/notifyLoop";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import {
  canAccessAccount,
  canUseTestReset,
  resolveAllowedAccounts,
} from "@/lib/accountScope";
import {
  PRIORITY_MATRIX,
  PriorityLevel,
  computePriorityDeadlines,
} from "@/types/qaTicket";
import { QaRosterDrillDown } from "@/components/QaRosterDrillDown";
import {
  InterventionLogEntry,
  QaSpecialistRosterItem,
  matchesQaSpecialist,
} from "@/lib/philcareWorkflow";
import {
  UniversalActivityNotification,
  UniversalNotificationBell,
} from "@/components/UniversalNotificationBell";

type EscalationStage =
  | "Assigned Trainer"
  | "Backup Trainer"
  | "Training Supervisor"
  | "Senior Training Manager"
  | "Archived / Abandoned";

interface QaTicketRow {
  ticket_id: string;
  account_code: string;
  agent_name: string;
  agent_id: string;
  priority_level: string;
  issue_category: string;
  ticket_status: string;
  created_at: string;
  ack_due_at?: string | null;
  intervention_due_at?: string | null;
  escalation_stage?: string | null;
  occurrence_number?: number | null;
  corrective_action_flag?: string | null;
  agent_acknowledged_at?: string | null;
  agent_acknowledged_by?: string | null;
  agent_acknowledgment_note?: string | null;
  operator_profile_id?: number | null;
  logged_by_name?: string | null;
}

interface CoachingLogRow {
  id: number;
  ticket_id: string;
  trainer_name: string;
  coaching_status: string;
  coaching_date: string;
  action_plan: string;
  employee_commitment?: string | null;
  supervisor_commitment?: string | null;
  next_coaching_session?: string | null;
  coaching_notes: string;
  created_at: string;
  review_status?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  polish_suggestions?: string | null;
  follow_up_required?: boolean | null;
  follow_up_details?: string | null;
  forwarded_to_qa?: boolean | null;
  forwarded_at?: string | null;
  qa_validation_status?: string | null;
  intervention_required?: boolean | null;
  intervention_notes?: string | null;
  operator_profile_id?: number | null;
  logged_by_name?: string | null;
}

interface QaNotificationRow {
  id: number | string;
  ticket_id: string;
  coaching_status?: string | null;
  message?: string | null;
  actor_name?: string | null;
  target_role?: string | null;
  created_at: string;
}

interface TicketWithTat extends OpenTicketOption {
  createdAt: string;
  ackDueAt: string;
  interventionDueAt: string;
  escalationStage: EscalationStage;
  isAckOverdue: boolean;
  isInterventionOverdue: boolean;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgedBy?: string | null;
  agentAcknowledgmentNote?: string | null;
  operatorProfileId?: number | null;
  loggedByName?: string | null;
}

interface CoachingLogRecord {
  id: number;
  ticketId: string;
  trainerName: string;
  coachingStatus: CoachingStatus;
  coachingDate: string;
  actionPlan: string;
  employeeCommitment: string;
  supervisorCommitment: string;
  nextCoachingSession: string;
  coachingNotes: string;
  createdAt: string;
  reviewStatus?: string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  polishSuggestions?: string;
  followUpRequired?: boolean;
  followUpDetails?: string;
  account?: string;
  agentName?: string;
  priorityLevel?: string;
  forwardedToQa?: boolean;
  forwardedAt?: string | null;
  qaValidationStatus?: string | null;
  interventionRequired?: boolean;
  interventionNotes?: string | null;
  operatorProfileId?: number | null;
  loggedByName?: string | null;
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

function coachingBadgeClass(status: CoachingStatus) {
  if (status === "Coaching Completed") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Coaching In Progress") {
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  }
  return "bg-sky-50 text-sky-700 border-sky-200";
}

function ticketStatusBadgeClass(status: string) {
  if (status === "Reopened")
    return "bg-amber-50 text-amber-800 border-amber-200";
  if (status === "Validated")
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "Closed")
    return "bg-purple-50 text-purple-700 border-purple-200";
  if (status === "Ticket In Progress")
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  if (status === "Ticket Acknowledged")
    return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function computeTatAndEscalation(
  createdAtIso: string,
  priorityRaw: string,
  ticketStatus: string,
  storedAckDue?: string | null,
  storedIntDue?: string | null,
  storedStage?: string | null
) {
  const priority = (priorityRaw as PriorityLevel) || "Medium";
  const fallback = computePriorityDeadlines(priority, createdAtIso);
  const ackDueAt = storedAckDue || fallback.ackDueAt;
  const interventionDueAt = storedIntDue || fallback.interventionDueAt;

  const now = Date.now();
  const ackHoursLeft =
    Math.round(((new Date(ackDueAt).getTime() - now) / (1000 * 60 * 60)) * 10) /
    10;
  const interventionHoursLeft =
    Math.round(
      ((new Date(interventionDueAt).getTime() - now) / (1000 * 60 * 60)) * 10
    ) / 10;

  const isClosedOrValidated =
    ticketStatus === "Closed" || ticketStatus === "Validated";
  const isAckOverdue = ticketStatus === "Open" && ackHoursLeft <= 0;
  const isInterventionOverdue =
    !isClosedOrValidated && interventionHoursLeft <= 0;

  let escalationStage: EscalationStage =
    (storedStage as EscalationStage) || "Assigned Trainer";

  if (!isClosedOrValidated && (isAckOverdue || isInterventionOverdue)) {
    const overdueHours = Math.max(
      isAckOverdue ? Math.abs(ackHoursLeft) : 0,
      isInterventionOverdue ? Math.abs(interventionHoursLeft) : 0
    );
    if (overdueHours >= 72) {
      escalationStage = "Archived / Abandoned";
    } else if (overdueHours >= 48) {
      escalationStage = "Senior Training Manager";
    } else if (overdueHours >= 24) {
      escalationStage = "Training Supervisor";
    } else {
      escalationStage = "Backup Trainer";
    }
  }

  return {
    ackDueAt,
    interventionDueAt,
    escalationStage,
    isAckOverdue,
    isInterventionOverdue,
  };
}

type CounterPeriodFilter = "all" | "week" | "month" | "year";

function isWithinCounterPeriod(
  dateInput: string | null | undefined,
  period: CounterPeriodFilter
): boolean {
  if (period === "all") return true;
  if (!dateInput) return false;
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return false;

  const now = new Date();
  if (period === "week") {
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    return parsed >= sevenDaysAgo;
  }
  if (period === "month") {
    return (
      parsed.getFullYear() === now.getFullYear() &&
      parsed.getMonth() === now.getMonth()
    );
  }
  if (period === "year") {
    return parsed.getFullYear() === now.getFullYear();
  }
  return true;
}

function DashboardCoachingPageContent() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();
  const [scopeMode, setScopeMode] = useState<"mine" | "all">("mine");
  const searchParams = useSearchParams();
  const ticketParam = searchParams.get("ticket");
  const focusParam = searchParams.get("focus");

  const [displayName, setDisplayName] = useState<string>("Trainer");
  const [rawUserRole, setRawUserRole] = useState<string>("trainer");
  const [tickets, setTickets] = useState<TicketWithTat[]>([]);
  const [logs, setLogs] = useState<CoachingLogRecord[]>([]);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<QaSpecialistRosterItem | null>(null);
  const [interventionLogs, setInterventionLogs] =
    useState<InterventionLogEntry[]>([]);
  const [notificationRows, setNotificationRows] = useState<QaNotificationRow[]>(
    []
  );
  const [counterPeriod, setCounterPeriod] =
    useState<CounterPeriodFilter>("all");
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  const allowedAccounts = useMemo(
    () =>
      resolveAllowedAccounts({
        role: rawUserRole,
        operatorAccounts: activeOperator?.accounts,
        profileAccount: activeOperator?.accounts?.[0] || null,
        email: authEmail,
        fallbackAccount: activeOperator?.accounts?.[0] || null,
      }),
    [activeOperator?.accounts, authEmail, rawUserRole]
  );

  const visibleLogs = useMemo(() => {
    let scopedLogs = logs;
    if (scopeMode !== "all" && activeOperator) {
      const operatorName = activeOperator.full_name.trim().toLowerCase();
      const operatorId = activeOperator.id;
      scopedLogs = logs.filter(
        (log) =>
          (operatorId != null && log.operatorProfileId === operatorId) ||
          log.loggedByName?.trim().toLowerCase() === operatorName ||
          log.trainerName.trim().toLowerCase() === operatorName
      );
    }
    if (!selectedSpecialist) return scopedLogs;
    const matchingTicketIds = new Set(
      tickets
        .filter((ticket) =>
          matchesQaSpecialist(ticket.loggedByName, selectedSpecialist)
        )
        .map((ticket) => ticket.ticketId)
    );
    return scopedLogs.filter((log) => matchingTicketIds.has(log.ticketId));
  }, [activeOperator, logs, scopeMode, selectedSpecialist, tickets]);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [reopenTarget, setReopenTarget] =
    useState<ReopenableTicket | null>(null);
  const [redoTicketId, setRedoTicketId] = useState<string>("");
  const [focusedTicketId, setFocusedTicketId] = useState<string>("");

  useEffect(() => {
    const onOpenAgentProfiles = (event: Event) => {
      const customEvent = event as CustomEvent<{ agentId?: string }>;
      if (customEvent.detail?.agentId) {
        setSelectedAgentId(customEvent.detail.agentId);
      }
      setProfileModalOpen(true);
    };

    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    return () => {
      window.removeEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    };
  }, []);

  useEffect(() => {
    if (!ticketParam) return;
    setFocusedTicketId(ticketParam);
    if (focusParam === "redo") setRedoTicketId(ticketParam);
    const timer = window.setTimeout(() => {
      const actionEl = focusParam
        ? document.getElementById(`action-${focusParam}-${ticketParam}`)
        : null;
      const rowEl = document.getElementById(`ticket-row-${ticketParam}`);
      const targetEl = actionEl || rowEl;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.classList.add("ring-2", "ring-indigo-500", "ring-offset-2");
        if (targetEl instanceof HTMLElement) {
          targetEl.focus({ preventScroll: true });
        }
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

  useEffect(() => {
    const ticketId = new URLSearchParams(window.location.search).get("ticket");
    if (ticketId) {
      setRedoTicketId(ticketId);
      setFocusedTicketId(ticketId);
      window.requestAnimationFrame(() => {
        document
          .getElementById("ticketId")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }, []);

  const loadData = useCallback(async () => {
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

    const normalizedRole = profile?.role?.toLowerCase().trim() || "trainer";
    setRawUserRole(normalizedRole);

    if (
      normalizedRole === "training_manager" ||
      normalizedRole === "training manager" ||
      normalizedRole === "manager" ||
      normalizedRole === "senior_manager" ||
      normalizedRole === "senior manager"
    ) {
      router.replace("/dashboard/review");
      return;
    }
    if (
      normalizedRole === "qa" ||
      normalizedRole === "qa_team_leader" ||
      normalizedRole === "qa_specialist"
    ) {
      router.replace("/dashboard/intake");
      return;
    }

    const effectiveAccounts = resolveAllowedAccounts({
      role: normalizedRole,
      operatorAccounts: activeOperator?.accounts,
      profileAccount: activeOperator?.accounts?.[0] || null,
      email: activeOperator?.email || authEmail || user.email,
      fallbackAccount: activeOperator?.accounts?.[0] || null,
    });

    const fallbackName = user.email ? user.email.split("@")[0] : "Trainer";
    setDisplayName(profile?.full_name || fallbackName);

    const { data: ticketRowsRaw } = await supabase
      .from("qa_audit_tickets")
      .select("*")
      .order("created_at", { ascending: false });

    const scopedTicketRows = ((ticketRowsRaw || []) as QaTicketRow[]).filter(
      (row) => canAccessAccount(row.account_code, effectiveAccounts)
    );

    setTickets(
      scopedTicketRows.map((row: QaTicketRow) => {
        const tat = computeTatAndEscalation(
          row.created_at,
          row.priority_level,
          row.ticket_status,
          row.ack_due_at,
          row.intervention_due_at,
          row.escalation_stage
        );
        return {
          ticketId: row.ticket_id,
          account: row.account_code,
          agentName: row.agent_name,
          agentId: row.agent_id,
          priorityLevel: row.priority_level,
          issueCategory: row.issue_category,
          ticketStatus: row.ticket_status,
          createdAt: row.created_at,
          occurrenceNumber: row.occurrence_number ?? undefined,
          correctiveActionFlag: row.corrective_action_flag ?? undefined,
          agentAcknowledgedAt: row.agent_acknowledged_at ?? null,
          agentAcknowledgedBy: row.agent_acknowledged_by ?? null,
          agentAcknowledgmentNote: row.agent_acknowledgment_note ?? null,
          operatorProfileId: row.operator_profile_id ?? null,
          loggedByName: row.logged_by_name ?? null,
          ...tat,
        };
      })
    );

    const { data: logRowsRaw } = await supabase
      .from("trainer_coaching_logs")
      .select("*")
      .order("created_at", { ascending: false });

    const allowedTicketIds = new Set(scopedTicketRows.map((t) => t.ticket_id));
    const ticketById = new Map<
      string,
      { account: string; agentName: string; priorityLevel: string }
    >(
      scopedTicketRows.map((ticket: QaTicketRow) => [
        ticket.ticket_id,
        {
          account: ticket.account_code,
          agentName: ticket.agent_name,
          priorityLevel: ticket.priority_level,
        },
      ])
    );

    const scopedLogRows = ((logRowsRaw || []) as CoachingLogRow[]).filter(
      (r) => allowedTicketIds.has(r.ticket_id)
    );

    setLogs(
      scopedLogRows.map((r: CoachingLogRow) => {
        const ticket = ticketById.get(r.ticket_id);
        return {
          id: r.id,
          ticketId: r.ticket_id,
          trainerName: r.trainer_name,
          coachingStatus: r.coaching_status as CoachingStatus,
          coachingDate: r.coaching_date,
          actionPlan: r.action_plan,
          employeeCommitment: r.employee_commitment || "",
          supervisorCommitment: r.supervisor_commitment || "",
          nextCoachingSession: r.next_coaching_session || "",
          coachingNotes: r.coaching_notes,
          createdAt: r.created_at,
          reviewStatus: r.review_status || "Pending Review",
          reviewedBy: r.reviewed_by || null,
          reviewedAt: r.reviewed_at || null,
          polishSuggestions: r.polish_suggestions || undefined,
          followUpRequired: Boolean(r.follow_up_required),
          followUpDetails: r.follow_up_details || undefined,
          account: ticket?.account,
          agentName: ticket?.agentName,
          priorityLevel: ticket?.priorityLevel,
          forwardedToQa: Boolean(r.forwarded_to_qa),
          forwardedAt: r.forwarded_at || null,
          qaValidationStatus: r.qa_validation_status || null,
          interventionRequired: Boolean(r.intervention_required),
          interventionNotes: r.intervention_notes || null,
          operatorProfileId: r.operator_profile_id ?? null,
          loggedByName: r.logged_by_name || null,
        };
      })
    );

    const { data: interventionData } = await supabase
      .from("ticket_intervention_logs")
      .select("*")
      .order("created_at", { ascending: false });
    setInterventionLogs(
      ((interventionData as InterventionLogEntry[]) || []).filter((log) =>
        allowedTicketIds.has(log.ticket_id)
      )
    );

    const { data: notifData } = await supabase
      .from("qa_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    setNotificationRows(
      ((notifData as QaNotificationRow[]) || []).filter((n) =>
        allowedTicketIds.has(n.ticket_id)
      )
    );

    setLoading(false);
  }, [activeOperator, authEmail, router, supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleResetMyTestRecords = async () => {
    setResetting(true);
    setResetMessage(null);

    try {
      const targetTicketIds = tickets.map((t) => t.ticketId);
      const operatorName = (activeOperator?.full_name || displayName).trim();

      if (targetTicketIds.length > 0) {
        await supabase
          .from("ticket_thread_entries")
          .delete()
          .in("ticket_id", targetTicketIds);
        await supabase
          .from("trainer_coaching_logs")
          .delete()
          .in("ticket_id", targetTicketIds);
        await supabase
          .from("qa_notifications")
          .delete()
          .in("ticket_id", targetTicketIds);
        await supabase
          .from("qa_audit_tickets")
          .delete()
          .in("ticket_id", targetTicketIds);
      } else if (operatorName) {
        await supabase
          .from("trainer_coaching_logs")
          .delete()
          .eq("trainer_name", operatorName);
      }

      setConfirmReset(false);
      setResetMessage(
        "Test records cleared for your scoped account/session. Starting fresh from zero."
      );
      await loadData();
    } catch (err) {
      setResetMessage(
        err instanceof Error ? err.message : "Failed to reset test records."
      );
    } finally {
      setResetting(false);
    }
  };

  const handleAcknowledgeTicket = async (ticket: TicketWithTat) => {
    const acknowledgedAt = new Date().toISOString();
    const actor = activeOperator?.full_name || displayName;
    const qaNotifMessage = `Ticket ${ticket.ticketId} acknowledged by ${actor}.`;

    setAcknowledgingId(ticket.ticketId);
    try {
      const { error } = await supabase
        .from("qa_audit_tickets")
        .update({
          ticket_status: "Ticket Acknowledged",
          acknowledged_at: acknowledgedAt,
          qa_notified_at: acknowledgedAt,
          last_qa_notification: qaNotifMessage,
        })
        .eq("ticket_id", ticket.ticketId);

      if (error) {
        alert(`Failed to acknowledge ticket: ${error.message}`);
        return;
      }

      await supabase.from("qa_notifications").insert({
        ticket_id: ticket.ticketId,
        coaching_status: "Ticket Acknowledged",
        message: qaNotifMessage,
        target_role: "qa",
        actor_name: actor,
        is_read: false,
        created_at: acknowledgedAt,
      });

      setTickets((prev) =>
        prev.map((t) =>
          t.ticketId === ticket.ticketId
            ? {
                ...t,
                ticketStatus: "Ticket Acknowledged",
                isAckOverdue: false,
              }
            : t
        )
      );

      await notifyPulseEvent({
        eventType: "ticket_acknowledged",
        ticketId: ticket.ticketId,
        account: ticket.account,
        agentName: ticket.agentName,
        agentId: ticket.agentId,
        priorityLevel: ticket.priorityLevel,
        actorName: actor,
        actorRole: "Trainer",
        headline: `Ticket Acknowledged (${ticket.ticketId}) by ${actor}`,
        summary: `Trainer ${actor} acknowledged ticket ${ticket.ticketId} for ${ticket.agentName} and moved status to Ticket Acknowledged.`,
        targetPath: "/dashboard/coaching",
        focusAction: "review",
        actionButtonLabel: "Open Coaching Log in Pulse",
      });
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleForwardToQA = async (logRow: CoachingLogRecord) => {
    if (!logRow.reviewStatus) return;
    const forwardedAt = new Date().toISOString();
    const nextValidationStatus = "Pending QA Validation";

    const { error } = await supabase
      .from("trainer_coaching_logs")
      .update({
        forwarded_to_qa: true,
        forwarded_at: forwardedAt,
        qa_validation_status: nextValidationStatus,
      })
      .eq("id", logRow.id);

    if (error) {
      alert(`Failed to forward to QA: ${error.message}`);
      return;
    }

    await supabase.from("qa_notifications").insert({
      ticket_id: logRow.ticketId,
      coaching_status: "Forwarded to QA",
      target_role: "qa",
      actor_name: displayName,
      message: `Trainer ${displayName} forwarded coaching log for ${logRow.ticketId} (Management Review: ${logRow.reviewStatus}) to QA for validation or priority-based intervention.`,
      is_read: false,
      created_at: forwardedAt,
    });

    setLogs((previous) =>
      previous.map((log) =>
        log.id === logRow.id
          ? {
              ...log,
              forwardedToQa: true,
              forwardedAt,
              qaValidationStatus: nextValidationStatus,
            }
          : log
      )
    );

    await notifyPulseEvent({
      eventType: "coaching_forwarded_to_qa",
      ticketId: logRow.ticketId,
      account: logRow.account || "General",
      agentName: logRow.agentName || "Agent",
      priorityLevel: logRow.priorityLevel,
      actorName: activeOperator?.full_name || displayName,
      actorRole: "Trainer",
      headline: `Coaching Log Forwarded to QA (${logRow.ticketId})`,
      summary: `${displayName} forwarded the coaching log for ${logRow.ticketId} to QA after management review (${logRow.reviewStatus}).`,
      details: {
        "Management Review": logRow.reviewStatus,
        "Forwarded to QA": "Yes",
        "QA Status": nextValidationStatus,
      },
      targetPath: "/dashboard/intake",
      focusAction: "validate",
      actionButtonLabel: "Validate Coaching Log in Pulse",
    });
    await loadData();
  };

  const handleArchiveTicket = async (ticketId: string) => {
    await supabase
      .from("qa_audit_tickets")
      .update({
        escalation_stage: "Archived / Abandoned",
        ticket_status: "Closed",
      })
      .eq("ticket_id", ticketId);

    setTickets((prev) =>
      prev.map((t) =>
        t.ticketId === ticketId
          ? {
              ...t,
              escalationStage: "Archived / Abandoned",
              ticketStatus: "Closed",
              isAckOverdue: false,
              isInterventionOverdue: false,
            }
          : t
      )
    );
  };

  const handleSubmitLog = async (input: NewTrainerCoachingLogInput) => {
    const createdAt = new Date().toISOString();
    const isRedo = Boolean(redoTicketId);
    const matchedTicket = tickets.find(
      (ticket) => ticket.ticketId === input.ticketId
    );

    const { data: inserted, error: insertError } = await supabase
      .from("trainer_coaching_logs")
      .insert({
        ticket_id: input.ticketId,
        trainer_name: input.trainerName,
        coaching_status: input.coachingStatus,
        coaching_date: input.coachingDate,
        action_plan: input.actionPlan,
        employee_commitment: input.employeeCommitment,
        supervisor_commitment: input.supervisorCommitment,
        next_coaching_session: input.nextCoachingSession || null,
        coaching_notes: input.coachingNotes,
        created_at: createdAt,
        operator_profile_id: activeOperator?.id ?? null,
        logged_by_name:
          activeOperator?.full_name || input.trainerName || displayName,
      })
      .select("id")
      .single();

    if (insertError) {
      throw new Error(insertError.message);
    }

    const nextTicketStatus =
      input.coachingStatus === "Coaching Completed"
        ? "Closed"
        : input.coachingStatus === "Coaching In Progress"
          ? "Ticket In Progress"
          : "Ticket Acknowledged";

    const qaNotifMessage =
      nextTicketStatus === "Closed"
        ? `Ticket ${input.ticketId} closed by ${input.trainerName} — ready for QA validation.`
        : `Ticket ${input.ticketId} updated to "${nextTicketStatus}" by ${input.trainerName}.`;

    const updatePayload: Record<string, unknown> = {
      ticket_status: nextTicketStatus,
      qa_notified_at: createdAt,
      last_qa_notification: qaNotifMessage,
    };

    if (input.coachingStatus === "Request Acknowledged") {
      updatePayload.acknowledged_at = createdAt;
    }

    await supabase
      .from("qa_audit_tickets")
      .update(updatePayload)
      .eq("ticket_id", input.ticketId);

    await supabase.from("qa_notifications").insert({
      ticket_id: input.ticketId,
      coaching_status: input.coachingStatus,
      message: qaNotifMessage,
      target_role: "qa",
      actor_name: input.trainerName || displayName,
      is_read: false,
      created_at: createdAt,
    });

    if (input.coachingStatus === "Request Acknowledged") {
      await notifyPulseEvent({
        eventType: "ticket_acknowledged",
        ticketId: input.ticketId,
        account: matchedTicket?.account || "General",
        agentName: matchedTicket?.agentName || "Agent",
        agentId: matchedTicket?.agentId,
        priorityLevel: matchedTicket?.priorityLevel,
        actorName: activeOperator?.full_name || displayName,
        actorRole: "Trainer",
        headline: `Ticket Acknowledged (${input.ticketId}) by ${displayName}`,
        summary: `Trainer ${displayName} acknowledged ticket ${input.ticketId} for ${matchedTicket?.agentName || "Agent"} and moved status to Ticket Acknowledged.`,
        targetPath: "/dashboard/review",
        focusAction: "review",
        actionButtonLabel: "Review Trainer Coaching Log",
      });
    }

    await notifyPulseEvent({
      eventType: isRedo ? "coaching_redone" : "coaching_logged",
      ticketId: input.ticketId,
      account: matchedTicket?.account || "General",
      agentName: matchedTicket?.agentName || "Agent",
      agentId: matchedTicket?.agentId,
      priorityLevel: matchedTicket?.priorityLevel,
      actorName: activeOperator?.full_name || input.trainerName || displayName,
      actorRole: "Trainer",
      headline: `${isRedo ? "Coaching Log Redone/Revised" : "Coaching Log Submitted"} (${input.ticketId})`,
      summary: `${input.trainerName || displayName} logged status "${input.coachingStatus}" with action plan: ${input.actionPlan}`,
      details: {
        "Coaching Status": input.coachingStatus,
        "Coached Date": input.coachingDate,
        "Next Coaching Session": input.nextCoachingSession || "—",
        "Action Plan": input.actionPlan,
        "Employee Commitment": input.employeeCommitment || "—",
        "Supervisor Commitment": input.supervisorCommitment || "—",
        "QA Status": "Pending QA Validation",
      },
      targetPath: "/dashboard/review",
      focusAction: "review",
      actionButtonLabel: "Review Trainer Coaching Log",
    });

    setTickets((prev) =>
      prev.map((t) =>
        t.ticketId === input.ticketId
          ? {
              ...t,
              ticketStatus: nextTicketStatus,
              isAckOverdue: false,
              isInterventionOverdue:
                nextTicketStatus === "Closed" ? false : t.isInterventionOverdue,
            }
          : t
      )
    );

    setLogs((prev) => [
      {
        id: inserted?.id ?? Date.now(),
        ticketId: input.ticketId,
        trainerName: input.trainerName,
        coachingStatus: input.coachingStatus,
        coachingDate: input.coachingDate,
        actionPlan: input.actionPlan,
        employeeCommitment: input.employeeCommitment,
        supervisorCommitment: input.supervisorCommitment,
        nextCoachingSession: input.nextCoachingSession,
        coachingNotes: input.coachingNotes,
        createdAt,
        reviewStatus: "Pending Review",
        polishSuggestions: undefined,
        followUpRequired: false,
        followUpDetails: undefined,
      },
      ...prev,
    ]);
    setRedoTicketId("");
  };

  const visibleTickets = useMemo(() => {
    const accountTickets = showArchived
      ? tickets
      : tickets.filter(
          (ticket) => ticket.escalationStage !== "Archived / Abandoned"
        );
    let scopedTickets = accountTickets;
    if (scopeMode !== "all" && activeOperator) {
      const operatorName = activeOperator.full_name.trim().toLowerCase();
      const operatorId = activeOperator.id;
      scopedTickets = accountTickets.filter(
        (ticket) =>
          (operatorId != null && ticket.operatorProfileId === operatorId) ||
          ticket.loggedByName?.trim().toLowerCase() === operatorName
      );
    }
    if (!selectedSpecialist) return scopedTickets;
    return scopedTickets.filter((ticket) =>
      matchesQaSpecialist(ticket.loggedByName, selectedSpecialist)
    );
  }, [activeOperator, scopeMode, showArchived, tickets, selectedSpecialist]);

  const filteredCounterStats = useMemo(() => {
    const periodTickets = visibleTickets.filter((t) =>
      isWithinCounterPeriod(t.createdAt, counterPeriod)
    );
    const periodTicketIds = new Set(
      periodTickets.map((ticket) => ticket.ticketId)
    );

    const periodCoachingLogs = visibleLogs.filter((log) =>
      isWithinCounterPeriod(log.createdAt || log.coachingDate, counterPeriod)
    );

    const periodInterventionLogs = interventionLogs.filter(
      (log) =>
        periodTicketIds.has(log.ticket_id) &&
        isWithinCounterPeriod(log.created_at, counterPeriod)
    );

    const totalTickets = periodTickets.length;

    const openCount = periodTickets.filter((t) => {
      const status = (t.ticketStatus || "").trim().toLowerCase();
      return status === "open";
    }).length;

    const inProgressCount = periodTickets.filter((t) => {
      const status = (t.ticketStatus || "").trim().toLowerCase();
      return (
        status === "ticket acknowledged" ||
        status === "acknowledged" ||
        status === "ticket in progress" ||
        status === "in progress" ||
        status === "coaching in progress"
      );
    }).length;

    const closedCount = periodTickets.filter((t) => {
      const status = (t.ticketStatus || "").trim().toLowerCase();
      return status === "closed" || status === "validated";
    }).length;

    const reopenCount = periodTickets.reduce((sum, t) => {
      const status = (t.ticketStatus || "").trim().toLowerCase();
      const explicitReopens =
        typeof (t as { reopenCount?: number }).reopenCount === "number"
          ? (t as { reopenCount?: number }).reopenCount || 0
          : status === "reopened"
            ? t.occurrenceNumber ?? 1
            : 0;
      return sum + explicitReopens;
    }, 0);

    const interventionCount = periodInterventionLogs.length;
    const followUpCount = periodCoachingLogs.filter((log) =>
      Boolean(log.nextCoachingSession)
    ).length;

    return {
      totalTickets,
      openCount,
      inProgressCount,
      closedCount,
      reopenCount,
      interventionCount,
      followUpCount,
    };
  }, [counterPeriod, interventionLogs, visibleLogs, visibleTickets]);

  const universalActivities = useMemo<UniversalActivityNotification[]>(() => {
    const ticketLookup = new Map(
      tickets.map((t) => [
        t.ticketId,
        { account: t.account, agentName: t.agentName, status: t.ticketStatus },
      ])
    );

    const fromNotifications: UniversalActivityNotification[] =
      notificationRows.map((n) => {
        const meta = ticketLookup.get(n.ticket_id);
        const statusText = (n.coaching_status || "").toLowerCase();
        const category: UniversalActivityNotification["category"] =
          statusText.includes("reopen")
            ? "Reopen"
            : statusText.includes("intervention")
              ? "Intervention"
              : statusText.includes("approved") ||
                  statusText.includes("declined") ||
                  statusText.includes("update requested") ||
                  statusText.includes("review")
                ? "Review Action"
                : statusText.includes("coaching") ||
                    statusText.includes("acknowledged")
                  ? "Coaching Update"
                  : "Request / Update";

        const focusParam =
          statusText.includes("update requested") ||
          statusText.includes("declined")
            ? "&focus=redo"
            : statusText.includes("approved")
              ? "&focus=forward-qa"
              : "";

        return {
          id: `notif-${n.id}`,
          dbId: n.id,
          ticketId: n.ticket_id,
          account: meta?.account || "General",
          actorName: n.actor_name || "System",
          category,
          title: `${n.coaching_status || "Ticket Update"} · ${n.ticket_id}`,
          detail:
            n.message ||
            `Update logged on ${n.ticket_id}${meta?.agentName ? ` (${meta.agentName})` : ""}.`,
          createdAt: n.created_at,
          targetPath: `/dashboard/coaching?ticket=${encodeURIComponent(n.ticket_id)}${focusParam}`,
          source: "notification",
        };
      });

    const fromTickets: UniversalActivityNotification[] = tickets.map((t) => ({
      id: `ticket-${t.ticketId}`,
      ticketId: t.ticketId,
      account: t.account,
      actorName: t.loggedByName || "QA",
      actorRole: "QA",
      category: t.ticketStatus === "Reopened" ? "Reopen" : "Audit Created",
      title: `${t.ticketId} · ${t.agentName} (${t.priorityLevel})`,
      detail: `${t.issueCategory} — Status: ${t.ticketStatus}`,
      createdAt: t.createdAt,
      targetPath: `/dashboard/coaching?ticket=${encodeURIComponent(t.ticketId)}`,
      source: "ticket",
    }));

    return [...fromNotifications, ...fromTickets].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [notificationRows, tickets]);

  const profileTickets = useMemo<AgentTicketSummary[]>(
    () =>
      tickets.map((ticket) => ({
        ticketId: ticket.ticketId,
        account: ticket.account,
        agentName: ticket.agentName,
        agentId: ticket.agentId,
        agentTenure: undefined,
        triggerSource: undefined,
        issueCategory: ticket.issueCategory,
        priorityLevel: ticket.priorityLevel,
        ticketStatus: ticket.ticketStatus,
        qaNotes: undefined,
        createdAt: ticket.createdAt,
        occurrenceNumber: ticket.occurrenceNumber,
        correctiveActionFlag: ticket.correctiveActionFlag,
        agentAcknowledgedAt: ticket.agentAcknowledgedAt,
        agentAcknowledgedBy: ticket.agentAcknowledgedBy,
        agentAcknowledgmentNote: ticket.agentAcknowledgmentNote,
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
  }, [tickets]);

  const handleAcknowledged = (
    ticketId: string,
    acknowledgedAt: string,
    acknowledgedBy: string,
    note: string
  ) => {
    setTickets((previous) =>
      previous.map((ticket) =>
        ticket.ticketId === ticketId
          ? {
              ...ticket,
              agentAcknowledgedAt: acknowledgedAt,
              agentAcknowledgedBy: acknowledgedBy,
              agentAcknowledgmentNote: note || null,
            }
          : ticket
      )
    );
  };

  const handleReopened = (updated: {
    ticketId: string;
    occurrenceNumber: number;
    correctiveActionFlag: CorrectiveActionFlag;
    ticketStatus: "Reopened";
  }) => {
    setTickets((previous) =>
      previous.map((ticket) =>
        ticket.ticketId === updated.ticketId
          ? {
              ...ticket,
              ticketStatus: updated.ticketStatus,
              occurrenceNumber: updated.occurrenceNumber,
              correctiveActionFlag: updated.correctiveActionFlag,
            }
          : ticket
      )
    );
  };

  const resetAllowed = canUseTestReset({
    role: rawUserRole,
    email: activeOperator?.email || authEmail,
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {activeOperator?.full_name || displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Acknowledge assigned QA tickets, log coaching sessions, and submit
              completed coaching for QA validation.
              {allowedAccounts && allowedAccounts.length > 0
                ? ` Scoped to: ${allowedAccounts.join(", ")}.`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {resetAllowed && !confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
              >
                Reset Test Records
              </button>
            )}
            {resetAllowed && confirmReset && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleResetMyTestRecords()}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  {resetting ? "Clearing..." : "Confirm Clear"}
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
              </div>
            )}
            <UniversalNotificationBell
              activities={universalActivities}
              defaultPath="/dashboard/coaching"
              onSelectActivity={(item) => {
                setFocusedTicketId(item.ticketId);
                if (item.targetPath?.includes("focus=redo")) {
                  setRedoTicketId(item.ticketId);
                }
                const rowEl = document.getElementById(
                  `ticket-row-${item.ticketId}`
                );
                rowEl?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          </div>
        </section>

        {resetMessage && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-800">
            {resetMessage}
          </div>
        )}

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

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Counter Summary (
              {scopeMode === "mine" ? "My Logs & Activities" : "All Account Logs"}
              )
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(
                [
                  { key: "all", label: "All Time" },
                  { key: "week", label: "This Week" },
                  { key: "month", label: "This Month" },
                  { key: "year", label: "This Year" },
                ] as const
              ).map((option) => {
                const active = counterPeriod === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setCounterPeriod(option.key)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      active
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {[
              { label: "Total Tickets", value: filteredCounterStats.totalTickets },
              { label: "Open", value: filteredCounterStats.openCount },
              { label: "In Progress", value: filteredCounterStats.inProgressCount },
              { label: "Closed", value: filteredCounterStats.closedCount },
              { label: "Reopen #", value: filteredCounterStats.reopenCount },
              { label: "Intervention #", value: filteredCounterStats.interventionCount },
              { label: "Follow-Up #", value: filteredCounterStats.followUpCount },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2"
              >
                <div className="text-[11px] font-medium text-slate-500">
                  {card.label}
                </div>
                <div className="mt-0.5 text-lg font-bold text-slate-900">
                  {card.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Assigned QA Tickets Queue */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Assigned QA Tickets ({visibleTickets.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Escalation order: Assigned Trainer → Backup Trainer → Training
                Supervisor → Senior Training Manager → Archived / Abandoned.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setShowArchived((prev) => !prev)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                {showArchived
                  ? "Hide Archived / Abandoned"
                  : "Show Archived / Abandoned"}
              </button>
            </div>
          </div>

          {visibleTickets.length === 0 ? (
            <p className="text-sm text-slate-500">No assigned tickets found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 rounded-tl-lg">Ticket ID</th>
                    <th className="px-4 py-3">Account / Agent</th>
                    <th className="px-4 py-3">Priority &amp; TAT</th>
                    <th className="px-4 py-3">Escalation Stage</th>
                    <th className="px-4 py-3">Ticket Status</th>
                    <th className="px-4 py-3 rounded-tr-lg">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {visibleTickets.map((t) => {
                    const rule =
                      PRIORITY_MATRIX[
                        (t.priorityLevel as PriorityLevel) || "Medium"
                      ];
                    return (
                      <tr
                        key={t.ticketId}
                        id={`ticket-row-${t.ticketId}`}
                        className={`hover:bg-slate-50/80 transition ${
                          focusedTicketId === t.ticketId
                            ? "bg-indigo-50 ring-2 ring-inset ring-indigo-300"
                            : ""
                        }`}
                      >
                        <td className="px-4 py-3.5 font-mono text-xs font-bold text-indigo-700 whitespace-nowrap">
                          {t.ticketId}
                          {(t.occurrenceNumber ?? 1) > 1 ||
                          t.correctiveActionFlag !== "Coaching" ? (
                            <div className="mt-1 whitespace-normal font-sans text-[11px] font-semibold text-amber-800">
                              #{t.occurrenceNumber ?? 1} ·{" "}
                              {t.correctiveActionFlag ?? "Coaching"}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAgentId(t.agentId);
                              setProfileModalOpen(true);
                            }}
                            className="font-medium text-indigo-700 hover:underline text-left"
                          >
                            {t.account} · {t.agentName}
                          </button>
                          <div className="text-xs text-slate-500">
                            ID: {t.agentId} · {t.issueCategory}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          <div className="font-semibold text-slate-800">
                            {t.priorityLevel}
                          </div>
                          <div
                            className={
                              t.isAckOverdue
                                ? "text-rose-600 font-semibold"
                                : "text-slate-500"
                            }
                          >
                            Ack: {rule.acknowledgmentTatLabel}
                          </div>
                          <div
                            className={
                              t.isInterventionOverdue
                                ? "text-rose-600 font-semibold"
                                : "text-slate-500"
                            }
                          >
                            TAT: {rule.interventionTatLabel}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {t.escalationStage}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${ticketStatusBadgeClass(
                              t.ticketStatus
                            )}`}
                          >
                            {t.ticketStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                          <div className="flex items-center gap-2">
                            {t.ticketStatus === "Open" && (
                              <button
                                type="button"
                                disabled={acknowledgingId === t.ticketId}
                                onClick={() => void handleAcknowledgeTicket(t)}
                                className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50 transition"
                              >
                                {acknowledgingId === t.ticketId
                                  ? "Acknowledging..."
                                  : "Acknowledge"}
                              </button>
                            )}
                            {t.escalationStage !== "Archived / Abandoned" &&
                            t.ticketStatus !== "Closed" &&
                            t.ticketStatus !== "Validated" ? (
                              <button
                                type="button"
                                onClick={() => void handleArchiveTicket(t.ticketId)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100 transition"
                              >
                                Archive / Abandon
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setReopenTarget({
                                  ticketId: t.ticketId,
                                  account: t.account,
                                  agentName: t.agentName,
                                  agentId: t.agentId,
                                  issueCategory: t.issueCategory,
                                  priorityLevel: t.priorityLevel,
                                  ticketStatus: t.ticketStatus,
                                  occurrenceNumber: t.occurrenceNumber ?? 1,
                                  correctiveActionFlag:
                                    t.correctiveActionFlag ?? "Coaching",
                                })
                              }
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
                            >
                              Reopen Thread
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Trainer Coaching Log Form */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="border-b border-slate-100 pb-4 mb-6">
            <h3 className="text-lg font-bold text-slate-900">
              Trainer Coaching Log
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Select or copy the QA Ticket ID (
              <code className="text-xs font-mono text-indigo-600">
                &lt;ACCT&gt;-YYYY-NNNN
              </code>
              ) for your assigned account and submit your coaching log.
            </p>
          </div>

          <TrainerCoachingLogForm
            availableTickets={visibleTickets}
            defaultTrainerName={activeOperator?.full_name || displayName}
            initialTicketId={redoTicketId}
            onSubmitLog={handleSubmitLog}
          />
        </section>

        {/* Logged Coaching Sessions */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Logged Coaching Sessions ({logs.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Coaching records saved in Supabase
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={() => exportCoachingLogsToExcel(logs)}
                  disabled={logs.length === 0}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
                >
                  Export .xlsx
                </button>
                <p className="max-w-64 text-right text-[10px] leading-relaxed text-slate-500">
                  Tip: If desktop Excel prompts for a license, upload the file to
                  Excel on the web / OneDrive or Google Sheets to edit directly in
                  your browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportCoachingLogsToPdf(logs)}
                disabled={logs.length === 0}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50"
              >
                Export PDF
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading coaching logs...</p>
          ) : logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center">
              <p className="text-sm font-medium text-slate-600">
                No coaching sessions logged yet.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Submit a coaching log above against an assigned QA Ticket ID.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 rounded-tl-lg">Ticket ID</th>
                    <th className="px-4 py-3">Trainer &amp; Dates</th>
                    <th className="px-4 py-3">Action Plan &amp; Notes</th>
                    <th className="px-4 py-3">Commitments</th>
                    <th className="px-4 py-3 rounded-tr-lg">Coaching Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {visibleLogs.map((item) => (
                    <tr
                      key={item.id}
                      id={`ticket-row-${item.ticketId}`}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-indigo-700 whitespace-nowrap">
                        {item.ticketId}
                      </td>
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {item.trainerName}
                        </div>
                        <div className="text-slate-500">
                          Coached: {item.coachingDate}
                        </div>
                        {item.nextCoachingSession && (
                          <div className="text-amber-700 font-medium mt-0.5">
                            Next Session: {item.nextCoachingSession}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">
                          {item.actionPlan}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.coachingNotes}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs space-y-1">
                        <div>
                          <span className="font-semibold text-slate-700">
                            Employee:
                          </span>{" "}
                          <span className="text-slate-600">
                            {item.employeeCommitment}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-slate-700">
                            Supervisor:
                          </span>{" "}
                          <span className="text-slate-600">
                            {item.supervisorCommitment}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${coachingBadgeClass(
                            item.coachingStatus
                          )}`}
                        >
                          {item.coachingStatus}
                        </span>
                        {item.reviewStatus && (
                          <div className="mt-2 space-y-1 whitespace-normal">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                item.reviewStatus === "Approved"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : item.reviewStatus === "Update Requested"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : item.reviewStatus === "Declined"
                                      ? "border-rose-200 bg-rose-50 text-rose-700"
                                      : "border-slate-200 bg-slate-100 text-slate-700"
                              }`}
                            >
                              Review: {item.reviewStatus}
                            </span>
                            {item.polishSuggestions && (
                              <div className="max-w-64 text-[11px] text-slate-600">
                                {item.polishSuggestions}
                              </div>
                            )}
                            {item.followUpRequired && (
                              <div className="max-w-64 text-[11px] font-medium text-amber-800">
                                Follow-up: {item.followUpDetails || "Required"}
                              </div>
                            )}
                            {item.reviewStatus === "Approved" && (
                              <>
                                <div className="max-w-64 text-[11px] font-semibold text-emerald-700">
                                  Approved to close/submit and update QA.
                                </div>
                                {!item.forwardedToQa && (
                                  <button
                                    type="button"
                                    onClick={() => void handleForwardToQA(item)}
                                    id={`action-forward-qa-${item.ticketId}`}
                                    className="mt-2 inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
                                  >
                                    Forward to QA
                                  </button>
                                )}
                              </>
                            )}
                            {(item.reviewStatus === "Update Requested" ||
                              item.reviewStatus === "Declined") && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRedoTicketId(item.ticketId);
                                  document
                                    .getElementById("ticketId")
                                    ?.scrollIntoView({ behavior: "smooth" });
                                }}
                                id={`action-redo-${item.ticketId}`}
                                className="mt-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                              >
                                Redo / Revise Coaching Log
                              </button>
                            )}
                            {item.forwardedToQa && (
                              <div className="space-y-1">
                                <div
                                  className={`inline-block rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                                    item.qaValidationStatus === "Validated by QA"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                      : "border-blue-200 bg-blue-50 text-blue-700"
                                  }`}
                                >
                                  {item.qaValidationStatus ||
                                    "Forwarded to QA · Pending Validation"}
                                </div>
                                {item.interventionRequired && (
                                  <p className="max-w-64 rounded border border-amber-200 bg-amber-50 p-1.5 text-[11px] font-medium text-amber-700">
                                    <strong>Intervention Needed:</strong>{" "}
                                    {item.interventionNotes || "—"}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
        onAcknowledged={handleAcknowledged}
      />
      <ReopenTicketModal
        key={reopenTarget?.ticketId ?? "closed-reopen-modal"}
        isOpen={reopenTarget !== null}
        onClose={() => setReopenTarget(null)}
        ticket={reopenTarget}
        actorName={displayName}
        actorRole="Trainer"
        onReopened={handleReopened}
      />
    </div>
  );
}

export default function DashboardCoachingPage() {
  return (
    <React.Suspense fallback={null}>
      <DashboardCoachingPageContent />
    </React.Suspense>
  );
}