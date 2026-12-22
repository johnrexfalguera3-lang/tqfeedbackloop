"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ACCOUNTS,
  AccountName,
  AgentTenure,
  CATEGORY_PRIORITY_GUIDE,
  FINDING_CATEGORY_GUIDE_KEYS,
  FindingCategoryGuideKey,
  IssueCategory,
  PRIORITY_MATRIX,
  PriorityLevel,
  QaAuditTicket,
  TriggerSource,
} from "@/types/qaTicket";
import { canonicalizeAccountName } from "@/lib/accountScope";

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
  "sroci-glass-input mt-1.5 block w-full px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 disabled:opacity-60";

const selectClass =
  "sroci-glass-select mt-1.5 block w-full px-3.5 py-2.5 text-sm text-slate-900 disabled:opacity-60";

const labelClass =
  "block text-xs font-semibold uppercase tracking-wider text-slate-700";

function priorityCalloutClass(priority: PriorityLevel) {
  if (priority === "High") {
    return "sroci-light-edge border-rose-200/90 bg-rose-50/75 text-rose-950";
  }
  if (priority === "Medium") {
    return "sroci-light-edge border-amber-200/90 bg-amber-50/75 text-amber-950";
  }
  return "sroci-light-edge border-emerald-200/90 bg-emerald-50/75 text-emerald-950";
}

function normalizeIssueCategory(raw: IssueCategory | string): IssueCategory {
  const cleaned = String(raw ?? "").trim().toLowerCase();
  if (
    cleaned === "soft skills" ||
    cleaned === "soft_skills" ||
    cleaned === "soft skill"
  ) {
    return "Soft Skills";
  }
  if (cleaned === "behavioral" || cleaned === "behavior") {
    return "Behavioral";
  }
  if (
    cleaned === "process error" ||
    cleaned === "process_error" ||
    cleaned === "process"
  ) {
    return "Process Error";
  }
  if (
    cleaned === "product knowledge" ||
    cleaned === "product_knowledge" ||
    cleaned === "knowledge"
  ) {
    return "Product Knowledge";
  }
  if (cleaned === "compliance") {
    return "Compliance";
  }
  const matched = ISSUE_CATEGORIES.find(
    (category) => category.toLowerCase() === cleaned
  );
  return matched ?? "Process Error";
}

function matchAccountName(raw: string): AccountName | null {
  const canonical = canonicalizeAccountName(raw).trim();
  if (!canonical) return null;

  const exact = ACCOUNTS.find((a) => a === canonical);
  if (exact) return exact;

  const lower = canonical.toLowerCase();
  const caseMatch = ACCOUNTS.find((a) => a.toLowerCase() === lower);
  if (caseMatch) return caseMatch;

  if (lower === "amc" || lower === "alaska" || lower === "alk") {
    return (
      ACCOUNTS.find((a) => a.toLowerCase() === "amc") ?? ("AMC" as AccountName)
    );
  }

  return null;
}

