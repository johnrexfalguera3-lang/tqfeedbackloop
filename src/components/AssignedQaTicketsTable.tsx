"use client";

import React from "react";
import { PRIORITY_MATRIX, PriorityLevel } from "@/types/qaTicket";

export interface AssignedQaTicketRow {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  priorityLevel: string;
  issueCategory: string;
  ticketStatus: string;
  escalationStage: string;
  isAckOverdue: boolean;
  isInterventionOverdue: boolean;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
}

interface AssignedQaTicketsTableProps {
  tickets: AssignedQaTicketRow[];
  focusedTicketId: string;
  showArchived: boolean;
  onToggleArchived: () => void;
  onSelectAgent: (agentId: string) => void;
  onArchiveTicket: (ticketId: string) => void;
  onReopenTicket: (ticket: AssignedQaTicketRow) => void;
}

function ticketStatusBadgeClass(status: string) {
  if (status === "Reopened")
    return "bg-amber-50 text-amber-800 border-amber-200";
  if (status === "Validated")
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "Closed")
    return "bg-purple-50 text-purple-700 border-purple-200";
  if (status === "Ticket In Progress")
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  if (status === "Ticket Acknowledged")
    return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

export function AssignedQaTicketsTable({
  tickets,
  focusedTicketId,
  showArchived,
  onToggleArchived,
  onSelectAgent,
  onArchiveTicket,
  onReopenTicket,
}: AssignedQaTicketsTableProps) {
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Assigned QA Tickets ({tickets.length})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Escalation order: Assigned Trainer → Backup Trainer → Training
            Supervisor → Senior Training Manager → Archived / Abandoned.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onToggleArchived}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            {showArchived
              ? "Hide Archived / Abandoned"
              : "Show Archived / Abandoned"}
          </button>
        </div>
      </div>

      {tickets.length === 0 ? (
        <p className="text-sm text-slate-500">No assigned tickets found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 rounded-tl-lg">Ticket ID</th>
                <th className="px-4 py-3">Account / Agent</th>
                <th className="px-4 py-3">Priority &amp; TAT</th>
                <th className="px-4 py-3">Escalation Stage</th>
                <th className="px-4 py-3">Ticket Status</th>
                <th className="px-4 py-3 rounded-tr-lg">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {tickets.map((t) => {
                const rule =
                  PRIORITY_MATRIX[
                    (t.priorityLevel as PriorityLevel) || "Medium"
                  ];
                return (
                  <tr
                    key={t.ticketId}
                    id={`ticket-row-${t.ticketId}`}
                    className={`hover:bg-slate-50/80 transition ${
                      focusedTicketId === t.ticketId
                        ? "bg-indigo-50 ring-2 ring-inset ring-indigo-300"
                        : ""
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono text-xs font-bold text-indigo-700 whitespace-nowrap">
                      {t.ticketId}
                      {(t.occurrenceNumber ?? 1) > 1 ||
                      t.correctiveActionFlag !== "Coaching" ? (
                        <div className="mt-1 whitespace-normal font-sans text-[11px] font-semibold text-amber-800">
                          #{t.occurrenceNumber ?? 1} ·{" "}
                          {t.correctiveActionFlag ?? "Coaching"}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectAgent(t.agentId)}
                        className="font-medium text-indigo-700 hover:underline text-left"
                      >
                        {t.account} · {t.agentName}
                      </button>
                      <div className="text-xs text-slate-500">
                        ID: {t.agentId} · {t.issueCategory}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <div className="font-semibold text-slate-800">
                        {t.priorityLevel}
                      </div>
                      <div
                        className={
                          t.isAckOverdue
                            ? "text-rose-600 font-semibold"
                            : "text-slate-500"
                        }
                      >
                        Ack: {rule.acknowledgmentTatLabel}
                      </div>
                      <div
                        className={
                          t.isInterventionOverdue
                            ? "text-rose-600 font-semibold"
                            : "text-slate-500"
                        }
                      >
                        TAT: {rule.interventionTatLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {t.escalationStage}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${ticketStatusBadgeClass(
                          t.ticketStatus
                        )}`}
                      >
                        {t.ticketStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                      <div className="flex items-center gap-2">
                        {t.escalationStage !== "Archived / Abandoned" &&
                        t.ticketStatus !== "Closed" &&
                        t.ticketStatus !== "Validated" ? (
                          <button
                            type="button"
                            onClick={() => onArchiveTicket(t.ticketId)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-100 transition"
                          >
                            Archive / Abandon
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                        <button
                          type="button"
                          onClick={() => onReopenTicket(t)}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
                        >
                          Reopen Thread
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}