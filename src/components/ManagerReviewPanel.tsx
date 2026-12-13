"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface CoachingLogForReview {
  id: number | string;
  ticket_id: string;
  trainer_name: string;
  coaching_status: string;
  coaching_date: string;
  next_coaching_session?: string | null;
  action_plan: string;
  employee_commitment: string;
  supervisor_commitment: string;
  coaching_notes: string;
  review_status?: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  polish_suggestions?: string | null;
  follow_up_required?: boolean;
  follow_up_details?: string | null;
  account?: string | null;
  account_code?: string | null;
  agent_name?: string | null;
  agent_id?: string | null;
  priority_level?: string | null;
  ticket_status?: string | null;
  issue_category?: string | null;
  trigger_source?: string | null;
  qa_notes?: string | null;
}

export interface ManagerReviewMeta {
  trainerName?: string;
  qaName?: string;
  account?: string;
  agentName?: string;
  agentId?: string;
  priorityLevel?: string;
  ticketStatus?: string;
  issueCategory?: string;
  triggerSource?: string;
  qaNotes?: string;
}

interface ManagerReviewPanelProps {
  logs: CoachingLogForReview[];
  reviewerName: string;
  reviewerRole: string;
  ticketMetaById?: Record<string, ManagerReviewMeta>;
  onReviewSaved: (
    updated: CoachingLogForReview,
    notificationMessage?: string,
    meta?: ManagerReviewMeta
  ) => void;
}

