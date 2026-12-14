"use client";

import React, { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { notifyPulseEvent } from "@/lib/notifyLoop";

export interface BlackAndWhiteRecordPayload {
  recordType: "QA Audit" | "Trainer Coaching";
  ticketId: string;
  account: string;
  agentName: string;
  agentId?: string | null;
  agentEmail?: string | null;
  priorityLevel?: string | null;
  ticketStatus?: string | null;
  issueCategory?: string | null;
  triggerSource?: string | null;
  qaName?: string | null;
  qaNotes?: string | null;
  trainerName?: string | null;
  coachingDate?: string | null;
  nextCoachingSession?: string | null;
  coachingStatus?: string | null;
  actionPlan?: string | null;
  employeeCommitment?: string | null;
  supervisorCommitment?: string | null;
  coachingNotes?: string | null;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgmentNote?: string | null;
  sentByName?: string | null;
  sentByRole?: string | null;
}

interface AgentAcknowledgmentReceiptProps {
  record: BlackAndWhiteRecordPayload;
  onDispatched?: (message: string) => void;
}

function buildPlainTextCopy(record: BlackAndWhiteRecordPayload): string {
  const lines: string[] = [
    "============================================================",
    `PULSE OFFICIAL ${record.recordType.toUpperCase()} RECORD (BLACK & WHITE COPY)`,
    "============================================================",
    `Ticket ID:          ${record.ticketId}`,
    `Account:            ${record.account}`,
    `Agent Name:         ${record.agentName}${record.agentId ? ` (${record.agentId})` : ""}`,
    `Priority / Status:  ${record.priorityLevel || "—"} / ${record.ticketStatus || "—"}`,
  ];

  if (record.recordType === "QA Audit") {
    lines.push(
      `Issue Category:     ${record.issueCategory || "—"}`,
      `Trigger Source:     ${record.triggerSource || "—"}`,
      `Audited By (QA):    ${record.qaName || "—"}`,
      `QA Audit Notes:     ${record.qaNotes || "—"}`
    );
  } else {
    lines.push(
      `Coached By Trainer: ${record.trainerName || "—"}`,
      `Coaching Date:      ${record.coachingDate || "—"}`,
      `Next Session:       ${record.nextCoachingSession || "—"}`,
      `Coaching Status:    ${record.coachingStatus || "—"}`,
      `Action Plan:        ${record.actionPlan || "—"}`,
      `Employee Commit:    ${record.employeeCommitment || "—"}`,
      `Supervisor Commit:  ${record.supervisorCommitment || "—"}`,
      `Coaching Notes:     ${record.coachingNotes || "—"}`
    );
  }

  lines.push(
    "------------------------------------------------------------",
    "AGENT ACKNOWLEDGMENT & SIGN-OFF",
    `Acknowledged At:    ${record.agentAcknowledgedAt || "Pending Sign-Off"}`,
    `Agent Note / Reply: ${record.agentAcknowledgmentNote || "None provided"}`,
    `Issued / Sent By:   ${record.sentByName || "System"}${record.sentByRole ? ` (${record.sentByRole})` : ""}`,
    "============================================================"
  );

  return lines.join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function AgentAcknowledgmentReceipt({
  record,
  onDispatched,
}: AgentAcknowledgmentReceiptProps) {
  const supabase = useMemo(() => createClient(), []);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const plainText = useMemo(() => buildPlainTextCopy(record), [record]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusMessage(
        "Could not access clipboard automatically—use Print / Save B&W Copy instead."
      );
    }
  };

  const handlePrintBlackAndWhite = () => {
    const printWindow = window.open("", "_blank", "width=820,height=900");
    if (!printWindow) {
      window.print();
      return;
    }

    const rows: Array<[string, string]> = [
      ["Ticket ID", record.ticketId],
      ["Account", record.account],
      [
        "Agent",
        `${record.agentName}${record.agentId ? ` (${record.agentId})` : ""}`,
      ],
      ["Priority Level", record.priorityLevel || "—"],
      ["Ticket Status", record.ticketStatus || "—"],
    ];

    if (record.recordType === "QA Audit") {
      rows.push(
        ["Issue Category", record.issueCategory || "—"],
        ["Trigger Source", record.triggerSource || "—"],
        ["Audited By (QA)", record.qaName || "—"],
        ["QA Audit Notes", record.qaNotes || "—"]
      );
    } else {
      rows.push(
        ["Trainer", record.trainerName || "—"],
        ["Coaching Date", record.coachingDate || "—"],
        ["Next Coaching Session", record.nextCoachingSession || "—"],
        ["Coaching Status", record.coachingStatus || "—"],
        ["Action Plan", record.actionPlan || "—"],
        ["Employee Commitment", record.employeeCommitment || "—"],
        ["Supervisor Commitment", record.supervisorCommitment || "—"],
        ["Coaching Notes", record.coachingNotes || "—"]
      );
    }

    rows.push(
      [
        "Agent Acknowledged At",
        record.agentAcknowledgedAt || "Pending Sign-Off",
      ],
      [
        "Agent Acknowledgment Note",
        record.agentAcknowledgmentNote || "None provided",
      ],
      [
        "Sent / Recorded By",
        `${record.sentByName || "System"}${record.sentByRole ? ` (${record.sentByRole})` : ""}`,
      ]
    );

    const tableRowsHtml = rows
      .map(
        ([label, val]) =>
          `<tr><th style="text-align:left;padding:8px 12px;border:1px solid #111;background:#f4f4f4;width:220px;font-size:12px;">${escapeHtml(label)}</th><td style="padding:8px 12px;border:1px solid #111;font-size:12px;white-space:pre-wrap;">${escapeHtml(val)}</td></tr>`
      )
      .join("");

    printWindow.document.write(`<!doctype html>
<html>
<head>
  <title>${escapeHtml(record.recordType)} Copy - ${escapeHtml(record.ticketId)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 28px; }
    h1 { font-size: 18px; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.5px; }
    p.sub { font-size: 12px; margin: 0 0 16px 0; color: #333; }
    table { width: 100%; border-collapse: collapse; }
  </style>
</head>
<body>
  <h1>Official ${escapeHtml(record.recordType)} Record — Black &amp; White Copy</h1>
  <p class="sub">Generated for ${escapeHtml(record.agentName)} · Ticket ${escapeHtml(record.ticketId)}</p>
  <table>${tableRowsHtml}</table>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    printWindow.document.close();
  };

  const handleSendCopyToAgent = async () => {
    setSending(true);
    setStatusMessage(null);

    const actor = record.sentByName || "System";
    const summaryText = `${record.recordType} black-and-white copy issued for ${record.ticketId} (${record.agentName}) — Acknowledged: ${record.agentAcknowledgedAt ? "Yes" : "Pending"}.`;

    try {
      await supabase.from("qa_notifications").insert([
        {
          ticket_id: record.ticketId,
          coaching_status:
            record.recordType === "QA Audit"
              ? "Audit Copy Sent to Agent"
              : "Coaching Copy Sent to Agent",
          message: `${summaryText}${record.agentAcknowledgmentNote ? ` · Agent Note: "${record.agentAcknowledgmentNote}"` : ""}`,
          target_role: "agent",
          actor_name: actor,
          is_read: false,
        },
      ]);
    } catch {
      // Non-blocking notification insert
    }

    try {
      await notifyPulseEvent({
        eventType:
          record.recordType === "QA Audit" ? "manager_review" : "coaching_logged",
        ticketId: record.ticketId,
        account: record.account,
        agentName: record.agentName,
        agentId: record.agentId || undefined,
        priorityLevel: record.priorityLevel || undefined,
        actorName: actor,
        actorRole: record.sentByRole || record.recordType,
        mentions: [
          {
            name: record.agentName,
            email: record.agentEmail || undefined,
            role: "all",
          },
        ],
        headline: `Black & White ${record.recordType} Copy (${record.ticketId}) — ${record.agentName}`,
        summary: plainText,
        details: {
          RecordType: record.recordType,
          Agent: `${record.agentName}${record.agentId ? ` (${record.agentId})` : ""}`,
          AcknowledgedAt: record.agentAcknowledgedAt || "Pending Sign-Off",
          AgentNote: record.agentAcknowledgmentNote || "—",
          ActionPlanOrNotes:
            record.recordType === "QA Audit"
              ? record.qaNotes || "—"
              : record.actionPlan || record.coachingNotes || "—",
          Commitments:
            record.recordType === "QA Audit"
              ? "—"
              : `Employee: ${record.employeeCommitment || "—"} | Supervisor: ${record.supervisorCommitment || "—"}`,
        },
        targetPath: "/dashboard/agent",
        actionButtonLabel: "View Agent Record Copy in Pulse",
      });
    } catch {
      // Non-blocking webhook dispatch
    }

    const msg = `Black-and-white ${record.recordType.toLowerCase()} copy sent for ${record.agentName} (${record.ticketId}).`;
    setStatusMessage(msg);
    setSending(false);
    onDispatched?.(msg);
  };

  return (
    <div className="mt-4 rounded-xl border border-neutral-900 bg-white p-4 text-neutral-950">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-300 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">
            Black &amp; White Record Copy · {record.recordType}
          </p>
          <h4 className="mt-0.5 text-sm font-bold text-neutral-950">
            {record.ticketId} — {record.agentName} ({record.account})
          </h4>
          <p className="mt-0.5 text-xs text-neutral-700">
            Sign-Off:{" "}
            <strong>
              {record.agentAcknowledgedAt
                ? `Acknowledged (${record.agentAcknowledgedAt})`
                : "Awaiting Agent Acknowledgment"}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyText}
            className="rounded-lg border border-neutral-900 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-950 transition hover:bg-neutral-100"
          >
            {copied ? "Copied B&W Text" : "Copy B&W Text"}
          </button>
          <button
            type="button"
            onClick={handlePrintBlackAndWhite}
            className="rounded-lg border border-neutral-900 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-950 transition hover:bg-neutral-100"
          >
            Print / Save B&amp;W Copy
          </button>
          <button
            type="button"
            onClick={handleSendCopyToAgent}
            disabled={sending}
            className="rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
          >
            {sending ? "Sending..." : `Send ${record.recordType} Copy to Agent`}
          </button>
        </div>
      </div>

      <pre className="mt-3 max-h-60 overflow-x-auto whitespace-pre-wrap rounded-lg border border-neutral-300 bg-neutral-50 p-3 font-mono text-[11px] leading-relaxed text-neutral-950">
        {plainText}
      </pre>

      {statusMessage && (
        <p className="mt-2 text-xs font-medium text-neutral-900">
          {statusMessage}
        </p>
      )}
    </div>
  );
}