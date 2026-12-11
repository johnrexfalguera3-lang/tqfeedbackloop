import { exportRowsToExcel } from "@/lib/exportSpreadsheet";

export interface QaExportRow {
  ticketId: string;
  account: string;
  agentName: string;
  agentId: string;
  agentTenure: string;
  triggerSource: string;
  issueCategory: string;
  priorityLevel: string;
  ticketStatus: string;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
  callReference: string;
  qaNotes: string;
  createdAt: string;
}

export interface CoachingExportRow {
  id: number | string;
  ticketId: string;
  trainerName: string;
  coachingStatus: string;
  coachingDate: string;
  nextCoachingSession?: string;
  actionPlan: string;
  employeeCommitment: string;
  supervisorCommitment: string;
  coachingNotes: string;
  reviewStatus?: string;
  polishSuggestions?: string;
  followUpRequired?: boolean;
  followUpDetails?: string;
}

function escapeCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  const needsQuotes = /[",\n\r]/.test(str);
  const escaped = str.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csvLines = [
    headers.map(escapeCsvValue).join(","),
    ...rows.map((row) => row.map(escapeCsvValue).join(",")),
  ];

  // UTF-8 BOM ensures MS Excel and Google Sheets render accents/symbols properly
  const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function openPrintablePdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: unknown[][]
) {
  const printWin = window.open("", "_blank", "width=1024,height=768");
  if (!printWin) return;

  const headerHtml = headers
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join("");

  const bodyHtml = rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
    )
    .join("");

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #0f172a;
            margin: 28px;
          }
          h1 {
            margin: 0;
            font-size: 20px;
          }
          .brand {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #4f46e5;
            margin-bottom: 4px;
          }
          .subtitle {
            margin: 4px 0 18px;
            font-size: 12px;
            color: #64748b;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          th, td {
            border: 1px solid #cbd5e1;
            padding: 7px 8px;
            text-align: left;
            vertical-align: top;
            word-break: break-word;
          }
          th {
            background: #f1f5f9;
            font-weight: 700;
            text-transform: uppercase;
            font-size: 10px;
            letter-spacing: 0.04em;
          }
          tr:nth-child(even) td {
            background: #f8fafc;
          }
          @media print {
            body { margin: 12px; }
          }
        </style>
      </head>
      <body>
        <div class="brand">Pulse · TQ Feedback Loop</div>
        <h1>${escapeHtml(title)}</h1>
        <div class="subtitle">${escapeHtml(subtitle)}</div>
        <table>
          <thead><tr>${headerHtml}</tr></thead>
          <tbody>${bodyHtml}</tbody>
        </table>
        <script>
          window.onload = function () {
            window.print();
          };
        </script>
      </body>
    </html>
  `);
  printWin.document.close();
}

export function exportQaTicketsToExcel(tickets: QaExportRow[]) {
  exportRowsToExcel(
    tickets.map((ticket) => ({
      "Ticket ID": ticket.ticketId,
      Account: ticket.account,
      "Agent Name": ticket.agentName,
      "Agent ID": ticket.agentId,
      Tenure: ticket.agentTenure,
      "Trigger Source": ticket.triggerSource,
      "Issue Category": ticket.issueCategory,
      "Priority Level": ticket.priorityLevel,
      Status: ticket.ticketStatus,
      "Occurrence #": ticket.occurrenceNumber ?? 1,
      "Progressive Action": ticket.correctiveActionFlag ?? "Coaching",
      "Call Reference": ticket.callReference,
      "QA Notes": ticket.qaNotes,
      "Created At": ticket.createdAt,
    })),
    "pulse-qa-audit-logs"
  );
}

export function exportQaTicketsToPdf(tickets: QaExportRow[]) {
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Ticket ID",
    "Account",
    "Agent",
    "Category / Trigger",
    "Priority",
    "Status",
    "QA Notes",
  ];

  const rows = tickets.map((t) => [
    t.ticketId,
    t.account,
    `${t.agentName} (${t.agentId})`,
    `${t.issueCategory} · ${t.triggerSource}`,
    t.priorityLevel,
    t.ticketStatus,
    t.qaNotes,
  ]);

  openPrintablePdf(
    "QA Audit Tickets Report",
    `Exported ${dateStamp} · Total Tickets: ${tickets.length}`,
    headers,
    rows
  );
}

export function exportCoachingLogsToExcel(logs: CoachingExportRow[]) {
  exportRowsToExcel(
    logs.map((log) => ({
      "Log ID": log.id,
      "Ticket ID": log.ticketId,
      "Trainer Name": log.trainerName,
      "Coaching Status": log.coachingStatus,
      "Coaching Date": log.coachingDate,
      "Next Coaching Session": log.nextCoachingSession || "N/A",
      "Action Plan": log.actionPlan,
      "Employee Commitment": log.employeeCommitment,
      "Supervisor Commitment": log.supervisorCommitment,
      "Coaching Notes": log.coachingNotes,
      "Review Status": log.reviewStatus || "Pending Review",
      "Polish Suggestions": log.polishSuggestions || "",
      "Follow-Up Required": log.followUpRequired ? "Yes" : "No",
      "Follow-Up Details": log.followUpDetails || "",
    })),
    "pulse-trainer-coaching-logs"
  );
}

export function exportCoachingLogsToPdf(logs: CoachingExportRow[]) {
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Ticket ID",
    "Trainer",
    "Dates",
    "Status",
    "Action Plan & Notes",
    "Commitments",
  ];

  const rows = logs.map((l) => [
    l.ticketId,
    l.trainerName,
    `Coached: ${l.coachingDate}${
      l.nextCoachingSession ? ` | Next: ${l.nextCoachingSession}` : ""
    }`,
    l.coachingStatus,
    `${l.actionPlan} — ${l.coachingNotes}`,
    `Employee: ${l.employeeCommitment} | Supervisor: ${l.supervisorCommitment}`,
  ]);

  openPrintablePdf(
    "Trainer Coaching Logs Report",
    `Exported ${dateStamp} · Total Sessions: ${logs.length}`,
    headers,
    rows
  );
}

export interface TrainerSlaRow {
  ticketId: string;
  account: string;
  agentName: string;
  priorityLevel: string;
  trainerName: string;
  ticketStatus: string;
  ackDueAt?: string | null;
  acknowledgedAt?: string | null;
  ackSlaStatus: "Met" | "Overdue" | "Pending";
  interventionDueAt?: string | null;
  coachingDate?: string | null;
  interventionSlaStatus: "Met" | "Overdue" | "In Progress";
  escalationStage: string;
}

export function exportTrainerSlaToExcel(rowsData: TrainerSlaRow[]) {
  exportRowsToExcel(
    rowsData.map((row) => ({
      "Ticket ID": row.ticketId,
      Account: row.account,
      "Agent Name": row.agentName,
      "Priority Level": row.priorityLevel,
      "Trainer Name": row.trainerName,
      "Ticket Status": row.ticketStatus,
      "Ack Due At": row.ackDueAt || "N/A",
      "Acknowledged At": row.acknowledgedAt || "Pending",
      "Ack SLA Status": row.ackSlaStatus,
      "Intervention Due At": row.interventionDueAt || "N/A",
      "Coaching Date": row.coachingDate || "N/A",
      "Intervention SLA Status": row.interventionSlaStatus,
      "Escalation Stage": row.escalationStage,
    })),
    "pulse-trainer-sla-report"
  );
}

export function exportTrainerSlaToPdf(rowsData: TrainerSlaRow[]) {
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Ticket ID",
    "Account / Agent",
    "Priority",
    "Trainer",
    "Ack SLA",
    "Intervention SLA",
    "Escalation Stage",
  ];

  const rows = rowsData.map((r) => [
    r.ticketId,
    `${r.account} · ${r.agentName}`,
    r.priorityLevel,
    r.trainerName,
    r.ackSlaStatus,
    r.interventionSlaStatus,
    r.escalationStage,
  ]);

  openPrintablePdf(
    "Trainer TAT / SLA Compliance Report",
    `Exported ${dateStamp} · Total Tracked Items: ${rowsData.length}`,
    headers,
    rows
  );
}