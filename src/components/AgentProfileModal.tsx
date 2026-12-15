"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface TicketThreadHistoryItem {
  id: string | number;
  ticket_id?: string;
  entryType?: string;
  entry_type?: string;
  occurrenceNumber?: number;
  occurrence_number?: number;
  actorName?: string;
  actor_name?: string;
  actorRole?: string;
  actor_role?: string;
  notes?: string;
  summary?: string;
  corrective_action_flag?: string | null;
  createdAt?: string;
  created_at?: string;
}

export interface AgentTicketSummary {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  agentEmail?: string | null;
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
  id: string | number;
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

const INTERNAL_DOMAIN = "gicf.ph";
const ZIMBRA_WEBMAIL_URL =
  process.env.NEXT_PUBLIC_ZIMBRA_WEBMAIL_URL || "https://mail1.gicf.cloud";

function toInternalGicfEmail(raw?: string | null): string {
  const trimmed = (raw || "").trim().toLowerCase();
  if (!trimmed) return "";
  const localPart =
    trimmed.split("@")[0]?.replace(/[^a-z0-9._-]/g, "") || "";
  return localPart ? `${localPart}@${INTERNAL_DOMAIN}` : "";
}

function buildZimbraComposeHref(): string {
  try {
    const url = new URL(ZIMBRA_WEBMAIL_URL);
    url.search = "";
    url.searchParams.set("view", "compose");
    return url.toString();
  } catch {
    return "https://mail1.gicf.cloud/?view=compose";
  }
}

function normalizeThreadEntry(
  item: TicketThreadHistoryItem,
  fallbackTicketId: string
): TicketThreadEntryItem {
  return {
    id: item.id,
    ticket_id: item.ticket_id || fallbackTicketId,
    entry_type: item.entry_type || item.entryType || "Follow-Up",
    occurrence_number: Number(
      item.occurrence_number ?? item.occurrenceNumber ?? 1
    ),
    actor_name: item.actor_name || item.actorName || "System",
    actor_role: item.actor_role || item.actorRole || "QA",
    summary: item.summary || item.notes || "",
    corrective_action_flag: item.corrective_action_flag ?? null,
    created_at:
      item.created_at || item.createdAt || new Date().toISOString(),
  };
}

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

