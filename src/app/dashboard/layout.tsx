"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  ActiveOperatorProvider,
  useActiveOperator,
} from "@/components/ActiveOperatorProvider";
import {
  PulseSidePanel,
  type SeniorAdminSection,
} from "@/components/PulseSidePanel";
import {
  AgentProfileModal,
  type AgentTicketSummary,
} from "@/components/AgentProfileModal";
import { resolveDisplayRoleTitle } from "@/lib/accountScope";

interface RawAuditTicketRow {
  ticket_id: string;
  account_code?: string | null;
  account?: string | null;
  agent_name?: string | null;
  agent_id?: string | null;
  agent_tenure?: string | null;
  trigger_source?: string | null;
  issue_category?: string | null;
  priority_level?: string | null;
  ticket_status?: string | null;
  qa_notes?: string | null;
  created_at?: string | null;
  occurrence_number?: number | null;
  corrective_action_flag?: string | null;
  agent_acknowledged_at?: string | null;
  agent_acknowledged_by?: string | null;
  agent_acknowledgment_note?: string | null;
}

interface RawCoachingLogRow {
  id: number | string;
  ticket_id?: string | null;
  account_code?: string | null;
  account?: string | null;
  agent_name?: string | null;
  agent_id?: string | null;
  trainer_name?: string | null;
  coaching_status?: string | null;
  coaching_date?: string | null;
  next_coaching_session?: string | null;
  action_plan?: string | null;
  employee_commitment?: string | null;
  supervisor_commitment?: string | null;
  coaching_notes?: string | null;
  summary?: string | null;
  review_status?: string | null;
  reviewed_by?: string | null;
  created_at?: string | null;
}

const SENIOR_MANAGERS_LIST = [
  {
    name: "Mark Joseph Ignacio",
    roleTitle: "Senior Training Team Lead",
    scope: "Trainer coaching logs, SLAs, escalations & reviews",
  },
  {
    name: "John Borromeo",
    roleTitle: "Training Manager",
    scope: "Trainer coaching logs, SLAs, escalations & reviews",
  },
];

