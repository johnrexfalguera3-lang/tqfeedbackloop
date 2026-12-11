"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { reopenTicketWithIntervention } from "@/lib/interventionActions";
import { getPriorityMatrixRule } from "@/lib/philcareWorkflow";

export type CorrectiveActionFlag =
  | "Coaching"
  | "Warning Recommended"
  | "NTE Recommended";

export interface ReopenableTicket {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  issueCategory: string;
  priorityLevel: string;
  ticketStatus: string;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
}

interface ReopenTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  ticket: ReopenableTicket | null;
  actorName: string;
  actorRole: "QA" | "Trainer";
  onReopened: (updated: {
    ticketId: string;
    occurrenceNumber: number;
    correctiveActionFlag: CorrectiveActionFlag;
    ticketStatus: "Reopened";
  }) => void;
}

function getSuggestedFlag(nextOccurrence: number): CorrectiveActionFlag {
  if (nextOccurrence >= 3) return "NTE Recommended";
  if (nextOccurrence === 2) return "Warning Recommended";
  return "Coaching";
}

export function ReopenTicketModal({
  isOpen,
  onClose,
  ticket,
  actorName,
  actorRole,
  onReopened,
}: ReopenTicketModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const currentOccurrence = ticket?.occurrenceNumber ?? 1;
  const nextOccurrence = currentOccurrence + 1;

  const [actionFlag, setActionFlag] =
    useState<CorrectiveActionFlag>(getSuggestedFlag(nextOccurrence));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [interventionRequired, setInterventionRequired] = useState(
    getPriorityMatrixRule(ticket?.priorityLevel).defaultInterventionRecommended
  );
  const [interventionOwnerRole, setInterventionOwnerRole] = useState<"qa" | "trainer">(
    getPriorityMatrixRule(ticket?.priorityLevel).defaultOwnerRole
  );

  if (!isOpen || !ticket) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (!reason.trim()) {
      setErrorMsg(
        "Please enter the repeat infraction or audit concern reason."
      );
      return;
    }

    setSaving(true);
    const nowIso = new Date().toISOString();
    const cleanedReason = reason.trim();

    try {
      await reopenTicketWithIntervention({
        ticketId: ticket.ticketId,
        account: ticket.account,
        agentName: ticket.agentName,
        agentId: ticket.agentId,
        priorityLevel: ticket.priorityLevel,
        actorName,
        actorRole: actorRole.toLowerCase() as "qa" | "trainer",
        reason: cleanedReason,
        interventionRequired,
        interventionOwnerRole,
        interventionAssigneeName: interventionOwnerRole === "trainer"
          ? actorName
          : undefined,
      });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Failed to reopen ticket.");
      setSaving(false);
      return;
    }

    await supabase
      .from("qa_audit_tickets")
      .update({
        occurrence_number: nextOccurrence,
        corrective_action_flag: actionFlag,
      })
      .eq("ticket_id", ticket.ticketId);

    const { error: threadError } = await supabase
      .from("ticket_thread_entries")
      .insert({
        ticket_id: ticket.ticketId,
        entry_type: "Reopened",
        occurrence_number: nextOccurrence,
        actor_name: actorName,
        actor_role: actorRole,
        summary: `Occurrence #${nextOccurrence} (${actionFlag}) — ${cleanedReason}`,
        corrective_action_flag: actionFlag,
        created_at: nowIso,
      });

    if (threadError) {
      setErrorMsg(
        `Ticket reopened, but the thread entry failed: ${threadError.message}`
      );
      setSaving(false);
      return;
    }

    onReopened({
      ticketId: ticket.ticketId,
      occurrenceNumber: nextOccurrence,
      correctiveActionFlag: actionFlag,
      ticketStatus: "Reopened",
    });

    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              Threaded Reopening · Progressive Action
            </p>
            <h3 className="text-base font-bold text-slate-900">
              Reopen Ticket {ticket.ticketId}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
            <div>
              <strong>Agent:</strong> {ticket.agentName} ({ticket.agentId}) ·{" "}
              <strong>Account:</strong> {ticket.account}
            </div>
            <div>
              <strong>Category:</strong> {ticket.issueCategory} ·{" "}
              <strong>Thread Occurrence:</strong> #{currentOccurrence} →{" "}
              <span className="font-bold text-amber-800">
                #{nextOccurrence}
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor="actionFlag"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Progressive Action Flag <span className="text-rose-500">*</span>
            </label>
            <select
              id="actionFlag"
              value={actionFlag}
              onChange={(event) =>
                setActionFlag(event.target.value as CorrectiveActionFlag)
              }
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            >
              <option value="Coaching">Coaching</option>
              <option value="Warning Recommended">
                Warning Recommended
              </option>
              <option value="NTE Recommended">NTE Recommended</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Suggested for occurrence #{nextOccurrence}:{" "}
              <strong>{getSuggestedFlag(nextOccurrence)}</strong> (override if
              QA, Trainer, or Supervisor decides otherwise).
            </p>
          </div>

          <div>
            <label
              htmlFor="reopenReason"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Repeat Infraction / Audit Concern Details{" "}
              <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="reopenReason"
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Describe the recurring error, audit finding, or coaching follow-up trigger..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              required
            />
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={interventionRequired}
                onChange={(event) => setInterventionRequired(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Assign intervention
            </label>
            {interventionRequired && (
              <label className="text-xs font-semibold text-slate-700">
                Intervention owner
                <select
                  value={interventionOwnerRole}
                  onChange={(event) =>
                    setInterventionOwnerRole(event.target.value as "qa" | "trainer")
                  }
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  <option value="trainer">Trainer</option>
                  <option value="qa">QA</option>
                </select>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              {saving ? "Reopening..." : `Reopen as #${nextOccurrence}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
