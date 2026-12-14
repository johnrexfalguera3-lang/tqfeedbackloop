"use client";

import {
  exportQaTicketsToExcel,
  exportQaTicketsToPdf,
} from "@/lib/exportLogs";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  NewQaAuditTicketInput,
  QaAuditIntakeForm,
} from "@/components/QaAuditIntakeForm";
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
  canonicalizeAccountName,
  resolveAllowedAccounts,
} from "@/lib/accountScope";
import {
  ACCOUNT_CODE,
  AccountName,
  IssueCategory,
  PRIORITY_MATRIX,
  PriorityLevel,
  QaAuditTicket,
  TicketStatus,
  TriggerSource,
  computePriorityDeadlines,
  formatOptionBTicketId,
} from "@/types/qaTicket";
import { QaRosterDrillDown } from "@/components/QaRosterDrillDown";
import {
  InterventionLogEntry,
  QaSpecialistRosterItem,
  computeCoordinatingCounts,
  matchesQaSpecialist,
} from "@/lib/philcareWorkflow";
import {
  NelsonQaTeamLeaderWorkspace,
  REASON_ICON_META,
  StatusReasonIcon,
  inferReasonCodeFromTicket,
  type ReasonIconCode,
} from "@/components/NelsonQaTeamLeaderWorkspace";
import {
  evaluateOpenInPulseAccess,
  canQaSpecialistMutateTicket,
} from "@/lib/openInPulseAccess";
import {
  UniversalNotificationBell,
  type UniversalActivityNotification,
} from "@/components/UniversalNotificationBell";

class IntakeFormBoundary extends React.Component<
  { children: React.ReactNode; onClose: () => void },
  { hasError: boolean; errorText: string }