function isJoseLorenzoSenior(name?: string | null, roleLabel?: string | null): boolean {
  const n = (name || "").trim().toLowerCase();
  const r = (roleLabel || "").trim().toLowerCase();
  return n.includes("jose lorenzo") || n.includes("eusebio") || r.includes("senior manager");
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const [rawRole, setRawRole] = useState<string>("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [tickets, setTickets] = useState<RawAuditTicketRow[]>([]);
  const [coachingLogs, setCoachingLogs] = useState<RawCoachingLogRow[]>([]);

  const [agentProfileOpen, setAgentProfileOpen] = useState(false);
  const [selectedProfileAgentId, setSelectedProfileAgentId] = useState<string | null>(null);

  const [seniorSection, setSeniorSection] = useState<SeniorAdminSection>("none");
  const [selectedManagerName, setSelectedManagerName] = useState<string>(
    SENIOR_MANAGERS_LIST[0].name
  );
  const [selectedTrainerName, setSelectedTrainerName] = useState<string>("ALL");

  const operatorRole = (activeOperator as unknown as { role?: string } | null)?.role;

  const loadRoleAndUnread = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const resolvedRole = operatorRole || profile?.role || "";
    setRawRole(resolvedRole);

    const [{ data: notifRows }, { data: ticketRows }, { data: logRows }] =
      await Promise.all([
        supabase
          .from("qa_notifications")
          .select("id, is_read")
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("qa_audit_tickets")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("trainer_coaching_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

    if (notifRows) {
      const unread = notifRows.filter((n: { is_read?: boolean }) => !n.is_read).length;
      setUnreadCount(unread);
    }
    setTickets((ticketRows as RawAuditTicketRow[]) || []);
    setCoachingLogs((logRows as RawCoachingLogRow[]) || []);
  }, [operatorRole, supabase]);

  useEffect(() => {
    void loadRoleAndUnread();
  }, [loadRoleAndUnread, pathname]);

  useEffect(() => {
    const onOpenAgentProfiles = (event: Event) => {
      const customEvent = event as CustomEvent<{ agentId?: string }>;
      if (customEvent.detail?.agentId) {
        setSelectedProfileAgentId(customEvent.detail.agentId);
      }
      setSeniorSection("none");
      setAgentProfileOpen(true);
      void loadRoleAndUnread();
    };

    const onOpenSeniorSection = (event: Event) => {
      const customEvent = event as CustomEvent<{ section?: SeniorAdminSection }>;
      const next = customEvent.detail?.section || "none";
      setSeniorSection(next);
      if (next !== "none") {
        void loadRoleAndUnread();
      }
    };

    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    window.addEventListener("pulse:open-senior-section", onOpenSeniorSection);
    return () => {
      window.removeEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
      window.removeEventListener("pulse:open-senior-section", onOpenSeniorSection);
    };
  }, [loadRoleAndUnread]);

  const mappedTickets = useMemo<AgentTicketSummary[]>(() => {
    const fromAudits: AgentTicketSummary[] = tickets.map((row, idx) => ({
      ticketId: row.ticket_id || `TKT-${idx + 1}`,
      account: row.account_code || row.account || "General",
      agentName: row.agent_name || "Unassigned Agent",
      agentId: row.agent_id || row.agent_name || `AGENT-${idx + 1}`,
      agentTenure: row.agent_tenure || undefined,
      triggerSource: row.trigger_source || undefined,
      issueCategory: row.issue_category || "Process Error",
      priorityLevel: row.priority_level || "Medium",
      ticketStatus: row.ticket_status || "Open",
      qaNotes: row.qa_notes || undefined,
      createdAt: row.created_at || new Date().toISOString(),
      occurrenceNumber: row.occurrence_number || 1,
      correctiveActionFlag: row.corrective_action_flag || "Coaching",
      agentAcknowledgedAt: row.agent_acknowledged_at || null,
      agentAcknowledgedBy: row.agent_acknowledged_by || null,
      agentAcknowledgmentNote: row.agent_acknowledgment_note || null,
    }));

    if (fromAudits.length > 0) return fromAudits;

    return coachingLogs.map((log, idx) => ({
      ticketId: log.ticket_id || `LOG-${log.id || idx + 1}`,
      account: log.account_code || log.account || "General",
      agentName: log.agent_name || "Unassigned Agent",
      agentId: log.agent_id || log.agent_name || `AGENT-${idx + 1}`,
      issueCategory: log.coaching_status || "Coaching Log",
      priorityLevel: "Medium",
      ticketStatus: log.coaching_status || "Open",
      qaNotes: log.summary || log.coaching_notes || undefined,
      createdAt: log.created_at || new Date().toISOString(),
      occurrenceNumber: 1,
      correctiveActionFlag: "Coaching",
    }));
  }, [tickets, coachingLogs]);

  const trainerNames = useMemo(() => {
    const set = new Set<string>();
    for (const log of coachingLogs) {
      if (log.trainer_name?.trim()) set.add(log.trainer_name.trim());
    }
    return Array.from(set);
  }, [coachingLogs]);

  const filteredTrainerLogs = useMemo(() => {
    if (selectedTrainerName === "ALL") return coachingLogs;
    return coachingLogs.filter(
      (log) => (log.trainer_name || "").trim() === selectedTrainerName
    );
  }, [coachingLogs, selectedTrainerName]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const normalizedRole = (rawRole || "").trim().toLowerCase();
  const isRootQaManagerView = pathname === "/dashboard" && normalizedRole === "qa_manager";

  if (isRootQaManagerView) {
    return <>{children}</>;
  }

  const operatorDetails = activeOperator as
    | { role?: string; job_role?: string; job_title?: string }
    | null;
  const activeRoleLabel = resolveDisplayRoleTitle({
    email: activeOperator?.email || authEmail,
    fullName: activeOperator?.full_name,
    role: operatorDetails?.role || operatorDetails?.job_role || rawRole,
    jobTitle: activeOperator?.job_title || operatorDetails?.job_title,
  });

  const isSeniorManager = isJoseLorenzoSenior(
    activeOperator?.full_name,
    activeRoleLabel
  );

  const showTrainerSlaReport =
    pathname === "/dashboard/review" ||
    normalizedRole === "training_manager" ||
    normalizedRole === "training manager" ||
    normalizedRole === "senior_manager" ||
    normalizedRole === "senior manager" ||
    isSeniorManager;

  const isWorkspaceWithOwnAgentModal =
    normalizedRole === "qa_team_leader" ||
    pathname === "/dashboard/intake" ||
    pathname === "/dashboard/coaching";

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 dark:bg-slate-950">
      <PulseSidePanel
        activeRoleLabel={activeRoleLabel}
        unreadCount={unreadCount}
        isQaTeamLeader={normalizedRole === "qa_team_leader"}
        isSeniorManager={isSeniorManager}
        activeSeniorSection={seniorSection}
        onSelectSeniorSection={(section) => setSeniorSection(section)}
        showTrainerSlaReport={showTrainerSlaReport}
        onOpenTrainerSlaReport={() => setSeniorSection("none")}
        onOpenQaIntake={() =>
          window.dispatchEvent(new Event("pulse:open-qa-intake"))
        }
        onOpenAgentProfiles={() => {
          setSeniorSection("none");
          window.dispatchEvent(
            new CustomEvent("pulse:open-agent-profiles", {
              detail: { agentId: selectedProfileAgentId },
            })
          );
          if (!isWorkspaceWithOwnAgentModal) {
            setAgentProfileOpen(true);
          }
        }}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 min-w-0 overflow-y-auto p-6">
        {isSeniorManager && seniorSection === "managers" ? (
          <div className="max-w-6xl mx-auto space-y-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Senior Manager Admin View · Managers
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  Managers Directory &amp; Oversight
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Inspect manager profiles, coaching logs, and audit activity as {activeOperator?.full_name || "Jose Lorenzo Eusebio"}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeniorSection("none")}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                ← Back to Overview
              </button>
            </section>

            <div className="flex flex-wrap gap-2">
              {SENIOR_MANAGERS_LIST.map((mgr) => (
                <button
                  key={mgr.name}
                  type="button"
                  onClick={() => setSelectedManagerName(mgr.name)}
                  className={`rounded-xl border px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                    selectedManagerName === mgr.name
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-indigo-300"
                  }`}
                >
                  {mgr.name} · {mgr.roleTitle}
                </button>
              ))}
            </div>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <span className="inline-block rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                    {SENIOR_MANAGERS_LIST.find((m) => m.name === selectedManagerName)?.roleTitle ||
                      "Manager"}
                  </span>
                  <h3 className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
                    {selectedManagerName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {SENIOR_MANAGERS_LIST.find((m) => m.name === selectedManagerName)?.scope}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 font-semibold">
                    Tickets: {tickets.length}
                  </span>
                  <span className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 font-semibold">
                    Coaching Logs: {coachingLogs.length}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Recent Coaching Logs &amp; Reviews ({coachingLogs.length})
                </h4>
                {coachingLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No coaching logs available yet.</p>
                ) : (
                  coachingLogs.slice(0, 15).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {log.ticket_id || log.id}
                        </span>
                        <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold">
                          {log.review_status || log.coaching_status || "Logged"}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Agent: {log.agent_name || "Agent"} · Trainer: {log.trainer_name || "Trainer"}
                      </div>
                      {(log.action_plan || log.summary || log.coaching_notes) && (
                        <p className="text-slate-600 dark:text-slate-300">
                          {log.action_plan || log.summary || log.coaching_notes}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        ) : isSeniorManager && seniorSection === "trainers" ? (
          <div className="max-w-6xl mx-auto space-y-6">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Senior Manager Admin View · Trainers
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  Trainers Directory, Coaching Logs &amp; Actions
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  View all trainer profiles, coaching logs, action plans, and follow-ups across accounts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter by trainer"
                  value={selectedTrainerName}
                  onChange={(e) => setSelectedTrainerName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="ALL">All Trainers ({coachingLogs.length} logs)</option>
                  {trainerNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSeniorSection("none")}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  ← Back to Overview
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Trainer Coaching Logs ({filteredTrainerLogs.length})
              </h3>
              {filteredTrainerLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No trainer coaching logs found.</p>
              ) : (
                <div className="space-y-2.5">
                  {filteredTrainerLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {log.ticket_id || log.id}
                        </span>
                        <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold">
                          {log.coaching_status || "Coaching"} · {log.review_status || "Pending Review"}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Trainer: {log.trainer_name || "Trainer"} · Agent: {log.agent_name || "Agent"}
                      </div>
                      {log.action_plan && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong>Action Plan:</strong> {log.action_plan}
                        </p>
                      )}
                      {(log.coaching_notes || log.summary) && (
                        <p className="text-slate-500 dark:text-slate-400">
                          {log.coaching_notes || log.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          children
        )}
      </main>

      {!isWorkspaceWithOwnAgentModal && (
        <AgentProfileModal
          isOpen={agentProfileOpen}
          onClose={() => setAgentProfileOpen(false)}
          selectedAgentId={selectedProfileAgentId}
          onSelectAgentId={(agentId) => setSelectedProfileAgentId(agentId)}
          allTickets={mappedTickets}
          recordedByRole="Trainer"
          onAcknowledged={() => void loadRoleAndUnread()}
        />
      )}
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ActiveOperatorProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </ActiveOperatorProvider>
  );
}