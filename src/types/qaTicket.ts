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

export type TicketStatus =
  | "Open"
  | "Ticket Acknowledged"
  | "Ticket In Progress"
  | "Reopened"
  | "Closed"
  | "Validated";

export interface PriorityMatrixRule {
  priority: PriorityLevel;
  requirement: string;
  recommendedAction: string;
  acknowledgmentTatLabel: string;
  interventionTatLabel: string;
  ackHours: number;
  interventionHours: number;
}

export const PRIORITY_MATRIX: Record<PriorityLevel, PriorityMatrixRule> = {
  High: {
    priority: "High",
    requirement:
      "Mandatory Training intervention when findings reveal a critical knowledge or skill gap, recurring major errors, widespread process misunderstanding, or failure to follow established guidelines.",
    recommendedAction:
      "Immediate targeted retraining, focused refresher, knowledge validation, and post-training assessment.",
    acknowledgmentTatLabel: "Within 1 business hour",
    interventionTatLabel: "Within 1 business day",
    ackHours: 1,
    interventionHours: 24,
  },
  Medium: {
    priority: "Medium",
    requirement:
      "Training intervention when similar findings repeatedly occur, multiple agents demonstrate the same knowledge gap, or coaching alone does not improve performance.",
    recommendedAction:
      "Targeted refresher session, process walkthrough, reinforcement, and knowledge checks.",
    acknowledgmentTatLabel: "Within 1 business day",
    interventionTatLabel: "Within 3 business days",
    ackHours: 24,
    interventionHours: 72,
  },
  Low: {
    priority: "Low",
    requirement:
      "Training intervention is not immediately required for isolated minor errors unless these become recurring or show an emerging trend.",
    recommendedAction:
      "Individual feedback, supervisor coaching, monitoring, and trend evaluation.",
    acknowledgmentTatLabel: "Within 2 business days",
    interventionTatLabel: "Within 5 business days or next training batch",
    ackHours: 48,
    interventionHours: 120,
  },
};

export function computePriorityDeadlines(
  priority: PriorityLevel,
  createdAtIso: string = new Date().toISOString()
): { ackDueAt: string; interventionDueAt: string } {
  const baseMs = new Date(createdAtIso).getTime() || Date.now();
  const rule = PRIORITY_MATRIX[priority];
  return {
    ackDueAt: new Date(baseMs + rule.ackHours * 60 * 60 * 1000).toISOString(),
    interventionDueAt: new Date(
      baseMs + rule.interventionHours * 60 * 60 * 1000
    ).toISOString(),
  };
}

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
  ackDueAt?: string;
  interventionDueAt?: string;
  occurrenceNumber?: number;
  correctiveActionFlag?: string;
  agentAcknowledgedAt?: string | null;
  agentAcknowledgedBy?: string | null;
  agentAcknowledgmentNote?: string | null;
  qaValidationStatus?: string | null;
  interventionRequired?: boolean;
  interventionNotes?: string | null;
  operatorProfileId?: number | null;
  loggedByName?: string | null;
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