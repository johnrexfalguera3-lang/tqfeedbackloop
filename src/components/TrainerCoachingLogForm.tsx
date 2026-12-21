"use client";

import React, { useEffect, useState } from "react";

export type CoachingStatus =
  | "Request Acknowledged"
  | "Coaching In Progress"
  | "Coaching Completed";

export interface OpenTicketOption {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  priorityLevel: string;
  issueCategory: string;
  ticketStatus: string;
  createdAt?: string;
}

export interface NewTrainerCoachingLogInput {
  ticketId: string;
  trainerName: string;
  coachingStatus: CoachingStatus;
  coachingDate: string;
  actionPlan: string;
  employeeCommitment: string;
  supervisorCommitment: string;
  nextCoachingSession: string; // YYYY-MM-DD or ""
  coachingNotes: string;
  isRedo?: boolean;
}

interface TrainerCoachingLogFormProps {
  availableTickets: OpenTicketOption[];
  defaultTrainerName?: string;
  initialTicketId?: string;
  isRedo?: boolean;
  onSubmitLog: (input: NewTrainerCoachingLogInput) => Promise<void>;
}

const COACHING_STATUS_DESCRIPTIONS: Record<CoachingStatus, string> = {
  "Request Acknowledged":
    "Seen / received by Trainer — preparing the coaching action plan.",
  "Coaching In Progress":
    "Trainer is actively conducting coaching or implementing the action plan.",
  "Coaching Completed":
    "Coaching session completed and ready for QA review / ticket closure.",
};

const inputClass =
  "mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const labelClass =
  "block text-xs font-semibold uppercase tracking-wider text-slate-600";

