"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import { QaRosterDrillDown } from "@/components/QaRosterDrillDown";
import {
  InterventionLogEntry,
  QaSpecialistRosterItem,
  computeCoordinatingCounts,
  matchesQaSpecialist,
} from "@/lib/philcareWorkflow";

interface WorkspaceTicketRecord {
  id: string;
  ticket_id: string;
  account: string;
  agent_name: string;
  agent_id: string;
  agent_tenure: string;
  trigger_source: string;
  issue_category: string;
  priority_level: string;
  ticket_status: string;
  call_reference?: string | null;
  qa_notes?: string | null;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  pending_reason?: string | null;
  logged_by_name?: string | null;
  occurrence_number?: number | null;
  created_at: string;
}

interface WorkspaceNotificationItem {
  id: string;
  title: string;
  message: string;
  ticket_id?: string | null;
  created_at: string;
  read?: boolean;
}

const ACCOUNTS = [
  "Philcare",
  "AMC",
  "Amber",
  "Healthway",
  "Lazada PSC",
  "Miravia",
  "SPAVI",
  "Watsons (L4)",
  "Yakap",
] as const;

const PRIORITY_GUIDANCE: Record<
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

function getUnclosedStatusIndicator(ticket: WorkspaceTicketRecord): string | null {
  const status = (ticket.ticket_status || "").trim();
  const lower = status.toLowerCase();

  if (lower === "closed" || lower === "validated") {
    return null;
  }

  if (ticket.pending_reason && ticket.pending_reason.trim().length > 0) {
    return ticket.pending_reason.trim();
  }

  if (!ticket.acknowledged_at) {
    return "Unacknowledged / Pending — assigned QA or Trainer has not acknowledged or submitted a log yet (e.g., on leave, absent, or unavailable).";
  }

  if (lower.includes("progress") || lower.includes("pending") || lower.includes("reopen")) {
    return `Pending completion (${status || "Open"}) — awaiting coaching log, intervention update, or validation.`;
  }

  return `Unclosed (${status || "Open"}) — pending acknowledgement or action.`;
}

function classifyStatusBucket(
  status?: string | null
): "open" | "in_progress" | "closed" | "reopened" {
  const s = (status || "").trim().toLowerCase();
  if (s === "closed" || s === "validated") return "closed";
  if (s === "reopened") return "reopened";
  if (
    s.includes("progress") ||
    s.includes("acknowledged") ||
    s.includes("intervention") ||
    s.includes("validation")
  ) {
    return "in_progress";
  }
  return "open";
}

