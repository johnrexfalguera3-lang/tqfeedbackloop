"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface TicketThreadHistoryItem {
  id: string;
  entryType: string;
  occurrenceNumber: number;
  actorName: string;
  actorRole: string;
  notes: string;
  createdAt: string;
}

export interface AgentTicketSummary {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  agentTenure?: string;
  triggerSource?: string;
  issueCategory: string;
  priorityLevel: string;
  ticketStatus: string;
  qaNotes?: string;
  createdAt: string;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgedBy?: string | null;
  agentAcknowledgmentNote?: string | null;
  threadHistory?: TicketThreadHistoryItem[];
}

interface AgentCoachingLogItem {
  id: number;
  ticket_id: string;
  trainer_name: string;
  coaching_status: string;
  coaching_date: string;
  next_coaching_session: string | null;
  action_plan: string;
  employee_commitment: string;
  supervisor_commitment: string;
  coaching_notes: string;
  review_status?: string | null;
  polish_suggestions?: string | null;
  follow_up_required?: boolean | null;
  follow_up_details?: string | null;
}

interface TicketThreadEntryItem {
  id: number | string;
  ticket_id: string;
  entry_type: string;
  occurrence_number: number;
  actor_name: string;
  actor_role: string;
  summary: string;
  corrective_action_flag?: string | null;
  created_at: string;
}

export interface AgentProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAgentId: string | null;
  onSelectAgentId: (agentId: string) => void;
  allTickets: AgentTicketSummary[];
  recordedByRole: "QA" | "Trainer" | "Manager";
  onSendAcknowledgmentEmail?: (input: {
    agentId: string;
    agentName: string;
    agentEmail: string;
    subject: string;
    body: string;
    recordedByRole: "QA" | "Trainer" | "Manager";
  }) => Promise<void> | void;
  onAcknowledged?: (
    ticketId: string,
    acknowledgedAt: string,
    acknowledgedBy: string,
    note: string
  ) => void;
}