> {
  constructor(props: { children: React.ReactNode; onClose: () => void }) {
    super(props);
    this.state = { hasError: false, errorText: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorText: error?.message || "Unable to render intake form.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-2">
          <p className="font-semibold">
            QA Audit Intake Form encountered an error: {this.state.errorText}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorText: "" });
              this.props.onClose();
            }}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700"
          >
            Close
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const CODE_TO_ACCOUNT: Record<string, AccountName> = {
  SPAVI: "SPAVI",
  LAZ: "Lazada",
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

function normalizeIssueCategoryValue(raw?: string | null): IssueCategory {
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

interface DbTicketRow {
  ticket_id: string;
  account_code: string;
  agent_name: string;
  agent_id: string;
  agent_tenure: string;
  trigger_source: string;
  issue_category: string;
  priority_level: string;
  call_reference: string | null;
  qa_notes: string;
  ticket_status: string;
  unclosed_reason: string | null;
  created_at: string;
  ack_due_at?: string | null;
  intervention_due_at?: string | null;
  occurrence_number?: number | null;
  corrective_action_flag?: string | null;
  agent_acknowledged_at?: string | null;
  agent_acknowledged_by?: string | null;
  agent_acknowledgment_note?: string | null;
  qa_validated_at?: string | null;
  coaching_validated_at?: string | null;
  qa_validation_status?: string | null;
  reopened_at?: string | null;
  intervention_required?: boolean;
  intervention_notes?: string | null;
  operator_profile_id?: number | null;
  logged_by_name?: string | null;
}

interface ForwardedCoachingLog {
  id: number;
  ticket_id: string;
  created_at?: string | null;
  updated_at?: string | null;
  review_status?: string | null;
  forwarded_to_qa?: boolean;
  forwarded_at?: string | null;
  qa_validation_status?: string | null;
  intervention_required?: boolean;
  intervention_notes?: string | null;
}

function toTimestampMs(value?: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function hasTrainerResponseForTicket(
  ticket: QaAuditTicket & {
    qaValidatedAt?: string | null;
    reopenedAt?: string | null;
  },
  ticketLog?: ForwardedCoachingLog
): boolean {
  const statusLower = (ticket.ticketStatus || "").toLowerCase();
  const lastValidatedMs = toTimestampMs(ticket.qaValidatedAt);
  const reopenedMs = toTimestampMs(ticket.reopenedAt);
  const cycleStartMs = Math.max(lastValidatedMs, reopenedMs);

  if (cycleStartMs > 0 && statusLower === "reopened") {
    const latestLogMs = Math.max(
      toTimestampMs(ticketLog?.updated_at),
      toTimestampMs(ticketLog?.created_at),
      toTimestampMs(ticketLog?.forwarded_at)
    );
    const ackMs = toTimestampMs(ticket.agentAcknowledgedAt);
    return latestLogMs > cycleStartMs || ackMs > cycleStartMs;
  }

  return Boolean(
    ticket.agentAcknowledgedAt ||
      ticketLog ||
      statusLower.includes("acknowledged") ||
      statusLower.includes("progress") ||
      statusLower.includes("coaching") ||
      statusLower === "closed" ||
      statusLower === "validated"
  );
}

function isTicketAlreadyValidatedOrClosed(
  ticket: QaAuditTicket & {
    qaValidatedAt?: string | null;
    reopenedAt?: string | null;
  },
  ticketLog?: ForwardedCoachingLog
): boolean {
  const statusLower = (ticket.ticketStatus || "").trim().toLowerCase();
  const validationLower = (ticket.qaValidationStatus || "")
    .trim()
    .toLowerCase();

  const isClosedOrValidatedState =
    statusLower === "closed" ||
    statusLower === "validated" ||
    statusLower === "validated & closed" ||
    validationLower === "validated & closed" ||
    validationLower === "validated";

  if (!isClosedOrValidatedState) {
    return false;
  }

  const lastValidatedMs = toTimestampMs(ticket.qaValidatedAt);
  if (lastValidatedMs > 0) {
    const latestTrainerMs = Math.max(
      toTimestampMs(ticketLog?.updated_at),
      toTimestampMs(ticketLog?.created_at),
      toTimestampMs(ticketLog?.forwarded_at),
      toTimestampMs(ticket.agentAcknowledgedAt),
      toTimestampMs(ticket.reopenedAt)
    );
    if (latestTrainerMs > lastValidatedMs) {
      return false;
    }
  }

  return true;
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

type ExtendedQaAuditTicket = QaAuditTicket & {
  qaValidatedAt?: string | null;
  reopenedAt?: string | null;
};

function mapRowToTicket(row: DbTicketRow): ExtendedQaAuditTicket {
  const priority = (row.priority_level as PriorityLevel) || "Medium";
  const fallbackDeadlines = computePriorityDeadlines(priority, row.created_at);

  return {
    ticketId: row.ticket_id,
    account: CODE_TO_ACCOUNT[row.account_code] ?? "SPAVI",
    agentName: row.agent_name,
    agentId: row.agent_id,
    agentTenure: row.agent_tenure === "Trainee" ? "Trainee" : "Regular",
    triggerSource: row.trigger_source as TriggerSource,
    issueCategory: row.issue_category as IssueCategory,
    priorityLevel: priority,
    callReference: row.call_reference || "N/A",
    qaNotes: row.qa_notes,
    ticketStatus: (row.ticket_status as TicketStatus) || "Open",
    unclosedReason: row.unclosed_reason || "",
    createdAt: row.created_at,
    ackDueAt: row.ack_due_at || fallbackDeadlines.ackDueAt,
    interventionDueAt:
      row.intervention_due_at || fallbackDeadlines.interventionDueAt,
    occurrenceNumber: row.occurrence_number ?? undefined,
    correctiveActionFlag: row.corrective_action_flag ?? undefined,
    agentAcknowledgedAt: row.agent_acknowledged_at ?? null,
    agentAcknowledgedBy: row.agent_acknowledged_by ?? null,
    agentAcknowledgmentNote: row.agent_acknowledgment_note ?? null,
    qaValidatedAt: row.qa_validated_at ?? row.coaching_validated_at ?? null,
    qaValidationStatus: row.qa_validation_status ?? null,
    reopenedAt: row.reopened_at ?? null,
    interventionRequired: Boolean(row.intervention_required),
    interventionNotes: row.intervention_notes ?? null,
    operatorProfileId: row.operator_profile_id ?? null,
    loggedByName: row.logged_by_name ?? null,
  };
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

function priorityBadgeClass(priority: PriorityLevel) {
  if (priority === "High") return "bg-rose-50 text-rose-700 border-rose-200";
  if (priority === "Medium")
    return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

function statusBadgeClass(status: TicketStatus) {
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

function DashboardIntakePageContent() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();
  const [rawUserRole, setRawUserRole] = useState<string>("qa");

  const rawAllowedAccounts = useMemo(
    () =>
      resolveAllowedAccounts({
        role: rawUserRole,
        operatorAccounts: activeOperator?.accounts,
        email: authEmail,
      }),
    [rawUserRole, activeOperator?.accounts, authEmail]
  );

  const allowedAccountsKey = rawAllowedAccounts?.join("|") ?? "";
  const allowedAccounts = useMemo(
    () => rawAllowedAccounts,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allowedAccountsKey]
  );

  const [scopeMode, setScopeMode] = useState<"mine" | "all">("mine");
  const [counterPeriod, setCounterPeriod] =
    useState<CounterPeriodFilter>("all");
  const [selectedAgentFilter, setSelectedAgentFilter] = useState<string>("ALL");
  const searchParams = useSearchParams();
  const ticketParam = searchParams.get("ticket");
  const focusParam = searchParams.get("focus");
  const openIntakeParam = searchParams.get("openIntake");
  const [tickets, setTickets] = useState<ExtendedQaAuditTicket[]>([]);
  const [coachingLogs, setCoachingLogs] = useState<ForwardedCoachingLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string>("qatestuser");
  const operatorName = activeOperator?.full_name || displayName;
  const [agentProfileOpen, setAgentProfileOpen] = useState(false);
  const [selectedProfileAgentId, setSelectedProfileAgentId] =
    useState<string | null>(null);
  const [reopenTarget, setReopenTarget] =
    useState<ReopenableTicket | null>(null);
  const [inlineReopenTicketId, setInlineReopenTicketId] = useState<
    string | null
  >(null);
  const [inlineReopenFlag, setInlineReopenFlag] =
    useState<CorrectiveActionFlag>("Coaching");
  const [inlineReopenNotes, setInlineReopenNotes] = useState("");
  const [inlineReopenSubmitting, setInlineReopenSubmitting] = useState(false);
  const [validationTargetTicket, setValidationTargetTicket] =
    useState<ExtendedQaAuditTicket | null>(null);
  const [validationClosureMode, setValidationClosureMode] = useState<
    "close_ticket" | "keep_open" | "require_intervention"
  >("close_ticket");
  const [validationComments, setValidationComments] = useState("");
  const [interventionTargetId, setInterventionTargetId] =
    useState<string | null>(null);
  const [interventionNotes, setInterventionNotes] = useState("");
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<QaSpecialistRosterItem | null>(null);
  const [interventionLogs, setInterventionLogs] = useState<
    InterventionLogEntry[]
  >([]);
  const [isReadOnlyTicket, setIsReadOnlyTicket] = useState(false);
  const [pulseCreatorLabel, setPulseCreatorLabel] = useState("");
  const [intakeFormOpen, setIntakeFormOpen] = useState(
    openIntakeParam === "1"
  );
  const [activeAccountFilter, setActiveAccountFilter] = useState("");
  const [trainerStatusMap, setTrainerStatusMap] = useState<
    Record<string, "VACATION_LEAVE" | "UNAVAILABLE">
  >({});
  const [universalActivities, setUniversalActivities] = useState<
    UniversalActivityNotification[]
  >([]);

  useEffect(() => {
    if (openIntakeParam === "1") {
      setIntakeFormOpen(true);
    }
  }, [openIntakeParam]);

  const effectiveRole = useMemo(() => {
    const normalizedProfileRole = rawUserRole.toLowerCase().trim();
    const jobTitle = activeOperator?.job_title?.toLowerCase().trim() || "";
    if (
      normalizedProfileRole === "qa_team_leader" ||
      jobTitle.includes("qa team leader") ||
      jobTitle.includes("quality assurance team leader")
    ) {
      return "qa_team_leader";
    }
    return normalizedProfileRole;
  }, [rawUserRole, activeOperator?.job_title]);

  const visibleTickets = useMemo(() => {
    let accountTickets = tickets.filter((ticket) =>
      canAccessAccount(ticket.account, allowedAccounts)
    );
    if (activeAccountFilter) {
      accountTickets = accountTickets.filter(
        (ticket) =>
          ticket.account.trim().toLowerCase() ===
          activeAccountFilter.trim().toLowerCase()
      );
    }
    let scopedTickets = accountTickets;
    if (scopeMode !== "all" && activeOperator) {
      const currentOperatorName = activeOperator.full_name.trim().toLowerCase();
      const operatorId = activeOperator.id;
      scopedTickets = accountTickets.filter(
        (ticket) =>
          (operatorId != null && ticket.operatorProfileId === operatorId) ||
          ticket.loggedByName?.trim().toLowerCase() === currentOperatorName
      );
    }
    if (!selectedSpecialist) return scopedTickets;
    return scopedTickets.filter((ticket) =>
      matchesQaSpecialist(ticket.loggedByName, selectedSpecialist)
    );
  }, [
    activeOperator,
    allowedAccounts,
    scopeMode,
    tickets,
    selectedSpecialist,
    activeAccountFilter,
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

  useEffect(() => {
    if (
      selectedAgentFilter !== "ALL" &&
      !agentFilterOptions.some((opt) => opt.key === selectedAgentFilter)
    ) {
      setSelectedAgentFilter("ALL");
    }
  }, [agentFilterOptions, selectedAgentFilter]);

  const agentFilteredSavedTickets = useMemo(() => {
    if (selectedAgentFilter === "ALL") return visibleTickets;
    return visibleTickets.filter(
      (ticket) => getAgentFilterKey(ticket) === selectedAgentFilter
    );
  }, [visibleTickets, selectedAgentFilter]);

  const periodFilteredTickets = useMemo(
    () =>
      visibleTickets.filter((ticket) =>
        isWithinCounterPeriod(ticket.createdAt, counterPeriod)
      ),
    [visibleTickets, counterPeriod]
  );

  const coordinatingCounts = useMemo(() => {
    const visibleIds = new Set(
      periodFilteredTickets.map((ticket) => ticket.ticketId)
    );
    const scopedLogs = interventionLogs.filter(
      (log) =>
        visibleIds.has(log.ticket_id) &&
        isWithinCounterPeriod(log.created_at, counterPeriod)
    );
    const reopenedCount = periodFilteredTickets
      .filter((ticket) => ticket.ticketStatus === "Reopened")
      .reduce((sum, ticket) => sum + (ticket.occurrenceNumber ?? 1), 0);
    return computeCoordinatingCounts(reopenedCount, scopedLogs);
  }, [interventionLogs, periodFilteredTickets, counterPeriod]);

  const accountSummary = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;

    for (const ticket of periodFilteredTickets) {
      const status = ticket.ticketStatus.toLowerCase();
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
    }

    return {
      totalTickets: periodFilteredTickets.length,
      open,
      inProgress,
      closed,
      reopenCount: coordinatingCounts.reopenCount,
      interventionCount: coordinatingCounts.interventionCount,
      followUpCount: coordinatingCounts.followUpCount,
    };
  }, [coordinatingCounts, periodFilteredTickets]);

  const [focusedTicketId, setFocusedTicketId] = useState<string>("");

  useEffect(() => {
    if (!ticketParam) {
      setFocusedTicketId("");
      setIsReadOnlyTicket(false);
      setPulseCreatorLabel("");
      return;
    }
    if (loading) return;

    const ticket = tickets.find((item) => item.ticketId === ticketParam);
    if (!ticket) {
      setFocusedTicketId("");
      setIsReadOnlyTicket(false);
      setPulseCreatorLabel("");
      router.replace("/dashboard/intake");
      return;
    }

    const decision = evaluateOpenInPulseAccess({
      operator: activeOperator,
      authEmail,
      ticket: ticket
        ? {
            ticketId: ticket.ticketId,
            account: ticket.account,
            createdByName: ticket.loggedByName,
            actorName: ticket.loggedByName,
          }
        : {
            ticketId: ticketParam,
            account: null,
            createdByName: null,
          },
      defaultWorkspacePath: "/dashboard/intake",
    });

    if (decision.mode === "redirect_home") {
      setFocusedTicketId("");
      setIsReadOnlyTicket(false);
      setPulseCreatorLabel("");
      router.replace(decision.redirectTo);
      return;
    }

    setFocusedTicketId(ticketParam);
    setPulseCreatorLabel(decision.creatorLabel);
    setIsReadOnlyTicket(decision.mode === "view_readonly");
  }, [ticketParam, loading, activeOperator, authEmail, tickets, router]);

  useEffect(() => {
    if (!ticketParam || loading || !focusedTicketId) return;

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
  }, [ticketParam, focusParam, loading, focusedTicketId]);

  const loadSessionAndTickets = useCallback(async () => {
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

    const normalizedRole = profile?.role?.toLowerCase().trim();
    setRawUserRole(normalizedRole || "qa");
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
    if (normalizedRole === "trainer") {
      router.replace("/dashboard/coaching");
      return;
    }

    const fallbackName = user.email ? user.email.split("@")[0] : "qatestuser";
    setDisplayName(profile?.full_name || fallbackName);

    let ticketQuery = supabase
      .from("qa_audit_tickets")
      .select("*")
      .order("created_at", { ascending: false });

    if (allowedAccounts?.length === 1) {
      const accountCode = Object.entries(ACCOUNT_CODE).find(
        ([accountName]) =>
          accountName.trim().toLowerCase() ===
          allowedAccounts[0].trim().toLowerCase()
      )?.[1];
      if (accountCode) {
        ticketQuery = ticketQuery.ilike("account_code", accountCode);
      }
    }

    const { data, error } = await ticketQuery;

    if (!error && data) {
      setTickets(
        (data as DbTicketRow[])
          .map(mapRowToTicket)
          .filter((ticket) => canAccessAccount(ticket.account, allowedAccounts))
      );
    }
    const { data: logData } = await supabase
      .from("trainer_coaching_logs")
      .select("*")
      .order("created_at", { ascending: false });
    const ticketIdsForAllowedAccounts = new Set(
      ((data as DbTicketRow[] | null) || [])
        .map(mapRowToTicket)
        .filter((ticket) => canAccessAccount(ticket.account, allowedAccounts))
        .map((ticket) => ticket.ticketId)
    );
    setCoachingLogs(
      ((logData as ForwardedCoachingLog[]) || []).filter((log) =>
        ticketIdsForAllowedAccounts.has(log.ticket_id)
      )
    );
    const { data: interventionData } = await supabase
      .from("ticket_intervention_logs")
      .select("*")
      .order("created_at", { ascending: false });
    setInterventionLogs(
      ((interventionData as InterventionLogEntry[]) || []).filter((log) =>
        ticketIdsForAllowedAccounts.has(log.ticket_id)
      )
    );
    try {
      const { data: profileData } = await supabase
        .from("pulse_directory_profiles")
        .select("accounts, leave_type, status")
        .eq("role_category", "trainer");
      const nextStatusMap: Record<
        string,
        "VACATION_LEAVE" | "UNAVAILABLE"
      > = {};
      for (const item of (profileData as Array<Record<string, unknown>>) || []) {
        const rawStatus =
          `${String(item.leave_type ?? "")} ${String(item.status ?? "")}`.toLowerCase();
        let mappedStatus: "VACATION_LEAVE" | "UNAVAILABLE" | null = null;
        if (rawStatus.includes("vacation") || rawStatus.includes("leave")) {
          mappedStatus = "VACATION_LEAVE";
        } else if (
          rawStatus.includes("unavailable") ||
          rawStatus.includes("meeting")
        ) {
          mappedStatus = "UNAVAILABLE";
        }
        if (!mappedStatus) continue;
        const accounts = Array.isArray(item.accounts)
          ? item.accounts
          : typeof item.accounts === "string"
            ? item.accounts.split(/[,;|]+/)
            : [];
        for (const acc of accounts) {
          const key = String(acc).trim().toLowerCase();
          if (key) nextStatusMap[key] = mappedStatus;
        }
      }
      setTrainerStatusMap(nextStatusMap);
    } catch {
      setTrainerStatusMap({});
    }
    try {
      const { data: notificationData } = await supabase
        .from("qa_notifications")
        .select("*")
        .order("created_at", { ascending: false });
      const mappedActivities = (
        (notificationData as Array<Record<string, unknown>>) || []
      )
        .filter((notification) => {
          const account = String(
            notification.target_account || notification.account || ""
          ).trim();
          if (!account) return true;
          return canAccessAccount(account as AccountName, allowedAccounts);
        })
        .map((notification, index): UniversalActivityNotification => {
          const event = String(notification.event_type || "").toLowerCase();
          const category: UniversalActivityNotification["category"] =
            event.includes("reopen")
              ? "Reopen"
              : event.includes("coaching") || event.includes("ack")
                ? "Coaching Update"
                : event.includes("intervention")
                  ? "Intervention"
                  : "Audit Created";
          const ticketId = String(notification.ticket_id || "");
          return {
            id: `db-notif-${String(notification.id ?? index)}`,
            dbId: notification.id as number | string,
            ticketId,
            account: String(
              notification.account || notification.target_account || "Assigned"
            ),
            actorName: String(notification.actor_name || operatorName),
            actorRole: String(notification.actor_role || "Account Member"),
            category,
            title: String(
              notification.title || `${ticketId || "Pulse"} · Activity Update`
            ),
            detail: String(notification.message || ""),
            createdAt: String(
              notification.created_at || new Date().toISOString()
            ),
            targetPath: String(
              notification.target_path ||
                `/dashboard/intake?ticket=${encodeURIComponent(ticketId)}`
            ),
            source: "notification",
          };
        })
        .filter((item) => Boolean(item.ticketId));
      setUniversalActivities(mappedActivities);
    } catch {
      setUniversalActivities([]);
    }
    setLoading(false);
  }, [allowedAccounts, router, supabase, operatorName]);

  useEffect(() => {
    loadSessionAndTickets();
  }, [loadSessionAndTickets]);

  const handleResetMyTestRecords = async () => {
    setResetting(true);
    setResetMessage(null);

    try {
      const targetTicketIds = tickets
        .filter((ticket) => canAccessAccount(ticket.account, allowedAccounts))
        .map((ticket) => ticket.ticketId);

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
      }

      setConfirmReset(false);
      setResetMessage(
        "Test records cleared for your scoped account/session. Starting fresh from zero."
      );
      await loadSessionAndTickets();
    } catch (err) {
      setResetMessage(
        err instanceof Error ? err.message : "Failed to reset test records."
      );
    } finally {
      setResetting(false);
    }
  };

  const resetAllowed = canUseTestReset({
    role: rawUserRole,
    email: activeOperator?.email || authEmail,
  });

  useEffect(() => {
    const onOpenAgentProfiles = (event: Event) => {
      const customEvent = event as CustomEvent<{ agentId?: string }>;
      if (customEvent.detail?.agentId) {
        setSelectedProfileAgentId(customEvent.detail.agentId);
      }
      setAgentProfileOpen(true);
    };
    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    return () => {
      window.removeEventListener(
        "pulse:open-agent-profiles",
        onOpenAgentProfiles
      );
    };
  }, []);

  const profileTickets = useMemo<AgentTicketSummary[]>(
    () =>
      tickets
        .filter((ticket) => canAccessAccount(ticket.account, allowedAccounts))
        .map((ticket) => ({
          ticketId: ticket.ticketId,
          account: ticket.account,
          agentName: ticket.agentName,
          agentId: ticket.agentId,
          agentTenure: ticket.agentTenure,
          triggerSource: ticket.triggerSource,
          issueCategory: ticket.issueCategory,
          priorityLevel: ticket.priorityLevel,
          ticketStatus: ticket.ticketStatus,
          qaNotes: ticket.qaNotes,
          createdAt: ticket.createdAt,
          occurrenceNumber: ticket.occurrenceNumber,
          correctiveActionFlag: ticket.correctiveActionFlag,
          agentAcknowledgedAt: ticket.agentAcknowledgedAt,
          agentAcknowledgedBy: ticket.agentAcknowledgedBy,
          agentAcknowledgmentNote: ticket.agentAcknowledgmentNote,
        })),
    [allowedAccounts, tickets]
  );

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
    const nowIso = new Date().toISOString();
    setTickets((previous) =>
      previous.map((ticket) =>
        ticket.ticketId === updated.ticketId
          ? {
              ...ticket,
              ticketStatus: updated.ticketStatus,
              occurrenceNumber: updated.occurrenceNumber,
              correctiveActionFlag: updated.correctiveActionFlag,
              qaValidatedAt: null,
              qaValidationStatus: null,
              reopenedAt: nowIso,
            }
          : ticket
      )
    );
  };

  const handleInlineReopenSubmit = async (ticket: ExtendedQaAuditTicket) => {
    const trimmedNotes = inlineReopenNotes.trim();
    if (!trimmedNotes) return;

    setInlineReopenSubmitting(true);
    const nowIso = new Date().toISOString();
    const nextOccurrence = (ticket.occurrenceNumber ?? 1) + 1;

    try {
      const { error: updateError } = await supabase
        .from("qa_audit_tickets")
        .update({
          ticket_status: "Reopened",
          occurrence_number: nextOccurrence,
          corrective_action_flag: inlineReopenFlag,
          qa_validated_at: null,
          qa_validation_status: null,
          reopened_at: nowIso,
        })
        .eq("ticket_id", ticket.ticketId);

      if (updateError) {
        alert(
          `Could not reopen ${ticket.ticketId}: ${updateError.message}`
        );
        return;
      }

      try {
        await supabase.from("ticket_thread_entries").insert({
          ticket_id: ticket.ticketId,
          occurrence_number: nextOccurrence,
          entry_type: "Reopened",
          author_name: operatorName,
          author_role: "QA",
          message: `Ticket reopened (#${nextOccurrence} · ${inlineReopenFlag}): ${trimmedNotes}`,
          created_at: nowIso,
        });
      } catch {
        // Non-blocking if thread entry table schema differs.
      }

      try {
        await supabase.from("qa_notifications").insert([
          {
            ticket_id: ticket.ticketId,
            coaching_status: "Reopened",
            target_role: "trainer",
            actor_name: operatorName,
            message: `QA ${operatorName} reopened ${ticket.ticketId} (#${nextOccurrence} · ${inlineReopenFlag}). ${trimmedNotes}`,
            is_read: false,
            created_at: nowIso,
          },
          {
            ticket_id: ticket.ticketId,
            coaching_status: "Reopened",
            target_role: "management",
            actor_name: operatorName,
            message: `QA ${operatorName} reopened ${ticket.ticketId} (#${nextOccurrence} · ${inlineReopenFlag}). ${trimmedNotes}`,
            is_read: false,
            created_at: nowIso,
          },
        ]);
      } catch {
        // Non-blocking notification insert.
      }

      handleReopened({
        ticketId: ticket.ticketId,
        occurrenceNumber: nextOccurrence,
        correctiveActionFlag: inlineReopenFlag,
        ticketStatus: "Reopened",
      });

      try {
        await notifyPulseEvent({
          eventType: "ticket_reopened",
          ticketId: ticket.ticketId,
          account: ticket.account,
          agentName: ticket.agentName,
          agentId: ticket.agentId,
          priorityLevel: ticket.priorityLevel,
          actorName: operatorName,
          actorRole: "QA",
          headline: `Ticket Reopened (${ticket.ticketId}) — Occurrence #${nextOccurrence}`,
          summary: `QA ${operatorName} reopened ticket ${ticket.ticketId} for ${ticket.agentName} (${inlineReopenFlag}). Notes: ${trimmedNotes}`,
          details: {
            Occurrence: `#${nextOccurrence}`,
            "Corrective Action": inlineReopenFlag,
            "Reopen Notes": trimmedNotes,
          },
          targetPath: "/dashboard/coaching",
          focusAction: "acknowledge",
          actionButtonLabel: "Open Reopened Ticket in Pulse",
        });
      } catch {
        // Non-blocking pulse notify.
      }

      setInlineReopenTicketId(null);
      setInlineReopenNotes("");
    } finally {
      setInlineReopenSubmitting(false);
    }
  };

  const handleConfirmCoachingValidation = async (
    ticket: ExtendedQaAuditTicket,
    mode: "close_ticket" | "keep_open" | "require_intervention",
    comments: string
  ) => {
    const trimmedComments = comments.trim();
    const nowIso = new Date().toISOString();
    const actorName = activeOperator?.full_name || operatorName || "QA";
    const nextTicketStatus: TicketStatus =
      mode === "close_ticket"
        ? "Closed"
        : mode === "require_intervention"
          ? "Ticket In Progress"
          : "Validated";
    const qaValidationStatus =
      mode === "require_intervention"
        ? "Intervention Required"
        : mode === "close_ticket"
          ? "Validated & Closed"
          : "Validated";
    const interventionRequired = mode === "require_intervention";

    const fullTicketPatch: Record<string, unknown> = {
      ticket_status: nextTicketStatus,
      qa_validated_at: nowIso,
      qa_validated_by: actorName,
      qa_validation_status: qaValidationStatus,
      qa_validation_notes: trimmedComments || null,
      intervention_required: interventionRequired,
      intervention_notes: interventionRequired
        ? trimmedComments || "Follow-up intervention required by QA."
        : null,
      qa_notified_at: nowIso,
      last_qa_notification: `${qaValidationStatus} by ${actorName}${trimmedComments ? `: ${trimmedComments}` : ""}`,
    };

    let { error: ticketUpdateError } = await supabase
      .from("qa_audit_tickets")
      .update(fullTicketPatch)
      .eq("ticket_id", ticket.ticketId);

    if (ticketUpdateError) {
      const errorCode = String(
        (ticketUpdateError as { code?: string }).code || ""
      ).toUpperCase();
      const errorMessage = ticketUpdateError.message.toLowerCase();
      const isMissingColumnError =
        errorCode === "42703" ||
        errorCode === "PGRST204" ||
        errorMessage.includes("column") ||
        errorMessage.includes("could not find");

      if (isMissingColumnError) {
        const { error: fallbackError } = await supabase
          .from("qa_audit_tickets")
          .update({
            ticket_status: nextTicketStatus,
            qa_notified_at: nowIso,
            last_qa_notification: `${qaValidationStatus} by ${actorName}${trimmedComments ? `: ${trimmedComments}` : ""}`,
          })
          .eq("ticket_id", ticket.ticketId);
        ticketUpdateError = fallbackError;
      }
    }

    if (ticketUpdateError) {
      alert(
        `Could not save validation for ${ticket.ticketId}: ${ticketUpdateError.message}`
      );
      return;
    }

    const matchingLog = coachingLogs.find(
      (log) => log.ticket_id === ticket.ticketId
    );
    if (matchingLog) {
      await supabase
        .from("trainer_coaching_logs")
        .update({
          qa_validation_status:
            mode === "require_intervention"
              ? "Intervention Required"
              : "Validated by QA",
          intervention_required: interventionRequired,
          intervention_notes: interventionRequired
            ? trimmedComments || "Follow-up intervention required by QA."
            : null,
        })
        .eq("id", matchingLog.id);

      setCoachingLogs((previous) =>
        previous.map((log) =>
          log.id === matchingLog.id
            ? {
                ...log,
                qa_validation_status:
                  mode === "require_intervention"
                    ? "Intervention Required"
                    : "Validated by QA",
                intervention_required: interventionRequired,
                intervention_notes: interventionRequired
                  ? trimmedComments || "Follow-up intervention required by QA."
                  : null,
              }
            : log
        )
      );
    }

    setTickets((previous) =>
      previous.map((item) =>
        item.ticketId === ticket.ticketId
          ? {
              ...item,
              ticketStatus: nextTicketStatus,
              qaValidatedAt: nowIso,
              qaValidationStatus,
              interventionRequired,
              interventionNotes: interventionRequired
                ? trimmedComments || "Follow-up intervention required by QA."
                : null,
            }
          : item
      )
    );

    const actionSummary =
      mode === "close_ticket"
        ? `validated the coaching log and closed ticket ${ticket.ticketId}`
        : mode === "require_intervention"
          ? `validated the coaching log for ${ticket.ticketId} and flagged follow-up intervention`
          : `validated the coaching log for ${ticket.ticketId} (kept open)`;
    const commentSuffix = trimmedComments
      ? ` QA Comments: ${trimmedComments}`
      : "";
    const trainerMessage = `QA ${operatorName} ${actionSummary}.${commentSuffix}`;

    try {
      await supabase.from("qa_notifications").insert([
        {
          ticket_id: ticket.ticketId,
          coaching_status: nextTicketStatus,
          target_role: "trainer",
          actor_name: actorName,
          message: trainerMessage,
          is_read: false,
          created_at: nowIso,
        },
        ...(mode === "close_ticket"
          ? [
              {
                ticket_id: ticket.ticketId,
                coaching_status: "Closed",
                target_role: "management",
                actor_name: actorName,
                message: `QA ${actorName} closed and validated ticket ${ticket.ticketId}.${commentSuffix}`,
                is_read: false,
                created_at: nowIso,
              },
            ]
          : []),
      ]);
    } catch {
      // Notification insert is non-blocking.
    }

    setValidationTargetTicket(null);
    setValidationComments("");
    setValidationClosureMode("close_ticket");

    try {
      await notifyPulseEvent({
        eventType:
          mode === "require_intervention"
            ? "intervention_required"
            : mode === "close_ticket"
              ? "ticket_closed"
              : "coaching_forwarded_to_qa",
        ticketId: ticket.ticketId,
        account: ticket.account,
        agentName: ticket.agentName,
        agentId: ticket.agentId,
        priorityLevel: ticket.priorityLevel,
        actorName: actorName,
        actorRole: "QA",
        headline:
          mode === "close_ticket"
            ? `Ticket Validated & Closed (${ticket.ticketId}) — ${ticket.account}`
            : mode === "require_intervention"
              ? `Coaching Validated · Follow-Up Intervention (${ticket.ticketId})`
              : `Coaching Log Validated (${ticket.ticketId}) — ${ticket.account}`,
        summary: trainerMessage,
        details: {
          "QA Validation": qaValidationStatus,
          "Ticket Status": nextTicketStatus,
          "QA Comments": trimmedComments || "None provided",
        },
        targetPath:
          mode === "require_intervention"
            ? "/dashboard/coaching"
            : "/dashboard/intake",
        focusAction:
          mode === "require_intervention" ? "intervention" : "validate",
        actionButtonLabel:
          mode === "require_intervention"
            ? "Coordinate Intervention in Pulse"
            : "View Validated Ticket in Pulse",
      });
    } catch {
      // Pulse notification is non-blocking.
    }

    await loadSessionAndTickets();
  };

  const handleMarkInterventionRequired = async (
    ticket: ExtendedQaAuditTicket
  ) => {
    if (!interventionNotes.trim()) return;
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("qa_audit_tickets")
      .update({
        qa_validation_status: "Intervention Required",
        intervention_required: true,
        intervention_notes: interventionNotes.trim(),
      })
      .eq("ticket_id", ticket.ticketId);

    if (error) return;

    setTickets((previous) =>
      previous.map((item) =>
        item.ticketId === ticket.ticketId
          ? {
              ...item,
              qaValidationStatus: "Intervention Required",
              interventionRequired: true,
              interventionNotes: interventionNotes.trim(),
            }
          : item
      )
    );

    const message = `QA ${operatorName} marked ${ticket.ticketId} as Intervention Required (${ticket.priorityLevel}). ${interventionNotes.trim()}`;
    await supabase.from("qa_notifications").insert([
      {
        ticket_id: ticket.ticketId,
        coaching_status: "Intervention Required",
        target_role: "trainer",
        actor_name: operatorName,
        message,
        is_read: false,
        created_at: now,
      },
      {
        ticket_id: ticket.ticketId,
        coaching_status: "Intervention Required",
        target_role: "management",
        actor_name: operatorName,
        message,
        is_read: false,
        created_at: now,
      },
    ]);

    await notifyPulseEvent({
      eventType: "intervention_required",
      ticketId: ticket.ticketId,
      account: ticket.account,
      agentName: ticket.agentName,
      agentId: ticket.agentId,
      priorityLevel: ticket.priorityLevel,
      actorName: operatorName,
      actorRole: "QA",
      headline: `Priority Intervention Required (${ticket.ticketId})`,
      summary: message,
      details: {
        Priority: ticket.priorityLevel,
        "QA Status": "Intervention Required",
        "Intervention Notes": interventionNotes.trim(),
      },
      targetPath: "/dashboard/coaching",
      focusAction: "intervention",
      actionButtonLabel: "Coordinate Intervention in Pulse",
    });

    setInterventionTargetId(null);
    setInterventionNotes("");
  };

  const handleSubmitTicket = async (
    input: NewQaAuditTicketInput
  ): Promise<QaAuditTicket> => {
    const canonicalAccount = canonicalizeAccountName(
      input.account
    ) as AccountName;
    const normalizedIssueCategory = normalizeIssueCategoryValue(
      input.issueCategory
    );
    const normalizedInput: NewQaAuditTicketInput = {
      ...input,
      account: canonicalAccount,
      issueCategory: normalizedIssueCategory,
    };
    const year = new Date().getFullYear();
    const prefix = ACCOUNT_CODE[canonicalAccount];
    if (!prefix) {
      throw new Error(`Unsupported account: ${canonicalAccount}`);
    }
    const pattern = `${prefix}-${year}-%`;

    const { data: existing, error: seqError } = await supabase
      .from("qa_audit_tickets")
      .select("ticket_id")
      .like("ticket_id", pattern);

    if (seqError) {
      throw new Error(seqError.message);
    }

    let maxSeq = 0;
    for (const item of existing ?? []) {
      const parts = String(item.ticket_id).split("-");
      const num = parseInt(parts[2] || "0", 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }

    const ticketId = formatOptionBTicketId(canonicalAccount, maxSeq + 1, year);
    const createdAt = new Date().toISOString();
    const { ackDueAt, interventionDueAt } = computePriorityDeadlines(
      normalizedInput.priorityLevel,
      createdAt
    );

    const { error: insertError } = await supabase
      .from("qa_audit_tickets")
      .insert({
        ticket_id: ticketId,
        account_code: prefix,
        agent_name: normalizedInput.agentName,
        agent_id: normalizedInput.agentId,
        agent_tenure: normalizedInput.agentTenure,
        trigger_source: normalizedInput.triggerSource,
        issue_category: normalizedIssueCategory,
        priority_level: normalizedInput.priorityLevel,
        call_reference: normalizedInput.callReference,
        qa_notes: normalizedInput.qaNotes,
        ticket_status: normalizedInput.ticketStatus,
        unclosed_reason: normalizedInput.unclosedReason || null,
        created_at: createdAt,
        ack_due_at: ackDueAt,
        intervention_due_at: interventionDueAt,
        operator_profile_id: activeOperator?.id ?? null,
        logged_by_name: operatorName,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }

    const createdTicket: ExtendedQaAuditTicket = {
      ...normalizedInput,
      account: canonicalAccount,
      ticketId,
      createdAt,
      ackDueAt,
      interventionDueAt,
      operatorProfileId: activeOperator?.id ?? null,
      loggedByName: operatorName,
    };

    await notifyPulseEvent({
      eventType: "ticket_created",
      ticketId,
      account: canonicalAccount,
      agentName: normalizedInput.agentName,
      agentId: normalizedInput.agentId,
      priorityLevel: normalizedInput.priorityLevel,
      actorName: operatorName,
      actorRole: "QA",
      headline: `New QA Ticket Created (${ticketId}) — ${canonicalAccount}`,
      summary: `QA ${operatorName} created ticket ${ticketId} for ${normalizedInput.agentName} (${normalizedInput.agentId}). Trainer: please acknowledge and submit the coaching log in Pulse.`,
      details: {
        "Audit / Finding": normalizedInput.qaNotes || "—",
        "Coaching Requirement":
          normalizedInput.priorityLevel === "High"
            ? "Immediate coaching required"
            : "Standard coaching",
        "Trigger Source": normalizedInput.triggerSource || "QA Audit",
        "Issue Category": normalizedIssueCategory,
        "Urgent Coaching":
          normalizedInput.priorityLevel === "High"
            ? "Yes (Immediate)"
            : "No",
        "QA Notes": normalizedInput.qaNotes || "—",
      },
      targetPath: "/dashboard/coaching",
      focusAction: "acknowledge",
      actionButtonLabel: "Open Audit / Acknowledge Audit",
    });

    await supabase.from("qa_notifications").insert({
      ticket_id: ticketId,
      coaching_status: "Open",
      message: `New QA ticket ${ticketId} created for ${normalizedInput.agentName} (${normalizedInput.agentId}). Trainer acknowledgement and coaching are required.`,
      target_role: "trainer",
      actor_name: operatorName,
      is_read: false,
      created_at: createdAt,
    });

    setTickets((prev) => [createdTicket, ...prev]);
    if (
      activeAccountFilter &&
      activeAccountFilter.trim().toLowerCase() !==
        createdTicket.account.trim().toLowerCase()
    ) {
      setActiveAccountFilter(createdTicket.account);
    }
    if (scopeMode === "mine") {
      setScopeMode("all");
    }
    return createdTicket;
  };

  useEffect(() => {
    const onOpenNotifications = () => {
      document
        .getElementById("pulse-notifications-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("pulse:open-notifications", onOpenNotifications);
    return () => {
      window.removeEventListener(
        "pulse:open-notifications",
        onOpenNotifications
      );
    };
  }, [tickets]);

  useEffect(() => {
    const onOpenQaIntake = (event: Event) => {
      const customEvent = event as CustomEvent<{ open?: boolean }>;
      setIntakeFormOpen(customEvent.detail?.open ?? true);
      window.setTimeout(() => {
        document
          .getElementById("qa-audit-intake-section")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    };
    window.addEventListener("pulse:open-qa-intake", onOpenQaIntake);
    return () => {
      window.removeEventListener("pulse:open-qa-intake", onOpenQaIntake);
    };
  }, []);

  if (effectiveRole === "qa_team_leader") {
    return (
      <div className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900 dark:bg-slate-950">
        <main className="mx-auto max-w-5xl">
          <NelsonQaTeamLeaderWorkspace />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {operatorName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Log QA audit findings and validate completed coaching
              interventions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {false && resetAllowed && !confirmReset && (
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
              defaultPath="/dashboard/intake"
              onSelectActivity={(item) => {
                setFocusedTicketId(item.ticketId);
                setSelectedAgentFilter("ALL");
                const targetUrl =
                  item.targetPath ||
                  `/dashboard/intake?ticket=${encodeURIComponent(item.ticketId)}&focus=ticket`;
                const parsed = new URL(targetUrl, window.location.origin);
                const focus = parsed.searchParams.get("focus") || "ticket";

                window.history.replaceState(
                  null,
                  "",
                  `${parsed.pathname}?${parsed.searchParams.toString()}`
                );

                window.setTimeout(() => {
                  const actionKey =
                    focus === "reopen"
                      ? "reopen"
                      : focus === "validate" || focus === "coaching"
                        ? "validate"
                        : focus === "intervention"
                          ? "intervention"
                          : "ticket";
                  const actionEl =
                    actionKey === "ticket"
                      ? document.getElementById(`ticket-row-${item.ticketId}`)
                      : document.getElementById(
                          `action-${actionKey}-${item.ticketId}`
                        );
                  (
                    actionEl ||
                    document.getElementById(`ticket-row-${item.ticketId}`)
                  )?.scrollIntoView({ behavior: "smooth", block: "center" });
                  if (focus === "reopen") {
                    const ticket = tickets.find(
                      (entry) => entry.ticketId === item.ticketId
                    );
                    if (ticket && !isReadOnlyTicket) {
                      setReopenTarget({
                        ticketId: ticket.ticketId,
                        account: ticket.account,
                        agentName: ticket.agentName,
                        agentId: ticket.agentId,
                        issueCategory: ticket.issueCategory,
                        priorityLevel: ticket.priorityLevel,
                        ticketStatus: ticket.ticketStatus,
                        occurrenceNumber: ticket.occurrenceNumber ?? 1,
                        correctiveActionFlag:
                          ticket.correctiveActionFlag ?? "Coaching",
                      });
                    }
                  }
                }, 200);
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
          {allowedAccounts && allowedAccounts.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              Account
              <select
                value={activeAccountFilter}
                onChange={(event) => setActiveAccountFilter(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold"
              >
                <option value="">All Assigned Accounts</option>
                {allowedAccounts.map((account) => (
                  <option key={account} value={account}>
                    {account}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {effectiveRole === "qa_team_leader" ||
        effectiveRole === "qa_manager" ? (
          <QaRosterDrillDown
            viewerRole={effectiveRole}
            viewerEmail={activeOperator?.email || authEmail}
            selectedSpecialistName={selectedSpecialist?.name ?? null}
            onSelectSpecialist={(specialistName) =>
              setSelectedSpecialist(buildSpecialistRosterItem(specialistName))
            }
          />
        ) : null}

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

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {[
              ["Total Tickets", accountSummary.totalTickets, "text-slate-900"],
              ["Open", accountSummary.open, "text-amber-700"],
              ["In Progress", accountSummary.inProgress, "text-indigo-700"],
              ["Closed", accountSummary.closed, "text-emerald-700"],
              ["Reopen #", accountSummary.reopenCount, "text-slate-900"],
              [
                "Intervention #",
                accountSummary.interventionCount,
                "text-slate-900",
              ],
              ["Follow-Up #", accountSummary.followUpCount, "text-slate-900"],
            ].map(([label, value, valueClass]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
              >
                <div className="text-[11px] text-slate-500">{label}</div>
                <div className={`mt-1 text-xl font-bold ${valueClass}`}>
                  {value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {intakeFormOpen && (
          <section
            id="qa-audit-intake-section"
            className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 mb-6">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  QA Audit Intake Form
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Generates an Option B ticket ID (
                  <code className="text-xs font-mono text-indigo-600">
                    &lt;ACCT&gt;-YYYY-NNNN
                  </code>
                  ) with automatic Priority TAT deadlines.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIntakeFormOpen(false)}
                className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close QA Audit Intake
              </button>
            </div>

            <IntakeFormBoundary onClose={() => setIntakeFormOpen(false)}>
              <QaAuditIntakeForm
                onSubmitTicket={handleSubmitTicket}
                allowedAccounts={allowedAccounts}
              />
            </IntakeFormBoundary>
          </section>
        )}

        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Saved Tickets ({agentFilteredSavedTickets.length}
                {selectedAgentFilter !== "ALL"
                  ? ` of ${visibleTickets.length}`
                  : ""}
                )
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Most recent QA audit submissions persisted in Supabase
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Compact Agent Filter Dropdown */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="saved-tickets-agent-filter"
                  className="text-xs font-semibold text-slate-600 whitespace-nowrap"
                >
                  Filter Agent:
                </label>
                <select
                  id="saved-tickets-agent-filter"
                  value={selectedAgentFilter}
                  onChange={(e) => {
                    setSelectedAgentFilter(e.target.value);
                    setValidationTargetTicket(null);
                    setInterventionTargetId(null);
                    setInlineReopenTicketId(null);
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
                <div className="flex flex-col items-end gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      exportQaTicketsToExcel(agentFilteredSavedTickets)
                    }
                    disabled={agentFilteredSavedTickets.length === 0}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
                  >
                    Export .xlsx
                  </button>
                  <p className="max-w-64 text-right text-[10px] leading-relaxed text-slate-500">
                    Tip: If desktop Excel prompts for a license, upload the file
                    to Excel on the web / OneDrive or Google Sheets to edit
                    directly in your browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    exportQaTicketsToPdf(agentFilteredSavedTickets)
                  }
                  disabled={agentFilteredSavedTickets.length === 0}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50"
                >
                  Export PDF
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading tickets...</p>
          ) : agentFilteredSavedTickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center">
              <p className="text-sm font-medium text-slate-600">
                {selectedAgentFilter !== "ALL"
                  ? "No saved tickets for the selected agent."
                  : "No tickets logged yet."}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {selectedAgentFilter !== "ALL"
                  ? "Choose All Agents in the dropdown above to see all tickets."
                  : "Click QA Audit Intake in the side panel to log your first QA audit and generate a ticket ID."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 rounded-tl-lg">Ticket ID</th>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Agent</th>
                    <th className="px-4 py-3">Category / Trigger</th>
                    <th className="px-4 py-3">Priority &amp; TAT</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 rounded-tr-lg">QA Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {agentFilteredSavedTickets.map((t) => {
                    const rule = PRIORITY_MATRIX[t.priorityLevel];
                    const ticketLog = coachingLogs.find(
                      (log) => log.ticket_id === t.ticketId
                    );
                    const isFocusedReadOnly =
                      isReadOnlyTicket && focusedTicketId === t.ticketId;
                    const qaMutationAllowed = canQaSpecialistMutateTicket({
                      isReadOnlyFromPulse: isFocusedReadOnly,
                      hasAccountAccess: canAccessAccount(
                        t.account,
                        allowedAccounts
                      ),
                      roleCategory: activeOperator?.role_category,
                      jobTitle: `${activeOperator?.job_title || ""} ${rawUserRole}`,
                    });
                    const hasTrainerResponse = hasTrainerResponseForTicket(
                      t,
                      ticketLog
                    );
                    const alreadyValidatedOrClosed =
                      isTicketAlreadyValidatedOrClosed(t, ticketLog);
                    const canValidateCoachingLog =
                      qaMutationAllowed &&
                      hasTrainerResponse &&
                      !alreadyValidatedOrClosed;
                    const reasonCode: ReasonIconCode =
                      inferReasonCodeFromTicket({
                        ticketStatus: t.ticketStatus,
                        createdAt: t.createdAt,
                        agentAcknowledgedAt: t.agentAcknowledgedAt,
                        trainerStatusMap,
                        trainerCandidates: [t.account],
                      });

                    const isValidateOpenForRow =
                      validationTargetTicket?.ticketId === t.ticketId;
                    const isInterventionOpenForRow =
                      interventionTargetId === t.ticketId;
                    const isReopenOpenForRow =
                      inlineReopenTicketId === t.ticketId;

                    return (
                      <React.Fragment key={t.ticketId}>
                        <tr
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
                            {isFocusedReadOnly && (
                              <div className="mt-1 whitespace-normal font-sans text-[11px] font-semibold text-slate-600">
                                Created by: {pulseCreatorLabel}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                            {t.account}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProfileAgentId(t.agentId);
                                setAgentProfileOpen(true);
                              }}
                              className="font-medium text-indigo-700 hover:underline text-left"
                            >
                              {t.agentName}
                            </button>
                            <div className="text-xs text-slate-500">
                              {t.agentId} · {t.agentTenure}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-slate-800">
                              {t.issueCategory}
                            </div>
                            <div className="text-xs text-slate-500">
                              {t.triggerSource}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${priorityBadgeClass(
                                t.priorityLevel
                              )}`}
                            >
                              {t.priorityLevel}
                            </span>
                            <div className="mt-1 text-[11px] text-slate-500">
                              Ack: {rule.acknowledgmentTatLabel}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              TAT: {rule.interventionTatLabel}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(
                                  t.ticketStatus
                                )}`}
                              >
                                {t.ticketStatus}
                              </span>
                              {(() => {
                                const meta = REASON_ICON_META[reasonCode];
                                return (
                                  <span
                                    title={`${meta.label} — ${meta.description}`}
                                    aria-label={reasonCode}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full border ${meta.badgeClass}`}
                                  >
                                    <StatusReasonIcon code={reasonCode} />
                                  </span>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            <div className="flex flex-col items-start gap-1.5">
                              {t.qaValidationStatus ? (
                                <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                  {t.qaValidationStatus}
                                </span>
                              ) : !hasTrainerResponse ? (
                                <span className="text-[11px] font-medium text-slate-400">
                                  Awaiting Trainer
                                </span>
                              ) : null}

                              <button
                                type="button"
                                id={`action-validate-${t.ticketId}`}
                                disabled={!canValidateCoachingLog}
                                title={
                                  alreadyValidatedOrClosed
                                    ? "Already validated & closed — click Reopen if a new coaching cycle is needed"
                                    : hasTrainerResponse
                                      ? "Validate coaching log submitted or acknowledged by Trainer"
                                      : "Available once Trainer acknowledges or submits a coaching log"
                                }
                                onClick={() => {
                                  if (isValidateOpenForRow) {
                                    setValidationTargetTicket(null);
                                    setValidationComments("");
                                  } else {
                                    setInterventionTargetId(null);
                                    setInlineReopenTicketId(null);
                                    setValidationTargetTicket(t);
                                    setValidationClosureMode("close_ticket");
                                    setValidationComments(
                                      t.interventionNotes || ""
                                    );
                                  }
                                }}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 ${
                                  isValidateOpenForRow
                                    ? "border-emerald-700 bg-emerald-600 text-white"
                                    : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                }`}
                              >
                                Validate Coaching Log
                              </button>

                              <div className="flex items-center gap-1.5">
                                {t.ticketStatus !== "Validated" &&
                                  t.qaValidationStatus !==
                                    "Validated & Closed" && (
                                    <button
                                      type="button"
                                      id={`action-intervention-${t.ticketId}`}
                                      disabled={!qaMutationAllowed}
                                      onClick={() => {
                                        if (isInterventionOpenForRow) {
                                          setInterventionTargetId(null);
                                          setInterventionNotes("");
                                        } else {
                                          setValidationTargetTicket(null);
                                          setInlineReopenTicketId(null);
                                          setInterventionTargetId(t.ticketId);
                                          setInterventionNotes(
                                            t.interventionNotes || ""
                                          );
                                        }
                                      }}
                                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                                        isInterventionOpenForRow
                                          ? "border-rose-700 bg-rose-600 text-white"
                                          : "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                      }`}
                                    >
                                      Intervention
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  id={`action-reopen-${t.ticketId}`}
                                  disabled={!qaMutationAllowed}
                                  onClick={() => {
                                    if (isReopenOpenForRow) {
                                      setInlineReopenTicketId(null);
                                      setInlineReopenNotes("");
                                    } else {
                                      setValidationTargetTicket(null);
                                      setInterventionTargetId(null);
                                      const nextOcc =
                                        (t.occurrenceNumber ?? 1) + 1;
                                      setInlineReopenFlag(
                                        nextOcc >= 3
                                          ? "NTE Recommended"
                                          : nextOcc === 2
                                            ? "Warning Recommended"
                                            : "Coaching"
                                      );
                                      setInlineReopenNotes("");
                                      setInlineReopenTicketId(t.ticketId);
                                    }
                                  }}
                                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                                    isReopenOpenForRow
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

                        {/* Slide-Down Inline Drawer: Validate Coaching Log */}
                        {isValidateOpenForRow && validationTargetTicket && (
                          <tr className="bg-emerald-50/40">
                            <td colSpan={7} className="px-4 py-3.5">
                              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 shadow-xs">
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-bold text-slate-900">
                                      Validate Coaching Log —{" "}
                                      {validationTargetTicket.ticketId}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-600">
                                      Choose post-validation action and notify
                                      the assigned Trainer.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setValidationTargetTicket(null);
                                      setValidationComments("");
                                    }}
                                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                  >
                                    Cancel
                                  </button>
                                </div>
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  {[
                                    ["close_ticket", "Close & Validate Ticket"],
                                    [
                                      "keep_open",
                                      "Mark Validated (Keep Open)",
                                    ],
                                    [
                                      "require_intervention",
                                      "Require Follow-Up Intervention",
                                    ],
                                  ].map(([value, label]) => (
                                    <button
                                      key={value}
                                      type="button"
                                      onClick={() =>
                                        setValidationClosureMode(
                                          value as
                                            | "close_ticket"
                                            | "keep_open"
                                            | "require_intervention"
                                        )
                                      }
                                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                                        validationClosureMode === value
                                          ? "border-emerald-600 bg-emerald-600 text-white"
                                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                                <textarea
                                  rows={3}
                                  value={validationComments}
                                  onChange={(event) =>
                                    setValidationComments(event.target.value)
                                  }
                                  placeholder="Add QA validation notes or comments for the assigned Trainer..."
                                  className="mt-3 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                                />
                                <div className="mt-3 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleConfirmCoachingValidation(
                                        validationTargetTicket,
                                        validationClosureMode,
                                        validationComments
                                      )
                                    }
                                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Confirm Coaching Validation
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setValidationTargetTicket(null);
                                      setValidationComments("");
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}

                        {/* Slide-Down Inline Drawer: Intervention */}
                        {isInterventionOpenForRow && (
                          <tr className="bg-rose-50/40">
                            <td colSpan={7} className="px-4 py-3.5">
                              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 shadow-xs">
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-bold text-slate-900">
                                      Intervention Needed — {t.ticketId}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-600">
                                      Priority:{" "}
                                      <strong>{t.priorityLevel}</strong>
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInterventionTargetId(null);
                                      setInterventionNotes("");
                                    }}
                                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                  >
                                    Cancel
                                  </button>
                                </div>
                                <textarea
                                  rows={3}
                                  value={interventionNotes}
                                  disabled={!qaMutationAllowed}
                                  onChange={(event) =>
                                    setInterventionNotes(event.target.value)
                                  }
                                  placeholder="Describe the retraining, coaching, or priority-based intervention required..."
                                  className="mt-3 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                                />
                                <div className="mt-3 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      !interventionNotes.trim() ||
                                      !qaMutationAllowed
                                    }
                                    onClick={() =>
                                      void handleMarkInterventionRequired(t)
                                    }
                                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    Set Intervention Required
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInterventionTargetId(null);
                                      setInterventionNotes("");
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}

                        {/* Slide-Down Inline Drawer: Reopen */}
                        {isReopenOpenForRow && (
                          <tr className="bg-amber-50/40">
                            <td colSpan={7} className="px-4 py-3.5">
                              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 shadow-xs">
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-bold text-slate-900">
                                      Reopen Ticket Thread — {t.ticketId} (Next:
                                      Occurrence #{(t.occurrenceNumber ?? 1) + 1}
                                      )
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-600">
                                      Select progressive corrective action flag
                                      and add repeat-infraction notes directly
                                      below this ticket.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineReopenTicketId(null);
                                      setInlineReopenNotes("");
                                    }}
                                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                                  >
                                    Cancel
                                  </button>
                                </div>

                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  {(
                                    [
                                      "Coaching",
                                      "Warning Recommended",
                                      "NTE Recommended",
                                    ] as CorrectiveActionFlag[]
                                  ).map((flag) => (
                                    <button
                                      key={flag}
                                      type="button"
                                      onClick={() => setInlineReopenFlag(flag)}
                                      className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                                        inlineReopenFlag === flag
                                          ? "border-amber-600 bg-amber-600 text-white"
                                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                      }`}
                                    >
                                      {flag}
                                    </button>
                                  ))}
                                </div>

                                <textarea
                                  rows={3}
                                  value={inlineReopenNotes}
                                  disabled={!qaMutationAllowed}
                                  onChange={(event) =>
                                    setInlineReopenNotes(event.target.value)
                                  }
                                  placeholder="Add repeat-infraction details or reopen notes for the Trainer..."
                                  className="mt-3 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                                />

                                <div className="mt-3 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      inlineReopenSubmitting ||
                                      !inlineReopenNotes.trim() ||
                                      !qaMutationAllowed
                                    }
                                    onClick={() =>
                                      void handleInlineReopenSubmit(t)
                                    }
                                    className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    {inlineReopenSubmitting
                                      ? "Reopening..."
                                      : "Confirm Reopen Ticket"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineReopenTicketId(null);
                                      setInlineReopenNotes("");
                                    }}
                                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
      <AgentProfileModal
        isOpen={agentProfileOpen}
        onClose={() => setAgentProfileOpen(false)}
        selectedAgentId={selectedProfileAgentId}
        onSelectAgentId={setSelectedProfileAgentId}
        allTickets={profileTickets}
        recordedByRole="QA"
        onAcknowledged={handleAcknowledged}
      />
      <ReopenTicketModal
        key={reopenTarget?.ticketId ?? "closed-reopen-modal"}
        isOpen={reopenTarget !== null}
        onClose={() => setReopenTarget(null)}
        ticket={reopenTarget}
        actorName={operatorName}
        actorRole="QA"
        onReopened={handleReopened}
      />
    </div>
  );
}

export default function DashboardIntakePage() {
  return (
    <React.Suspense fallback={null}>
      <DashboardIntakePageContent />
    </React.Suspense>
  );
}