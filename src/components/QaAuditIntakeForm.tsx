"use client";

import React, { useEffect, useState } from "react";
import {
  ACCOUNTS,
  AccountName,
  AgentTenure,
  IssueCategory,
  PRIORITY_MATRIX,
  PriorityLevel,
  QaAuditTicket,
  TicketStatus,
  TriggerSource,
} from "@/types/qaTicket";
import { normalizeAccountName } from "@/lib/accountScope";

const TRIGGER_SOURCES: TriggerSource[] = [
  "Call Out",
  "Error",
  "Complaint",
  "CSAT/DSAT",
  "Calibration",
  "Cascades",
  "Floor Walks - Nesting",
  "Floor Walks - PTI",
];

const ISSUE_CATEGORIES: IssueCategory[] = [
  "Process Error",
  "Behavioral",
  "Soft Skills",
  "Product Knowledge",
  "Compliance",
];

const PRIORITY_LEVELS: PriorityLevel[] = ["High", "Medium", "Low"];

export type NewQaAuditTicketInput = Omit<
  QaAuditTicket,
  "ticketId" | "createdAt" | "ackDueAt" | "interventionDueAt"
>;

interface QaAuditIntakeFormProps {
  onSubmitTicket: (
    ticketInput: NewQaAuditTicketInput
  ) => Promise<QaAuditTicket | void>;
  allowedAccounts?: string[] | null;
}

const inputClass =
  "mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const labelClass =
  "block text-xs font-semibold uppercase tracking-wider text-slate-600";

function priorityCalloutClass(priority: PriorityLevel) {
  if (priority === "High") {
    return "border-rose-200 bg-rose-50/70 text-rose-950";
  }
  if (priority === "Medium") {
    return "border-amber-200 bg-amber-50/70 text-amber-950";
  }
  return "border-emerald-200 bg-emerald-50/70 text-emerald-950";
}

