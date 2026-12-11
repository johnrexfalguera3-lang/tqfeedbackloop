"use client";

import {
  exportQaTicketsToExcel,
  exportQaTicketsToPdf,
} from "@/lib/exportLogs";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import { RoleNotificationsFeed } from "@/components/RoleNotificationsFeed";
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
}

function mapRowToTicket(row: DbTicketRow): QaAuditTicket {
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
  };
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

export default function DashboardIntakePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [tickets, setTickets] = useState<QaAuditTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState<string>("qatestuser");
  const [roleLabel, setRoleLabel] = useState<string>("QA");
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [reopenTarget, setReopenTarget] =
    useState<ReopenableTicket | null>(null);
  const [focusedTicketId, setFocusedTicketId] = useState<string>("");

  useEffect(() => {
    const ticketId = new URLSearchParams(window.location.search).get("ticket");
    if (ticketId) {
      setFocusedTicketId(ticketId);
      window.requestAnimationFrame(() => {
        document
          .getElementById(`intake-ticket-${ticketId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }, []);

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
    if (profile?.role) {
      setRoleLabel(profile.role.toUpperCase());
    }

    const { data, error } = await supabase
      .from("qa_audit_tickets")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      setTickets((data as DbTicketRow[]).map(mapRowToTicket));
    }
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    loadSessionAndTickets();
  }, [loadSessionAndTickets]);

  const profileTickets = useMemo<AgentTicketSummary[]>(
    () =>
      tickets.map((ticket) => ({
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
    [tickets]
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

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleValidateTicket = async (ticketId: string) => {
    const { error } = await supabase
      .from("qa_audit_tickets")
      .update({ ticket_status: "Validated" })
      .eq("ticket_id", ticketId);

    if (!error) {
      const ticket = tickets.find((item) => item.ticketId === ticketId);
      setTickets((prev) =>
        prev.map((t) =>
          t.ticketId === ticketId ? { ...t, ticketStatus: "Validated" } : t
        )
      );
      if (ticket) {
        await notifyPulseEvent({
          eventType: "ticket_validated",
          ticketId,
          account: ticket.account,
          agentName: ticket.agentName,
          agentId: ticket.agentId,
          priorityLevel: ticket.priorityLevel,
          actorName: displayName,
          actorRole: "QA",
          headline: `Ticket Validated (${ticketId})`,
          summary: `QA ${displayName} validated coaching for ticket ${ticketId}.`,
          targetPath: "/dashboard/coaching",
          actionButtonLabel: "View Validated Ticket in Pulse",
        });
      }
    }
  };

  const handleSubmitTicket = async (
    input: NewQaAuditTicketInput
  ): Promise<QaAuditTicket> => {
    const year = new Date().getFullYear();
    const prefix = ACCOUNT_CODE[input.account];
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

    const ticketId = formatOptionBTicketId(input.account, maxSeq + 1, year);
    const createdAt = new Date().toISOString();
    const { ackDueAt, interventionDueAt } = computePriorityDeadlines(
      input.priorityLevel,
      createdAt
    );

    const { error: insertError } = await supabase
      .from("qa_audit_tickets")
      .insert({
        ticket_id: ticketId,
        account_code: prefix,
        agent_name: input.agentName,
        agent_id: input.agentId,
        agent_tenure: input.agentTenure,
        trigger_source: input.triggerSource,
        issue_category: input.issueCategory,
        priority_level: input.priorityLevel,
        call_reference: input.callReference,
        qa_notes: input.qaNotes,
        ticket_status: input.ticketStatus,
        unclosed_reason: input.unclosedReason || null,
        created_at: createdAt,
        ack_due_at: ackDueAt,
        intervention_due_at: interventionDueAt,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }

    const createdTicket: QaAuditTicket = {
      ...input,
      ticketId,
      createdAt,
      ackDueAt,
      interventionDueAt,
    };

    await notifyPulseEvent({
      eventType: "ticket_created",
      ticketId,
      account: input.account,
      agentName: input.agentName,
      agentId: input.agentId,
      priorityLevel: input.priorityLevel,
      actorName: displayName,
      actorRole: "QA",
      headline: `New QA Ticket Created (${ticketId}) — ${input.account}`,
      summary: `QA ${displayName} created ticket ${ticketId} for ${input.agentName} (${input.agentId}). Trainer: please acknowledge and submit the coaching log in Pulse.`,
      details: {
        "Trigger Source": input.triggerSource || "QA Audit",
        "Issue Category": input.issueCategory,
        "Urgent Coaching":
          input.priorityLevel === "High"
            ? "Yes (Immediate)"
            : "No",
        "QA Notes": input.qaNotes || "—",
      },
      targetPath: "/dashboard/coaching",
      actionButtonLabel: "Acknowledge & Log Coaching in Pulse",
    });

    await supabase.from("qa_notifications").insert({
      ticket_id: ticketId,
      coaching_status: "Open",
      message: `New QA ticket ${ticketId} created for ${input.agentName} (${input.agentId}). Trainer acknowledgement and coaching are required.`,
      target_role: "trainer",
      actor_name: displayName,
      is_read: false,
      created_at: createdAt,
    });

    setTickets((prev) => [createdTicket, ...prev]);
    return createdTicket;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/gicf-pulse-logo.png"
              alt="GICF Pulse"
              className="h-9 w-auto object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                Pulse
              </h1>
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
                TQ Feedback Loop
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <RoleNotificationsFeed roleLabel={roleLabel} viewerRole="qa" />
            <button
              type="button"
              onClick={() => {
                setSelectedAgentId(tickets[0]?.agentId || null);
                setProfileModalOpen(true);
              }}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
            >
              Agent Profiles
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Log QA audit findings and validate completed coaching interventions.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="text-xs font-medium text-slate-500">Role:</span>
            <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              {roleLabel}
            </span>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="border-b border-slate-100 pb-4 mb-6">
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

          <QaAuditIntakeForm onSubmitTicket={handleSubmitTicket} />
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Saved Tickets ({tickets.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Most recent QA audit submissions persisted in Supabase
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportQaTicketsToExcel(tickets)}
                disabled={tickets.length === 0}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition disabled:opacity-50"
              >
                Export Excel / Sheets
              </button>
              <button
                type="button"
                onClick={() => exportQaTicketsToPdf(tickets)}
                disabled={tickets.length === 0}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50"
              >
                Export PDF
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading tickets...</p>
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center">
              <p className="text-sm font-medium text-slate-600">
                No tickets logged yet.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Submit your first QA audit above to generate a ticket ID.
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
                  {tickets.map((t) => {
                    const rule = PRIORITY_MATRIX[t.priorityLevel];
                    return (
                      <tr
                        key={t.ticketId}
                        id={`intake-ticket-${t.ticketId}`}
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
                        <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                          {t.account}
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
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(
                              t.ticketStatus
                            )}`}
                          >
                            {t.ticketStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                          <div className="flex items-center gap-2">
                            {t.ticketStatus === "Closed" ? (
                              <button
                                type="button"
                                onClick={() => handleValidateTicket(t.ticketId)}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 transition"
                              >
                                Validate Coaching
                              </button>
                            ) : t.ticketStatus === "Validated" ? (
                              <span className="font-semibold text-emerald-700">
                                Validated ✓
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                Awaiting Trainer
                              </span>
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
      </main>
      <AgentProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        selectedAgentId={selectedAgentId}
        onSelectAgentId={setSelectedAgentId}
        allTickets={profileTickets}
        recordedByRole="QA"
        onAcknowledged={handleAcknowledged}
      />
      <ReopenTicketModal
        isOpen={reopenTarget !== null}
        onClose={() => setReopenTarget(null)}
        ticket={reopenTarget}
        actorName={displayName}
        actorRole="QA"
        onReopened={handleReopened}
      />
    </div>
  );
}