export function TrainerCoachingLogForm({
  availableTickets,
  defaultTrainerName = "",
  initialTicketId = "",
  isRedo = false,
  onSubmitLog,
}: TrainerCoachingLogFormProps) {
  const todayStr = new Date().toISOString().split("T")[0];

  const [ticketId, setTicketId] = useState<string>(
    initialTicketId || availableTickets[0]?.ticketId || ""
  );
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [trainerName, setTrainerName] = useState<string>(defaultTrainerName);
  const [coachingStatus, setCoachingStatus] =
    useState<CoachingStatus>("Request Acknowledged");
  const [coachingDate, setCoachingDate] = useState<string>(todayStr);
  const [actionPlan, setActionPlan] = useState<string>("");
  const [employeeCommitment, setEmployeeCommitment] = useState<string>("");
  const [supervisorCommitment, setSupervisorCommitment] = useState<string>("");
  const [nextCoachingSession, setNextCoachingSession] = useState<string>("");
  const [coachingNotes, setCoachingNotes] = useState<string>("");
  const [lastLoggedTicket, setLastLoggedTicket] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (initialTicketId) {
      setTicketId(initialTicketId);
      return;
    }
    if (!ticketId && availableTickets.length > 0) {
      setTicketId(availableTickets[0].ticketId);
    }
  }, [availableTickets, initialTicketId, ticketId]);

  useEffect(() => {
    if (defaultTrainerName && !trainerName) {
      setTrainerName(defaultTrainerName);
    }
  }, [defaultTrainerName, trainerName]);

  const selectedTicket = availableTickets.find((t) => t.ticketId === ticketId);

  const handleCopyTicketId = async () => {
    if (!ticketId) return;
    try {
      await navigator.clipboard.writeText(ticketId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1500);
    } catch {
      setCopiedId(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!ticketId.trim()) {
      setErrorMsg("Please select or enter a QA Ticket ID.");
      return;
    }

    const trimmedTicketId = ticketId.trim();
    const trimmedTrainerName = trainerName.trim();
    const trimmedActionPlan = actionPlan.trim();

    setSubmitting(true);
    try {
      await onSubmitLog({
        ticketId: trimmedTicketId,
        trainerName: trimmedTrainerName,
        coachingStatus,
        coachingDate,
        actionPlan: trimmedActionPlan,
        employeeCommitment: employeeCommitment.trim(),
        supervisorCommitment: supervisorCommitment.trim(),
        nextCoachingSession,
        coachingNotes: coachingNotes.trim(),
        isRedo,
      });

      setLastLoggedTicket(trimmedTicketId);
      setActionPlan("");
      setEmployeeCommitment("");
      setSupervisorCommitment("");
      setNextCoachingSession("");
      setCoachingNotes("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save coaching log."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {lastLoggedTicket && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>
            Coaching log saved for{" "}
            <strong className="font-mono font-bold text-emerald-900">
              {lastLoggedTicket}
            </strong>{" "}
            — QA has been notified of the status update.
          </span>
          <button
            type="button"
            onClick={() => setLastLoggedTicket(null)}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="ticketId" className={labelClass}>
              QA Ticket ID <span className="text-rose-500">*</span>
            </label>
            {ticketId && (
              <button
                type="button"
                onClick={handleCopyTicketId}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                {copiedId ? "Copied!" : "Copy ID"}
              </button>
            )}
          </div>

          {availableTickets.length > 0 ? (
            <select
              id="ticketId"
              value={ticketId}
              onChange={(e) => setTicketId(e.target.value)}
              className={inputClass}
              required
            >
              {availableTickets.map((t) => (
                <option key={t.ticketId} value={t.ticketId}>
                  {t.ticketId} — {t.account} ({t.agentName})
                </option>
              ))}
            </select>
          ) : (
            <input
              id="ticketId"
              type="text"
              value={ticketId}
              onChange={(e) => setTicketId(e.target.value)}
              placeholder="e.g., SPAVI-2026-0001"
              className={inputClass}
              required
            />
          )}
        </div>

        <div>
          <label htmlFor="trainerName" className={labelClass}>
            Trainer Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="trainerName"
            type="text"
            value={trainerName}
            onChange={(e) => setTrainerName(e.target.value)}
            placeholder="e.g., Trainer Name or qatestuser"
            className={inputClass}
            required
          />
        </div>
      </div>

      {selectedTicket && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span>
            <strong className="font-semibold text-slate-800">Ticket ID:</strong>{" "}
            <span className="font-mono font-semibold text-indigo-700">
              {selectedTicket.ticketId}
            </span>
          </span>
          <span>
            <strong className="font-semibold text-slate-800">Account:</strong>{" "}
            {selectedTicket.account}
          </span>
          <span>
            <strong className="font-semibold text-slate-800">Agent:</strong>{" "}
            {selectedTicket.agentName} ({selectedTicket.agentId})
          </span>
          <span>
            <strong className="font-semibold text-slate-800">Category:</strong>{" "}
            {selectedTicket.issueCategory}
          </span>
          <span>
            <strong className="font-semibold text-slate-800">Priority:</strong>{" "}
            {selectedTicket.priorityLevel}
          </span>
          <span>
            <strong className="font-semibold text-slate-800">Status:</strong>{" "}
            {selectedTicket.ticketStatus}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="coachingStatus" className={labelClass}>
            Coaching Status <span className="text-rose-500">*</span>
          </label>
          <select
            id="coachingStatus"
            value={coachingStatus}
            onChange={(e) =>
              setCoachingStatus(e.target.value as CoachingStatus)
            }
            className={inputClass}
            required
          >
            <option value="Request Acknowledged">Request Acknowledged</option>
            <option value="Coaching In Progress">Coaching In Progress</option>
            <option value="Coaching Completed">Coaching Completed</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">
            {COACHING_STATUS_DESCRIPTIONS[coachingStatus]}
          </p>
        </div>

        <div>
          <label htmlFor="coachingDate" className={labelClass}>
            Coaching Date <span className="text-rose-500">*</span>
          </label>
          <input
            id="coachingDate"
            type="date"
            value={coachingDate}
            onChange={(e) => setCoachingDate(e.target.value)}
            className={inputClass}
            required
          />
        </div>

        <div>
          <label htmlFor="nextCoachingSession" className={labelClass}>
            Next Coaching Session
          </label>
          <input
            id="nextCoachingSession"
            type="date"
            value={nextCoachingSession}
            onChange={(e) => setNextCoachingSession(e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-xs text-slate-500">
            Set date if repeat violation or no progress is made.
          </p>
        </div>
      </div>

      <div>
        <label htmlFor="actionPlan" className={labelClass}>
          Action Plan <span className="text-rose-500">*</span>
        </label>
        <input
          id="actionPlan"
          type="text"
          value={actionPlan}
          onChange={(e) => setActionPlan(e.target.value)}
          placeholder="e.g., 1-on-1 refresher, calibration review, and live call monitoring"
          className={inputClass}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="employeeCommitment" className={labelClass}>
            Employee Commitment <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="employeeCommitment"
            rows={3}
            value={employeeCommitment}
            onChange={(e) => setEmployeeCommitment(e.target.value)}
            placeholder="Agent's stated commitment to correct the behavior/process..."
            className={inputClass}
            required
          />
        </div>

        <div>
          <label htmlFor="supervisorCommitment" className={labelClass}>
            Supervisor&apos;s Commitment <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="supervisorCommitment"
            rows={3}
            value={supervisorCommitment}
            onChange={(e) => setSupervisorCommitment(e.target.value)}
            placeholder="Supervisor's follow-up and floor reinforcement commitment..."
            className={inputClass}
            required
          />
        </div>
      </div>

      <div>
        <label htmlFor="coachingNotes" className={labelClass}>
          Coaching Notes <span className="text-rose-500">*</span>
        </label>
        <textarea
          id="coachingNotes"
          rows={4}
          value={coachingNotes}
          onChange={(e) => setCoachingNotes(e.target.value)}
          placeholder="Key discussion points, coaching observations, and re-audit readiness..."
          className={inputClass}
          required
        />
      </div>

      <div className="pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? "Submitting Coaching Log..."
            : "Submit Coaching Log & Notify QA"}
        </button>
      </div>
    </form>
  );
}