export function QaAuditIntakeForm({
  onSubmitTicket,
  allowedAccounts,
}: QaAuditIntakeFormProps) {
  const [account, setAccount] = useState<AccountName>("SPAVI");
  const [agentName, setAgentName] = useState("");
  const [agentId, setAgentId] = useState("");
  const [agentTenure, setAgentTenure] = useState<AgentTenure>("Regular");
  const [triggerSource, setTriggerSource] = useState<TriggerSource>("Error");
  const [issueCategory, setIssueCategory] =
    useState<IssueCategory>("Process Error");
  const [priorityLevel, setPriorityLevel] = useState<PriorityLevel>("Medium");
  const [callReference, setCallReference] = useState("");
  const [qaNotes, setQaNotes] = useState("");
  const [ticketStatus, setTicketStatus] = useState<TicketStatus>("Open");
  const [unclosedReason, setUnclosedReason] = useState("");
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedRule = PRIORITY_MATRIX[priorityLevel];
  const selectableAccounts =
    allowedAccounts === null || allowedAccounts === undefined
      ? ACCOUNTS
      : ACCOUNTS.filter((account) =>
          allowedAccounts.some(
            (allowed) =>
              normalizeAccountName(allowed) === normalizeAccountName(account)
          )
        );

  useEffect(() => {
    if (selectableAccounts.length === 1) {
      setAccount(selectableAccounts[0]);
    }
  }, [allowedAccounts]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const created = await onSubmitTicket({
        account,
        agentName: agentName.trim(),
        agentId: agentId.trim(),
        agentTenure,
        triggerSource,
        issueCategory,
        priorityLevel,
        callReference: callReference.trim() || "N/A",
        qaNotes: qaNotes.trim(),
        ticketStatus,
        unclosedReason: ticketStatus !== "Closed" ? unclosedReason.trim() : "",
      });

      if (created?.ticketId) {
        setLastCreatedId(created.ticketId);
      }

      setAgentName("");
      setAgentId("");
      setCallReference("");
      setQaNotes("");
      setUnclosedReason("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save ticket."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {lastCreatedId && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>
            Ticket saved successfully:{" "}
            <strong className="font-mono font-bold text-emerald-900">
              {lastCreatedId}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setLastCreatedId(null)}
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

      {/* Row 1: Account & Tenure */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="account" className={labelClass}>
            Account <span className="text-rose-500">*</span>
          </label>
          <select
            id="account"
            value={account}
            onChange={(e) => setAccount(e.target.value as AccountName)}
            className={inputClass}
            required
            disabled={selectableAccounts.length === 1}
          >
            {selectableAccounts.map((acct) => (
              <option key={acct} value={acct}>
                {acct}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="agentTenure" className={labelClass}>
            Agent Tenure <span className="text-rose-500">*</span>
          </label>
          <select
            id="agentTenure"
            value={agentTenure}
            onChange={(e) => setAgentTenure(e.target.value as AgentTenure)}
            className={inputClass}
            required
          >
            <option value="Regular">Regular</option>
            <option value="Trainee">Trainee</option>
          </select>
        </div>
      </div>

      {/* Row 2: Agent Name & Agent ID */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="agentName" className={labelClass}>
            Agent Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="agentName"
            type="text"
            value={agentName}
            onChange={(e) => setAgentName(e.target.value)}
            placeholder="e.g., Juan Dela Cruz"
            className={inputClass}
            required
          />
        </div>

        <div>
          <label htmlFor="agentId" className={labelClass}>
            Agent ID <span className="text-rose-500">*</span>
          </label>
          <input
            id="agentId"
            type="text"
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            placeholder="e.g., 2026070051"
            className={inputClass}
            required
          />
        </div>
      </div>

      {/* Row 3: Trigger Source & Issue Category */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="triggerSource" className={labelClass}>
            Trigger Source <span className="text-rose-500">*</span>
          </label>
          <select
            id="triggerSource"
            value={triggerSource}
            onChange={(e) => setTriggerSource(e.target.value as TriggerSource)}
            className={inputClass}
            required
          >
            {TRIGGER_SOURCES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="issueCategory" className={labelClass}>
            Issue Category <span className="text-rose-500">*</span>
          </label>
          <select
            id="issueCategory"
            value={issueCategory}
            onChange={(e) => setIssueCategory(e.target.value as IssueCategory)}
            className={inputClass}
            required
          >
            {ISSUE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Row 4: Priority Level & Ticket Status */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="priorityLevel" className={labelClass}>
            Priority Level <span className="text-rose-500">*</span>
          </label>
          <select
            id="priorityLevel"
            value={priorityLevel}
            onChange={(e) => setPriorityLevel(e.target.value as PriorityLevel)}
            className={inputClass}
            required
          >
            {PRIORITY_LEVELS.map((prio) => (
              <option key={prio} value={prio}>
                {prio}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ticketStatus" className={labelClass}>
            Ticket Status <span className="text-rose-500">*</span>
          </label>
          <select
            id="ticketStatus"
            value={ticketStatus}
            onChange={(e) => setTicketStatus(e.target.value as TicketStatus)}
            className={inputClass}
            required
          >
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Closed">Closed</option>
          </select>
        </div>
      </div>

      {/* Live Training Intervention Matrix Callout */}
      <div
        className={`rounded-xl border p-4 text-xs space-y-2 ${priorityCalloutClass(
          priorityLevel
        )}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wider">
            {priorityLevel.toUpperCase()} Priority — Training Intervention Guide
          </span>
          <div className="flex flex-wrap gap-2 font-semibold">
            <span className="rounded-md bg-white/80 px-2.5 py-0.5 border border-black/10">
              Ack TAT: {selectedRule.acknowledgmentTatLabel}
            </span>
            <span className="rounded-md bg-white/80 px-2.5 py-0.5 border border-black/10">
              Intervention TAT: {selectedRule.interventionTatLabel}
            </span>
          </div>
        </div>
        <p>
          <strong>Requirement:</strong> {selectedRule.requirement}
        </p>
        <p>
          <strong>Recommended Action:</strong> {selectedRule.recommendedAction}
        </p>
      </div>

      {/* Conditional Unclosed / Pending Reason */}
      {ticketStatus !== "Closed" && (
        <div>
          <label htmlFor="unclosedReason" className={labelClass}>
            Unclosed / Pending Reason
          </label>
          <input
            id="unclosedReason"
            type="text"
            value={unclosedReason}
            onChange={(e) => setUnclosedReason(e.target.value)}
            placeholder="Reason ticket is still open (for TAT tracking)"
            className={inputClass}
          />
        </div>
      )}

      {/* Call Reference */}
      <div>
        <label htmlFor="callReference" className={labelClass}>
          Call Reference{" "}
          <span className="normal-case font-normal text-slate-400">
            (Call ID, if available)
          </span>
        </label>
        <input
          id="callReference"
          type="text"
          value={callReference}
          onChange={(e) => setCallReference(e.target.value)}
          placeholder="Call ID or N/A"
          className={inputClass}
        />
      </div>

      {/* QA Notes */}
      <div>
        <label htmlFor="qaNotes" className={labelClass}>
          QA Notes <span className="text-rose-500">*</span>
        </label>
        <textarea
          id="qaNotes"
          rows={4}
          value={qaNotes}
          onChange={(e) => setQaNotes(e.target.value)}
          placeholder="Audit observations and coaching focus areas..."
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
          {submitting ? "Creating Ticket..." : "Create QA Ticket"}
        </button>
      </div>
    </form>
  );
}