export function AgentProfileModal({
  isOpen,
  onClose,
  selectedAgentId,
  onSelectAgentId,
  allTickets,
  recordedByRole,
  onSendAcknowledgmentEmail,
  onAcknowledged,
}: AgentProfileModalProps) {
  const supabase = useMemo(() => createClient(), []);

  const [coachingLogs, setCoachingLogs] = useState<AgentCoachingLogItem[]>([]);
  const [threadEntries, setThreadEntries] = useState<TicketThreadEntryItem[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [targetTicketId, setTargetTicketId] = useState<string>("");
  const [ackNote, setAckNote] = useState<string>("");
  const [ackEmail, setAckEmail] = useState<string>("");
  const [savingAck, setSavingAck] = useState(false);
  const [ackFeedback, setAckFeedback] = useState<string | null>(null);

  const agentDirectory = useMemo(() => {
    const map = new Map<
      string,
      {
        agentId: string;
        agentName: string;
        account: string;
        ticketCount: number;
        latestStatus: string;
        highestFlag: string;
      }
    >();

    for (const t of allTickets) {
      if (!t.agentId) continue;
      const existing = map.get(t.agentId);
      const flag = t.correctiveActionFlag || "Coaching";
      if (!existing) {
        map.set(t.agentId, {
          agentId: t.agentId,
          agentName: t.agentName,
          account: t.account,
          ticketCount: 1,
          latestStatus: t.ticketStatus,
          highestFlag: flag,
        });
      } else {
        existing.ticketCount += 1;
        if (flag === "NTE Recommended") {
          existing.highestFlag = "NTE Recommended";
        } else if (
          flag === "Warning Recommended" &&
          existing.highestFlag !== "NTE Recommended"
        ) {
          existing.highestFlag = "Warning Recommended";
        }
      }
    }

    return Array.from(map.values());
  }, [allTickets]);

  const activeAgentId = selectedAgentId || agentDirectory[0]?.agentId || "";

  const agentTickets = useMemo(
    () => allTickets.filter((t) => t.agentId === activeAgentId),
    [allTickets, activeAgentId]
  );

  const activeAgentInfo = agentTickets[0];

  useEffect(() => {
    if (agentTickets.length > 0) {
      const unacked = agentTickets.find((t) => !t.agentAcknowledgedAt);
      setTargetTicketId(unacked?.ticketId || agentTickets[0].ticketId);
    } else {
      setTargetTicketId("");
    }
  }, [agentTickets]);

  const loadAgentDetails = useCallback(async () => {
    if (!isOpen || agentTickets.length === 0) {
      setCoachingLogs([]);
      setThreadEntries([]);
      return;
    }

    setLoadingDetails(true);
    const ticketIds = agentTickets.map((t) => t.ticketId);

    const fallbackThreads: TicketThreadEntryItem[] = agentTickets.flatMap((t) =>
      (t.threadHistory ?? []).map((item) => ({
        id: item.id,
        ticket_id: t.ticketId,
        entry_type: item.entryType,
        occurrence_number: item.occurrenceNumber,
        actor_name: item.actorName,
        actor_role: item.actorRole,
        summary: item.notes,
        corrective_action_flag: t.correctiveActionFlag ?? null,
        created_at: item.createdAt,
      }))
    );

    try {
      const [{ data: logsData }, { data: threadsData }] = await Promise.all([
        supabase
          .from("trainer_coaching_logs")
          .select("*")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("ticket_thread_entries")
          .select("*")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: false }),
      ]);

      setCoachingLogs((logsData as AgentCoachingLogItem[]) || []);
      const dbThreads = (threadsData as TicketThreadEntryItem[]) || [];
      setThreadEntries(dbThreads.length > 0 ? dbThreads : fallbackThreads);
    } catch {
      setCoachingLogs([]);
      setThreadEntries(fallbackThreads);
    } finally {
      setLoadingDetails(false);
    }
  }, [isOpen, agentTickets, supabase]);

  useEffect(() => {
    void loadAgentDetails();
  }, [loadAgentDetails]);

  if (!isOpen) return null;

  const acknowledgedCount = agentTickets.filter(
    (t) => t.agentAcknowledgedAt
  ).length;
  const completedCount = agentTickets.filter(
    (t) => t.ticketStatus === "Closed" || t.ticketStatus === "Validated"
  ).length;

  const handleAcknowledgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTicketId || !activeAgentInfo) return;

    setSavingAck(true);
    setAckFeedback(null);

    const acknowledgedAt = new Date().toISOString();
    const cleanedNote = ackNote.trim();
    const selectedTicket = agentTickets.find(
      (t) => t.ticketId === targetTicketId
    );
    const occurrence = selectedTicket?.occurrenceNumber ?? 1;
    const flag = selectedTicket?.correctiveActionFlag ?? "Coaching";

    const { error } = await supabase
      .from("qa_audit_tickets")
      .update({
        agent_acknowledged_at: acknowledgedAt,
        agent_acknowledged_by: activeAgentInfo.agentName,
        agent_acknowledgment_note: cleanedNote || null,
      })
      .eq("ticket_id", targetTicketId);

    if (!error) {
      const summaryText = cleanedNote
        ? `Agent acknowledged audit/coaching: "${cleanedNote}"`
        : "Agent acknowledged audit and coaching feedback.";

      const { data: insertedThread } = await supabase
        .from("ticket_thread_entries")
        .insert({
          ticket_id: targetTicketId,
          entry_type: "Agent Acknowledgment",
          occurrence_number: occurrence,
          actor_name: activeAgentInfo.agentName,
          actor_role: `Agent (via ${recordedByRole})`,
          summary: summaryText,
          corrective_action_flag: flag,
          created_at: acknowledgedAt,
        })
        .select("*")
        .single();

      if (insertedThread) {
        setThreadEntries((prev) => [
          insertedThread as TicketThreadEntryItem,
          ...prev,
        ]);
      } else {
        setThreadEntries((prev) => [
          {
            id: `ack-${Date.now()}`,
            ticket_id: targetTicketId,
            entry_type: "Agent Acknowledgment",
            occurrence_number: occurrence,
            actor_name: activeAgentInfo.agentName,
            actor_role: `Agent (via ${recordedByRole})`,
            summary: summaryText,
            corrective_action_flag: flag,
            created_at: acknowledgedAt,
          },
          ...prev,
        ]);
      }

      if (onSendAcknowledgmentEmail && ackEmail.trim()) {
        await onSendAcknowledgmentEmail({
          agentId: activeAgentInfo.agentId,
          agentName: activeAgentInfo.agentName,
          agentEmail: ackEmail.trim(),
          subject: `Acknowledgment Recorded — ${targetTicketId}`,
          body: summaryText,
          recordedByRole,
        });
      }

      onAcknowledged?.(
        targetTicketId,
        acknowledgedAt,
        activeAgentInfo.agentName,
        cleanedNote
      );
      setAckNote("");
      setAckEmail("");
      setAckFeedback(
        `Recorded agent acknowledgment for ${targetTicketId} on ${new Date(
          acknowledgedAt
        ).toLocaleString()}.`
      );
    }

    setSavingAck(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-xl my-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 bg-slate-50">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Agent Profiles Directory · {recordedByRole} View
            </p>
            <h3 className="text-lg font-bold text-slate-900">
              {activeAgentInfo
                ? `${activeAgentInfo.agentName} (${activeAgentInfo.agentId})`
                : "Agent Profiles"}
            </h3>
            {activeAgentInfo && (
              <p className="text-xs text-slate-500">
                Account:{" "}
                <strong className="text-slate-700">
                  {activeAgentInfo.account}
                </strong>
                {activeAgentInfo.agentTenure
                  ? ` · Tenure: ${activeAgentInfo.agentTenure}`
                  : ""}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[82vh]">
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60 p-4 overflow-y-auto">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Agents List ({agentDirectory.length})
            </h4>

            {agentDirectory.length === 0 ? (
              <p className="text-xs text-slate-500">
                No audited agents found yet.
              </p>
            ) : (
              <div className="space-y-2">
                {agentDirectory.map((agent) => {
                  const isSelected = agent.agentId === activeAgentId;
                  return (
                    <button
                      key={agent.agentId}
                      type="button"
                      onClick={() => {
                        setAckFeedback(null);
                        onSelectAgentId(agent.agentId);
                      }}
                      className={`w-full text-left rounded-xl border p-3 transition ${
                        isSelected
                          ? "border-indigo-500 bg-indigo-50/80 shadow-2xs"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {agent.agentName}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {agent.ticketCount}{" "}
                          {agent.ticketCount === 1 ? "ticket" : "tickets"}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        ID: {agent.agentId} · {agent.account}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-semibold">
                        <span className="text-slate-600">
                          {agent.latestStatus}
                        </span>
                        <span
                          className={
                            agent.highestFlag === "NTE Recommended"
                              ? "text-rose-700"
                              : agent.highestFlag === "Warning Recommended"
                                ? "text-amber-700"
                                : "text-indigo-700"
                          }
                        >
                          {agent.highestFlag}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          <div className="lg:col-span-8 p-6 space-y-6 overflow-y-auto">
            {activeAgentInfo && (
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Total Tickets
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-slate-900">
                    {agentTickets.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Agent Acknowledged
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-indigo-700">
                    {acknowledgedCount} / {agentTickets.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Closed / Validated
                  </div>
                  <div className="mt-0.5 text-lg font-bold text-emerald-700">
                    {completedCount} / {agentTickets.length}
                  </div>
                </div>
              </div>
            )}

            {activeAgentInfo && (
              <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                <h4 className="text-sm font-bold text-slate-900">
                  Agent Acknowledgment (On-Screen Sign-Off)
                </h4>
                <p className="mt-0.5 text-xs text-slate-600">
                  Separate from QA &amp; Trainer commitments—records that{" "}
                  <strong>{activeAgentInfo.agentName}</strong> reviewed their
                  audit and coaching progress.
                </p>

                {ackFeedback && (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                    {ackFeedback}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleAcknowledgeSubmit(e)}
                  className="mt-3 space-y-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Ticket to Acknowledge
                      </label>
                      <select
                        value={targetTicketId}
                        onChange={(e) => setTargetTicketId(e.target.value)}
                        className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        {agentTickets.map((t) => (
                          <option key={t.ticketId} value={t.ticketId}>
                            {t.ticketId} — {t.issueCategory} ({t.ticketStatus})
                            {t.agentAcknowledgedAt ? " [Acknowledged]" : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Agent Acknowledgment Note (Optional)
                      </label>
                      <input
                        type="text"
                        value={ackNote}
                        onChange={(e) => setAckNote(e.target.value)}
                        placeholder="Agent's remarks or acknowledgment note..."
                        className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {onSendAcknowledgmentEmail && (
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Agent Email for Copy (Optional)
                      </label>
                      <input
                        type="email"
                        value={ackEmail}
                        onChange={(e) => setAckEmail(e.target.value)}
                        placeholder="agent@company.com"
                        className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingAck || !targetTicketId}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50"
                  >
                    {savingAck
                      ? "Recording Acknowledgment..."
                      : "Acknowledge Audit & Coaching"}
                  </button>
                </form>
              </section>
            )}

            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                Tickets &amp; Progress ({agentTickets.length})
              </h4>
              {agentTickets.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Select an agent from the list to view tickets.
                </p>
              ) : (
                <div className="space-y-2">
                  {agentTickets.map((t) => (
                    <div
                      key={t.ticketId}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-700">
                          {t.ticketId} · Occurrence #{t.occurrenceNumber ?? 1}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {t.ticketStatus} ·{" "}
                          {t.correctiveActionFlag || "Coaching"}
                        </span>
                      </div>
                      <div className="font-medium text-slate-800">
                        {t.issueCategory}
                        {t.triggerSource ? ` · ${t.triggerSource}` : ""} ·
                        Priority: {t.priorityLevel}
                      </div>
                      {t.qaNotes && (
                        <p className="text-slate-500">QA Notes: {t.qaNotes}</p>
                      )}
                      <div className="pt-1 text-[11px]">
                        {t.agentAcknowledgedAt ? (
                          <span className="font-semibold text-emerald-700">
                            Acknowledged{" "}
                            {new Date(t.agentAcknowledgedAt).toLocaleString()}
                            {t.agentAcknowledgmentNote
                              ? ` — "${t.agentAcknowledgmentNote}"`
                              : ""}
                          </span>
                        ) : (
                          <span className="text-amber-700 font-medium">
                            Pending Agent Acknowledgment
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                Ticket Thread History ({threadEntries.length})
              </h4>
              {loadingDetails ? (
                <p className="text-xs text-slate-500">
                  Loading thread entries...
                </p>
              ) : threadEntries.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No thread entries logged yet for this agent.
                </p>
              ) : (
                <div className="space-y-2">
                  {threadEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-700">
                          {entry.ticket_id} · #{entry.occurrence_number} ·{" "}
                          {entry.entry_type}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {entry.actor_name} ({entry.actor_role}) ·{" "}
                          {new Date(entry.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{entry.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-2.5">
                Coaching Logs ({coachingLogs.length})
              </h4>
              {loadingDetails ? (
                <p className="text-xs text-slate-500">
                  Loading coaching logs...
                </p>
              ) : coachingLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No coaching logs recorded yet for this agent.
                </p>
              ) : (
                <div className="space-y-2">
                  {coachingLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-700">
                          {log.ticket_id}
                        </span>
                        <span className="font-semibold text-slate-700">
                          {log.coaching_status} · Coached {log.coaching_date}
                          {log.next_coaching_session
                            ? ` · Next: ${log.next_coaching_session}`
                            : ""}
                        </span>
                      </div>
                      <p className="font-medium text-slate-800">
                        Trainer: {log.trainer_name} — Action Plan:{" "}
                        {log.action_plan}
                      </p>
                      <p className="text-slate-600">
                        <strong>Employee Commitment:</strong>{" "}
                        {log.employee_commitment || "—"} |{" "}
                        <strong>Supervisor Commitment:</strong>{" "}
                        {log.supervisor_commitment || "—"}
                      </p>
                      <p className="text-slate-500">
                        Notes: {log.coaching_notes}
                      </p>
                      {log.review_status && (
                        <p className="text-[11px] font-semibold text-indigo-700">
                          Review Status: {log.review_status}
                          {log.polish_suggestions
                            ? ` · Polish: ${log.polish_suggestions}`
                            : ""}
                          {log.follow_up_required
                            ? ` · Follow-Up: ${log.follow_up_details || "Required"}`
                            : ""}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}