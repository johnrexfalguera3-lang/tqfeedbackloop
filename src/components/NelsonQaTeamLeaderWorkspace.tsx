"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import { QaRosterDrillDown } from "@/components/QaRosterDrillDown";
import {
  AgentProfileModal,
  type AgentTicketSummary,
  type TicketThreadHistoryItem,
} from "@/components/AgentProfileModal";
import {
  UniversalNotificationBell,
  type UniversalActivityNotification,
} from "@/components/UniversalNotificationBell";
import {
  InterventionLogEntry,
  computeCoordinatingCounts,
} from "@/lib/philcareWorkflow";
import { exportQaTicketsToExcel, exportQaTicketsToPdf } from "@/lib/exportLogs";
import {
  parseAssignedAccounts,
  resolveTrainerForAccount,
} from "@/lib/qaTeamLeaderAccounts";
import {
  normalizeSpecialistName,
  normalizeTeamLeaderAccountKey,
} from "@/lib/accountScope";
import {
  ACCOUNT_CODE,
  formatOptionBTicketId,
  type AccountName,
} from "@/types/qaTicket";

const CODE_TO_ACCOUNT_MAP: Record<string, AccountName> = {
  SPAVI: "SPAVI",
  LAZ: "Lazada",
  "LAZADA PSC": "Lazada",
  WTSN: "Watsons",
  HW: "Healthway",
  PHC: "Philcare",
  ALK: "Alaska",
  AMB: "Amber",
  MRV: "Miravia",
};

type CounterPeriodFilter = "all" | "week" | "month" | "year";

const COUNTER_PERIOD_OPTIONS: Array<{
  value: CounterPeriodFilter;
  label: string;
}> = [
  { value: "all", label: "All Time" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
];

function isWithinCounterPeriod(
  dateString: string | null | undefined,
  period: CounterPeriodFilter
): boolean {
  if (period === "all") return true;
  if (!dateString) return false;
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return false;

  const now = new Date();
  if (period === "year") {
    return date.getFullYear() === now.getFullYear();
  }
  if (period === "month") {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    );
  }
  const startOfWeek = new Date(now);
  const day = startOfWeek.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  startOfWeek.setDate(startOfWeek.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);
  return date.getTime() >= startOfWeek.getTime();
}

function normalizeTeamLeaderIssueCategory(raw?: string | null): string {
  const cleaned = String(raw ?? "").trim().toLowerCase();
  if (
    cleaned === "soft skills" ||
    cleaned === "soft_skills" ||
    cleaned === "soft skill"
  ) {
    return "Soft Skills";
  }
  if (cleaned === "behavioral" || cleaned === "behavior") {
    return "Behavioral";
  }
  if (
    cleaned === "product knowledge" ||
    cleaned === "product_knowledge" ||
    cleaned === "knowledge"
  ) {
    return "Product Knowledge";
  }
  if (cleaned === "compliance") {
    return "Compliance";
  }
  return "Process Error";
}

export type ReasonIconCode =
  | "PENDING_ACK"
  | "ACKNOWLEDGED"
  | "VACATION_LEAVE"
  | "ABSENT"
  | "UNAVAILABLE";

export interface ReasonIconMeta {
  code: ReasonIconCode;
  label: string;
  description: string;
  badgeClass: string;
}

export const REASON_ICON_META: Record<ReasonIconCode, ReasonIconMeta> = {
  PENDING_ACK: {
    code: "PENDING_ACK",
    label: "Pending Acknowledgement / Log",
    description:
      "Submitted by QA; assigned trainer has not acknowledged or acted yet. Remains bell until trainer acts.",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-700",
  },
  ACKNOWLEDGED: {
    code: "ACKNOWLEDGED",
    label: "Trainer Acknowledged",
    description: "Assigned trainer has received and acknowledged the ticket.",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-700",
  },
  VACATION_LEAVE: {
    code: "VACATION_LEAVE",
    label: "Assigned Trainer on Vacation Leave",
    description:
      "Active vacation leave recorded on assigned trainer profile; updates automatically once back to work.",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-700",
  },
  ABSENT: {
    code: "ABSENT",
    label: "Assigned Trainer Absent (Unresponsive)",
    description:
      "Assigned trainer was unresponsive / took no action on the ticket across the day.",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-700",
  },
  UNAVAILABLE: {
    code: "UNAVAILABLE",
    label: "Assigned Trainer Unavailable (Meetings / Line Tasks)",
    description:
      "Assigned trainer has an active unavailability status due to meetings or urgent line tasks.",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-700",
  },
};

export function StatusReasonIcon({
  code,
  className = "h-3.5 w-3.5",
}: {
  code: ReasonIconCode;
  className?: string;
}) {
  if (code === "ACKNOWLEDGED") {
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
        <circle cx="12" cy="12" r="9" />
        <polyline points="8.5 12.5 11 15 15.5 9.5" />
      </svg>
    );
  }

  if (code === "VACATION_LEAVE") {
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
        <path d="M22 12a10.06 10.06 0 0 0-20 0Z" />
        <path d="M12 12v8a2 2 0 0 0 4 0" />
        <path d="M12 2v1" />
      </svg>
    );
  }

  if (code === "ABSENT") {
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
        <circle cx="12" cy="12" r="9" />
        <line x1="8" y1="12" x2="16" y2="12" />
      </svg>
    );
  }

  if (code === "UNAVAILABLE") {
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
        <circle cx="12" cy="12" r="9" />
        <polyline points="12 7 12 12 15.5 14" />
      </svg>
    );
  }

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
  loggedByRole?: string;
  operatorProfileId?: number | null;
  createdAt: string;
  occurrenceNumber: number;
  correctiveActionFlag: string;
  assignedTrainer?: string | null;
  trainerCoachingLogged?: boolean;
  coachingValidatedAt?: string | null;
  coachingValidationStatus?: string | null;
  reopenedAt?: string | null;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgedBy?: string | null;
  agentAcknowledgmentNote?: string | null;
  reasonCode: ReasonIconCode;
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

