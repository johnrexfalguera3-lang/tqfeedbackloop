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
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Ticket ID",
    "Account",
    "Agent Name",
    "Agent ID",
    "Tenure",
    "Trigger Source",
    "Issue Category",
    "Priority Level",
    "Status",
    "Occurrence #",
    "Progressive Action",
    "Call Reference",
    "QA Notes",
    "Created At",
  ];

  const rows = tickets.map((t) => [
    t.ticketId,
    t.account,
    t.agentName,
    t.agentId,
    t.agentTenure,
    t.triggerSource,
    t.issueCategory,
    t.priorityLevel,
    t.ticketStatus,
    t.occurrenceNumber ?? 1,
    t.correctiveActionFlag ?? "Coaching",
    t.callReference,
    t.qaNotes,
    t.createdAt,
  ]);

  downloadCsv(`pulse-qa-audit-logs-${dateStamp}.csv`, headers, rows);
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
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Log ID",
    "Ticket ID",
    "Trainer Name",
    "Coaching Status",
    "Coaching Date",
    "Next Coaching Session",
    "Action Plan",
    "Employee Commitment",
    "Supervisor Commitment",
    "Coaching Notes",
    "Review Status",
    "Polish Suggestions",
    "Follow-Up Required",
    "Follow-Up Details",
  ];

  const rows = logs.map((l) => [
    l.id,
    l.ticketId,
    l.trainerName,
    l.coachingStatus,
    l.coachingDate,
    l.nextCoachingSession || "N/A",
    l.actionPlan,
    l.employeeCommitment,
    l.supervisorCommitment,
    l.coachingNotes,
    l.reviewStatus || "Pending Review",
    l.polishSuggestions || "",
    l.followUpRequired ? "Yes" : "No",
    l.followUpDetails || "",
  ]);

  downloadCsv(`pulse-trainer-coaching-logs-${dateStamp}.csv`, headers, rows);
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
  const dateStamp = new Date().toISOString().split("T")[0];
  const headers = [
    "Ticket ID",
    "Account",
    "Agent Name",
    "Priority Level",
    "Trainer Name",
    "Ticket Status",
    "Ack Due At",
    "Acknowledged At",
    "Ack SLA Status",
    "Intervention Due At",
    "Coaching Date",
    "Intervention SLA Status",
    "Escalation Stage",
  ];

  const rows = rowsData.map((r) => [
    r.ticketId,
    r.account,
    r.agentName,
    r.priorityLevel,
    r.trainerName,
    r.ticketStatus,
    r.ackDueAt || "N/A",
    r.acknowledgedAt || "Pending",
    r.ackSlaStatus,
    r.interventionDueAt || "N/A",
    r.coachingDate || "N/A",
    r.interventionSlaStatus,
    r.escalationStage,
  ]);

  downloadCsv(`pulse-trainer-sla-report-${dateStamp}.csv`, headers, rows);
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