export function NelsonQaTeamLeaderWorkspace() {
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
  const [intakeOpen, setIntakeOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [agentProfilesOpen, setAgentProfilesOpen] = useState<boolean>(false);
  const [selectedAgentName, setSelectedAgentName] = useState<string | null>(null);
  const [selectedSpecialist, setSelectedSpecialist] =
    useState<QaSpecialistRosterItem | null>(null);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);

  const [tickets, setTickets] = useState<WorkspaceTicketRecord[]>([]);
  const [interventionLogs, setInterventionLogs] = useState<
    InterventionLogEntry[]
  >([]);
  const [notifications, setNotifications] = useState<WorkspaceNotificationItem[]>(
    []
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // QA Audit Intake Form state (no extra text input for unclosed reason)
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

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: ticketRows, error: ticketError } = await supabase
        .from("qa_audit_tickets")
        .select("*")
        .order("created_at", { ascending: false });

      if (!ticketError && Array.isArray(ticketRows)) {
        setTickets(ticketRows as WorkspaceTicketRecord[]);
      }

      const { data: intRows, error: intError } = await supabase
        .from("qa_intervention_logs")
        .select("*");

      if (!intError && Array.isArray(intRows)) {
        setInterventionLogs(intRows as InterventionLogEntry[]);
      }

      const { data: notifRows, error: notifError } = await supabase
        .from("qa_notifications")
        .select("*")
        .order("created_at", { ascending: false });

      if (!notifError && Array.isArray(notifRows)) {
        setNotifications(notifRows as WorkspaceNotificationItem[]);
      } else {
        setNotifications([]);
      }
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Listen to side-panel events: QA Audit Intake, Agent Profiles, and Notifications
  useEffect(() => {
    const onOpenIntake = () => {
      setIntakeOpen(true);
      window.requestAnimationFrame(() => {
        document
          .getElementById("qa-audit-intake-section")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };

    const onOpenAgentProfiles = () => {
      setAgentProfilesOpen(true);
      window.requestAnimationFrame(() => {
        document
          .getElementById("qa-agent-profiles-panel")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };

    const onOpenNotifications = () => {
      setNotificationsOpen((prev) => !prev);
      window.requestAnimationFrame(() => {
        document
          .getElementById("qa-notifications-panel")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };

    window.addEventListener("pulse:open-qa-intake", onOpenIntake);
    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    window.addEventListener("pulse:open-notifications", onOpenNotifications);

    return () => {
      window.removeEventListener("pulse:open-qa-intake", onOpenIntake);
      window.removeEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
      window.removeEventListener("pulse:open-notifications", onOpenNotifications);
    };
  }, []);

  const visibleTickets = useMemo(() => {
    const philcareScoped = tickets.filter((t) => {
      const acc = (t.account || "").trim().toLowerCase();
      return !acc || acc === "philcare";
    });

    let scoped = philcareScoped;
    if (scopeMode === "mine") {
      const lowerName = operatorName.toLowerCase();
      scoped = philcareScoped.filter(
        (t) => (t.logged_by_name || "").trim().toLowerCase() === lowerName
      );
    }

    if (selectedSpecialist) {
      scoped = scoped.filter((t) =>
        matchesQaSpecialist(t.logged_by_name, selectedSpecialist)
      );
    }

    return scoped;
  }, [tickets, scopeMode, operatorName, selectedSpecialist]);

  // Single source of truth for the single summary counter row
  const summaryCounts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;
    let reopenedTickets = 0;

    for (const t of visibleTickets) {
      const bucket = classifyStatusBucket(t.ticket_status);
      if (bucket === "closed") closed += 1;
      else if (bucket === "in_progress") inProgress += 1;
      else open += 1;

      if (bucket === "reopened" || (t.occurrence_number ?? 1) > 1) {
        reopenedTickets += 1;
      }
    }

    const visibleIds = new Set(visibleTickets.map((t) => t.ticket_id));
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

  // Group audited agents and their tickets for the Agent Profiles view
  const auditedAgents = useMemo(() => {
    const map = new Map<
      string,
      {
        agentName: string;
        agentId: string;
        account: string;
        tickets: WorkspaceTicketRecord[];
      }
    >();

    for (const t of visibleTickets) {
      const key = `${(t.agent_name || "Unknown Agent").trim()}::${(
        t.agent_id || ""
      ).trim()}`;
      const existing = map.get(key);
      if (existing) {
        existing.tickets.push(t);
      } else {
        map.set(key, {
          agentName: t.agent_name || "Unknown Agent",
          agentId: t.agent_id || "—",
          account: t.account || "Philcare",
          tickets: [t],
        });
      }
    }

    return Array.from(map.values());
  }, [visibleTickets]);

  const activeAgentProfile = useMemo(() => {
    if (!auditedAgents.length) return null;
    if (!selectedAgentName) return auditedAgents[0];
    return (
      auditedAgents.find((a) => a.agentName === selectedAgentName) ||
      auditedAgents[0]
    );
  }, [auditedAgents, selectedAgentName]);

  const handleAcknowledgeAgentTicket = (ticketId: string) => {
    const nowIso = new Date().toISOString();
    setTickets((prev) =>
      prev.map((t) =>
        t.ticket_id === ticketId
          ? {
              ...t,
              acknowledged_at: nowIso,
              acknowledged_by: t.agent_name,
            }
          : t
      )
    );
    setStatusMessage(`Acknowledgment recorded for ticket ${ticketId}.`);
  };

  const handleResetTestRecords = async () => {
    setStatusMessage(null);
    setSelectedSpecialist(null);
    setScopeMode("all");
    await loadWorkspaceData();
    setStatusMessage("Refreshed workspace logs and cleared specialist filter.");
  };

  const handleCreateAuditTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentName.trim()) {
      setStatusMessage("Please enter Agent Name before creating a QA ticket.");
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);

    const nowIso = new Date().toISOString();
    const seq = String(tickets.length + 1).padStart(4, "0");
    const generatedId = `PHC-${new Date().getFullYear()}-${seq}`;

    const newTicket: WorkspaceTicketRecord = {
      id: `${Date.now()}`,
      ticket_id: generatedId,
      account,
      agent_name: agentName.trim(),
      agent_id: agentId.trim() || "PHC-AGENT",
      agent_tenure: agentTenure,
      trigger_source: triggerSource,
      issue_category: issueCategory,
      priority_level: priorityLevel,
      ticket_status: ticketStatus,
      call_reference: callReference.trim() || null,
      qa_notes: qaNotes.trim() || null,
      acknowledged_at: null,
      acknowledged_by: null,
      pending_reason: null,
      logged_by_name: operatorName,
      occurrence_number: 1,
      created_at: nowIso,
    };

    try {
      const { data, error } = await supabase
        .from("qa_audit_tickets")
        .insert({
          ticket_id: generatedId,
          account,
          agent_name: newTicket.agent_name,
          agent_id: newTicket.agent_id,
          agent_tenure: newTicket.agent_tenure,
          trigger_source: newTicket.trigger_source,
          issue_category: newTicket.issue_category,
          priority_level: newTicket.priority_level,
          ticket_status: newTicket.ticket_status,
          call_reference: newTicket.call_reference,
          qa_notes: newTicket.qa_notes,
          logged_by_name: operatorName,
          created_at: nowIso,
        })
        .select()
        .single();

      if (!error && data) {
        setTickets((prev) => [data as WorkspaceTicketRecord, ...prev]);
      } else {
        setTickets((prev) => [newTicket, ...prev]);
      }

      setAgentName("");
      setAgentId("");
      setCallReference("");
      setQaNotes("");
      setExpandedTicketId(generatedId);
      setStatusMessage(`Created QA ticket ${generatedId} for ${newTicket.agent_name}.`);
    } catch {
      setTickets((prev) => [newTicket, ...prev]);
      setExpandedTicketId(generatedId);
      setStatusMessage(`Created QA ticket ${generatedId}.`);
    } finally {
      setSubmitting(false);
    }
  };

  const activeGuidance =
    PRIORITY_GUIDANCE[priorityLevel] ?? PRIORITY_GUIDANCE.Medium;

  return (
    <div className="space-y-6">
      {/* 1. Top Session Banner (No redundant Role badge, no extra Scroll button) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              QA Team Leader Workspace
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              Welcome, {operatorName}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              PhilCare QA audit intake and specialist oversight ({operatorEmail})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResetTestRecords()}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Reset Test Records
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScopeMode("mine")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                scopeMode === "mine"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              My Logs &amp; Activities
            </button>
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                scopeMode === "all"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              All Account Logs
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            Viewing as <strong className="text-slate-800 dark:text-slate-200">{operatorName}</strong>
            {selectedSpecialist ? ` · Specialist: ${selectedSpecialist.name}` : ""}
          </div>
        </div>
      </section>

      {/* Notifications Drawer/Panel (only renders items that actually exist; no fake "1" badge) */}
      {notificationsOpen && (
        <section
          id="qa-notifications-panel"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Notifications ({notifications.length})
            </h2>
            <button
              type="button"
              onClick={() => setNotificationsOpen(false)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No notifications right now.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {n.title}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {n.message}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Agent Profiles Panel (opened via side panel "Agent Profiles") */}
      {agentProfilesOpen && (
        <section
          id="qa-agent-profiles-panel"
          className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm dark:border-indigo-900 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Agent Profiles &amp; Audit Threads ({auditedAgents.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Inspect audited agents, ticket IDs, ticket statuses, and audit/coaching acknowledgments.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAgentProfilesOpen(false)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Close Profiles
            </button>
          </div>

          {auditedAgents.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No audited agent records available yet. Create a QA ticket to view agent threads.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-2">
                {auditedAgents.map((agent) => {
                  const isActive = activeAgentProfile?.agentName === agent.agentName;
                  return (
                    <button
                      key={`${agent.agentName}-${agent.agentId}`}
                      type="button"
                      onClick={() => setSelectedAgentName(agent.agentName)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        isActive
                          ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40"
                          : "border-slate-200 hover:bg-slate-50 dark:border-slate-800"
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {agent.agentName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        ID: {agent.agentId} · {agent.account} · {agent.tickets.length} ticket(s)
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeAgentProfile && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 md:col-span-2 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {activeAgentProfile.agentName} ({activeAgentProfile.agentId})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Account: {activeAgentProfile.account}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeAgentProfile.tickets.map((t) => (
                      <div
                        key={t.id || t.ticket_id}
                        className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-indigo-700 dark:text-indigo-400">
                            {t.ticket_id}
                          </span>
                          <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200">
                            {t.ticket_status || "Open"}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-700 dark:text-slate-300">
                          Category: {t.issue_category} · Priority: {t.priority_level}
                        </div>
                        {t.qa_notes && (
                          <div className="mt-1 text-slate-600 dark:text-slate-400">
                            Notes: {t.qa_notes}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px]">
                          <span className="text-slate-600 dark:text-slate-400">
                            {t.acknowledged_at
                              ? `Acknowledged by ${t.acknowledged_by || t.agent_name}`
                              : "Pending Agent Acknowledgment"}
                          </span>
                          {!t.acknowledged_at && (
                            <button
                              type="button"
                              onClick={() => handleAcknowledgeAgentTicket(t.ticket_id)}
                              className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              Record Agent Acknowledgment
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. Assigned QA Specialist Roster (PhilCare) */}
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

      {/* 3. Single Live Summary Counter Row (Duplicate counter strip removed) */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">
            Total Tickets
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summaryCounts.totalTickets}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Open</div>
          <div className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400">
            {summaryCounts.open}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">
            In Progress
          </div>
          <div className="mt-1 text-xl font-bold text-indigo-700 dark:text-indigo-400">
            {summaryCounts.inProgress}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Closed</div>
          <div className="mt-1 text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {summaryCounts.closed}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">
            Reopen #
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summaryCounts.reopenCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">
            Intervention #
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summaryCounts.interventionCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">
            Follow-Up #
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {summaryCounts.followUpCount}
          </div>
        </div>
      </section>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {statusMessage}
        </div>
      )}

      {/* 4. QA Audit Intake Form — Opened via Side Panel, with Close Form button when nothing to audit */}
      {intakeOpen && (
        <section
          id="qa-audit-intake-section"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                QA Audit Intake Form
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Log a PhilCare QA audit ticket (&lt;ACCT&gt;-YYYY-NNNN).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIntakeOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Close Form
            </button>
          </div>

          <form
            onSubmit={(e) => void handleCreateAuditTicket(e)}
            className="mt-5 space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Account *
                </label>
                <select
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {ACCOUNTS.map((acc) => (
                    <option key={acc} value={acc}>
                      {acc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Agent Tenure *
                </label>
                <select
                  value={agentTenure}
                  onChange={(e) => setAgentTenure(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Regular">Regular</option>
                  <option value="New Hire / Nesting">New Hire / Nesting</option>
                  <option value="Probationary">Probationary</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Agent Name *
                </label>
                <input
                  type="text"
                  required
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="e.g., Juan Dela Cruz"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Agent ID *
                </label>
                <input
                  type="text"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  placeholder="e.g., 2026070051"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Trigger Source *
                </label>
                <select
                  value={triggerSource}
                  onChange={(e) => setTriggerSource(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Issue Category *
                </label>
                <select
                  value={issueCategory}
                  onChange={(e) => setIssueCategory(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Priority Level *
                </label>
                <select
                  value={priorityLevel}
                  onChange={(e) => setPriorityLevel(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Ticket Status *
                </label>
                <select
                  value={ticketStatus}
                  onChange={(e) => setTicketStatus(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Open">Open</option>
                  <option value="Ticket Acknowledged">Ticket Acknowledged</option>
                  <option value="Ticket In Progress">Ticket In Progress</option>
                  <option value="Closed">Closed</option>
                  <option value="Validated">Validated</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wide text-slate-900">
                  {priorityLevel.toUpperCase()} PRIORITY — TRAINING INTERVENTION GUIDE
                </span>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium">
                    Ack TAT: {activeGuidance.ackTat}
                  </span>
                  <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium">
                    Intervention TAT: {activeGuidance.interventionTat}
                  </span>
                </div>
              </div>
              <p className="mt-2">
                <strong>Requirement:</strong> {activeGuidance.requirement}
              </p>
              <p className="mt-1">
                <strong>Recommended Action:</strong> {activeGuidance.action}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Call Reference (Call ID, if available)
              </label>
              <input
                type="text"
                value={callReference}
                onChange={(e) => setCallReference(e.target.value)}
                placeholder="Call ID or N/A"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                QA Notes *
              </label>
              <textarea
                rows={3}
                value={qaNotes}
                onChange={(e) => setQaNotes(e.target.value)}
                placeholder="Audit observations and coaching focus areas..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIntakeOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel / Close Form
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? "Creating Ticket..." : "Create QA Ticket"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 5. PhilCare Audit Logs with Clickable Ticket ID, Full Details & Unclosed/Pending Indicator */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            PhilCare Audit Logs ({visibleTickets.length})
          </h2>
          {!intakeOpen && (
            <button
              type="button"
              onClick={() => setIntakeOpen(true)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              + Log QA Audit
            </button>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-xs text-slate-500">Loading PhilCare audit logs...</p>
        ) : visibleTickets.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            No PhilCare audit logs found for the current selection.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {visibleTickets.map((ticket) => {
              const isExpanded = expandedTicketId === ticket.ticket_id;
              const unclosedIndicator = getUnclosedStatusIndicator(ticket);

              return (
                <div
                  key={ticket.id || ticket.ticket_id}
                  className="rounded-xl border border-slate-200 p-4 transition dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTicketId(isExpanded ? null : ticket.ticket_id)
                      }
                      className="cursor-pointer text-left text-xs font-bold text-indigo-700 hover:underline dark:text-indigo-400"
                    >
                      {ticket.ticket_id}
                    </button>

                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {ticket.ticket_status || "Open"}
                    </span>
                  </div>

                  <div className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    Agent: <strong>{ticket.agent_name}</strong> ({ticket.agent_id}) ·{" "}
                    {ticket.issue_category} · {ticket.priority_level} priority
                  </div>

                  {ticket.qa_notes && (
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {ticket.qa_notes}
                    </div>
                  )}

                  {/* Read-only Unclosed / Pending status indicator (not an extra text box) */}
                  {unclosedIndicator && (
                    <div
                      role="status"
                      className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    >
                      <strong>Unclosed / Pending Status:</strong>{" "}
                      {unclosedIndicator}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <div>
                        <strong>Account:</strong> {ticket.account} ·{" "}
                        <strong>Tenure:</strong> {ticket.agent_tenure} ·{" "}
                        <strong>Trigger:</strong> {ticket.trigger_source}
                      </div>
                      <div>
                        <strong>Call Reference:</strong>{" "}
                        {ticket.call_reference || "N/A"} ·{" "}
                        <strong>Logged By:</strong>{" "}
                        {ticket.logged_by_name || operatorName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Created: {new Date(ticket.created_at).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}