export function QaAuditIntakeForm({
  onSubmitTicket,
  allowedAccounts,
}: QaAuditIntakeFormProps) {
  const allowedAccountsKey = useMemo(
    () =>
      (allowedAccounts ?? [])
        .map((a) => String(a ?? "").trim().toLowerCase())
        .join("|"),
    [allowedAccounts]
  );

  const availableAccounts = useMemo<AccountName[]>(() => {
    const source =
      allowedAccounts && allowedAccounts.length > 0
        ? allowedAccounts
        : ACCOUNTS;

    const parsed: AccountName[] = [];
    for (const allowed of source) {
      const parts = String(allowed ?? "").split(/[;,|]/);
      for (const part of parts) {
        const matched = matchAccountName(part);
        if (matched && !parsed.includes(matched)) {
          parsed.push(matched);
        }
      }
    }

    return parsed.length > 0 ? parsed : [...ACCOUNTS];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedAccountsKey]);

  const [account, setAccount] = useState<AccountName>(
    () => availableAccounts[0] ?? "SPAVI"
  );
  const [agentName, setAgentName] = useState("");
  const [agentId, setAgentId] = useState("");
  const [agentTenure, setAgentTenure] = useState<AgentTenure>("Regular");
  const [triggerSource, setTriggerSource] = useState<TriggerSource>("Error");
  const [issueCategory, setIssueCategory] =
    useState<IssueCategory>("Process Error");
  const [priorityLevel, setPriorityLevel] = useState<PriorityLevel>("Medium");
  const [guideCategory, setGuideCategory] =
    useState<FindingCategoryGuideKey>("Markdowns");
  const [callReference, setCallReference] = useState("");
  const [qaNotes, setQaNotes] = useState("");
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedRule = PRIORITY_MATRIX[priorityLevel] ?? PRIORITY_MATRIX.Medium;
  const selectedGuideRow = CATEGORY_PRIORITY_GUIDE[guideCategory];
  const selectedGuideCriteria =
    priorityLevel === "High"
      ? selectedGuideRow.high
      : priorityLevel === "Medium"
        ? selectedGuideRow.medium
        : selectedGuideRow.low;

  useEffect(() => {
    if (!availableAccounts.includes(account)) {
      setAccount(availableAccounts[0] ?? "SPAVI");
    }
  }, [availableAccounts, account]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const normalizedCategory = normalizeIssueCategory(issueCategory);
      const selectedAccount = availableAccounts.includes(account)
        ? account
        : availableAccounts[0] ?? "SPAVI";

      const created = await onSubmitTicket({
        account: selectedAccount,
        agentName: agentName.trim(),
        agentId: agentId.trim(),
        agentTenure,
        triggerSource,
        issueCategory: normalizedCategory,
        priorityLevel,
        callReference: callReference.trim() || "N/A",
        qaNotes: qaNotes.trim(),
        ticketStatus: "Open",
        unclosedReason: "",
      });

      if (created?.ticketId) {
        setLastCreatedId(created.ticketId);
      }

      setAgentName("");
      setAgentId("");
      setCallReference("");
      setQaNotes("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save ticket."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="tab-panel-animate space-y-5">
      {lastCreatedId && (
        <div
          role="status"
          className="sroci-light-edge flex items-center justify-between rounded-2xl bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900"
        >
          <span>
            Ticket saved successfully:{" "}
            <strong className="font-mono font-bold text-emerald-950">
              {lastCreatedId}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setLastCreatedId(null)}
            className="glass-btn rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="sroci-light-edge rounded-2xl bg-rose-50/85 px-4 py-3 text-sm text-rose-800"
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
            value={account ?? availableAccounts[0] ?? "SPAVI"}
            onChange={(e) => setAccount(e.target.value as AccountName)}
            className={selectClass}
            required
            disabled={availableAccounts.length <= 1}
          >
            {availableAccounts.map((acct) => (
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
            value={agentTenure ?? "Regular"}
            onChange={(e) => setAgentTenure(e.target.value as AgentTenure)}
            className={selectClass}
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
            value={triggerSource ?? "Error"}
            onChange={(e) => setTriggerSource(e.target.value as TriggerSource)}
            className={selectClass}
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
            value={issueCategory ?? "Process Error"}
            onChange={(e) =>
              setIssueCategory(normalizeIssueCategory(e.target.value))
            }
            className={selectClass}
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

      {/* Row 4: Priority Level & Category Priority Guide Reference */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="priorityLevel" className={labelClass}>
            Priority Level <span className="text-rose-500">*</span>
          </label>
          <select
            id="priorityLevel"
            value={priorityLevel ?? "Medium"}
            onChange={(e) => setPriorityLevel(e.target.value as PriorityLevel)}
            className={selectClass}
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
          <label htmlFor="guideCategory" className={labelClass}>
            Category Priority Guide Reference{" "}
            <span className="normal-case font-normal text-slate-500">
              (Helper)
            </span>
          </label>
          <select
            id="guideCategory"
            value={guideCategory}
            onChange={(e) =>
              setGuideCategory(e.target.value as FindingCategoryGuideKey)
            }
            className={selectClass}
          >
            {FINDING_CATEGORY_GUIDE_KEYS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Training Intervention & Category Priority Guide Callout */}
      <div
        className={`rounded-2xl p-4 text-xs space-y-2 ${priorityCalloutClass(
          priorityLevel
        )}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wider">
            {priorityLevel.toUpperCase()} Priority — Training Intervention Guide
          </span>
          <div className="flex flex-wrap gap-2 font-semibold">
            <span className="rounded-lg bg-white/75 px-2.5 py-0.5 border border-white/90">
              Ack TAT: {selectedRule.acknowledgmentTatLabel}
            </span>
            <span className="rounded-lg bg-white/75 px-2.5 py-0.5 border border-white/90">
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
        <div className="pt-1 border-t border-slate-900/10 space-y-1">
          <p>
            <strong>{selectedGuideRow.category} ({priorityLevel}):</strong>{" "}
            {selectedGuideCriteria}
          </p>
          <p className="text-[11px] opacity-90">
            <strong>Classification Note:</strong>{" "}
            {selectedGuideRow.classificationNote}
          </p>
        </div>
      </div>

      {/* Call Reference */}
      <div>
        <label htmlFor="callReference" className={labelClass}>
          Call Reference{" "}
          <span className="normal-case font-normal text-slate-500">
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
          className="sroci-alive-btn w-full sm:w-auto rounded-xl bg-[#7e4cf6] px-6 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[#6b3be0] focus:outline-none focus:ring-2 focus:ring-[#7e4cf6]/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Creating Ticket..." : "Create QA Ticket"}
        </button>
      </div>
    </form>
  );
}