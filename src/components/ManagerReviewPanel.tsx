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
  onReviewSaved: (updated: CoachingLogForReview) => void;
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
  onReviewSaved: (updated: CoachingLogForReview) => void;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [decision, setDecision] = useState<ReviewDecisionStatus>(
    log.review_status === "Pending Review" ? "Approved" : log.review_status
  );
  const [polishSuggestions, setPolishSuggestions] = useState(log.polish_suggestions || "");
  const [followUpRequired, setFollowUpRequired] = useState(Boolean(log.follow_up_required));
  const [followUpDetails, setFollowUpDetails] = useState(log.follow_up_details || "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveReview = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setSaving(true);

    const reviewedAt = new Date().toISOString();
    const cleanedPolish = polishSuggestions.trim() || null;
    const cleanedFollowUp = followUpRequired ? followUpDetails.trim() || null : null;

    const { error } = await supabase
      .from("trainer_coaching_logs")
      .update({
        review_status: decision,
        reviewed_by: reviewerName,
        reviewed_at: reviewedAt,
        polish_suggestions: cleanedPolish,
        follow_up_required: followUpRequired,
        follow_up_details: cleanedFollowUp,
      })
      .eq("id", log.id);

    if (error) {
      setErrorMsg(error.message);
      setSaving(false);
      return;
    }

    const summaryParts = [`Decision: ${decision}`];
    if (cleanedPolish) summaryParts.push(`Polish: ${cleanedPolish}`);
    if (followUpRequired) {
      summaryParts.push(`Follow-Up Required${cleanedFollowUp ? `: ${cleanedFollowUp}` : ""}`);
    }

    await supabase.from("ticket_thread_entries").insert({
      ticket_id: log.ticket_id,
      entry_type: "Manager Review",
      occurrence_number: 1,
      actor_name: reviewerName,
      actor_role: reviewerRole.toUpperCase(),
      summary: summaryParts.join(" · "),
      created_at: reviewedAt,
    });

    const updatedRecord: CoachingLogForReview = {
      ...log,
      review_status: decision,
      reviewed_by: reviewerName,
      reviewed_at: reviewedAt,
      polish_suggestions: cleanedPolish,
      follow_up_required: followUpRequired,
      follow_up_details: cleanedFollowUp,
    };

    onReviewSaved(updatedRecord);
    setFeedback(`Saved "${decision}" review for ${log.ticket_id}.`);
    setSaving(false);
  };

  return (
    <form
      onSubmit={handleSaveReview}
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
            <span>
              <strong className="text-slate-700">Employee Commitment:</strong>{" "}
              {log.employee_commitment || "—"}
            </span>
            <span>
              <strong className="text-slate-700">Supervisor Commitment:</strong>{" "}
              {log.supervisor_commitment || "—"}
            </span>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`decision-${log.id}`} className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
            Review Decision
          </label>
          <select
            id={`decision-${log.id}`}
            value={decision}
            onChange={(event) => setDecision(event.target.value as ReviewDecisionStatus)}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="Approved">Approve</option>
            <option value="Update Requested">Request to Update Coaching Log</option>
            <option value="Declined">Decline</option>
          </select>
        </div>
        <div className="flex items-end pb-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={followUpRequired}
              onChange={(event) => setFollowUpRequired(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Required Trainer Follow-Up
          </label>
        </div>
      </div>

      <div>
        <label htmlFor={`polish-${log.id}`} className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
          Coaching Polish Suggestions
        </label>
        <textarea
          id={`polish-${log.id}`}
          rows={2}
          value={polishSuggestions}
          onChange={(event) => setPolishSuggestions(event.target.value)}
          placeholder="Suggestions to make the coaching session or documentation sharper and more polished..."
          className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
        />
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
            placeholder="Specify required follow-up (e.g., calibration check, refresher huddle, floor check)..."
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            required
          />
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <span className="text-[11px] text-slate-400">
          {log.reviewed_by ? `Last reviewed by ${log.reviewed_by}` : "Awaiting management sign-off"}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving Review..." : "Save Review Decision"}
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
