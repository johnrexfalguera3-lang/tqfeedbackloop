import React, { useState } from "react";
import {
  ACCOUNTS,
  AccountName,
  AgentTenure,
  IssueCategory,
  PriorityLevel,
  QaAuditTicket,
  TicketStatus,
  TriggerSource,
  formatOptionBTicketId,
} from "../types/qaTicket";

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

interface QaAuditIntakeFormProps {
  onSubmitTicket: (ticket: QaAuditTicket) => void;
  getNextSequence?: (account: AccountName, year: number) => number;
}

export function QaAuditIntakeForm({
  onSubmitTicket,
  getNextSequence = () => 1,
}: QaAuditIntakeFormProps) {
  const [account, setAccount] = useState<AccountName>("SPAVI");
  const [agentName, setAgentName] = useState("");
  const [agentId, setAgentId] = useState("");
  const [agentTenure, setAgentTenure] = useState<AgentTenure>("Regular");
  const [triggerSource, setTriggerSource] = useState<TriggerSource>("Error");
  const [issueCategory, setIssueCategory] = useState<IssueCategory>("Process Error");
  const [priorityLevel, setPriorityLevel] = useState<PriorityLevel>("Medium");
  const [callReference, setCallReference] = useState("");
  const [qaNotes, setQaNotes] = useState("");
  const [ticketStatus, setTicketStatus] = useState<TicketStatus>("Open");
  const [unclosedReason, setUnclosedReason] = useState("");
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const year = new Date().getFullYear();
    const seq = getNextSequence(account, year);
    const ticketId = formatOptionBTicketId(account, seq, year);

    const ticket: QaAuditTicket = {
      ticketId,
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
      createdAt: new Date().toISOString(),
    };

    onSubmitTicket(ticket);
    setLastCreatedId(ticketId);

    setAgentName("");
    setAgentId("");
    setCallReference("");
    setQaNotes("");
    setUnclosedReason("");
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
      {lastCreatedId && (
        <div role="status">
          Generated Ticket ID: <strong>{lastCreatedId}</strong>
        </div>
      )}

      <div>
        <label htmlFor="account">Account *</label>
        <select
          id="account"
          value={account}
          onChange={(e) => setAccount(e.target.value as AccountName)}
          required
        >
          {ACCOUNTS.map((acct) => (
            <option key={acct} value={acct}>
              {acct}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="agentName">Agent Name *</label>
        <input
          id="agentName"
          type="text"
          value={agentName}
          onChange={(e) => setAgentName(e.target.value)}
          placeholder="e.g., Juan Dela Cruz"
          required
        />
      </div>

      <div>
        <label htmlFor="agentId">Agent ID *</label>
        <input
          id="agentId"
          type="text"
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          placeholder="e.g., 2026070051"
          required
        />
      </div>

      <div>
        <label htmlFor="agentTenure">Agent Tenure *</label>
        <select
          id="agentTenure"
          value={agentTenure}
          onChange={(e) => setAgentTenure(e.target.value as AgentTenure)}
          required
        >
          <option value="Regular">Regular</option>
          <option value="Trainee">Trainee</option>
        </select>
      </div>

      <div>
        <label htmlFor="triggerSource">Trigger Source *</label>
        <select
          id="triggerSource"
          value={triggerSource}
          onChange={(e) => setTriggerSource(e.target.value as TriggerSource)}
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
        <label htmlFor="issueCategory">Issue Category *</label>
        <select
          id="issueCategory"
          value={issueCategory}
          onChange={(e) => setIssueCategory(e.target.value as IssueCategory)}
          required
        >
          {ISSUE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="priorityLevel">Priority Level *</label>
        <select
          id="priorityLevel"
          value={priorityLevel}
          onChange={(e) => setPriorityLevel(e.target.value as PriorityLevel)}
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
        <label htmlFor="ticketStatus">Ticket Status *</label>
        <select
          id="ticketStatus"
          value={ticketStatus}
          onChange={(e) => setTicketStatus(e.target.value as TicketStatus)}
          required
        >
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {ticketStatus !== "Closed" && (
        <div>
          <label htmlFor="unclosedReason">Unclosed / Pending Reason</label>
          <input
            id="unclosedReason"
            type="text"
            value={unclosedReason}
            onChange={(e) => setUnclosedReason(e.target.value)}
            placeholder="Reason ticket is still open (for TAT tracking)"
          />
        </div>
      )}

      <div>
        <label htmlFor="callReference">Call Reference (Call ID, if available)</label>
        <input
          id="callReference"
          type="text"
          value={callReference}
          onChange={(e) => setCallReference(e.target.value)}
          placeholder="Call ID or N/A"
        />
      </div>

      <div>
        <label htmlFor="qaNotes">QA Notes *</label>
        <textarea
          id="qaNotes"
          rows={4}
          value={qaNotes}
          onChange={(e) => setQaNotes(e.target.value)}
          placeholder="Audit observations and coaching notes..."
          required
        />
      </div>

      <button type="submit">Create QA Ticket</button>
    </form>
  );
}