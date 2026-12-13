"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type ReviewDecisionStatus =
  | "Pending Review"
  | "Approved"
  | "Update Requested"
  | "Declined";

export interface CoachingLogForReview {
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
  review_status: ReviewDecisionStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  polish_suggestions: string | null;
  follow_up_required: boolean;
  follow_up_details: string | null;
}

interface ManagerReviewPanelProps {
  logs: CoachingLogForReview[];
  reviewerName: string;
  reviewerRole: string;
  onReviewSaved: (
    updated: CoachingLogForReview,
    notificationMessage: string
  ) => void;
}

function reviewBadgeClass(status: ReviewDecisionStatus) {
  if (status === "Approved") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "Update Requested") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (status === "Declined") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function formatTextField(value: string | null | undefined): string {
  const cleaned = (value || "").trim();
  return cleaned.length > 0 ? cleaned : "Not specified";
}

function ActiveReviewFormCard({
  log,
  reviewerName,
  reviewerRole,
  onReviewSaved,
  onCancelEdit,
}: {
  log: CoachingLogForReview;
  reviewerName: string;
  reviewerRole: string;
  onReviewSaved: (
    updated: CoachingLogForReview,
    notificationMessage: string
  ) => void;
  onCancelEdit?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [decision, setDecision] = useState<ReviewDecisionStatus>(
    log.review_status === "Pending Review" ? "Approved" : log.review_status
  );
  const [reviewerMessage, setReviewerMessage] = useState<string>(
    log.polish_suggestions || ""
  );
  const [followUpRequired, setFollowUpRequired] = useState<boolean>(
    Boolean(log.follow_up_required)
  );
  const [followUpDetails, setFollowUpDetails] = useState<string>(
    log.follow_up_details || ""
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const needsMessage =
    decision === "Declined" || decision === "Update Requested";

  const buildTrainerNotification = (selectedDecision: ReviewDecisionStatus) => {
    const noteText = reviewerMessage.trim();
    const followUpText =
      followUpRequired && followUpDetails.trim()
        ? ` Follow-up required: ${followUpDetails.trim()}`
        : followUpRequired
          ? " Follow-up required."
          : "";

    if (selectedDecision === "Approved") {
      return `Coaching log for ${log.ticket_id} was APPROVED by ${reviewerName} (${reviewerRole}). You can now close/submit the ticket and update QA.${
        noteText ? ` Notes: ${noteText}` : ""
      }${followUpText}`;
    }

    if (selectedDecision === "Declined") {
      return `Coaching log for ${log.ticket_id} was DECLINED by ${reviewerName} (${reviewerRole}): ${noteText}. Please redo/revise the coaching log before closing the ticket and updating QA.${followUpText}`;
    }

    return `Update / Redo REQUESTED for coaching log ${log.ticket_id} by ${reviewerName} (${reviewerRole}): ${noteText}. Please redo/revise the coaching log before closing the ticket and updating QA.${followUpText}`;
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    if (needsMessage && !reviewerMessage.trim()) {
      setErrorMsg(
        `Please enter a message explaining why this coaching log is being ${
          decision === "Declined" ? "declined" : "sent back for update/redo"
        }.`
      );
      return;
    }

    if (followUpRequired && !followUpDetails.trim()) {
      setErrorMsg("Please enter the required Trainer follow-up details.");
      return;
    }

    setSaving(true);
    const reviewedAt = new Date().toISOString();
    const cleanedMessage = reviewerMessage.trim() || null;
    const cleanedFollowUp = followUpRequired
      ? followUpDetails.trim() || null
      : null;
    const notifMessage = buildTrainerNotification(decision);

    const { error } = await supabase
      .from("trainer_coaching_logs")
      .update({
        review_status: decision,
        reviewed_by: reviewerName,
        reviewed_at: reviewedAt,
        polish_suggestions: cleanedMessage,
        follow_up_required: followUpRequired,
        follow_up_details: cleanedFollowUp,
      })
      .eq("id", log.id);

    if (error) {
      setErrorMsg(error.message);
      setSaving(false);
      return;
    }

    try {
      await supabase.from("ticket_thread_entries").insert({
        ticket_id: log.ticket_id,
        entry_type: "Manager Review",
        occurrence_number: 1,
        actor_name: reviewerName,
        actor_role: reviewerRole.toUpperCase(),
        summary: notifMessage,
        created_at: reviewedAt,
      });
    } catch {
      // Non-blocking thread entry insert
    }

    const updatedRecord: CoachingLogForReview = {
      ...log,
      review_status: decision,
      reviewed_by: reviewerName,
      reviewed_at: reviewedAt,
      polish_suggestions: cleanedMessage,
      follow_up_required: followUpRequired,
      follow_up_details: cleanedFollowUp,
    };

    onReviewSaved(updatedRecord, notifMessage);
    setFeedback(`Saved "${decision}" and notified ${log.trainer_name}.`);
    setSaving(false);
    if (onCancelEdit) {
      onCancelEdit();
    }
  };

  return (
    <form
      onSubmit={handleSaveReview}
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-bold text-indigo-700">
              {log.ticket_id}
            </span>
            <span className="text-slate-500">
              Trainer:{" "}
              <strong className="text-slate-800">{log.trainer_name}</strong> ·
              Coached {log.coaching_date}
              {log.next_coaching_session
                ? ` · Next: ${log.next_coaching_session}`
                : ""}
            </span>
          </div>

          <p className="text-xs font-semibold text-slate-900 sm:text-sm">
            Action Plan: {formatTextField(log.action_plan)}
          </p>

          {(log.coaching_notes || "").trim().length > 0 && (
            <p className="text-xs text-slate-600">
              <strong className="text-slate-700">Notes:</strong>{" "}
              {log.coaching_notes.trim()}
            </p>
          )}

          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
            <span>
              <strong className="text-slate-700">Employee:</strong>{" "}
              {formatTextField(log.employee_commitment)}
            </span>
            <span>
              <strong className="text-slate-700">Supervisor:</strong>{" "}
              {formatTextField(log.supervisor_commitment)}
            </span>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${reviewBadgeClass(
            log.review_status
          )}`}
        >
          {log.review_status}
        </span>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDecision("Approved");
              setErrorMsg(null);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              decision === "Approved"
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"
            }`}
          >
            Approve
          </button>

          <button
            type="button"
            onClick={() => {
              setDecision("Update Requested");
              setErrorMsg(null);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              decision === "Update Requested"
                ? "border-amber-600 bg-amber-600 text-white"
                : "border-amber-300 bg-white text-amber-800 hover:bg-amber-50"
            }`}
          >
            Request Update / Redo
          </button>

          <button
            type="button"
            onClick={() => {
              setDecision("Declined");
              setErrorMsg(null);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              decision === "Declined"
                ? "border-rose-600 bg-rose-600 text-white"
                : "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
            }`}
          >
            Decline
          </button>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={followUpRequired}
            onChange={(e) => setFollowUpRequired(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Required Trainer Follow-Up
        </label>
      </div>

      <div>
        <label
          htmlFor={`message-${log.id}`}
          className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
        >
          {needsMessage
            ? "Required Message to Trainer (Redo / Decline Reason)"
            : "Coaching Polish Notes / Remarks (Optional)"}{" "}
          {needsMessage && <span className="text-rose-500">*</span>}
        </label>
        <textarea
          id={`message-${log.id}`}
          rows={needsMessage ? 2 : 1}
          value={reviewerMessage}
          onChange={(e) => setReviewerMessage(e.target.value)}
          placeholder={
            needsMessage
              ? "Explain what needs to be redone or revised..."
              : "Optional polish notes or remarks..."
          }
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 sm:text-sm"
          required={needsMessage}
        />
      </div>

      {followUpRequired && (
        <div>
          <label
            htmlFor={`followup-${log.id}`}
            className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
          >
            Follow-Up Action Details <span className="text-rose-500">*</span>
          </label>
          <textarea
            id={`followup-${log.id}`}
            rows={1}
            value={followUpDetails}
            onChange={(e) => setFollowUpDetails(e.target.value)}
            placeholder="Specify required follow-up..."
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 sm:text-sm"
            required={followUpRequired}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <span className="text-[11px] text-slate-500">
          {log.reviewed_by ? (
            <>
              Acted on by{" "}
              <strong className="text-slate-700">{log.reviewed_by}</strong>
              {log.reviewed_at
                ? ` · ${new Date(log.reviewed_at).toLocaleString()}`
                : ""}
            </>
          ) : (
            <span className="text-slate-400">Awaiting management sign-off</span>
          )}
        </span>

        <div className="flex items-center gap-2">
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : `Submit ${decision}`}
          </button>
        </div>
      </div>
    </form>
  );
}

function CompiledReviewedLogRow({
  log,
  reviewerName,
  reviewerRole,
  onReviewSaved,
}: {
  log: CoachingLogForReview;
  reviewerName: string;
  reviewerRole: string;
  onReviewSaved: (
    updated: CoachingLogForReview,
    notificationMessage: string
  ) => void;
}) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <ActiveReviewFormCard
        log={log}
        reviewerName={reviewerName}
        reviewerRole={reviewerRole}
        onReviewSaved={onReviewSaved}
        onCancelEdit={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-bold text-indigo-700">
            {log.ticket_id}
          </span>
          <span className="font-semibold text-slate-800">
            {log.trainer_name}
          </span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-500">Coached {log.coaching_date}</span>
          {log.follow_up_required && (
            <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              Follow-Up Required
            </span>
          )}
        </div>

        <p className="truncate text-xs text-slate-600">
          <strong className="text-slate-700">Action Plan:</strong>{" "}
          {formatTextField(log.action_plan)}
        </p>

        <p className="text-[11px] text-slate-500">
          {log.reviewed_by ? (
            <>
              Acted on by{" "}
              <strong className="text-slate-700">{log.reviewed_by}</strong>
              {log.reviewed_at
                ? ` · ${new Date(log.reviewed_at).toLocaleString()}`
                : ""}
            </>
          ) : (
            "Reviewed"
          )}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${reviewBadgeClass(
            log.review_status
          )}`}
        >
          {log.review_status}
        </span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
        >
          Update Decision
        </button>
      </div>
    </div>
  );
}

export function ManagerReviewPanel({
  logs,
  reviewerName,
  reviewerRole,
  onReviewSaved,
}: ManagerReviewPanelProps) {
  if (logs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center text-sm text-slate-500">
        No coaching logs available for review yet.
      </div>
    );
  }

  const pendingLogs = logs.filter((l) => l.review_status === "Pending Review");
  const reviewedLogs = logs.filter((l) => l.review_status !== "Pending Review");

  return (
    <div className="space-y-5">
      {/* Logs Requiring Action */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Action Needed ({pendingLogs.length})
          </h4>
        </div>

        {pendingLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 text-xs text-slate-500">
            No pending coaching logs awaiting action.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingLogs.map((log) => (
              <ActiveReviewFormCard
                key={log.id}
                log={log}
                reviewerName={reviewerName}
                reviewerRole={reviewerRole}
                onReviewSaved={onReviewSaved}
              />
            ))}
          </div>
        )}
      </div>

      {/* Compiled Approved / Request Update / Declined Logs */}
      {reviewedLogs.length > 0 && (
        <div className="space-y-2.5 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Reviewed &amp; Acted On ({reviewedLogs.length})
            </h4>
            <span className="text-[11px] text-slate-400">
              Approved · Update Requested · Declined
            </span>
          </div>

          <div className="space-y-2">
            {reviewedLogs.map((log) => (
              <CompiledReviewedLogRow
                key={log.id}
                log={log}
                reviewerName={reviewerName}
                reviewerRole={reviewerRole}
                onReviewSaved={onReviewSaved}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}