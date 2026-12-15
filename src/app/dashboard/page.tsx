"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import { PulseSidePanel, QaManagerSection } from "@/components/PulseSidePanel";
import {
  QaAuditRecordItem,
  QaCoachingLogItem,
  QaManagerWorkspace,
} from "@/components/QaManagerWorkspace";
import { AgentProfileModal, AgentTicketSummary } from "@/components/AgentProfileModal";
import { resolveDisplayRoleTitle } from "@/lib/accountScope";

type ManagerAuditRecord = QaAuditRecordItem & {
  agent_tenure?: string;
  trigger_source?: string;
  occurrence_number?: number;
  corrective_action_flag?: string;
  agent_acknowledged_at?: string | null;
  agent_acknowledged_by?: string | null;
  agent_acknowledgment_note?: string | null;
};

export default function DashboardPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const [displayName, setDisplayName] = useState("Rhenjie Tabinas");
  const [role, setRole] = useState<string>("");
  const [activeSection, setActiveSection] = useState<QaManagerSection>("audits");
  const [audits, setAudits] = useState<ManagerAuditRecord[]>([]);
  const [coachingLogs, setCoachingLogs] = useState<QaCoachingLogItem[]>([]);
  const [agentProfileOpen, setAgentProfileOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const operatorRole = (activeOperator as unknown as { role?: string } | null)?.role;

  const loadSessionAndAudits = useCallback(async () => {
    setLoading(true);
    try {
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

      const resolvedRole = (operatorRole || profile?.role || "")
        .trim()
        .toLowerCase();
      const email = (
        activeOperator?.email ||
        profile?.email ||
        authEmail ||
        user.email ||
        ""
      )
        .trim()
        .toLowerCase();

      setRole(resolvedRole);
      setDisplayName(
        activeOperator?.full_name || profile?.full_name || user.email || "User"
      );

      const isTrainingManagement =
        email === "john.borromeo@gicf.ph" ||
        email === "joselorenzo.eusebio@gicf.ph" ||
        email === "mark.ignacio@gicf.ph" ||
        resolvedRole === "training_manager" ||
        resolvedRole === "senior_manager" ||
        resolvedRole === "manager";

      if (isTrainingManagement) {
        router.replace("/dashboard/review");
        return;
      }

      if (
        resolvedRole === "qa" ||
        resolvedRole === "qa_team_leader" ||
        resolvedRole === "qa_specialist"
      ) {
        router.replace("/dashboard/intake");
        return;
      }

      if (resolvedRole === "trainer") {
        router.replace("/dashboard/coaching");
        return;
      }

      const [ticketResult, coachingResult] = await Promise.all([
        supabase
          .from("qa_audit_tickets")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("trainer_coaching_logs")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      const ticketRows = ticketResult.data || [];

      const mapped: ManagerAuditRecord[] = (ticketRows || []).map(
        (row: Record<string, unknown>, index: number) => {
          const prioRaw = String(row.priority_level || "Medium");
          const priorityLevel: "Low" | "Medium" | "High" =
            prioRaw === "High" || prioRaw === "Low" ? prioRaw : "Medium";

          return {
            id: String(row.id || row.ticket_id || `audit-${index}`),
            ticket_id: String(row.ticket_id || `AUD-${index + 1}`),
            account: String(row.account_name || row.account_code || "PhilCare"),
            agent_name: String(row.agent_name || "Unassigned Agent"),
            agent_id: row.agent_id ? String(row.agent_id) : undefined,
            agent_tenure: row.agent_tenure ? String(row.agent_tenure) : undefined,
            trigger_source: row.trigger_source ? String(row.trigger_source) : undefined,
            qa_name: String(
              row.logged_by_name || row.qa_name || row.created_by_name || "QA Specialist"
            ),
            qa_email: row.qa_email ? String(row.qa_email) : null,
            loggedByName: row.logged_by_name ? String(row.logged_by_name) : null,
            actorName: row.actor_name ? String(row.actor_name) : null,
            submittedBy: row.submitted_by ? String(row.submitted_by) : null,
            createdByName: row.created_by_name ? String(row.created_by_name) : null,
            qa_role: row.qa_role ? String(row.qa_role) : "QA",
            priority_level: priorityLevel,
            finding_category: String(
              row.issue_category || row.finding_category || "Process Error"
            ),
            ticket_status: String(row.ticket_status || "Open"),
            trainer_response: row.trainer_notes ? String(row.trainer_notes) : undefined,
            qa_notes: row.qa_notes ? String(row.qa_notes) : undefined,
            created_at: String(row.created_at || new Date().toISOString()),
            occurrence_number:
              typeof row.occurrence_number === "number"
                ? row.occurrence_number
                : undefined,
            corrective_action_flag: row.corrective_action_flag
              ? String(row.corrective_action_flag)
              : undefined,
            agent_acknowledged_at: row.agent_acknowledged_at
              ? String(row.agent_acknowledged_at)
              : null,
            agent_acknowledged_by: row.agent_acknowledged_by
              ? String(row.agent_acknowledged_by)
              : null,
            agent_acknowledgment_note: row.agent_acknowledgment_note
              ? String(row.agent_acknowledgment_note)
              : null,
            is_manager_review: Boolean(row.is_manager_review),
          };
        }
      );

      setAudits(mapped);

      const mappedLogs: QaCoachingLogItem[] = (
        coachingResult.error ? [] : coachingResult.data || []
      ).map((row: Record<string, unknown>, index: number) => ({
        id: String(row.id || `log-${index}`),
        ticket_id: row.ticket_id ? String(row.ticket_id) : undefined,
        account: row.account_name
          ? String(row.account_name)
          : row.account_code
            ? String(row.account_code)
            : undefined,
        agent_name: row.agent_name ? String(row.agent_name) : undefined,
        trainer_name: row.trainer_name
          ? String(row.trainer_name)
          : row.logged_by_name
            ? String(row.logged_by_name)
            : undefined,
        trainerName: row.trainer_name
          ? String(row.trainer_name)
          : row.logged_by_name
            ? String(row.logged_by_name)
            : null,
        qa_name: row.qa_name ? String(row.qa_name) : undefined,
        qa_email: row.qa_email ? String(row.qa_email) : undefined,
        loggedByName: row.logged_by_name ? String(row.logged_by_name) : null,
        actorName: row.actor_name ? String(row.actor_name) : null,
        submittedBy: row.submitted_by ? String(row.submitted_by) : null,
        createdByName: row.created_by_name ? String(row.created_by_name) : null,
        coaching_status: row.coaching_status
          ? String(row.coaching_status)
          : undefined,
        summary: row.summary
          ? String(row.summary)
          : row.coaching_notes
            ? String(row.coaching_notes)
            : undefined,
        created_at: row.created_at ? String(row.created_at) : undefined,
      }));
      setCoachingLogs(mappedLogs);
    } finally {
      setLoading(false);
    }
  }, [activeOperator, authEmail, operatorRole, router, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSessionAndAudits();
  }, [loadSessionAndAudits]);

  useEffect(() => {
    const onOpenAgentProfiles = (event: Event) => {
      const customEvent = event as CustomEvent<{ agentId?: string }>;
      if (customEvent.detail?.agentId) {
        setSelectedAgentId(customEvent.detail.agentId);
      }
      setAgentProfileOpen(true);
    };

    window.addEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    return () => {
      window.removeEventListener("pulse:open-agent-profiles", onOpenAgentProfiles);
    };
  }, []);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleCreateAuditReview = async (input: {
    ticketId: string;
    account: string;
    agentName: string;
    priorityLevel: "Low" | "Medium" | "High";
    findingCategory: string;
    ticketStatus: string;
    qaNotes: string;
    reportedToSeniorManager: boolean;
  }) => {
    const generatedId =
      input.ticketId ||
      `QAR-${new Date().getFullYear()}-${String(audits.length + 1).padStart(4, "0")}`;

    const newItem: ManagerAuditRecord = {
      id: `local-${Date.now()}`,
      ticket_id: generatedId,
      account: input.account,
      agent_name: input.agentName,
      qa_name: displayName,
      qa_role: "QA Manager",
      priority_level: input.priorityLevel,
      finding_category: input.findingCategory,
      ticket_status: input.ticketStatus,
      qa_notes: input.qaNotes,
      created_at: new Date().toISOString(),
      is_manager_review: true,
      reported_to_senior_manager: input.reportedToSeniorManager,
      senior_manager_name: input.reportedToSeniorManager
        ? "Jose Lorenzo Eusebio"
        : undefined,
    };

    if (input.reportedToSeniorManager) {
      await supabase.from("qa_audit_tickets").insert({
        ticket_id: generatedId,
        account_name: input.account,
        agent_name: input.agentName,
        priority_level: input.priorityLevel,
        issue_category: input.findingCategory,
        ticket_status: input.ticketStatus,
        qa_notes: input.qaNotes,
        logged_by_name: displayName,
      });
      setAudits((prev) => [newItem, ...prev]);
    }
  };

  const handleAcknowledged = (
    ticketId: string,
    acknowledgedAt: string,
    acknowledgedBy: string,
    note: string
  ) => {
    setAudits((previous) =>
      previous.map((item) =>
        item.ticket_id === ticketId
          ? {
              ...item,
              agent_acknowledged_at: acknowledgedAt,
              agent_acknowledged_by: acknowledgedBy,
              agent_acknowledgment_note: note || null,
            }
          : item
      )
    );
  };

  const profileTickets: AgentTicketSummary[] = useMemo(() => {
    return audits.map((item) => ({
      ticketId: item.ticket_id,
      account: item.account,
      agentName: item.agent_name,
      agentId: item.agent_id || item.agent_name,
      agentTenure: item.agent_tenure,
      triggerSource: item.trigger_source,
      priorityLevel: item.priority_level,
      issueCategory: item.finding_category,
      ticketStatus: item.ticket_status,
      createdAt: item.created_at,
      qaNotes: item.qa_notes || "",
      occurrenceNumber: item.occurrence_number,
      correctiveActionFlag: item.corrective_action_flag,
      agentAcknowledgedAt: item.agent_acknowledged_at,
      agentAcknowledgedBy: item.agent_acknowledged_by,
      agentAcknowledgmentNote: item.agent_acknowledgment_note,
    }));
  }, [audits]);

  if (loading && !role) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6 text-sm text-slate-500">
        Loading Pulse dashboard...
      </div>
    );
  }

  const roleTitle = resolveDisplayRoleTitle({
    email: activeOperator?.email || authEmail,
    fullName: activeOperator?.full_name || displayName,
    role,
    jobTitle: activeOperator?.job_title,
  });

  return (
    <div
      className={
        role === "qa_manager"
          ? "min-h-screen flex bg-slate-50 dark:bg-slate-950"
          : "min-h-screen bg-slate-50 dark:bg-slate-950"
      }
    >
      {role === "qa_manager" && (
        <PulseSidePanel
          activeRoleLabel={roleTitle}
          isQaManager
          activeManagerSection={activeSection}
          onSelectManagerSection={(sec) => setActiveSection(sec)}
          onOpenAgentProfiles={() => setAgentProfileOpen(true)}
          onSignOut={handleSignOut}
        />
      )}

      <main className={role === "qa_manager" ? "flex-1 min-w-0" : "min-h-screen"}>
        {role === "qa_manager" ? (
          <QaManagerWorkspace
            activeSection={activeSection}
            displayName={displayName}
            audits={audits}
            coachingLogs={coachingLogs}
            onCreateAuditReview={handleCreateAuditReview}
          />
        ) : (
          <div className="p-6 max-w-4xl mx-auto">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Active Session
              </p>
              <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">
                Welcome, {displayName}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Role: {roleTitle}
              </p>
            </div>
          </div>
        )}
      </main>

      <AgentProfileModal
        isOpen={agentProfileOpen}
        onClose={() => setAgentProfileOpen(false)}
        selectedAgentId={selectedAgentId}
        onSelectAgentId={(agentId) => setSelectedAgentId(agentId)}
        allTickets={profileTickets}
        recordedByRole="QA"
        onAcknowledged={handleAcknowledged}
      />
    </div>
  );
}