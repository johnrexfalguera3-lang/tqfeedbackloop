"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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
}

export interface TicketThreadHistoryItem {
  id: string;
  entryType: string;
  occurrenceNumber: number;
  actorName: string;
  actorRole: string;
  notes: string;
  createdAt: string;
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
  id: number;
  ticket_id: string;
  entry_type: string;
  occurrence_number: number;
  actor_name: string;
  actor_role: string;
  summary: string;
  corrective_action_flag: string | null;
  created_at: string;
}

interface AgentProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAgentId: string | null;
  onSelectAgentId: (agentId: string) => void;
  allTickets: AgentTicketSummary[];
  recordedByRole: "QA" | "Trainer";
  onAcknowledged?: (
    ticketId: string,
    acknowledgedAt: string,
    acknowledgedBy: string,
    note: string
  ) => void;
}

const MODAL_OPEN_EVENT = "pulse:agent-profile-modal-open";
const MODAL_CLOSE_EVENT = "pulse:agent-profile-modal-close";

export function AgentProfileModal({
  isOpen,
  onClose,
  selectedAgentId,
  onSelectAgentId,
  allTickets,
  recordedByRole,
  onAcknowledged,
}: AgentProfileModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const instanceId = useMemo(
    () => `agent-profile-${Math.random().toString(36).slice(2, 10)}`,
    []
  );
  const [suppressedByOtherInstance, setSuppressedByOtherInstance] =
    useState(false);
  const [coachingLogs, setCoachingLogs] = useState<AgentCoachingLogItem[]>([]);
  const [threadEntries, setThreadEntries] = useState<TicketThreadEntryItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [targetTicketId, setTargetTicketId] = useState("");
  const [ackNote, setAckNote] = useState("");
  const [savingAck, setSavingAck] = useState(false);
  const [ackFeedback, setAckFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOtherOpened = (event: Event) => {
      const custom = event as CustomEvent<{ ownerId?: string }>;
      if (custom.detail?.ownerId && custom.detail.ownerId !== instanceId) {
        setSuppressedByOtherInstance(true);
      }
    };

    const handleOtherClosed = (event: Event) => {
      const custom = event as CustomEvent<{ ownerId?: string }>;
      if (!custom.detail?.ownerId || custom.detail.ownerId !== instanceId) {
        setSuppressedByOtherInstance(false);
      }
    };

    window.addEventListener(MODAL_OPEN_EVENT, handleOtherOpened);
    window.addEventListener(MODAL_CLOSE_EVENT, handleOtherClosed);
    return () => {
      window.removeEventListener(MODAL_OPEN_EVENT, handleOtherOpened);
      window.removeEventListener(MODAL_CLOSE_EVENT, handleOtherClosed);
    };
  }, [instanceId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isOpen) {
      setSuppressedByOtherInstance(false);
      window.dispatchEvent(
        new CustomEvent(MODAL_OPEN_EVENT, { detail: { ownerId: instanceId } })
      );
    } else {
      window.dispatchEvent(
        new CustomEvent(MODAL_CLOSE_EVENT, { detail: { ownerId: instanceId } })
      );
    }
  }, [isOpen, instanceId]);

  const selectedTicket = allTickets.find(
    (ticket) => ticket.agentId === selectedAgentId
  );
  const activeAccount = selectedTicket?.account;
  const activeAgentId =
    selectedAgentId ||
    (activeAccount
      ? allTickets.find((ticket) => ticket.account === activeAccount)?.agentId
      : allTickets[0]?.agentId) ||
    "";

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

    for (const ticket of allTickets) {
      if (!ticket.agentId) continue;
      const flag = ticket.correctiveActionFlag || "Coaching";
      const existing = map.get(ticket.agentId);
      if (!existing) {
        map.set(ticket.agentId, {
          agentId: ticket.agentId,
          agentName: ticket.agentName,
          account: ticket.account,
          ticketCount: 1,
          latestStatus: ticket.ticketStatus,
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

  const agentTickets = useMemo(
    () =>
      allTickets.filter(
        (ticket) =>
          ticket.agentId === activeAgentId &&
          (!activeAccount || ticket.account === activeAccount)
      ),
    [allTickets, activeAgentId, activeAccount]
  );

  const activeAgentInfo = agentTickets[0];
  const acknowledgedCount = agentTickets.filter(
    (ticket) => ticket.agentAcknowledgedAt
  ).length;
  const completedCount = agentTickets.filter(
    (ticket) =>
      ticket.ticketStatus === "Closed" || ticket.ticketStatus === "Validated"
  ).length;
  const highestFlag = agentTickets.reduce((highest, ticket) => {
    const flag = ticket.correctiveActionFlag || "Coaching";
    if (flag === "NTE Recommended") return "NTE Recommended";
    if (flag === "Warning Recommended" && highest !== "NTE Recommended") {
      return "Warning Recommended";
    }
    return highest;
  }, "Coaching");

  useEffect(() => {
    if (agentTickets.length > 0) {
      const unacked =
        agentTickets.find((ticket) => !ticket.agentAcknowledgedAt) ||
        agentTickets[0];
      setTargetTicketId(unacked.ticketId);
    } else {
      setTargetTicketId("");
    }
  }, [agentTickets]);

  const loadCoachingForAgent = useCallback(async () => {
    if (!isOpen || suppressedByOtherInstance || agentTickets.length === 0) {
      setCoachingLogs([]);
      setThreadEntries([]);
      return;
    }

    setLoadingLogs(true);
    const ticketIds = agentTickets.map((ticket) => ticket.ticketId);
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
    setThreadEntries((threadsData as TicketThreadEntryItem[]) || []);
    setLoadingLogs(false);
  }, [agentTickets, isOpen, suppressedByOtherInstance, supabase]);

  useEffect(() => {
    void loadCoachingForAgent();
  }, [loadCoachingForAgent]);

  if (!isOpen || suppressedByOtherInstance) return null;

  const handleCloseModal = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(MODAL_CLOSE_EVENT, { detail: { ownerId: instanceId } })
      );
    }
    onClose();
  };

  const handleAcknowledgeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!targetTicketId || !activeAgentInfo) return;

    setSavingAck(true);
    setAckFeedback(null);

    const acknowledgedAt = new Date().toISOString();
    const cleanedNote = ackNote.trim();
    const targetTicket = agentTickets.find(
      (ticket) => ticket.ticketId === targetTicketId
    );

    const { error: updateError } = await supabase
      .from("qa_audit_tickets")
      .update({
        agent_acknowledged_at: acknowledgedAt,
        agent_acknowledged_by: activeAgentInfo.agentName,
        agent_acknowledgment_note: cleanedNote || null,
      })
      .eq("ticket_id", targetTicketId);

    if (updateError) {
      setAckFeedback(`Unable to save acknowledgment: ${updateError.message}`);
      setSavingAck(false);
      return;
    }

    const { data: insertedThread, error: threadError } = await supabase
      .from("ticket_thread_entries")
      .insert({
        ticket_id: targetTicketId,
        entry_type: "Agent Acknowledgment",
        occurrence_number: targetTicket?.occurrenceNumber ?? 1,
        actor_name: activeAgentInfo.agentName,
        actor_role: `Agent (via ${recordedByRole})`,
        summary: cleanedNote
          ? `Agent acknowledged audit/coaching: "${cleanedNote}"`
          : "Agent acknowledged audit and coaching feedback.",
        corrective_action_flag: targetTicket?.correctiveActionFlag ?? "Coaching",
        created_at: acknowledgedAt,
      })
      .select("*")
      .single();

    if (threadError) {
      setAckFeedback(
        `Acknowledgment saved, but the ticket thread entry failed: ${threadError.message}`
      );
    } else {
      if (insertedThread) {
        setThreadEntries((previous) => [
          insertedThread as TicketThreadEntryItem,
          ...previous,
        ]);
      }
      onAcknowledged?.(
        targetTicketId,
        acknowledgedAt,
        activeAgentInfo.agentName,
        cleanedNote
      );
      setAckNote("");
      setAckFeedback(
        `Recorded agent acknowledgment for ${targetTicketId} on ${new Date(
          acknowledgedAt
        ).toLocaleString()}.`
      );
    }

    setSavingAck(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
      <div className="my-8 w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              Agent Profile · Account View ({recordedByRole})
            </p>
            <h3 className="text-lg font-bold text-slate-900">
              {activeAgentInfo
                ? `${activeAgentInfo.agentName} (${activeAgentInfo.agentId})`
                : "Agent Profile"}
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
            onClick={handleCloseModal}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <div className="max-h-[80vh] space-y-6 overflow-y-auto p-6">
          <section>
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Agents List ({agentDirectory.length})
            </h4>
            {agentDirectory.length === 0 ? (
              <p className="text-xs text-slate-500">No audited agents found yet.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {agentDirectory.map((agent) => (
                  <button
                    key={agent.agentId}
                    type="button"
                    onClick={() => {
                      setAckFeedback(null);
                      onSelectAgentId(agent.agentId);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      agent.agentId === activeAgentId
                        ? "border-indigo-500 bg-indigo-50/80"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {agent.agentName}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {agent.ticketCount} {agent.ticketCount === 1 ? "ticket" : "tickets"}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      ID: {agent.agentId} · {agent.account}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-semibold">
                      <span className="text-slate-600">{agent.latestStatus}</span>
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
                ))}
              </div>
            )}
          </section>

          {activeAgentInfo && (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Total Tickets</div>
                <div className="mt-0.5 text-lg font-bold text-slate-900">{agentTickets.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Acknowledged</div>
                <div className="mt-0.5 text-lg font-bold text-indigo-700">{acknowledgedCount} / {agentTickets.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Closed / Validated</div>
                <div className="mt-0.5 text-lg font-bold text-emerald-700">{completedCount} / {agentTickets.length}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Highest Action</div>
                <div className="mt-1 text-xs font-bold text-amber-800">{highestFlag}</div>
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5">
            <h4 className="text-sm font-bold text-slate-900">
              Agent Acknowledgment (On-Screen Sign-Off)
            </h4>
            <p className="mt-0.5 text-xs text-slate-600">
              Separate from QA &amp; Trainer commitments—records that the agent
              reviewed their audit findings and coaching feedback.
            </p>

            {ackFeedback && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                {ackFeedback}
              </div>
            )}

            <form onSubmit={handleAcknowledgeSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    Ticket to Acknowledge
                  </label>
                  <select
                    value={targetTicketId}
                    onChange={(event) => setTargetTicketId(event.target.value)}
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {agentTickets.map((ticket) => (
                      <option
                        key={ticket.ticketId}
                        value={ticket.ticketId}
                      >
                        {ticket.ticketId} — {ticket.issueCategory} (
                        {ticket.ticketStatus})
                        {ticket.agentAcknowledgedAt ? " [Acknowledged]" : ""}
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
                    onChange={(event) => setAckNote(event.target.value)}
                    placeholder="Agent's remarks or acknowledgment note..."
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingAck || !targetTicketId}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingAck
                  ? "Recording Acknowledgment..."
                  : "Acknowledge Audit & Coaching"}
              </button>
            </form>
          </section>

          <section>
            <h4 className="mb-3 text-sm font-bold text-slate-900">
              Ticket Thread History ({threadEntries.length})
            </h4>
            {loadingLogs ? (
              <p className="text-xs text-slate-500">Loading thread entries...</p>
            ) : threadEntries.length === 0 ? (
              <p className="text-xs text-slate-500">
                No thread entries logged yet for this agent.
              </p>
            ) : (
              <div className="space-y-2.5">
                {threadEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-indigo-700">
                        {entry.ticket_id} · #{entry.occurrence_number} · {entry.entry_type}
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
            <h4 className="mb-3 text-sm font-bold text-slate-900">
              Audit Tickets for {activeAgentInfo?.agentName || "Agent"} (
              {agentTickets.length})
            </h4>
            {agentTickets.length === 0 ? (
              <p className="text-xs text-slate-500">
                No tickets found for this agent.
              </p>
            ) : (
              <div className="space-y-2.5">
                {agentTickets.map((ticket) => (
                  <div
                    key={ticket.ticketId}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-indigo-700">
                        {ticket.ticketId}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        {ticket.ticketStatus} · {ticket.priorityLevel}
                      </span>
                    </div>
                    <div className="font-medium text-slate-700">
                      {ticket.issueCategory}
                      {ticket.triggerSource ? ` · ${ticket.triggerSource}` : ""}
                    </div>
                    {ticket.qaNotes && (
                      <p className="text-slate-500">
                        QA Notes: {ticket.qaNotes}
                      </p>
                    )}
                    <div className="pt-1 text-[11px]">
                      {ticket.agentAcknowledgedAt ? (
                        <span className="font-semibold text-emerald-700">
                          Agent Acknowledged on{" "}
                          {new Date(
                            ticket.agentAcknowledgedAt
                          ).toLocaleString()}
                          {ticket.agentAcknowledgmentNote
                            ? ` — "${ticket.agentAcknowledgmentNote}"`
                            : ""}
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">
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
            <h4 className="mb-3 text-sm font-bold text-slate-900">
              Coaching Logs for {activeAgentInfo?.agentName || "Agent"} (
              {coachingLogs.length})
            </h4>
            {loadingLogs ? (
              <p className="text-xs text-slate-500">Loading coaching logs...</p>
            ) : coachingLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No coaching logs recorded yet for this agent.
              </p>
            ) : (
              <div className="space-y-2.5">
                {coachingLogs.map((log) => (
                  <div
                    key={log.id}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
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
                      Trainer: {log.trainer_name} — Action Plan: {log.action_plan}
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
  );
}