type ReviewDecisionOption = "Approved" | "Update Requested" | "Declined";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "TEXTAREA" ||
    tag === "INPUT" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function ManagerReviewPanel({
  logs,
  reviewerName,
  reviewerRole,
  ticketMetaById = {},
  onReviewSaved,
}: ManagerReviewPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const [selectedDecisions, setSelectedDecisions] = useState<
    Record<string, ReviewDecisionOption>
  >({});
  const [notesByLog, setNotesByLog] = useState<Record<string, string>>({});
  const [followUpRequiredByLog, setFollowUpRequiredByLog] = useState<
    Record<string, boolean>
  >({});
  const [followUpDetailsByLog, setFollowUpDetailsByLog] = useState<
    Record<string, string>
  >({});
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>(
    {}
  );
  const [inspectedLog, setInspectedLog] = useState<CoachingLogForReview | null>(
    null
  );
  const [savingId, setSavingId] = useState<string | number | null>(null);
  const [feedbackByLog, setFeedbackByLog] = useState<Record<string, string>>(
    {}
  );

  const resolveMeta = (log: CoachingLogForReview): ManagerReviewMeta => {
    const mapped = ticketMetaById[log.ticket_id] || {};
    return {
      trainerName: log.trainer_name || mapped.trainerName || "Assigned Trainer",
      qaName: mapped.qaName || "Assigned QA",
      account:
        log.account ||
        log.account_code ||
        mapped.account ||
        (log.ticket_id.startsWith("LAZ")
          ? "LAZ"
          : log.ticket_id.startsWith("PHC")
            ? "PHC"
            : "General"),
      agentName: log.agent_name || mapped.agentName || "Agent",
      agentId: log.agent_id || mapped.agentId || "",
      priorityLevel: log.priority_level || mapped.priorityLevel || "Medium",
      ticketStatus: log.ticket_status || mapped.ticketStatus || "In Progress",
      issueCategory: log.issue_category || mapped.issueCategory || "Process Error",
      triggerSource: log.trigger_source || mapped.triggerSource || "QA Audit",
      qaNotes: log.qa_notes || mapped.qaNotes || "—",
    };
  };

  const pendingLogs = useMemo(
    () =>
      logs.filter(
        (log) => !log.review_status || log.review_status === "Pending Review"
      ),
    [logs]
  );

  const reviewedLogs = useMemo(
    () =>
      logs.filter(
        (log) => log.review_status && log.review_status !== "Pending Review"
      ),
    [logs]
  );

  const getDecisionForLog = (
    log: CoachingLogForReview
  ): ReviewDecisionOption => {
    const key = String(log.id);
    if (selectedDecisions[key]) return selectedDecisions[key];
    if (
      log.review_status === "Approved" ||
      log.review_status === "Update Requested" ||
      log.review_status === "Declined"
    ) {
      return log.review_status;
    }
    return "Approved";
  };

  const getNotesForLog = (log: CoachingLogForReview): string => {
    const key = String(log.id);
    if (notesByLog[key] !== undefined) return notesByLog[key];
    return log.polish_suggestions || "";
  };

  const getFollowUpRequiredForLog = (log: CoachingLogForReview): boolean => {
    const key = String(log.id);
    if (followUpRequiredByLog[key] !== undefined) {
      return followUpRequiredByLog[key];
    }
    return Boolean(log.follow_up_required);
  };

  const getFollowUpDetailsForLog = (log: CoachingLogForReview): string => {
    const key = String(log.id);
    if (followUpDetailsByLog[key] !== undefined) {
      return followUpDetailsByLog[key];
    }
    return log.follow_up_details || "";
  };

  const handleSaveReview = async (log: CoachingLogForReview) => {
    const key = String(log.id);
    const decision = getDecisionForLog(log);
    const cleanedNotes = getNotesForLog(log).trim();
    const followUpRequired = getFollowUpRequiredForLog(log);
    const cleanedFollowUpDetails = getFollowUpDetailsForLog(log).trim();
    const meta = resolveMeta(log);

    if (
      (decision === "Declined" || decision === "Update Requested") &&
      !cleanedNotes &&
      !cleanedFollowUpDetails
    ) {
      setFeedbackByLog((prev) => ({
        ...prev,
        [key]: `Please provide a message or follow-up reason before selecting "${decision}".`,
      }));
      return;
    }

    setSavingId(log.id);
    setFeedbackByLog((prev) => ({ ...prev, [key]: "" }));

    const reviewedAt = new Date().toISOString();

    const { error } = await supabase
      .from("trainer_coaching_logs")
      .update({
        review_status: decision,
        reviewed_by: reviewerName,
        reviewed_at: reviewedAt,
        polish_suggestions: cleanedNotes || null,
        follow_up_required: followUpRequired,
        follow_up_details: followUpRequired
          ? cleanedFollowUpDetails || null
          : null,
      })
      .eq("id", log.id);

    if (error) {
      setFeedbackByLog((prev) => ({
        ...prev,
        [key]: `Unable to save review decision: ${error.message}`,
      }));
      setSavingId(null);
      return;
    }

    const summaryText =
      decision === "Approved"
        ? `Manager ${reviewerName} (${reviewerRole}) approved coaching log for ${log.ticket_id} (Trainer: ${meta.trainerName}, QA: ${meta.qaName}). Trainer may close/submit or forward to QA.${
            cleanedNotes ? ` Polish notes: "${cleanedNotes}".` : ""
          }`
        : `Manager ${reviewerName} (${reviewerRole}) marked coaching log for ${log.ticket_id} as ${decision} (Trainer: ${meta.trainerName}, QA: ${meta.qaName}).${
            cleanedNotes ? ` Message: "${cleanedNotes}".` : ""
          }${
            followUpRequired
              ? ` Follow-up required: ${cleanedFollowUpDetails || "Yes"}.`
              : ""
          }`;

    try {
      await supabase.from("ticket_thread_entries").insert({
        ticket_id: log.ticket_id,
        entry_type: `Manager Review (${decision})`,
        occurrence_number: 1,
        actor_name: reviewerName,
        actor_role: reviewerRole,
        summary: summaryText,
        corrective_action_flag: followUpRequired ? "Follow-Up Required" : null,
        created_at: reviewedAt,
      });
    } catch {
      // Non-blocking thread log insert
    }

    const updatedRecord: CoachingLogForReview = {
      ...log,
      review_status: decision,
      reviewed_by: reviewerName,
      reviewed_at: reviewedAt,
      polish_suggestions: cleanedNotes || null,
      follow_up_required: followUpRequired,
      follow_up_details: followUpRequired
        ? cleanedFollowUpDetails || null
        : null,
    };

    setExpandedLogIds((prev) => ({ ...prev, [key]: false }));
    if (inspectedLog && String(inspectedLog.id) === key) {
      setInspectedLog(updatedRecord);
    }

    onReviewSaved(updatedRecord, summaryText, meta);
    setFeedbackByLog((prev) => ({
      ...prev,
      [key]: `Saved "${decision}" by ${reviewerName} · Trainer (${meta.trainerName}) & QA (${meta.qaName}) looped.`,
    }));
    setSavingId(null);
  };

  const renderDecisionEditor = (log: CoachingLogForReview) => {
    const key = String(log.id);
    const decision = getDecisionForLog(log);
    const notesValue = getNotesForLog(log);
    const followUpRequired = getFollowUpRequiredForLog(log);
    const followUpDetailsValue = getFollowUpDetailsForLog(log);
    const isSaving = savingId === log.id;
    const feedback = feedbackByLog[key];

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Decision Action
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              ["Approved", "Update Requested", "Declined"] as ReviewDecisionOption[]
            ).map((option) => {
              const active = decision === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() =>
                    setSelectedDecisions((prev) => ({ ...prev, [key]: option }))
                  }
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? option === "Approved"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : option === "Update Requested"
                          ? "border-amber-600 bg-amber-600 text-white"
                          : "border-rose-600 bg-rose-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            {decision === "Approved"
              ? "Coaching Polish Notes / Remarks (Optional)"
              : "Reviewer Message / Required Revision Notes"}
          </label>
          <textarea
            rows={2}
            value={notesValue}
            onChange={(e) =>
              setNotesByLog((prev) => ({ ...prev, [key]: e.target.value }))
            }
            onKeyDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
            }}
            placeholder={
              decision === "Approved"
                ? "Optional commendation or polish note for the trainer..."
                : "Explain what needs to be updated, redone, or why it was declined..."
            }
            className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          />
        </div>

        <div className="space-y-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={followUpRequired}
              onChange={(e) =>
                setFollowUpRequiredByLog((prev) => ({
                  ...prev,
                  [key]: e.target.checked,
                }))
              }
              onKeyDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
              }}
              className="rounded border-slate-300 text-indigo-600"
            />
            Required Trainer Follow-Up
          </label>

          {followUpRequired && (
            <input
              type="text"
              value={followUpDetailsValue}
              onChange={(e) =>
                setFollowUpDetailsByLog((prev) => ({
                  ...prev,
                  [key]: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
              }}
              placeholder="Specify required follow-up or next coaching session details..."
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          )}
        </div>

        {feedback && (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">
            {feedback}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveReview(log)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {isSaving ? "Saving Decision..." : `Save "${decision}" Decision`}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Action Needed Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            ACTION NEEDED ({pendingLogs.length})
          </h4>
        </div>

        {pendingLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No pending coaching logs awaiting action.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingLogs.map((log) => {
              const meta = resolveMeta(log);
              return (
                <div
                  key={log.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-indigo-300 hover:bg-slate-50/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      <button
                        type="button"
                        onClick={() => setInspectedLog(log)}
                        className="font-mono font-bold text-indigo-700 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-900"
                      >
                        {log.ticket_id}
                      </button>{" "}
                      <strong className="text-slate-900">
                        {log.trainer_name}
                      </strong>{" "}
                      · Coached {log.coaching_date}
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedLog(log)}
                      className="text-[11px] font-medium text-indigo-600 hover:underline"
                    >
                      Inspect ticket details →
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">
                    <strong>Action Plan:</strong> {log.action_plan}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Account: <strong>{meta.account}</strong> · Trainer:{" "}
                    <strong>{meta.trainerName}</strong> · QA:{" "}
                    <strong>{meta.qaName}</strong>
                  </p>

                  {renderDecisionEditor(log)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reviewed & Acted On Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            REVIEWED &amp; ACTED ON ({reviewedLogs.length})
          </h4>
          <span className="text-[11px] text-slate-400">
            Approved · Update Requested · Declined
          </span>
        </div>

        {reviewedLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
            No reviewed coaching logs yet.
          </div>
        ) : (
          <div className="space-y-3">
            {reviewedLogs.map((log) => {
              const key = String(log.id);
              const isExpanded = Boolean(expandedLogIds[key]);
              const meta = resolveMeta(log);
              const badgeClass =
                log.review_status === "Approved"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : log.review_status === "Update Requested"
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-rose-200 bg-rose-50 text-rose-700";

              return (
                <div
                  key={log.id}
                  onKeyDown={(e) => {
                    if (isTypingTarget(e.target)) {
                      e.stopPropagation();
                    }
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-indigo-300 hover:bg-slate-50/70"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <button
                          type="button"
                          onClick={() => setInspectedLog(log)}
                          className="font-mono font-bold text-indigo-700 underline decoration-indigo-200 underline-offset-2 hover:text-indigo-900"
                        >
                          {log.ticket_id}
                        </button>
                        <strong className="text-slate-900">
                          {log.trainer_name || meta.trainerName}
                        </strong>
                        <span>· Coached {log.coaching_date}</span>
                      </div>

                      <p className="text-xs text-slate-700">
                        <strong>Action Plan:</strong> {log.action_plan}
                      </p>

                      <p className="text-[11px] text-slate-500">
                        Acted on by{" "}
                        <strong className="text-slate-800">
                          {log.reviewed_by || reviewerName}
                        </strong>
                        {log.reviewed_at
                          ? ` · ${new Date(log.reviewed_at).toLocaleString()}`
                          : ""}{" "}
                        · Trainer: <strong>{meta.trainerName}</strong> · QA:{" "}
                        <strong>{meta.qaName}</strong>
                      </p>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex shrink-0 items-center gap-2"
                    >
                      <span
                        className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-semibold ${badgeClass}`}
                      >
                        {log.review_status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogIds((prev) => ({
                            ...prev,
                            [key]: !prev[key],
                          }))
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                      >
                        {isExpanded ? "Hide Editor" : "Update Decision"}
                      </button>
                    </div>
                  </div>

                  {isExpanded && renderDecisionEditor(log)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Centered Pop-Up Modal for Full Ticket & Coaching Inspection */}
      {inspectedLog && (
        <div
          onClick={() => setInspectedLog(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            {(() => {
              const meta = resolveMeta(inspectedLog);
              return (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                        Ticket &amp; Coaching Inspector
                      </p>
                      <h3 className="mt-1 font-mono text-lg font-bold text-slate-900">
                        {inspectedLog.ticket_id} · {meta.account}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Agent: <strong>{meta.agentName}</strong>
                        {meta.agentId ? ` (${meta.agentId})` : ""} · Priority:{" "}
                        <strong>{meta.priorityLevel}</strong> · Status:{" "}
                        <strong>{meta.ticketStatus}</strong>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectedLog(null)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Close
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Assigned Trainer
                      </div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {meta.trainerName}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="text-[10px] font-bold uppercase text-slate-500">
                        Assigned QA
                      </div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {meta.qaName}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 p-4 text-xs">
                    <div className="font-bold uppercase tracking-wider text-slate-500">
                      Audit &amp; Coaching Details
                    </div>
                    <p className="text-slate-700">
                      <strong>Issue Category:</strong> {meta.issueCategory} ·{" "}
                      <strong>Trigger Source:</strong> {meta.triggerSource}
                    </p>
                    <p className="text-slate-700">
                      <strong>QA Notes:</strong> {meta.qaNotes}
                    </p>
                    <p className="text-slate-700">
                      <strong>Coaching Status &amp; Date:</strong>{" "}
                      {inspectedLog.coaching_status} · Coached{" "}
                      {inspectedLog.coaching_date}
                      {inspectedLog.next_coaching_session
                        ? ` · Next Session: ${inspectedLog.next_coaching_session}`
                        : ""}
                    </p>
                    <p className="text-slate-700">
                      <strong>Action Plan:</strong> {inspectedLog.action_plan}
                    </p>
                    <p className="text-slate-700">
                      <strong>Employee Commitment:</strong>{" "}
                      {inspectedLog.employee_commitment || "—"}
                    </p>
                    <p className="text-slate-700">
                      <strong>Supervisor Commitment:</strong>{" "}
                      {inspectedLog.supervisor_commitment || "—"}
                    </p>
                    <p className="text-slate-700">
                      <strong>Coaching Notes:</strong>{" "}
                      {inspectedLog.coaching_notes || "—"}
                    </p>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 text-xs">
                    <div className="font-bold uppercase tracking-wider text-indigo-700">
                      Latest Manager Review Decision
                    </div>
                    <p className="text-slate-800">
                      <strong>Decision:</strong>{" "}
                      {inspectedLog.review_status || "Pending Review"}
                      {inspectedLog.reviewed_by
                        ? ` · Acted on by ${inspectedLog.reviewed_by}`
                        : ""}
                      {inspectedLog.reviewed_at
                        ? ` (${new Date(inspectedLog.reviewed_at).toLocaleString()})`
                        : ""}
                    </p>
                    {inspectedLog.polish_suggestions && (
                      <p className="text-slate-700">
                        <strong>Notes / Polish Suggestions:</strong>{" "}
                        {inspectedLog.polish_suggestions}
                      </p>
                    )}
                    {inspectedLog.follow_up_required && (
                      <p className="text-slate-700">
                        <strong>Required Follow-Up:</strong>{" "}
                        {inspectedLog.follow_up_details || "Yes"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}