function toTimestampMs(value?: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getAgentFilterKey(ticket: {
  agentId?: string | null;
  agentName?: string | null;
  ticketId: string;
}): string {
  const idPart = (ticket.agentId || "").trim().toLowerCase();
  const namePart = (ticket.agentName || "").trim().toLowerCase();
  if (idPart && namePart) return `${idPart}::${namePart}`;
  if (idPart) return idPart;
  if (namePart) return namePart;
  return `ticket-${ticket.ticketId}`;
}

export function inferReasonCodeFromTicket(params: {
  ticketStatus: string;
  createdAt: string;
  agentAcknowledgedAt?: string | null;
  trainerStatusMap: Record<string, "VACATION_LEAVE" | "UNAVAILABLE">;
  trainerCandidates: Array<string | null | undefined>;
}): ReasonIconCode {
  const {
    ticketStatus,
    createdAt,
    agentAcknowledgedAt,
    trainerStatusMap,
    trainerCandidates,
  } = params;

  const statusLower = (ticketStatus || "").toLowerCase();
  if (statusLower === "closed" || statusLower === "validated") {
    return "ACKNOWLEDGED";
  }

  for (const candidate of trainerCandidates) {
    const key = String(candidate ?? "")
      .trim()
      .toLowerCase();
    if (!key) continue;
    const trainerStatus = trainerStatusMap[key];
    if (trainerStatus === "VACATION_LEAVE") {
      return "VACATION_LEAVE";
    }
    if (trainerStatus === "UNAVAILABLE") {
      return "UNAVAILABLE";
    }
  }

  const isAcknowledged =
    Boolean(agentAcknowledgedAt) ||
    statusLower.includes("acknowledged") ||
    statusLower.includes("progress") ||
    statusLower.includes("coaching") ||
    statusLower.includes("validated");

  if (isAcknowledged) {
    return "ACKNOWLEDGED";
  }

  const createdMs = new Date(createdAt).getTime();
  if (
    !Number.isNaN(createdMs) &&
    Date.now() - createdMs >= 24 * 60 * 60 * 1000
  ) {
    return "ABSENT";
  }

  return "PENDING_ACK";
}

function suggestProgressiveAction(nextOccurrence: number): string {
  if (nextOccurrence >= 3) return "NTE Recommended";
  if (nextOccurrence === 2) return "Warning Recommended";
  return "Coaching";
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
  const operatorRole =
    String(
      (activeOperator as { role?: string; job_role?: string } | null)?.role ||
        (activeOperator as { role?: string; job_role?: string } | null)
          ?.job_role ||
        "QA Team Leader"
    ).trim() || "QA Team Leader";

  const assignedAccounts = useMemo(
    () => parseAssignedAccounts(activeOperator, "Philcare"),
    [activeOperator]
  );

  const [selectedAccountFilter, setSelectedAccountFilter] =
    useState<string>("ALL");

  const activeAccountSet = useMemo(() => {
    if (selectedAccountFilter !== "ALL") {
      return new Set([normalizeTeamLeaderAccountKey(selectedAccountFilter)]);
    }
    return new Set(
      assignedAccounts.map((acc) => normalizeTeamLeaderAccountKey(acc))
    );
  }, [assignedAccounts, selectedAccountFilter]);

  const activeAccount = useMemo(() => {
    if (selectedAccountFilter !== "ALL") return selectedAccountFilter;
    return assignedAccounts[0] || "Philcare";
  }, [assignedAccounts, selectedAccountFilter]);

  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const [counterPeriod, setCounterPeriod] =
    useState<CounterPeriodFilter>("all");
  const [selectedAgentFilter, setSelectedAgentFilter] = useState<string>("ALL");
  const [selectedSpecialist, setSelectedSpecialist] = useState<string | null>(
    null
  );
  const [highlightedTicketId, setHighlightedTicketId] = useState<string | null>(
    null
  );

  const [intakeModalOpen, setIntakeModalOpen] = useState<boolean>(false);
  const [agentProfileModalOpen, setAgentProfileModalOpen] =
    useState<boolean>(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);

  // Inline slide-down drawer states + modal fallback compatibility
  const [reopenTarget, setReopenTarget] = useState<QaSavedTicketRow | null>(
    null
  );
  const [inlineReopenTicketId, setInlineReopenTicketId] = useState<
    string | null
  >(null);
  const [reopenNotes, setReopenNotes] = useState<string>("");
  const [reopenActionFlag, setReopenActionFlag] =
    useState<string>("Warning Recommended");
  const [reopenSubmitting, setReopenSubmitting] = useState<boolean>(false);

  const [interventionTarget, setInterventionTarget] =
    useState<QaSavedTicketRow | null>(null);
  const [inlineInterventionTicketId, setInlineInterventionTicketId] = useState<
    string | null
  >(null);
  const [rootCause, setRootCause] = useState<string>("Knowledge Gap");
  const [workflowDecision, setWorkflowDecision] = useState<
    "4A_TRAINING_REQUIRED" | "4B_ENDORSE_OPERATIONS"
  >("4A_TRAINING_REQUIRED");
  const [interventionNotes, setInterventionNotes] = useState<string>("");
  const [interventionSubmitting, setInterventionSubmitting] =
    useState<boolean>(false);

  const [validateTarget, setValidateTarget] =
    useState<QaSavedTicketRow | null>(null);
  const [inlineValidateTicketId, setInlineValidateTicketId] = useState<
    string | null
  >(null);
  const [postValidationAction, setPostValidationAction] = useState<
    "CLOSE_TICKET" | "MARK_VALIDATED_KEEP_OPEN" | "REQUIRE_INTERVENTION"
  >("CLOSE_TICKET");
  const [validationComments, setValidationComments] = useState<string>("");
  const [validateSubmitting, setValidateSubmitting] =
    useState<boolean>(false);

  const [tickets, setTickets] = useState<QaSavedTicketRow[]>([]);
  const [coachingLogLatestMsByTicket, setCoachingLogLatestMsByTicket] =
    useState<Record<string, number>>({});
  const [interventionLogs, setInterventionLogs] = useState<
    InterventionLogEntry[]
  >([]);
  const [threadHistoryByTicket, setThreadHistoryByTicket] = useState<
    Record<string, TicketThreadHistoryItem[]>
  >({});
  const [accountDbNotifications, setAccountDbNotifications] = useState<
    UniversalActivityNotification[]
  >([]);
  const [trainerStatusMap, setTrainerStatusMap] = useState<
    Record<string, "VACATION_LEAVE" | "UNAVAILABLE">
  >({});
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorFeedback, setErrorFeedback] = useState<string | null>(null);

  const [accountOverride, setAccountOverride] = useState<string | null>(null);
  const account = useMemo(() => {
    if (accountOverride && assignedAccounts.includes(accountOverride)) {
      return accountOverride;
    }
    return assignedAccounts[0] || "Philcare";
  }, [accountOverride, assignedAccounts]);

  const [agentTenure, setAgentTenure] = useState<string>("Regular");
  const [agentName, setAgentName] = useState<string>("");
  const [agentId, setAgentId] = useState<string>("");
  const [triggerSource, setTriggerSource] = useState<string>("Error");
  const [issueCategory, setIssueCategory] = useState<string>("Process Error");
  const [priorityLevel, setPriorityLevel] = useState<string>("Medium");
  const [callReference, setCallReference] = useState<string>("");
  const [qaNotes, setQaNotes] = useState<string>("");

  const closeAllInlineDrawers = useCallback(() => {
    setInlineValidateTicketId(null);
    setInlineInterventionTicketId(null);
    setInlineReopenTicketId(null);
    setValidateTarget(null);
    setInterventionTarget(null);
    setReopenTarget(null);
  }, []);

  const sendAccountNotification = useCallback(
    async (params: {
      ticket: QaSavedTicketRow;
      eventType: string;
      title: string;
      detail: string;
      actionStatus: string;
      targetPath: string;
      targetRole?: string;
    }) => {
      const {
        ticket,
        eventType,
        title,
        detail,
        actionStatus,
        targetPath,
        targetRole = "account_team",
      } = params;
      const nowIso = new Date().toISOString();
      const ticketAccount = String(ticket.account || activeAccount).trim();
      const trainerInfo = resolveTrainerForAccount(
        ticketAccount,
        ticket.assignedTrainer
      );

      const cleanTitle = String(title ?? "");
      const cleanDetail = String(detail ?? "");
      const cleanStatus = String(actionStatus ?? "");
      const cleanPath = String(targetPath ?? "/dashboard/intake");
      const qaNotesText = String(ticket.qaNotes ?? "").trim() || "—";
      const structuredDetails: Record<string, string> = {
        "Trigger Source": String(ticket.triggerSource || "Error"),
        "Issue Category": String(ticket.issueCategory || "Process Error"),
        "Priority Level": String(ticket.priorityLevel || "Medium"),
        Status: cleanStatus,
        "QA Notes": qaNotesText,
      };

      try {
        await supabase.from("qa_notifications").insert({
          ticket_id: String(ticket.ticketId),
          account: ticketAccount,
          target_account: ticketAccount,
          target_role: String(targetRole),
          recipient_name: trainerInfo.name,
          recipient_email: trainerInfo.email || null,
          actor_name: String(operatorName),
          actor_role: String(operatorRole),
          event_type: String(eventType),
          title: cleanTitle,
          message: cleanDetail ? `${cleanDetail} [${cleanStatus}]` : cleanStatus,
          status_label: cleanStatus,
          target_path: cleanPath,
          is_read: false,
          created_at: nowIso,
        });
      } catch {
        // Optional table fallback
      }

      try {
        await fetch("/api/pulse-notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventType: String(eventType),
            ticketId: String(ticket.ticketId),
            account: ticketAccount,
            targetAccount: ticketAccount,
            agentName: String(ticket.agentName || ""),
            agentId: String(ticket.agentId || ""),
            priorityLevel: String(ticket.priorityLevel || "Medium"),
            actorName: String(operatorName),
            actorRole: String(operatorRole),
            recipientRole: String(targetRole),
            recipientName: trainerInfo.name,
            recipientEmail: trainerInfo.email || undefined,
            statusLabel: cleanStatus,
            headline: cleanTitle,
            summary: cleanDetail,
            comments: cleanDetail,
            qaNotes: qaNotesText,
            details: structuredDetails,
            actionUrl: cleanPath,
            actionButtonLabel: "Open Audit / Acknowledge Audit",
          }),
        });
      } catch {
        // Non-blocking notification hook
      }
    },
    [supabase, operatorName, operatorRole, activeAccount]
  );

  const loadData = useCallback(async () => {
    try {
      const nextTrainerMap: Record<string, "VACATION_LEAVE" | "UNAVAILABLE"> =
        {};
      try {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("full_name, email, availability_status, leave_type, status");
        if (Array.isArray(profiles)) {
          for (const p of profiles) {
            const rawStatus = `${p.availability_status ?? ""} ${
              p.leave_type ?? ""
            } ${p.status ?? ""}`.toLowerCase();

            let mappedStatus: "VACATION_LEAVE" | "UNAVAILABLE" | null = null;
            if (
              rawStatus.includes("vacation") ||
              rawStatus.includes("leave")
            ) {
              mappedStatus = "VACATION_LEAVE";
            } else if (
              rawStatus.includes("unavailable") ||
              rawStatus.includes("meeting")
            ) {
              mappedStatus = "UNAVAILABLE";
            }

            const nameKey = String(p.full_name ?? "")
              .trim()
              .toLowerCase();
            const emailKey = String(p.email ?? "")
              .trim()
              .toLowerCase();

            if (mappedStatus) {
              if (nameKey) nextTrainerMap[nameKey] = mappedStatus;
              if (emailKey) nextTrainerMap[emailKey] = mappedStatus;
            }
          }
        }
      } catch {
        // Safe fallback if availability columns are not present
      }
      setTrainerStatusMap(nextTrainerMap);

      const latestMsByTicket: Record<string, number> = {};
      try {
        const { data: coachingRows } = await supabase
          .from("trainer_coaching_logs")
          .select("ticket_id, created_at, updated_at, forwarded_at");
        if (Array.isArray(coachingRows)) {
          for (const c of coachingRows) {
            if (c.ticket_id) {
              const tid = String(c.ticket_id);
              const ts = Math.max(
                toTimestampMs(c.updated_at),
                toTimestampMs(c.created_at),
                toTimestampMs(c.forwarded_at),
                1
              );
              latestMsByTicket[tid] = Math.max(latestMsByTicket[tid] || 0, ts);
            }
          }
        }
      } catch {
        // Optional table fallback
      }
      setCoachingLogLatestMsByTicket(latestMsByTicket);

      const { data: rows, error } = await supabase
        .from("qa_audit_tickets")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        setErrorFeedback(
          `Could not load tickets from Supabase: ${error.message}`
        );
      } else if (Array.isArray(rows)) {
        setErrorFeedback(null);
        const mapped: QaSavedTicketRow[] = rows
          .map((r) => {
            const rawCode = String(r.account_code ?? "").trim().toUpperCase();
            const tAccount = String(
              CODE_TO_ACCOUNT_MAP[rawCode] ?? r.account ?? activeAccount
            ).trim();
            return { r, tAccount };
          })
          .filter(({ tAccount }) =>
            activeAccountSet.has(normalizeTeamLeaderAccountKey(tAccount))
          )
          .map(({ r, tAccount }, idx) => {
            const occ = Number(r.occurrence_number ?? r.reopened_count ?? 1);
            const tStatus = String(r.ticket_status ?? "Open");
            const tAgentName = String(r.agent_name ?? "Agent");
            const tCreatedAt = String(r.created_at ?? new Date().toISOString());
            const ackAt = r.agent_acknowledged_at ?? null;
            const resolvedTrainer = resolveTrainerForAccount(
              tAccount,
              r.assigned_trainer || r.trainer_name || r.trainer_email
            );
            const ticketIdStr = String(r.ticket_id ?? `PHC-2026-000${idx + 1}`);

            return {
              id: String(r.id ?? idx),
              ticketId: ticketIdStr,
              account: tAccount,
              agentName: tAgentName,
              agentId: String(r.agent_id ?? "—"),
              agentTenure: String(r.agent_tenure ?? "Regular"),
              triggerSource: String(r.trigger_source ?? "Error"),
              issueCategory: String(r.issue_category ?? "Process Error"),
              priorityLevel: String(r.priority_level ?? "Medium"),
              ticketStatus: tStatus,
              callReference: String(r.call_reference ?? "N/A"),
              qaNotes: String(r.qa_notes ?? ""),
              loggedByName: String(r.logged_by_name ?? operatorName),
              loggedByRole: String(r.logged_by_role ?? "QA"),
              operatorProfileId:
                r.operator_profile_id != null
                  ? Number(r.operator_profile_id)
                  : null,
              createdAt: tCreatedAt,
              occurrenceNumber: occ,
              correctiveActionFlag: String(
                r.corrective_action_flag ?? suggestProgressiveAction(occ)
              ),
              assignedTrainer: resolvedTrainer.name,
              trainerCoachingLogged:
                Boolean(r.coaching_logged_at) ||
                Boolean(r.trainer_coaching_log_id) ||
                Boolean(latestMsByTicket[ticketIdStr]),
              coachingValidatedAt:
                r.coaching_validated_at ?? r.qa_validated_at ?? null,
              coachingValidationStatus:
                r.coaching_validation_status ?? r.qa_validation_status ?? null,
              reopenedAt: r.reopened_at ?? null,
              agentAcknowledgedAt: ackAt,
              agentAcknowledgedBy: r.agent_acknowledged_by ?? null,
              agentAcknowledgmentNote: r.agent_acknowledgment_note ?? null,
              reasonCode: inferReasonCodeFromTicket({
                ticketStatus: tStatus,
                createdAt: tCreatedAt,
                agentAcknowledgedAt: ackAt,
                trainerStatusMap: nextTrainerMap,
                trainerCandidates: [
                  resolvedTrainer.name,
                  resolvedTrainer.email,
                  r.trainer_email,
                ],
              }),
            };
          });

        setTickets(mapped);
      }

      const { data: intRows } = await supabase
        .from("qa_intervention_logs")
        .select("*");
      if (Array.isArray(intRows)) {
        const filteredLogs = (intRows as InterventionLogEntry[]).filter(
          (l) =>
            Boolean(l.account) &&
            activeAccountSet.has(normalizeTeamLeaderAccountKey(l.account))
        );
        setInterventionLogs(filteredLogs);
      }

      try {
        const { data: notifRows } = await supabase
          .from("qa_notifications")
          .select("*")
          .order("created_at", { ascending: false });
        if (Array.isArray(notifRows)) {
          const mappedNotifs: UniversalActivityNotification[] = notifRows
            .filter((n) => {
              const nAcc = String(n.target_account || n.account || "").trim();
              return (
                Boolean(nAcc) &&
                activeAccountSet.has(normalizeTeamLeaderAccountKey(nAcc))
              );
            })
            .map((n, idx): UniversalActivityNotification => {
              const ev = String(n.event_type || "").toLowerCase();
              const category: UniversalActivityNotification["category"] =
                ev.includes("reopen")
                  ? "Reopen"
                  : ev.includes("coaching") || ev.includes("ack")
                    ? "Coaching Update"
                    : ev.includes("intervention")
                      ? "Intervention"
                      : "Audit Created";

              return {
                id: `db-notif-${String(n.id ?? idx)}`,
                dbId: n.id,
                ticketId: String(n.ticket_id ?? ""),
                account: String(n.account || n.target_account || activeAccount),
                actorName: String(n.actor_name || operatorName),
                actorRole: String(n.actor_role || "Account Member"),
                category,
                title: String(
                  n.title || `${String(n.ticket_id ?? "")} · Activity Update`
                ),
                detail: String(n.message || ""),
                createdAt: String(n.created_at || new Date().toISOString()),
                targetPath: String(
                  n.target_path ||
                    `/dashboard/intake?ticket=${encodeURIComponent(
                      String(n.ticket_id ?? "")
                    )}`
                ),
                source: "notification",
              };
            })
            .filter((item) => Boolean(item.ticketId));
          setAccountDbNotifications(mappedNotifs);
        }
      } catch {
        // Optional table fallback
      }

      try {
        const { data: threadRows } = await supabase
          .from("ticket_thread_entries")
          .select("*")
          .order("created_at", { ascending: true });
        if (Array.isArray(threadRows)) {
          const grouped: Record<string, TicketThreadHistoryItem[]> = {};
          for (const tr of threadRows) {
            const tid = String(tr.ticket_id ?? "");
            if (!tid) continue;
            if (!grouped[tid]) grouped[tid] = [];
            grouped[tid].push({
              id: String(tr.id ?? `${tid}-${grouped[tid].length}`),
              entryType: String(tr.entry_type ?? "Follow-Up"),
              occurrenceNumber: Number(tr.occurrence_number ?? 1),
              actorName: String(tr.actor_name ?? operatorName),
              actorRole: String(tr.actor_role ?? "QA"),
              notes: String(tr.summary ?? tr.notes ?? ""),
              createdAt: String(tr.created_at ?? new Date().toISOString()),
            });
          }
          setThreadHistoryByTicket(grouped);
        }
      } catch {
        // Optional table
      }
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : "Failed to load workspace records."
      );
    }
  }, [supabase, operatorName, activeAccount, activeAccountSet]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const handleConfirmResetRecords = async () => {
    setResetting(true);
    setFeedback(null);
    setErrorFeedback(null);

    try {
      const targetTicketIds = tickets.map((t) => t.ticketId);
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
          .from("qa_intervention_logs")
          .delete()
          .in("ticket_id", targetTicketIds);
        await supabase
          .from("qa_notifications")
          .delete()
          .in("ticket_id", targetTicketIds);
        const { error: delError } = await supabase
          .from("qa_audit_tickets")
          .delete()
          .in("ticket_id", targetTicketIds);
        if (delError) {
          throw new Error(delError.message);
        }
      }

      setConfirmReset(false);
      setSelectedSpecialist(null);
      setSelectedAgentFilter("ALL");
      setHighlightedTicketId(null);
      closeAllInlineDrawers();
      setFeedback("Test records cleared for your scoped account(s).");
      await loadData();
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : "Failed to reset test records."
      );
    } finally {
      setResetting(false);
    }
  };

  const openWorkflowForTicket = useCallback(
    (matched: QaSavedTicketRow, focusRaw: string) => {
      const focus = focusRaw.toLowerCase();
      setHighlightedTicketId(matched.ticketId);
      const rowEl = document.getElementById(`qa-row-${matched.ticketId}`);
      rowEl?.scrollIntoView({ behavior: "smooth", block: "center" });

      if (focus === "validate_coaching") {
        setInlineInterventionTicketId(null);
        setInlineReopenTicketId(null);
        setInterventionTarget(null);
        setReopenTarget(null);
        setValidateTarget(matched);
        setInlineValidateTicketId(matched.ticketId);
        setPostValidationAction(
          matched.priorityLevel === "High"
            ? "REQUIRE_INTERVENTION"
            : "CLOSE_TICKET"
        );
        setValidationComments("");
      } else if (focus === "reopen") {
        const nextOcc = Math.max(2, (matched.occurrenceNumber ?? 1) + 1);
        setInlineValidateTicketId(null);
        setInlineInterventionTicketId(null);
        setValidateTarget(null);
        setInterventionTarget(null);
        setReopenTarget(matched);
        setInlineReopenTicketId(matched.ticketId);
        setReopenNotes("");
        setReopenActionFlag(suggestProgressiveAction(nextOcc));
      } else if (focus === "intervention") {
        setInlineValidateTicketId(null);
        setInlineReopenTicketId(null);
        setValidateTarget(null);
        setReopenTarget(null);
        setInterventionTarget(matched);
        setInlineInterventionTicketId(matched.ticketId);
        setRootCause("Knowledge Gap");
        setWorkflowDecision(
          matched.priorityLevel === "Low"
            ? "4B_ENDORSE_OPERATIONS"
            : "4A_TRAINING_REQUIRED"
        );
        setInterventionNotes("");
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window === "undefined" || tickets.length === 0) return;

    const applyUrlFocus = () => {
      const params = new URLSearchParams(window.location.search);
      const targetTid = params.get("ticket");
      const focus = params.get("focus") || "";
      if (!targetTid) return;

      const matched = tickets.find(
        (t) => t.ticketId.toLowerCase() === targetTid.toLowerCase()
      );
      if (!matched) return;

      openWorkflowForTicket(matched, focus);
    };

    const timer = window.setTimeout(applyUrlFocus, 0);
    window.addEventListener("popstate", applyUrlFocus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", applyUrlFocus);
    };
  }, [tickets, openWorkflowForTicket]);

  useEffect(() => {
    const onOpenIntake = () => setIntakeModalOpen(true);
    const onOpenAgentProfiles = (event: Event) => {
      const custom = event as CustomEvent<{ agentId?: string }>;
      setSelectedAgentId(custom.detail?.agentId ?? tickets[0]?.agentId ?? null);
      setAgentProfileModalOpen(true);
    };

    window.addEventListener("pulse:open-qa-intake", onOpenIntake);
    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);

    return () => {
      window.removeEventListener("pulse:open-qa-intake", onOpenIntake);
      window.removeEventListener(
        "pulse:open-agent-profiles",
        onOpenAgentProfiles
      );
    };
  }, [tickets]);

  const accountTickets = useMemo(
    () =>
      tickets.filter((t) =>
        activeAccountSet.has(
          normalizeTeamLeaderAccountKey(t.account || activeAccount)
        )
      ),
    [tickets, activeAccountSet, activeAccount]
  );

  const universalActivities = useMemo<UniversalActivityNotification[]>(() => {
    const ticketActivities: UniversalActivityNotification[] = accountTickets.map(
      (t) => {
        const isReopen =
          t.ticketStatus === "Reopened" || t.occurrenceNumber > 1;
        const isCoachingReady =
          Boolean(t.agentAcknowledgedAt) ||
          Boolean(t.trainerCoachingLogged) ||
          Boolean(coachingLogLatestMsByTicket[t.ticketId]) ||
          t.ticketStatus.toLowerCase().includes("coaching") ||
          t.ticketStatus.toLowerCase().includes("acknowledged");

        const focusParam = isReopen
          ? "reopen"
          : isCoachingReady
            ? "validate_coaching"
            : "acknowledge";

        const category: UniversalActivityNotification["category"] = isReopen
          ? "Reopen"
          : isCoachingReady || Boolean(t.coachingValidatedAt)
            ? "Coaching Update"
            : "Audit Created";

        const stageLabel = isReopen
          ? "Reopen"
          : t.coachingValidatedAt
            ? "Coaching Validated"
            : isCoachingReady
              ? "Coaching Log Ready"
              : "Audit Created";

        return {
          id: `ticket-${t.ticketId}-${t.ticketStatus}-occ${t.occurrenceNumber}`,
          ticketId: t.ticketId,
          account: t.account,
          actorName: t.loggedByName || operatorName,
          actorRole: t.loggedByRole || "QA",
          category,
          title: `${t.ticketId} · ${t.account} (${t.agentName})`,
          detail: `${stageLabel} — ${t.issueCategory} (${t.priorityLevel}) · Status: ${t.ticketStatus} · Occurrence #${t.occurrenceNumber}`,
          createdAt: t.createdAt,
          targetPath: `/dashboard/intake?ticket=${encodeURIComponent(
            t.ticketId
          )}&focus=${focusParam}`,
          source: "ticket",
        };
      }
    );

    const accountLogs = interventionLogs.filter(
      (log) =>
        Boolean(log.account) &&
        activeAccountSet.has(normalizeTeamLeaderAccountKey(log.account))
    );

    const logActivities: UniversalActivityNotification[] = accountLogs.map(
      (log, i) => {
        const isCompletedOrValidated =
          log.entry_type === "INTERVENTION_COMPLETED" ||
          log.entry_type === "CLOSED";
        const focusParam = isCompletedOrValidated
          ? "validate_coaching"
          : "intervention";

        return {
          id: `int-log-${log.ticket_id}-${log.entry_type ?? "entry"}-${i}`,
          ticketId: log.ticket_id,
          account: log.account || activeAccount,
          actorName: log.actor_name || operatorName,
          actorRole: log.actor_role || "QA",
          category: isCompletedOrValidated
            ? "Coaching Update"
            : "Intervention",
          title: `${log.ticket_id} · ${
            isCompletedOrValidated
              ? "Coaching / Intervention Update"
              : "Training Intervention"
          }`,
          detail:
            String(log.notes ?? "") ||
            `Activity logged on ${log.ticket_id} by ${
              log.actor_name || operatorName
            }`,
          createdAt: log.created_at || new Date().toISOString(),
          targetPath: `/dashboard/intake?ticket=${encodeURIComponent(
            log.ticket_id
          )}&focus=${focusParam}`,
        };
      }
    );

    return [
      ...accountDbNotifications,
      ...logActivities,
      ...ticketActivities,
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [
    accountTickets,
    interventionLogs,
    accountDbNotifications,
    operatorName,
    coachingLogLatestMsByTicket,
    activeAccount,
    activeAccountSet,
  ]);

  const handleNotificationSelect = useCallback(
    (item: UniversalActivityNotification) => {
      setHighlightedTicketId(item.ticketId);
      setSelectedAgentFilter("ALL");
      const matched = tickets.find(
        (t) => t.ticketId.toLowerCase() === item.ticketId.toLowerCase()
      );
      const targetUrl =
        item.targetPath ||
        `/dashboard/intake?ticket=${encodeURIComponent(item.ticketId)}`;

      if (typeof window !== "undefined") {
        const parsed = new URL(targetUrl, window.location.origin);
        const focus = parsed.searchParams.get("focus") || "";

        if (matched && parsed.pathname === window.location.pathname) {
          window.history.replaceState(
            null,
            "",
            `${parsed.pathname}?${parsed.searchParams.toString()}`
          );
          openWorkflowForTicket(matched, focus);
          return;
        }
      }

      router.push(targetUrl);
    },
    [tickets, router, openWorkflowForTicket]
  );

  const visibleTickets = useMemo(() => {
    let list = accountTickets;
    if (scopeMode === "mine") {
      const lower = normalizeSpecialistName(operatorName);
      const opId = activeOperator?.id ?? null;
      list = list.filter(
        (t) =>
          (opId != null && t.operatorProfileId === opId) ||
          normalizeSpecialistName(t.loggedByName) === lower
      );
    }
    if (selectedSpecialist) {
      const specLower = normalizeSpecialistName(selectedSpecialist);
      list = list.filter(
        (t) => normalizeSpecialistName(t.loggedByName) === specLower
      );
    }
    return list;
  }, [
    accountTickets,
    scopeMode,
    operatorName,
    activeOperator?.id,
    selectedSpecialist,
  ]);

  const agentFilterOptions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; count: number }
    >();

    for (const ticket of visibleTickets) {
      const key = getAgentFilterKey(ticket);
      const name = (ticket.agentName || ticket.agentId || "Unknown Agent").trim();
      const id = (ticket.agentId || "").trim();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          label:
            id && id.toLowerCase() !== name.toLowerCase()
              ? `${name} (${id})`
              : name,
          count: 1,
        });
      } else {
        existing.count += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
  }, [visibleTickets]);

  const effectiveAgentFilter = useMemo(() => {
    if (selectedAgentFilter === "ALL") return "ALL";
    return agentFilterOptions.some((opt) => opt.key === selectedAgentFilter)
      ? selectedAgentFilter
      : "ALL";
  }, [agentFilterOptions, selectedAgentFilter]);

  const agentFilteredSavedTickets = useMemo(() => {
    if (effectiveAgentFilter === "ALL") return visibleTickets;
    return visibleTickets.filter(
      (ticket) => getAgentFilterKey(ticket) === effectiveAgentFilter
    );
  }, [visibleTickets, effectiveAgentFilter]);

  const periodFilteredSummaryTickets = useMemo(
    () =>
      visibleTickets.filter((t) =>
        isWithinCounterPeriod(t.createdAt, counterPeriod)
      ),
    [visibleTickets, counterPeriod]
  );

  const summary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;
    let reopenedTickets = 0;

    for (const t of periodFilteredSummaryTickets) {
      const s = (t.ticketStatus || "").toLowerCase();
      if (s === "closed" || s === "validated") closed += 1;
      else if (
        s.includes("progress") ||
        s.includes("acknowledged") ||
        s.includes("intervention") ||
        s.includes("coaching")
      ) {
        inProgress += 1;
      } else {
        open += 1;
      }
      if (s === "reopened" || t.occurrenceNumber > 1) reopenedTickets += 1;
    }

    const scopedTicketIds = new Set(
      periodFilteredSummaryTickets.map((t) => t.ticketId)
    );
    const scopedLogs = interventionLogs.filter(
      (l) =>
        scopedTicketIds.has(l.ticket_id) &&
        isWithinCounterPeriod(l.created_at, counterPeriod)
    );
    const coord = computeCoordinatingCounts(reopenedTickets, scopedLogs);

    return {
      totalTickets: periodFilteredSummaryTickets.length,
      open,
      inProgress,
      closed,
      reopenCount: coord.reopenCount,
      interventionCount: coord.interventionCount,
      followUpCount: coord.followUpCount,
    };
  }, [periodFilteredSummaryTickets, interventionLogs, counterPeriod]);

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
        threadHistory: threadHistoryByTicket[t.ticketId] ?? [],
      })),
    [tickets, threadHistoryByTicket]
  );

  const isRowAlreadyValidatedOrClosed = (row: QaSavedTicketRow): boolean => {
    const s = (row.ticketStatus || "").trim().toLowerCase();
    const v = (row.coachingValidationStatus || "").trim().toLowerCase();
    const isClosedOrValidatedState =
      s === "closed" ||
      s === "validated" ||
      s === "coaching validated" ||
      v.includes("validated");

    if (!isClosedOrValidatedState) {
      return false;
    }

    const validatedMs = toTimestampMs(row.coachingValidatedAt);
    if (validatedMs > 0) {
      const latestTrainerMs = Math.max(
        coachingLogLatestMsByTicket[row.ticketId] || 0,
        toTimestampMs(row.agentAcknowledgedAt),
        toTimestampMs(row.reopenedAt)
      );
      if (latestTrainerMs > validatedMs) {
        return false;
      }
    }

    return true;
  };

  const canValidateCoachingLog = (row: QaSavedTicketRow): boolean => {
    if (isRowAlreadyValidatedOrClosed(row)) {
      return false;
    }

    const s = (row.ticketStatus || "").toLowerCase();
    const validatedMs = toTimestampMs(row.coachingValidatedAt);
    const reopenedMs = toTimestampMs(row.reopenedAt);
    const cycleStartMs = Math.max(validatedMs, reopenedMs);

    if (s === "reopened" && cycleStartMs > 0) {
      const latestTrainerMs = Math.max(
        coachingLogLatestMsByTicket[row.ticketId] || 0,
        toTimestampMs(row.agentAcknowledgedAt)
      );
      return latestTrainerMs > cycleStartMs;
    }

    return (
      Boolean(row.agentAcknowledgedAt) ||
      Boolean(row.trainerCoachingLogged) ||
      Boolean(coachingLogLatestMsByTicket[row.ticketId]) ||
      s.includes("acknowledged") ||
      s.includes("coaching")
    );
  };

  const toggleInlineValidate = (row: QaSavedTicketRow) => {
    if (inlineValidateTicketId === row.ticketId) {
      setInlineValidateTicketId(null);
      setValidateTarget(null);
      return;
    }
    setInlineInterventionTicketId(null);
    setInlineReopenTicketId(null);
    setInterventionTarget(null);
    setReopenTarget(null);
    setValidateTarget(row);
    setInlineValidateTicketId(row.ticketId);
    setPostValidationAction(
      row.priorityLevel === "High" ? "REQUIRE_INTERVENTION" : "CLOSE_TICKET"
    );
    setValidationComments("");
  };

  const handleConfirmValidateCoaching = async (
    e: React.FormEvent<HTMLFormElement>,
    explicitTarget?: QaSavedTicketRow
  ) => {
    e.preventDefault();
    const activeTarget = explicitTarget ?? validateTarget;
    if (!activeTarget) return;
    setValidateSubmitting(true);

    const nowIso = new Date().toISOString();
    const trainerInfo = resolveTrainerForAccount(
      activeTarget.account,
      activeTarget.assignedTrainer
    );
    const trainerLabel = trainerInfo.name;
    const cleanedComment =
      String(validationComments ?? "").trim() ||
      `Coaching log validated by ${operatorName} following acknowledgement by ${trainerLabel}.`;

    const nextTicketStatus =
      postValidationAction === "CLOSE_TICKET"
        ? "Closed"
        : postValidationAction === "REQUIRE_INTERVENTION"
          ? "Intervention Needed"
          : "Coaching Validated";

    const actionSummaryLabel =
      postValidationAction === "CLOSE_TICKET"
        ? "Validated & Ticket Closed"
        : postValidationAction === "REQUIRE_INTERVENTION"
          ? "Validated — Follow-Up Intervention Required"
          : "Validated — Kept Open for Monitoring";

    const { error: updateErr } = await supabase
      .from("qa_audit_tickets")
      .update({
        ticket_status: nextTicketStatus,
        coaching_validated_at: nowIso,
        coaching_validated_by: operatorName,
        coaching_validation_status: actionSummaryLabel,
        coaching_validation_notes: cleanedComment,
        intervention_required: postValidationAction === "REQUIRE_INTERVENTION",
      })
      .eq("ticket_id", activeTarget.ticketId);

    if (updateErr) {
      setErrorFeedback(
        `Failed to save coaching validation: ${updateErr.message}`
      );
      setValidateSubmitting(false);
      return;
    }

    try {
      await supabase.from("ticket_thread_entries").insert({
        ticket_id: activeTarget.ticketId,
        entry_type: `Coaching Validated (${actionSummaryLabel})`,
        occurrence_number: activeTarget.occurrenceNumber,
        actor_name: operatorName,
        actor_role: operatorRole,
        summary: `${cleanedComment} [Trainer: ${trainerLabel}]`,
        created_at: nowIso,
      });
    } catch {
      // Optional table
    }

    setTickets((prev) =>
      prev.map((t) =>
        t.ticketId === activeTarget.ticketId
          ? {
              ...t,
              ticketStatus: nextTicketStatus,
              assignedTrainer: trainerLabel,
              coachingValidatedAt: nowIso,
              coachingValidationStatus: actionSummaryLabel,
              reasonCode:
                nextTicketStatus === "Closed" ||
                nextTicketStatus === "Coaching Validated"
                  ? "ACKNOWLEDGED"
                  : t.reasonCode,
            }
          : t
      )
    );

    setThreadHistoryByTicket((prev) => ({
      ...prev,
      [activeTarget.ticketId]: [
        ...(prev[activeTarget.ticketId] ?? []),
        {
          id: `validate-${Date.now()}`,
          entryType: `Coaching Validated (${actionSummaryLabel})`,
          occurrenceNumber: activeTarget.occurrenceNumber,
          actorName: operatorName,
          actorRole: operatorRole,
          notes: `${cleanedComment} — Notified ${trainerLabel}`,
          createdAt: nowIso,
        },
      ],
    }));

    const targetPath = `/dashboard/coaching?ticket=${encodeURIComponent(
      activeTarget.ticketId
    )}&focus=${
      postValidationAction === "REQUIRE_INTERVENTION"
        ? "intervention"
        : "validation_update"
    }`;

    await sendAccountNotification({
      ticket: { ...activeTarget, assignedTrainer: trainerLabel },
      eventType:
        postValidationAction === "CLOSE_TICKET"
          ? "coaching_validated_closed"
          : postValidationAction === "REQUIRE_INTERVENTION"
            ? "coaching_validated_intervention"
            : "coaching_validated",
      title: `${activeTarget.ticketId} · Coaching Log Validated (${actionSummaryLabel})`,
      detail: `${cleanedComment} (Trainer: ${trainerLabel})`,
      actionStatus: actionSummaryLabel,
      targetPath,
      targetRole: "trainer",
    });

    setFeedback(
      `Validated coaching log for ${activeTarget.ticketId} (${actionSummaryLabel}) and notified ${trainerLabel}.`
    );
    setValidateSubmitting(false);
    setValidateTarget(null);
    setInlineValidateTicketId(null);
  };

  const toggleInlineReopen = (row: QaSavedTicketRow) => {
    if (inlineReopenTicketId === row.ticketId) {
      setInlineReopenTicketId(null);
      setReopenTarget(null);
      return;
    }
    const nextOcc = Math.max(2, (row.occurrenceNumber ?? 1) + 1);
    setInlineValidateTicketId(null);
    setInlineInterventionTicketId(null);
    setValidateTarget(null);
    setInterventionTarget(null);
    setReopenTarget(row);
    setInlineReopenTicketId(row.ticketId);
    setReopenNotes("");
    setReopenActionFlag(suggestProgressiveAction(nextOcc));
  };

  const handleConfirmReopen = async (
    e: React.FormEvent<HTMLFormElement>,
    explicitTarget?: QaSavedTicketRow
  ) => {
    e.preventDefault();
    const activeTarget = explicitTarget ?? reopenTarget;
    if (!activeTarget) return;
    setReopenSubmitting(true);

    const nextOccurrence = Math.max(2, (activeTarget.occurrenceNumber ?? 1) + 1);
    const cleanedReason =
      String(reopenNotes ?? "").trim() ||
      `Follow-up audit #${nextOccurrence} for repeat ${activeTarget.issueCategory} infraction.`;
    const nowIso = new Date().toISOString();

    const { error: reopenErr } = await supabase
      .from("qa_audit_tickets")
      .update({
        ticket_status: "Reopened",
        occurrence_number: nextOccurrence,
        reopened_count: nextOccurrence - 1,
        corrective_action_flag: reopenActionFlag,
        reopen_reason: cleanedReason,
        reopened_at: nowIso,
        reopened_by: operatorName,
      })
      .eq("ticket_id", activeTarget.ticketId);

    if (reopenErr) {
      setErrorFeedback(`Failed to save reopened ticket: ${reopenErr.message}`);
      setReopenSubmitting(false);
      return;
    }

    try {
      await supabase.from("ticket_thread_entries").insert({
        ticket_id: activeTarget.ticketId,
        entry_type: `Follow-Up Audit (#${nextOccurrence})`,
        occurrence_number: nextOccurrence,
        actor_name: operatorName,
        actor_role: operatorRole,
        summary: `${cleanedReason} [Action: ${reopenActionFlag}]`,
        corrective_action_flag: reopenActionFlag,
        created_at: nowIso,
      });
    } catch {
      // Optional table
    }

    setTickets((prev) =>
      prev.map((t) =>
        t.ticketId === activeTarget.ticketId
          ? {
              ...t,
              ticketStatus: "Reopened",
              occurrenceNumber: nextOccurrence,
              correctiveActionFlag: reopenActionFlag,
              coachingValidatedAt: null,
              coachingValidationStatus: null,
              reopenedAt: nowIso,
              reasonCode: "PENDING_ACK",
            }
          : t
      )
    );

    setThreadHistoryByTicket((prev) => ({
      ...prev,
      [activeTarget.ticketId]: [
        ...(prev[activeTarget.ticketId] ?? []),
        {
          id: `reopen-${Date.now()}`,
          entryType: `Follow-Up Audit (#${nextOccurrence})`,
          occurrenceNumber: nextOccurrence,
          actorName: operatorName,
          actorRole: operatorRole,
          notes: `${cleanedReason} (${reopenActionFlag})`,
          createdAt: nowIso,
        },
      ],
    }));

    await sendAccountNotification({
      ticket: {
        ...activeTarget,
        ticketStatus: "Reopened",
        occurrenceNumber: nextOccurrence,
        correctiveActionFlag: reopenActionFlag,
      },
      eventType: "ticket_reopened",
      title: `${activeTarget.ticketId} · Reopened (Occurrence #${nextOccurrence})`,
      detail: `${cleanedReason} · Action: ${reopenActionFlag}`,
      actionStatus: reopenActionFlag,
      targetPath: `/dashboard/coaching?ticket=${encodeURIComponent(
        activeTarget.ticketId
      )}&focus=acknowledge`,
      targetRole: "trainer",
    });

    setFeedback(
      `Reopened ${activeTarget.ticketId} as Occurrence #${nextOccurrence} (${reopenActionFlag}) and notified the assigned trainer.`
    );
    setReopenSubmitting(false);
    setReopenTarget(null);
    setInlineReopenTicketId(null);
  };

  const toggleInlineIntervention = (row: QaSavedTicketRow) => {
    if (inlineInterventionTicketId === row.ticketId) {
      setInlineInterventionTicketId(null);
      setInterventionTarget(null);
      return;
    }
    setInlineValidateTicketId(null);
    setInlineReopenTicketId(null);
    setValidateTarget(null);
    setReopenTarget(null);
    setInterventionTarget(row);
    setInlineInterventionTicketId(row.ticketId);
    setRootCause("Knowledge Gap");
    setWorkflowDecision(
      row.priorityLevel === "Low"
        ? "4B_ENDORSE_OPERATIONS"
        : "4A_TRAINING_REQUIRED"
    );
    setInterventionNotes("");
  };

  const handleConfirmIntervention = async (
    e: React.FormEvent<HTMLFormElement>,
    explicitTarget?: QaSavedTicketRow
  ) => {
    e.preventDefault();
    const activeTarget = explicitTarget ?? interventionTarget;
    if (!activeTarget) return;
    setInterventionSubmitting(true);

    const isTrainingRequired = workflowDecision === "4A_TRAINING_REQUIRED";
    const guide =
      PRIORITY_GUIDE[activeTarget.priorityLevel] ?? PRIORITY_GUIDE.Medium;
    const summaryText =
      String(interventionNotes ?? "").trim() ||
      (isTrainingRequired
        ? `Step 4A (Training Required): ${rootCause} on ${activeTarget.issueCategory} (${activeTarget.priorityLevel} Priority — Ack TAT: ${guide.ackTat}, Intervention TAT: ${guide.interventionTat}).`
        : `Step 4B (Endorse to Operations): ${rootCause} on ${activeTarget.issueCategory} — routed for coaching & operational monitoring.`);
    const nowIso = new Date().toISOString();
    const entryType = isTrainingRequired
      ? "INTERVENTION_ASSIGNED"
      : "FOLLOW_UP";

    const newLog = {
      id: Date.now(),
      ticket_id: activeTarget.ticketId,
      account: activeTarget.account,
      reopen_occurrence: activeTarget.occurrenceNumber,
      entry_type: entryType,
      sequence_number: interventionLogs.length + 1,
      assigned_role: isTrainingRequired ? "trainer" : undefined,
      actor_name: operatorName,
      actor_role: operatorRole,
      notes: summaryText,
      created_at: nowIso,
    } as InterventionLogEntry;

    const { error: intErr } = await supabase
      .from("qa_intervention_logs")
      .insert({
        ticket_id: activeTarget.ticketId,
        account: activeTarget.account,
        entry_type: entryType,
        actor_name: operatorName,
        actor_role: operatorRole,
        notes: summaryText,
        created_at: nowIso,
      });

    if (intErr) {
      setErrorFeedback(`Failed to save intervention log: ${intErr.message}`);
      setInterventionSubmitting(false);
      return;
    }

    if (isTrainingRequired) {
      await supabase
        .from("qa_audit_tickets")
        .update({
          ticket_status: "Intervention Needed",
          intervention_required: true,
        })
        .eq("ticket_id", activeTarget.ticketId);
    }

    setInterventionLogs((prev) => [newLog, ...prev]);
    if (isTrainingRequired) {
      setTickets((prev) =>
        prev.map((t) =>
          t.ticketId === activeTarget.ticketId
            ? { ...t, ticketStatus: "Intervention Needed" }
            : t
        )
      );
    }

    await sendAccountNotification({
      ticket: activeTarget,
      eventType: isTrainingRequired
        ? "intervention_assigned"
        : "endorsed_operations",
      title: `${activeTarget.ticketId} · ${
        isTrainingRequired
          ? "Training Intervention Required (Step 4A)"
          : "Endorsed to Operations (Step 4B)"
      }`,
      detail: summaryText,
      actionStatus: isTrainingRequired
        ? "Intervention Needed"
        : "Endorsed to Operations",
      targetPath: `/dashboard/intake?ticket=${encodeURIComponent(
        activeTarget.ticketId
      )}&focus=intervention`,
      targetRole: isTrainingRequired ? "trainer" : "account_team",
    });

    setFeedback(
      isTrainingRequired
        ? `Logged Training Intervention (Step 4A) for ${activeTarget.ticketId} (${activeTarget.priorityLevel} Priority · TAT: ${guide.interventionTat}).`
        : `Logged Step 4B endorsement to Operations for ${activeTarget.ticketId}.`
    );
    setInterventionSubmitting(false);
    setInterventionTarget(null);
    setInlineInterventionTicketId(null);
  };

  const handleCreateTicket = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!agentName.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    setErrorFeedback(null);

    try {
      const year = new Date().getFullYear();
      const accountKey =
        (account as AccountName) in ACCOUNT_CODE
          ? (account as AccountName)
          : "Philcare";
      const prefix = ACCOUNT_CODE[accountKey] || "PHC";
      const pattern = `${prefix}-${year}-%`;
      const normalizedCategory =
        normalizeTeamLeaderIssueCategory(issueCategory);

      const { data: existingRows, error: seqErr } = await supabase
        .from("qa_audit_tickets")
        .select("ticket_id")
        .like("ticket_id", pattern);

      if (seqErr) {
        throw new Error(seqErr.message);
      }

      let maxSeq = 0;
      for (const item of existingRows ?? []) {
        const parts = String(item.ticket_id ?? "").split("-");
        const num = parseInt(parts[2] || "0", 10);
        if (!Number.isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }

      const newId = formatOptionBTicketId(accountKey, maxSeq + 1, year);
      const nowIso = new Date().toISOString();
      const resolvedTrainer = resolveTrainerForAccount(account);
      const initialStatus = "Open";

      const { data: insertedRow, error: insertError } = await supabase
        .from("qa_audit_tickets")
        .insert({
          ticket_id: newId,
          account_code: prefix,
          agent_name: agentName.trim(),
          agent_id: agentId.trim() || `${prefix}-AGENT`,
          agent_tenure: agentTenure,
          trigger_source: triggerSource,
          issue_category: normalizedCategory,
          priority_level: priorityLevel,
          ticket_status: initialStatus,
          call_reference: callReference.trim() || "N/A",
          qa_notes: qaNotes.trim(),
          logged_by_name: operatorName,
          logged_by_role: operatorRole,
          operator_profile_id: activeOperator?.id ?? null,
          created_at: nowIso,
        })
        .select("*")
        .maybeSingle();

      if (insertError) {
        throw new Error(insertError.message);
      }

      const row: QaSavedTicketRow = {
        id: String(insertedRow?.id ?? `${Date.now()}`),
        ticketId: newId,
        account,
        agentName: agentName.trim(),
        agentId: agentId.trim() || `${prefix}-AGENT`,
        agentTenure,
        triggerSource,
        issueCategory: normalizedCategory,
        priorityLevel,
        ticketStatus: initialStatus,
        callReference: callReference.trim() || "N/A",
        qaNotes: qaNotes.trim(),
        loggedByName: operatorName,
        loggedByRole: operatorRole,
        operatorProfileId: activeOperator?.id ?? null,
        createdAt: String(insertedRow?.created_at ?? nowIso),
        occurrenceNumber: 1,
        correctiveActionFlag: "Coaching",
        assignedTrainer: resolvedTrainer.name,
        reasonCode: inferReasonCodeFromTicket({
          ticketStatus: initialStatus,
          createdAt: nowIso,
          agentAcknowledgedAt: null,
          trainerStatusMap,
          trainerCandidates: [resolvedTrainer.name, resolvedTrainer.email],
        }),
      };

      await sendAccountNotification({
        ticket: row,
        eventType: "ticket_created",
        title: `New QA Ticket Created (${row.ticketId}) — ${row.account}`,
        detail: `${row.issueCategory} (${row.priorityLevel}) · Status: ${row.ticketStatus}`,
        actionStatus: row.ticketStatus,
        targetPath: `/dashboard/coaching?ticket=${encodeURIComponent(
          row.ticketId
        )}&focus=acknowledge`,
        targetRole: "account_team",
      });

      setTickets((prev) => [row, ...prev]);
      setAgentName("");
      setAgentId("");
      setCallReference("");
      setQaNotes("");
      setIntakeModalOpen(false);
      setFeedback(`Created & saved ${row.ticketId} for ${row.agentName}.`);
    } catch (err) {
      setErrorFeedback(
        err instanceof Error
          ? `Could not save ticket to Supabase: ${err.message}`
          : "Could not save ticket to Supabase."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const intakeGuide = PRIORITY_GUIDE[priorityLevel] ?? PRIORITY_GUIDE.Medium;

  return (
    <div className="space-y-6">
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
              {activeAccount} QA audit intake and specialist oversight (
              {operatorEmail})
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 self-start">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Reset Test Records
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleConfirmResetRecords()}
                  className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {resetting ? "Clearing..." : "Confirm Clear"}
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            )}

            <UniversalNotificationBell
              activities={universalActivities}
              defaultPath="/dashboard/intake"
              onSelectActivity={handleNotificationSelect}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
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

            {assignedAccounts.length > 1 && (
              <div className="inline-flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAccountFilter("ALL");
                    setAccountOverride(assignedAccounts[0] || "Philcare");
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    selectedAccountFilter === "ALL"
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  All Assigned
                </button>
                {assignedAccounts.map((assignedAccount) => (
                  <button
                    key={assignedAccount}
                    type="button"
                    onClick={() => {
                      setSelectedAccountFilter(assignedAccount);
                      setAccountOverride(assignedAccount);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      selectedAccountFilter === assignedAccount
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {assignedAccount}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="text-xs text-slate-500">
            Viewing as <strong>{operatorName}</strong>
            {selectedSpecialist ? ` · ${selectedSpecialist}` : ""}
          </div>
        </div>
      </section>

      <section aria-label="Account Ticket Summary" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Summary Period
          </span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            {COUNTER_PERIOD_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setCounterPeriod(option.value)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  counterPeriod === option.value
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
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
        </div>
      </section>

      <QaRosterDrillDown
        viewerRole="qa_team_leader"
        viewerEmail={operatorEmail}
        allowedAccounts={
          selectedAccountFilter === "ALL"
            ? assignedAccounts
            : [selectedAccountFilter]
        }
        tickets={accountTickets}
        selectedSpecialistName={selectedSpecialist}
        onSelectSpecialist={(specName) => setSelectedSpecialist(specName)}
      />

      {errorFeedback && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {errorFeedback}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Saved Tickets ({agentFilteredSavedTickets.length}
              {effectiveAgentFilter !== "ALL"
                ? ` of ${visibleTickets.length}`
                : ""}
              )
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Most recent QA audit submissions for {activeAccount}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="tl-saved-tickets-agent-filter"
                className="text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                Filter Agent:
              </label>
              <select
                id="tl-saved-tickets-agent-filter"
                value={effectiveAgentFilter}
                onChange={(e) => {
                  setSelectedAgentFilter(e.target.value);
                  closeAllInlineDrawers();
                }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="ALL">
                  All Agents ({visibleTickets.length})
                </option>
                {agentFilterOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportQaTicketsToExcel(
                    agentFilteredSavedTickets.map((t) => ({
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
                disabled={agentFilteredSavedTickets.length === 0}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Export .xlsx
              </button>
              <button
                type="button"
                onClick={() =>
                  exportQaTicketsToPdf(
                    agentFilteredSavedTickets.map((t) => ({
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
                disabled={agentFilteredSavedTickets.length === 0}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Export PDF
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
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
              {agentFilteredSavedTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    {effectiveAgentFilter !== "ALL"
                      ? "No saved tickets for the selected agent."
                      : `No ${activeAccount} tickets found. Open QA Audit Intake from the side panel to create one.`}
                  </td>
                </tr>
              ) : (
                agentFilteredSavedTickets.map((t) => {
                  const tat = getTatSummary(t.priorityLevel);
                  const reasonMeta = REASON_ICON_META[t.reasonCode];
                  const alreadyValidatedOrClosed =
                    isRowAlreadyValidatedOrClosed(t);
                  const isReadyToValidate = canValidateCoachingLog(t);
                  const isHighlighted = highlightedTicketId === t.ticketId;

                  const isValidateDrawerOpen =
                    inlineValidateTicketId === t.ticketId;
                  const isInterventionDrawerOpen =
                    inlineInterventionTicketId === t.ticketId;
                  const isReopenDrawerOpen = inlineReopenTicketId === t.ticketId;
                  const rowInterventionGuide =
                    PRIORITY_GUIDE[t.priorityLevel] ?? PRIORITY_GUIDE.Medium;

                  return (
                    <React.Fragment key={t.id || t.ticketId}>
                      <tr
                        id={`qa-row-${t.ticketId}`}
                        className={`align-top transition ${
                          isHighlighted ? "bg-indigo-50/70" : ""
                        }`}
                      >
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
                            {t.occurrenceNumber > 1
                              ? `Occ #${t.occurrenceNumber} · ${t.correctiveActionFlag}`
                              : t.correctiveActionFlag || "Coaching"}
                          </div>
                          {t.coachingValidationStatus && (
                            <div className="mt-0.5 text-[10px] font-medium text-emerald-700">
                              {t.coachingValidationStatus}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          {t.account}
                        </td>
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
                            <span
                              title={`${reasonMeta.label} — ${reasonMeta.description}`}
                              aria-label={`${reasonMeta.label} — ${reasonMeta.description}`}
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${reasonMeta.badgeClass}`}
                            >
                              <StatusReasonIcon code={t.reasonCode} />
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pl-3 whitespace-nowrap text-xs">
                          <div className="flex flex-col items-start gap-1.5">
                            <span className="text-[11px] font-medium text-slate-500">
                              {alreadyValidatedOrClosed
                                ? "Validated & Closed"
                                : isReadyToValidate
                                  ? "Trainer Responded"
                                  : "Awaiting Trainer"}
                            </span>

                            <button
                              type="button"
                              onClick={() => toggleInlineValidate(t)}
                              disabled={!isReadyToValidate}
                              title={
                                alreadyValidatedOrClosed
                                  ? "Already validated & closed — click Reopen if a new coaching cycle is needed"
                                  : isReadyToValidate
                                    ? "Validate coaching log based on assigned trainer acknowledgement"
                                    : "Available once assigned trainer acknowledges / logs coaching"
                              }
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 ${
                                isValidateDrawerOpen
                                  ? "border-emerald-700 bg-emerald-600 text-white"
                                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                              }`}
                            >
                              Validate Coaching Log
                            </button>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleInlineIntervention(t)}
                                className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                  isInterventionDrawerOpen
                                    ? "border-rose-700 bg-rose-600 text-white"
                                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                }`}
                              >
                                Intervention
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleInlineReopen(t)}
                                className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                  isReopenDrawerOpen
                                    ? "border-amber-700 bg-amber-600 text-white"
                                    : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                }`}
                              >
                                Reopen
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Inline Slide-Down Drawer: Validate Coaching Log */}
                      {isValidateDrawerOpen && (
                        <tr className="bg-emerald-50/40">
                          <td colSpan={7} className="px-3 py-3">
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 shadow-xs">
                              <div className="flex items-start justify-between gap-3 border-b border-emerald-200/70 pb-2.5">
                                <div>
                                  <h3 className="text-sm font-bold text-slate-900">
                                    Validate Coaching Log — {t.ticketId}
                                  </h3>
                                  <p className="mt-0.5 text-xs text-slate-600">
                                    Agent: <strong>{t.agentName}</strong> ·
                                    Assigned Trainer:{" "}
                                    <strong>
                                      {
                                        resolveTrainerForAccount(
                                          t.account,
                                          t.assignedTrainer
                                        ).name
                                      }
                                    </strong>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineValidateTicketId(null);
                                    setValidateTarget(null);
                                  }}
                                  className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                >
                                  Cancel
                                </button>
                              </div>

                              <form
                                onSubmit={(e) =>
                                  void handleConfirmValidateCoaching(e, t)
                                }
                                className="mt-3 space-y-3 text-xs"
                              >
                                <div>
                                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                                    Action After Coaching Validation
                                  </label>
                                  <select
                                    value={postValidationAction}
                                    onChange={(e) =>
                                      setPostValidationAction(
                                        e.target.value as
                                          | "CLOSE_TICKET"
                                          | "MARK_VALIDATED_KEEP_OPEN"
                                          | "REQUIRE_INTERVENTION"
                                      )
                                    }
                                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  >
                                    <option value="CLOSE_TICKET">
                                      Close Ticket (Validated &amp; Closed)
                                    </option>
                                    <option value="MARK_VALIDATED_KEEP_OPEN">
                                      Mark Coaching Validated (Keep Open for
                                      Monitoring)
                                    </option>
                                    <option value="REQUIRE_INTERVENTION">
                                      Require Follow-Up Intervention
                                    </option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                                    Validation Comments for Assigned Trainer
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={validationComments}
                                    onChange={(e) =>
                                      setValidationComments(e.target.value)
                                    }
                                    placeholder="Add validation remarks, closure confirmation, or follow-up instructions..."
                                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  />
                                </div>

                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineValidateTicketId(null);
                                      setValidateTarget(null);
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={validateSubmitting}
                                    className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    {validateSubmitting
                                      ? "Validating..."
                                      : "Confirm & Notify Trainer"}
                                  </button>
                                </div>
                              </form>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Inline Slide-Down Drawer: Intervention */}
                      {isInterventionDrawerOpen && (
                        <tr className="bg-rose-50/40">
                          <td colSpan={7} className="px-3 py-3">
                            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 shadow-xs">
                              <div className="flex items-start justify-between gap-3 border-b border-rose-200/70 pb-2.5">
                                <div>
                                  <h3 className="text-sm font-bold text-slate-900">
                                    Training Intervention — {t.ticketId}
                                  </h3>
                                  <p className="mt-0.5 text-xs text-slate-600">
                                    {t.account} · {t.agentName} ·{" "}
                                    {t.issueCategory} ({t.priorityLevel}{" "}
                                    Priority)
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineInterventionTicketId(null);
                                    setInterventionTarget(null);
                                  }}
                                  className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                >
                                  Cancel
                                </button>
                              </div>

                              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-slate-800">
                                <div className="font-bold uppercase text-slate-900">
                                  When to Require Training Intervention (
                                  {t.priorityLevel.toUpperCase()})
                                </div>
                                <p className="mt-1">
                                  <strong>Requirement:</strong>{" "}
                                  {rowInterventionGuide.requirement}
                                </p>
                                <p className="mt-1">
                                  <strong>Recommended Action:</strong>{" "}
                                  {rowInterventionGuide.action}
                                </p>
                                <p className="mt-1 text-[11px] font-semibold text-slate-700">
                                  Ack TAT: {rowInterventionGuide.ackTat} ·
                                  Intervention TAT:{" "}
                                  {rowInterventionGuide.interventionTat}
                                </p>
                              </div>

                              <form
                                onSubmit={(e) =>
                                  void handleConfirmIntervention(e, t)
                                }
                                className="mt-3 space-y-3 text-xs"
                              >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="block text-[11px] font-bold uppercase text-slate-600">
                                      Step 3 — Root Cause
                                    </label>
                                    <select
                                      value={rootCause}
                                      onChange={(e) =>
                                        setRootCause(e.target.value)
                                      }
                                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                    >
                                      <option value="Knowledge Gap">
                                        Knowledge Gap
                                      </option>
                                      <option value="Skill Gap">
                                        Skill Gap
                                      </option>
                                      <option value="Process Gap">
                                        Process Gap
                                      </option>
                                      <option value="Behavioral Concern">
                                        Behavioral Concern
                                      </option>
                                      <option value="Non-Adherence">
                                        Non-Adherence
                                      </option>
                                    </select>
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold uppercase text-slate-600">
                                      Step 4 — Workflow Decision
                                    </label>
                                    <select
                                      value={workflowDecision}
                                      onChange={(e) =>
                                        setWorkflowDecision(
                                          e.target.value as
                                            | "4A_TRAINING_REQUIRED"
                                            | "4B_ENDORSE_OPERATIONS"
                                        )
                                      }
                                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                    >
                                      <option value="4A_TRAINING_REQUIRED">
                                        4A: Training Required — Refer to
                                        Training &amp; Validation
                                      </option>
                                      <option value="4B_ENDORSE_OPERATIONS">
                                        4B: Training Not Required — Endorse to
                                        Operations for Coaching
                                      </option>
                                    </select>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                                    Intervention / Follow-Up Notes
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={interventionNotes}
                                    onChange={(e) =>
                                      setInterventionNotes(e.target.value)
                                    }
                                    placeholder="Add specific findings, training focus, or endorsement notes..."
                                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  />
                                </div>

                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineInterventionTicketId(null);
                                      setInterventionTarget(null);
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={interventionSubmitting}
                                    className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    {interventionSubmitting
                                      ? "Saving..."
                                      : "Submit Intervention Decision"}
                                  </button>
                                </div>
                              </form>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Inline Slide-Down Drawer: Reopen */}
                      {isReopenDrawerOpen && (
                        <tr className="bg-amber-50/40">
                          <td colSpan={7} className="px-3 py-3">
                            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 shadow-xs">
                              <div className="flex items-start justify-between gap-3 border-b border-amber-200/70 pb-2.5">
                                <div>
                                  <h3 className="text-sm font-bold text-slate-900">
                                    Reopen Thread — {t.ticketId}
                                  </h3>
                                  <p className="mt-0.5 text-xs text-slate-600">
                                    Repeat infraction follow-up for{" "}
                                    <strong>{t.agentName}</strong> · Current
                                    Occurrence #{t.occurrenceNumber} → Next
                                    Occurrence #
                                    {Math.max(2, (t.occurrenceNumber ?? 1) + 1)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineReopenTicketId(null);
                                    setReopenTarget(null);
                                  }}
                                  className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                >
                                  Cancel
                                </button>
                              </div>

                              <form
                                onSubmit={(e) =>
                                  void handleConfirmReopen(e, t)
                                }
                                className="mt-3 space-y-3 text-xs"
                              >
                                <div>
                                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                                    Progressive Action Flag
                                  </label>
                                  <select
                                    value={reopenActionFlag}
                                    onChange={(e) =>
                                      setReopenActionFlag(e.target.value)
                                    }
                                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  >
                                    <option value="Coaching">Coaching</option>
                                    <option value="Warning Recommended">
                                      Warning Recommended
                                    </option>
                                    <option value="NTE Recommended">
                                      NTE Recommended
                                    </option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                                    Repeat Infraction / Follow-Up Audit Notes *
                                  </label>
                                  <textarea
                                    rows={3}
                                    required
                                    value={reopenNotes}
                                    onChange={(e) =>
                                      setReopenNotes(e.target.value)
                                    }
                                    placeholder="Describe the same infraction observed in follow-up audit..."
                                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                                  />
                                </div>

                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineReopenTicketId(null);
                                      setReopenTarget(null);
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={reopenSubmitting}
                                    className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    {reopenSubmitting
                                      ? "Reopening..."
                                      : "Confirm Reopen Thread"}
                                  </button>
                                </div>
                              </form>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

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
                  Log a {activeAccount} QA audit ticket (&lt;ACCT&gt;-YYYY-NNNN).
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
                    onChange={(e) => setAccountOverride(e.target.value)}
                    disabled={assignedAccounts.length <= 1}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    {assignedAccounts.map((assignedAccount) => (
                      <option key={assignedAccount} value={assignedAccount}>
                        {assignedAccount}
                      </option>
                    ))}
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
                    <option value="Trainee">Trainee</option>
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
                    required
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
                    <option value="Call Out">Call Out</option>
                    <option value="Error">Error</option>
                    <option value="Complaint">Complaint</option>
                    <option value="CSAT/DSAT">CSAT/DSAT</option>
                    <option value="Calibration">Calibration</option>
                    <option value="Cascades">Cascades</option>
                    <option value="Floor Walks - Nesting">
                      Floor Walks - Nesting
                    </option>
                    <option value="Floor Walks - PTI">Floor Walks - PTI</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600">
                    Issue Category *
                  </label>
                  <select
                    value={issueCategory}
                    onChange={(e) =>
                      setIssueCategory(
                        normalizeTeamLeaderIssueCategory(e.target.value)
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Process Error">Process Error</option>
                    <option value="Behavioral">Behavioral</option>
                    <option value="Soft Skills">Soft Skills</option>
                    <option value="Product Knowledge">Product Knowledge</option>
                    <option value="Compliance">Compliance</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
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
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-slate-800">
                <div className="font-bold uppercase text-slate-900">
                  {priorityLevel.toUpperCase()} PRIORITY — TRAINING INTERVENTION
                  GUIDE ({intakeGuide.ackTat} · {intakeGuide.interventionTat})
                </div>
                <p className="mt-1">
                  <strong>Requirement:</strong> {intakeGuide.requirement}
                </p>
                <p className="mt-1">
                  <strong>Recommended Action:</strong> {intakeGuide.action}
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
                  required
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