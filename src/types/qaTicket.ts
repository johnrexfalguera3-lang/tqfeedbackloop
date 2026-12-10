export type AccountName =
  | "SPAVI"
  | "Lazada"
  | "Watsons"
  | "Healthway"
  | "Philcare"
  | "Alaska"
  | "Amber"
  | "Miravia";

export type AgentTenure = "Regular" | "Trainee";

export type TriggerSource =
  | "Call Out"
  | "Error"
  | "Complaint"
  | "CSAT/DSAT"
  | "Calibration"
  | "Cascades"
  | "Floor Walks - Nesting"
  | "Floor Walks - PTI";

export type IssueCategory =
  | "Process Error"
  | "Behavioral"
  | "Soft Skills"
  | "Product Knowledge"
  | "Compliance";

export type PriorityLevel = "High" | "Medium" | "Low";
export type TicketStatus = "Open" | "In Progress" | "Closed";

export interface QaAuditTicket {
  ticketId: string;
  account: AccountName;
  agentName: string;
  agentId: string;
  agentTenure: AgentTenure;
  triggerSource: TriggerSource;
  issueCategory: IssueCategory;
  priorityLevel: PriorityLevel;
  callReference: string;
  qaNotes: string;
  ticketStatus: TicketStatus;
  unclosedReason: string;
  createdAt: string;
}

export const ACCOUNTS: AccountName[] = [
  "SPAVI",
  "Lazada",
  "Watsons",
  "Healthway",
  "Philcare",
  "Alaska",
  "Amber",
  "Miravia",
];

// Option B account codes (<ACCT_CODE>-YYYY-NNNN)
export const ACCOUNT_CODE: Record<AccountName, string> = {
  SPAVI: "SPAVI",
  Lazada: "LAZ",
  Watsons: "WTSN",
  Healthway: "HW",
  Philcare: "PHC",
  Alaska: "ALK",
  Amber: "AMB",
  Miravia: "MRV",
};

export function formatOptionBTicketId(
  account: AccountName,
  sequenceNumber: number,
  year: number = new Date().getFullYear()
): string {
  const code = ACCOUNT_CODE[account];
  const padded = String(Math.max(1, sequenceNumber)).padStart(4, "0");
  return `${code}-${year}-${padded}`;
}