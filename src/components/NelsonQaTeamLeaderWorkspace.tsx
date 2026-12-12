"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";
import {
  CoordinatingCountersBar,
  QaRosterDrillDown,
} from "@/components/QaRosterDrillDown";
import { QaAuditIntakeForm } from "@/components/QaAuditIntakeForm";

interface TeamLeaderTicket {
  id: string;
  ticket_id: string;
  account_code?: string | null;
  account?: string | null;
  agent_name?: string | null;
  agent_id?: string | null;
  priority_level?: string | null;
  ticket_status?: string | null;
  issue_category?: string | null;
  qa_notes?: string | null;
  logged_by_name?: string | null;
  created_at?: string | null;
  occurrence_number?: number | null;
}

export function NelsonQaTeamLeaderWorkspace() {
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail } = useActiveOperator();

  const [tickets, setTickets] = useState<TeamLeaderTicket[]>([]);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [scopeMode, setScopeMode] = useState<"mine" | "all">("all");
  const [selectedSpecialist, setSelectedSpecialist] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const operatorName =
    activeOperator?.full_name?.trim() || "Nelson Juanerio";
  const operatorEmail =
    activeOperator?.email?.trim() ||
    authEmail?.trim() ||
    "Nelson.Juanerio@gicf.ph";

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("qa_audit_tickets")
        .select("*")
        .order("created_at", { ascending: false });
      if (!error) {
        setTickets((data as TeamLeaderTicket[]) || []);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    const openIntake = () => {
      setIntakeOpen(true);
      window.requestAnimationFrame(() => {
        document
          .getElementById("qa-audit-intake-form")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };
    window.addEventListener("pulse:open-qa-intake", openIntake);
    return () =>
      window.removeEventListener("pulse:open-qa-intake", openIntake);
  }, []);

  const visibleTickets = useMemo(() => {
    let result = tickets.filter((ticket) => {
      const account = (
        ticket.account_code ||
        ticket.account ||
        ""
      ).trim().toLowerCase();
      return (
        !account ||
        account === "philcare" ||
        account === "phc"
      );
    });

    if (scopeMode === "mine") {
      result = result.filter(
        (ticket) =>
          ticket.logged_by_name?.trim().toLowerCase() ===
          operatorName.toLowerCase()
      );
    }
    if (selectedSpecialist) {
      const target = selectedSpecialist.toLowerCase();
      result = result.filter((ticket) =>
        ticket.logged_by_name?.toLowerCase().includes(target)
      );
    }
    return result;
  }, [operatorName, scopeMode, selectedSpecialist, tickets]);

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let closed = 0;
    let reopened = 0;

    for (const ticket of visibleTickets) {
      const status = (ticket.ticket_status || "").trim().toLowerCase();
      if (status === "closed" || status === "validated") closed += 1;
      else if (
        status.includes("progress") ||
        status.includes("acknowledged") ||
        status.includes("validation")
      ) {
        inProgress += 1;
      } else open += 1;
      if (status === "reopened" || (ticket.occurrence_number ?? 1) > 1) {
        reopened += 1;
      }
    }
    return {
      reopenedCount: reopened,
      interventionCount: visibleTickets.filter((ticket) =>
        (ticket.issue_category || "").toLowerCase().includes("intervention")
      ).length,
      followUpCount: visibleTickets.filter((ticket) =>
        (ticket.ticket_status || "").toLowerCase().includes("progress")
      ).length,
    };
  }, [visibleTickets]);

  const openIntake = () => {
    setIntakeOpen(true);
    window.requestAnimationFrame(() => {
      document
        .getElementById("qa-audit-intake-form")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <div className="space-y-6">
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
          <button
            type="button"
            onClick={openIntake}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            {intakeOpen ? "Scroll to QA Audit Intake" : "Open QA Audit Intake"}
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScopeMode("mine")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                scopeMode === "mine"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              My Logs &amp; Activities
            </button>
            <button
              type="button"
              onClick={() => setScopeMode("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                scopeMode === "all"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              All Account Logs
            </button>
          </div>
          {selectedSpecialist && (
            <button
              type="button"
              onClick={() => setSelectedSpecialist(null)}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400"
            >
              Clear specialist filter
            </button>
          )}
        </div>
      </section>

      <QaRosterDrillDown
        viewerRole="qa_team_leader"
        viewerEmail={operatorEmail}
        selectedSpecialistName={selectedSpecialist}
        onSelectSpecialist={(name) => setSelectedSpecialist(name)}
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Counter label="Total Tickets" value={visibleTickets.length} />
        <Counter
          label="Open"
          value={
            visibleTickets.filter((ticket) =>
              ["open", "", "pending"].includes(
                (ticket.ticket_status || "open").trim().toLowerCase()
              )
            ).length
          }
        />
        <Counter
          label="Reopen #"
          value={counts.reopenedCount || 0}
        />
        <Counter
          label="Intervention #"
          value={counts.interventionCount || 0}
        />
      </section>

      <CoordinatingCountersBar counts={counts} />

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {statusMessage}
        </div>
      )}

      {intakeOpen && (
        <section
          id="qa-audit-intake-form"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                QA Audit Intake Form
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Log a PhilCare QA audit ticket.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIntakeOpen(false)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              Close Form
            </button>
          </div>
          <div className="mt-5">
            <QaAuditIntakeForm
              allowedAccounts={["PhilCare"]}
              onSubmitTicket={async (input) => {
                setStatusMessage("Saving audit ticket...");
                const generatedTicketId = `PHC-${new Date().getFullYear()}-${String(
                  tickets.length + 1
                ).padStart(4, "0")}`;
                const result = await supabase
                  .from("qa_audit_tickets")
                  .insert({
                    ticket_id: generatedTicketId,
                    account_code: "PHC",
                    account_name: "PhilCare",
                    agent_name: input.agentName,
                    agent_id: input.agentId,
                    agent_tenure: input.agentTenure,
                    trigger_source: input.triggerSource,
                    issue_category: input.issueCategory,
                    priority_level: input.priorityLevel,
                    call_reference: input.callReference,
                    qa_notes: input.qaNotes,
                    ticket_status: "Open",
                    logged_by_name: operatorName,
                    created_at: new Date().toISOString(),
                  })
                  .select()
                  .single();
                if (result.error) throw result.error;
                setStatusMessage(
                  `Ticket ${generatedTicketId} saved successfully.`
                );
                await loadTickets();
                return;
              }}
            />
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          PhilCare Audit Logs ({loading ? "..." : visibleTickets.length})
        </h2>
        {loading ? (
          <p className="mt-3 text-xs text-slate-500">Loading tickets...</p>
        ) : visibleTickets.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No PhilCare audit tickets found.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {visibleTickets.map((ticket) => (
              <div
                key={ticket.id}
                id={`ticket-row-${ticket.ticket_id}`}
                className="py-3 text-xs scroll-mt-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {ticket.ticket_id}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                    {ticket.ticket_status || "Open"}
                  </span>
                </div>
                <div className="mt-1 font-medium text-slate-800 dark:text-slate-100">
                  Agent: {ticket.agent_name || "Unassigned"} ·{" "}
                  {ticket.issue_category || "Process Error"} ·{" "}
                  {ticket.priority_level || "Medium"} priority
                </div>
                {ticket.qa_notes && (
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {ticket.qa_notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Counter({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="text-[11px] font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
        {value}
      </div>
    </div>
  );
}
