"use client";

import React, { useMemo, useState } from "react";

export interface QaComplianceTicketInput {
  ticket_id: string;
  account?: string | null;
  account_code?: string | null;
  agent_name?: string | null;
  agent_id?: string | null;
  priority_level?: string | null;
  ticket_status?: string | null;
  acknowledged_at?: string | null;
  agent_acknowledged_at?: string | null;
  reopened_count?: number | null;
  occurrence_number?: number | null;
}

interface QaManagerAccountAgentComplianceProps {
  tickets: QaComplianceTicketInput[];
}

interface ComplianceSummaryRow {
  key: string;
  primaryLabel: string;
  secondaryLabel: string;
  totalAudits: number;
  openCount: number;
  inProgressCount: number;
  closedCount: number;
  reopenedCount: number;
  highPriorityCount: number;
  acknowledgedCount: number;
  complianceRatePct: number;
}

function isClosedStatus(status?: string | null): boolean {
  const s = (status || "").trim().toLowerCase();
  return s === "closed" || s === "validated";
}

function isInProgressStatus(status?: string | null): boolean {
  const s = (status || "").trim().toLowerCase();
  return (
    s.includes("progress") ||
    s.includes("acknowledged") ||
    s.includes("intervention") ||
    s.includes("coaching")
  );
}

function buildRows(
  tickets: QaComplianceTicketInput[],
  mode: "account" | "agent"
): ComplianceSummaryRow[] {
  const buckets = new Map<
    string,
    {
      primaryLabel: string;
      secondaryLabel: string;
      totalAudits: number;
      openCount: number;
      inProgressCount: number;
      closedCount: number;
      reopenedCount: number;
      highPriorityCount: number;
      acknowledgedCount: number;
    }
  >();

  for (const t of tickets) {
    const accountName = (t.account || t.account_code || "Unassigned").trim();
    const agentName = (t.agent_name || "Unknown Agent").trim();
    const agentId = (t.agent_id || "").trim();

    const key =
      mode === "account"
        ? accountName.toLowerCase()
        : `${accountName.toLowerCase()}::${agentName.toLowerCase()}::${agentId.toLowerCase()}`;

    const existing = buckets.get(key) || {
      primaryLabel: mode === "account" ? accountName : agentName,
      secondaryLabel:
        mode === "account"
          ? "Account QA Scope"
          : `${accountName}${agentId ? ` · ID: ${agentId}` : ""}`,
      totalAudits: 0,
      openCount: 0,
      inProgressCount: 0,
      closedCount: 0,
      reopenedCount: 0,
      highPriorityCount: 0,
      acknowledgedCount: 0,
    };

    existing.totalAudits += 1;

    if (isClosedStatus(t.ticket_status)) {
      existing.closedCount += 1;
    } else if (isInProgressStatus(t.ticket_status)) {
      existing.inProgressCount += 1;
    } else {
      existing.openCount += 1;
    }

    const statusLower = (t.ticket_status || "").trim().toLowerCase();
    if (statusLower === "reopened" || (t.occurrence_number ?? 1) > 1) {
      existing.reopenedCount += Math.max(
        1,
        t.reopened_count ?? (t.occurrence_number ?? 1) - 1
      );
    }

    if ((t.priority_level || "").trim().toLowerCase() === "high") {
      existing.highPriorityCount += 1;
    }

    if (
      t.acknowledged_at ||
      t.agent_acknowledged_at ||
      isClosedStatus(t.ticket_status)
    ) {
      existing.acknowledgedCount += 1;
    }

    buckets.set(key, existing);
  }

  return Array.from(buckets.values())
    .map((item) => {
      const complianceRatePct =
        item.totalAudits > 0
          ? Number(((item.acknowledgedCount / item.totalAudits) * 100).toFixed(1))
          : 0;
      return {
        key: `${item.primaryLabel}-${item.secondaryLabel}`,
        ...item,
        complianceRatePct,
      };
    })
    .sort(
      (a, b) =>
        b.totalAudits - a.totalAudits ||
        a.primaryLabel.localeCompare(b.primaryLabel)
    );
}

