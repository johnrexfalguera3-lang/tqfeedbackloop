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
  operator_profile_id?: number | null;
  logged_by_name?: string | null;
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
  ) => void | Promise<void>;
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

function SingleLogReviewCard({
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
  ) => void | Promise<void>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [decision, setDecision] = useState<ReviewDecisionStatus>(
    log.review_status === "Pending Review" ? "Approved" : log.review_status
  );
  const [reviewerMessage, setReviewerMessage] = useState(
    log.polish_suggestions || ""
  );
  const [followUpRequired, setFollowUpRequired] = useState(
    Boolean(log.follow_up_required)
  );
  const [followUpDetails, setFollowUpDetails] = useState(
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
      return `Coaching log for ${log.ticket_id} was APPROVED by ${reviewerName} (${reviewerRole}). You can now close/submit the ticket and update QA.${noteText ? ` Notes: ${noteText}` : ""}${followUpText}`;
    }
    if (selectedDecision === "Declined") {
      return `Coaching log for ${log.ticket_id} was DECLINED by ${reviewerName} (${reviewerRole}): ${noteText}. Please redo/revise the coaching log before closing the ticket and updating QA.${followUpText}`;
    }
    return `Update / Redo REQUESTED for coaching log ${log.ticket_id} by ${reviewerName} (${reviewerRole}): ${noteText}. Please redo/revise the coaching log before closing the ticket and updating QA.${followUpText}`;
  };

  const handleSaveReview = async (event: React.FormEvent) => {
    event.preventDefault();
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
    const notificationMessage = buildTrainerNotification(decision);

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

    await supabase.from("ticket_thread_entries").insert({
      ticket_id: log.ticket_id,
      entry_type: "Manager Review",
      occurrence_number: 1,
      actor_name: reviewerName,
      actor_role: reviewerRole.toUpperCase(),
      summary: notificationMessage,
      created_at: reviewedAt,
    });

    const updatedRecord: CoachingLogForReview = {
      ...log,
      review_status: decision,
      reviewed_by: reviewerName,
      reviewed_at: reviewedAt,
      polish_suggestions: cleanedMessage,
      follow_up_required: followUpRequired,
      follow_up_details: cleanedFollowUp,
    };

    await onReviewSaved(updatedRecord, notificationMessage);
    setFeedback(`Saved "${decision}" and notified ${log.trainer_name}.`);
    setSaving(false);
  };

  return (
    <form
      onSubmit={handleSaveReview}
      id={`ticket-row-${log.ticket_id}`}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-indigo-700">{log.ticket_id}</span>
            <span className="text-xs text-slate-500">
              Trainer: <strong className="text-slate-800">{log.trainer_name}</strong> ·
              Coached {log.coaching_date}
              {log.next_coaching_session ? ` · Next Session: ${log.next_coaching_session}` : ""}
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900">Action Plan: {log.action_plan}</p>
          <p className="mt-0.5 text-xs text-slate-600">{log.coaching_notes}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span><strong className="text-slate-700">Employee Commitment:</strong> {log.employee_commitment || "—"}</span>
            <span><strong className="text-slate-700">Supervisor Commitment:</strong> {log.supervisor_commitment || "—"}</span>
          </div>
        </div>
        <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${reviewBadgeClass(log.review_status)}`}>
          {log.review_status}
        </span>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">{feedback}</div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">{errorMsg}</div>
      )}

      <div>
        <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600">Review Action</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setDecision("Approved");
              setErrorMsg(null);
            }}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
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
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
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
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              decision === "Declined"
                ? "border-rose-600 bg-rose-600 text-white"
                : "border-rose-300 bg-white text-rose-700 hover:bg-rose-50"
            }`}
          >
            Decline
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          {decision === "Approved"
            ? "Trainer will be notified that the coaching log is approved and can close/submit the ticket and update QA."
            : "Trainer will receive your message so they can redo/revise the coaching log before closing the ticket and updating QA."}
        </p>
      </div>

      <div>
        <label htmlFor={`message-${log.id}`} className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
          {needsMessage
            ? "Required Message to Trainer (Redo / Decline Reason & Polish Notes)"
            : "Coaching Polish Notes / Approval Remarks (Optional)"}{" "}
          {needsMessage && <span className="text-rose-500">*</span>}
        </label>
        <textarea
          id={`message-${log.id}`}
          rows={2}
          value={reviewerMessage}
          onChange={(event) => setReviewerMessage(event.target.value)}
          placeholder={needsMessage ? "Explain what needs to be redone or revised in the coaching log..." : "Optional polish notes or remarks for the trainer..."}
          className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
          required={needsMessage}
        />
      </div>

      <div className="flex items-center">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={followUpRequired} onChange={(event) => setFollowUpRequired(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
          Required Trainer Follow-Up
        </label>
      </div>

      {followUpRequired && (
        <div>
          <label htmlFor={`followup-${log.id}`} className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
            Follow-Up Action Details <span className="text-rose-500">*</span>
          </label>
          <textarea
            id={`followup-${log.id}`}
            rows={2}
            value={followUpDetails}
            onChange={(event) => setFollowUpDetails(event.target.value)}
            placeholder="Specify required follow-up..."
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            required
          />
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${
              log.review_status === "Approved"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : log.review_status === "Update Requested"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : log.review_status === "Declined"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-100 text-slate-700"
            }`}
          >
            {log.review_status || "Pending Review"}
          </span>
          {log.reviewed_by ? (
            <span className="text-slate-600">
              Acted on by <strong>{log.reviewed_by}</strong>
              {log.reviewed_at
                ? ` · ${new Date(log.reviewed_at).toLocaleString()}`
                : ""}
            </span>
          ) : (
            <span className="text-slate-400">Awaiting management action</span>
          )}
        </div>
        <button
          type="submit"
          id={`action-review-${log.ticket_id}`}
          disabled={saving}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving & Notifying..." : `Submit ${decision}`}
        </button>
      </div>
    </form>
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

  return (
    <div className="space-y-4">
      {logs.map((log) => (
        <SingleLogReviewCard
          key={log.id}
          log={log}
          reviewerName={reviewerName}
          reviewerRole={reviewerRole}
          onReviewSaved={onReviewSaved}
        />
      ))}
    </div>
  );
}