  const [coachingLogs, setCoachingLogs] = useState<AgentCoachingLogItem[]>([]);
  const [threadEntries, setThreadEntries] = useState<TicketThreadEntryItem[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [targetTicketId, setTargetTicketId] = useState<string>("");
  const [ackNote, setAckNote] = useState<string>("");
  const [lastSentNote, setLastSentNote] = useState<string>("");
  const [savingAck, setSavingAck] = useState(false);
  const [ackFeedback, setAckFeedback] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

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

  const defaultTicketId = useMemo(() => {
    if (agentTickets.length === 0) return "";
    const unacked = agentTickets.find((t) => !t.agentAcknowledgedAt);
    return unacked?.ticketId || agentTickets[0].ticketId;
  }, [agentTickets]);

  const effectiveTargetTicketId = useMemo(() => {
    if (
      targetTicketId &&
      agentTickets.some((t) => t.ticketId === targetTicketId)
    ) {
      return targetTicketId;
    }
    return defaultTicketId;
  }, [targetTicketId, agentTickets, defaultTicketId]);

  const selectedTicket = useMemo(
    () =>
      agentTickets.find((t) => t.ticketId === effectiveTargetTicketId) ||
      agentTickets[0],
    [agentTickets, effectiveTargetTicketId]
  );

  const preloadedThreadEntries = useMemo<TicketThreadEntryItem[]>(() => {
    const items: TicketThreadEntryItem[] = [];
    for (const ticket of agentTickets) {
      for (const entry of ticket.threadHistory ?? []) {
        items.push(normalizeThreadEntry(entry, ticket.ticketId));
      }
    }
    return items.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [agentTickets]);

  useEffect(() => {
    if (!isOpen || agentTickets.length === 0) return;

    let cancelled = false;
    const ticketIds = agentTickets.map((t) => t.ticketId);

    Promise.resolve().then(() => {
      if (cancelled) return;
      setLoadingDetails(true);
    });

    Promise.all([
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
    ])
      .then(([{ data: logsData }, { data: threadsData }]) => {
        if (cancelled) return;
        setCoachingLogs((logsData as AgentCoachingLogItem[]) || []);
        const fetchedThreads = (threadsData as TicketThreadEntryItem[]) || [];
        if (fetchedThreads.length > 0) {
          setThreadEntries(fetchedThreads);
        } else {
          setThreadEntries(preloadedThreadEntries);
        }
        setLoadingDetails(false);
      })
      .catch(() => {
        if (cancelled) return;
        setCoachingLogs([]);
        setThreadEntries(preloadedThreadEntries);
        setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, agentTickets, preloadedThreadEntries, supabase]);

  const displayedThreadEntries =
    threadEntries.length > 0 ? threadEntries : preloadedThreadEntries;

  const internalAgentEmail = useMemo(() => {
    if (!selectedTicket || !activeAgentInfo) return "";
    return toInternalGicfEmail(
      selectedTicket.agentEmail || activeAgentInfo.agentEmail
    );
  }, [selectedTicket, activeAgentInfo]);

  const emailSummaryText = useMemo(() => {
    if (!selectedTicket || !activeAgentInfo) return "";

    const noteToInclude = (
      ackNote.trim() ||
      lastSentNote ||
      selectedTicket.agentAcknowledgmentNote ||
      ""
    ).trim();
    const subject = `[${selectedTicket.ticketId}] Audit & Coaching Acknowledgment — ${activeAgentInfo.agentName}`;
    const bodyLines = [
      ...(internalAgentEmail ? [`To: ${internalAgentEmail}`] : []),
      `Subject: ${subject}`,
      "",
      `Hi ${activeAgentInfo.agentName},`,
      "",
      `Here is a summary of your audit and coaching acknowledgment for Ticket ${selectedTicket.ticketId} (${selectedTicket.account}):`,
      `- Category: ${selectedTicket.issueCategory}`,
      `- Occurrence #: ${selectedTicket.occurrenceNumber ?? 1}`,
      `- Status / Flag: ${selectedTicket.ticketStatus} · ${selectedTicket.correctiveActionFlag || "Coaching"}`,
      `- Acknowledgment Status: ${selectedTicket.agentAcknowledgedAt || ackFeedback ? "Acknowledged" : "Pending"}`,
      noteToInclude ? `- Acknowledgment Note: ${noteToInclude}` : null,
      "",
      `Sent via Pulse (${recordedByRole} View).`,
    ].filter((line): line is string => line !== null);

    return bodyLines.join("\n");
  }, [
    selectedTicket,
    activeAgentInfo,
    ackNote,
    lastSentNote,
    ackFeedback,
    recordedByRole,
    internalAgentEmail,
  ]);

  const zimbraComposeHref = useMemo(() => {
    if (!selectedTicket || !activeAgentInfo) return null;
    return buildZimbraComposeHref();
  }, [selectedTicket, activeAgentInfo]);

  const handleCopySummary = async () => {
    if (!emailSummaryText) return;
    try {
      await navigator.clipboard.writeText(emailSummaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setCopiedSummary(false);
    }
  };

  if (!isOpen) return null;

  const acknowledgedCount = agentTickets.filter((t) => t.agentAcknowledgedAt).length;
  const completedCount = agentTickets.filter(
    (t) => t.ticketStatus === "Closed" || t.ticketStatus === "Validated"
  ).length;

  const handleAcknowledgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveTargetTicketId || !activeAgentInfo) return;

    setSavingAck(true);
    setAckFeedback(null);

    const acknowledgedAt = new Date().toISOString();
    const cleanedNote = ackNote.trim();
    const occurrence =
      agentTickets.find((t) => t.ticketId === effectiveTargetTicketId)
        ?.occurrenceNumber ?? 1;
    const flag =
      agentTickets.find((t) => t.ticketId === effectiveTargetTicketId)
        ?.correctiveActionFlag ?? "Coaching";

    const { error } = await supabase
      .from("qa_audit_tickets")
      .update({
        agent_acknowledged_at: acknowledgedAt,
        agent_acknowledged_by: activeAgentInfo.agentName,
        agent_acknowledgment_note: cleanedNote || null,
      })
      .eq("ticket_id", effectiveTargetTicketId);

    if (!error) {
      const summaryText = cleanedNote
        ? `Agent acknowledged audit/coaching: "${cleanedNote}"`
        : "Agent acknowledged audit and coaching feedback.";

      const { data: insertedThread } = await supabase
        .from("ticket_thread_entries")
        .insert({
          ticket_id: effectiveTargetTicketId,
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
      }

      onAcknowledged?.(
        effectiveTargetTicketId,
        acknowledgedAt,
        activeAgentInfo.agentName,
        cleanedNote
      );
      setLastSentNote(cleanedNote);
      setAckNote("");
      setAckFeedback(
        `Recorded agent acknowledgment for ${effectiveTargetTicketId} on ${new Date(
          acknowledgedAt
        ).toLocaleString()}.`
      );
    }

    setSavingAck(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-xl my-auto flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 bg-slate-50">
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
                <strong className="text-slate-700">{activeAgentInfo.account}</strong>
                {activeAgentInfo.agentTenure
                  ? ` · Tenure: ${activeAgentInfo.agentTenure}`
                  : ""}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Column: List of Agents in Account */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60 p-4 sm:p-5 overflow-y-auto max-h-64 lg:max-h-none">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Agents List ({agentDirectory.length})
            </h4>

            {agentDirectory.length === 0 ? (
              <p className="text-xs text-slate-500">
                No audited agents found yet.
              </p>
            ) : (
              <div className="space-y-2.5 pr-1">
                {agentDirectory.map((agent) => {
                  const isSelected = agent.agentId === activeAgentId;
                  return (
                    <button
                      key={agent.agentId}
                      type="button"
                      onClick={() => {
                        setAckFeedback(null);
                        setLastSentNote("");
                        setCopiedSummary(false);
                        onSelectAgentId(agent.agentId);
                      }}
                      className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                        isSelected
                          ? "border-indigo-500 bg-indigo-50/80 shadow-2xs"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {agent.agentName}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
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
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right Column: Progress, Agent Acknowledgment, Tickets, Threads & Coaching Logs */}
          <div className="lg:col-span-8 p-5 sm:p-7 space-y-7 overflow-y-auto">
            {/* Progress Bar / Summary Cards */}
            {activeAgentInfo && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Total Tickets
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {agentTickets.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Agent Acknowledged
                  </div>
                  <div className="mt-1 text-lg font-bold text-indigo-700">
                    {acknowledgedCount} / {agentTickets.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Closed / Validated
                  </div>
                  <div className="mt-1 text-lg font-bold text-emerald-700">
                    {completedCount} / {agentTickets.length}
                  </div>
                </div>
              </div>
            )}

            {/* Agent On-Screen Acknowledgment */}
            {activeAgentInfo && (
              <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5">
                <h4 className="text-sm font-bold text-slate-900">
                  Agent Acknowledgment (On-Screen Sign-Off)
                </h4>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Separate from QA &amp; Trainer commitments—records that{" "}
                  <strong>{activeAgentInfo.agentName}</strong> reviewed their audit
                  and coaching progress.
                </p>

                {ackFeedback && (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                    {ackFeedback}
                  </div>
                )}

                <form onSubmit={handleAcknowledgeSubmit} className="mt-3.5 space-y-3.5">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Ticket to Acknowledge
                      </label>
                      <select
                        value={effectiveTargetTicketId}
                        onChange={(e) => {
                          setTargetTicketId(e.target.value);
                          setLastSentNote("");
                          setCopiedSummary(false);
                        }}
                        className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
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
                        className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={savingAck || !effectiveTargetTicketId}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition disabled:opacity-50 cursor-pointer"
                    >
                      {savingAck
                        ? "Recording Acknowledgment..."
                        : "Acknowledge Audit & Coaching"}
                    </button>

                    {zimbraComposeHref &&
                      Boolean(selectedTicket?.agentAcknowledgedAt || ackFeedback) && (
                        <>
                          <a
                            href={zimbraComposeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition"
                          >
                            {internalAgentEmail
                              ? `Zimbra (${internalAgentEmail})`
                              : "Zimbra (@gicf.ph)"}
                          </a>
                          <button
                            type="button"
                            onClick={handleCopySummary}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                          >
                            {copiedSummary ? "Copied Summary" : "Copy Summary"}
                          </button>
                        </>
                      )}
                  </div>
                </form>
              </section>
            )}

            {/* Agent Tickets & Occurrences */}
            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-3">
                Tickets &amp; Progress ({agentTickets.length})
              </h4>
              {agentTickets.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Select an agent from the list to view tickets.
                </p>
              ) : (
                <div className="space-y-3">
                  {agentTickets.map((t) => (
                    <div
                      key={t.ticketId}
                      className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-indigo-700">
                          {t.ticketId} · Occurrence #{t.occurrenceNumber ?? 1}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                          {t.ticketStatus} · {t.correctiveActionFlag || "Coaching"}
                        </span>
                      </div>
                      <div className="font-medium text-slate-800">
                        {t.issueCategory}
                        {t.triggerSource ? ` · ${t.triggerSource}` : ""} · Priority:{" "}
                        {t.priorityLevel}
                      </div>
                      {t.qaNotes && (
                        <p className="text-slate-500 leading-relaxed">
                          QA Notes: {t.qaNotes}
                        </p>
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

            {/* Ticket Thread History */}
            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-3">
                Ticket Thread History ({displayedThreadEntries.length})
              </h4>
              {loadingDetails && displayedThreadEntries.length === 0 ? (
                <p className="text-xs text-slate-500">Loading thread entries...</p>
              ) : displayedThreadEntries.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No thread entries logged yet for this agent.
                </p>
              ) : (
                <div className="space-y-3">
                  {displayedThreadEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs space-y-1"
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
                      <p className="text-slate-700 leading-relaxed">{entry.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Coaching Logs for This Agent */}
            <section>
              <h4 className="text-sm font-bold text-slate-900 mb-3">
                Coaching Logs ({coachingLogs.length})
              </h4>
              {loadingDetails && coachingLogs.length === 0 ? (
                <p className="text-xs text-slate-500">Loading coaching logs...</p>
              ) : coachingLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No coaching logs recorded yet for this agent.
                </p>
              ) : (
                <div className="space-y-3">
                  {coachingLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-1.5"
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
                      <p className="text-slate-600 leading-relaxed">
                        <strong>Employee Commitment:</strong>{" "}
                        {log.employee_commitment || "—"} |{" "}
                        <strong>Supervisor Commitment:</strong>{" "}
                        {log.supervisor_commitment || "—"}
                      </p>
                      <p className="text-slate-500 leading-relaxed">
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