function downloadComplianceCsv(
  rows: ComplianceSummaryRow[],
  filenamePrefix: string,
  firstColumnHeader: string
) {
  const headers = [
    firstColumnHeader,
    "Context",
    "Total Audits",
    "Open",
    "In Progress",
    "Closed / Validated",
    "Reopened",
    "High Priority",
    "Acknowledged / Closed",
    "Compliance %",
  ];
  const csvLines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        `"${r.primaryLabel.replaceAll('"', '""')}"`,
        `"${r.secondaryLabel.replaceAll('"', '""')}"`,
        r.totalAudits,
        r.openCount,
        r.inProgressCount,
        r.closedCount,
        r.reopenedCount,
        r.highPriorityCount,
        r.acknowledgedCount,
        `${r.complianceRatePct}%`,
      ].join(",")
    ),
  ];

  const blob = new Blob([csvLines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute(
    "download",
    `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function QaManagerAccountAgentCompliance({
  tickets,
}: QaManagerAccountAgentComplianceProps) {
  const [activeTab, setActiveTab] = useState<"account" | "agent">("account");
  const [accountFilter, setAccountFilter] = useState<string>("ALL");

  const accountOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of tickets) {
      const acct = (t.account || t.account_code || "").trim();
      if (acct) set.add(acct);
    }
    return ["ALL", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    if (accountFilter === "ALL") return tickets;
    return tickets.filter(
      (t) =>
        (t.account || t.account_code || "").trim().toLowerCase() ===
        accountFilter.toLowerCase()
    );
  }, [tickets, accountFilter]);

  const rows = useMemo(
    () => buildRows(filteredTickets, activeTab),
    [filteredTickets, activeTab]
  );

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h4 className="text-base font-bold text-slate-900">
            Account &amp; Agent Totals and Compliance Metrics
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            Totals and acknowledgment/closure compliance rates per account and
            per audited agent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("account")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "account"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Per Account
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("agent")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "agent"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Per Agent
            </button>
          </div>

          <select
            aria-label="Filter compliance breakdown by account"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            {accountOptions.map((acct) => (
              <option key={acct} value={acct}>
                {acct === "ALL" ? "All Accounts" : acct}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              downloadComplianceCsv(
                rows,
                `qa-compliance-by-${activeTab}`,
                activeTab === "account" ? "Account" : "Agent Name"
              )
            }
            disabled={rows.length === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Export {activeTab === "account" ? "Account" : "Agent"} CSV
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500">
          No audit records available for this filter.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <th className="px-3 py-2.5">
                  {activeTab === "account" ? "Account" : "Agent"}
                </th>
                <th className="px-3 py-2.5">
                  {activeTab === "account" ? "Scope" : "Account / ID"}
                </th>
                <th className="px-3 py-2.5 text-right">Total Audits</th>
                <th className="px-3 py-2.5 text-right">Open</th>
                <th className="px-3 py-2.5 text-right">In Progress</th>
                <th className="px-3 py-2.5 text-right">Closed</th>
                <th className="px-3 py-2.5 text-right">Reopened</th>
                <th className="px-3 py-2.5 text-right">High Prio</th>
                <th className="px-3 py-2.5 text-right">Compliance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    {row.primaryLabel}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500">
                    {row.secondaryLabel}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                    {row.totalAudits}
                  </td>
                  <td className="px-3 py-2.5 text-right text-amber-700">
                    {row.openCount}
                  </td>
                  <td className="px-3 py-2.5 text-right text-indigo-700">
                    {row.inProgressCount}
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-700">
                    {row.closedCount}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-700">
                    {row.reopenedCount}
                  </td>
                  <td className="px-3 py-2.5 text-right text-rose-700">
                    {row.highPriorityCount}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                        row.complianceRatePct >= 80
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : row.complianceRatePct >= 50
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                      }`}
                    >
                      {row.complianceRatePct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}