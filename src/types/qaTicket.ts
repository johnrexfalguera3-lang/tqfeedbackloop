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

export type FindingCategoryGuideKey =
  | "Markdowns"
  | "Complaints"
  | "Call-outs"
  | "Charges"
  | "Compliance"
  | "Documentation";

export interface CategoryPriorityGuideRow {
  category: FindingCategoryGuideKey;
  high: string;
  medium: string;
  low: string;
  classificationNote: string;
}

export const FINDING_CATEGORY_GUIDE_KEYS: FindingCategoryGuideKey[] = [
  "Markdowns",
  "Complaints",
  "Call-outs",
  "Charges",
  "Compliance",
  "Documentation",
];

export const CATEGORY_PRIORITY_GUIDE: Record<
  FindingCategoryGuideKey,
  CategoryPriorityGuideRow
> = {
  Markdowns: {
    category: "Markdowns",
    high: "Critical, auto-zero, or recurring major markdowns.",
    medium: "Repeated or significant process markdowns.",
    low: "Isolated minor markdowns.",
    classificationNote:
      "Consider severity, recurrence, and actual impact—not markdown count alone.",
  },
  Complaints: {
    category: "Complaints",
    high: "Validated agent fault with significant customer impact.",
    medium: "Validated concern with limited or moderate impact.",
    low: "Minor concern or service opportunity.",
    classificationNote:
      "Validate facts, agent responsibility, and customer impact before assigning priority.",
  },
  "Call-outs": {
    category: "Call-outs",
    high: "Client escalation or critical process violation.",
    medium: "Internal/client observation requiring correction.",
    low: "Minor observation or improvement point.",
    classificationNote:
      "Identify whether the call-out is formal, repeated, or business-critical.",
  },
  Charges: {
    category: "Charges",
    high: "Actual or potential financial charges, penalties, or losses.",
    medium:
      "Possible exposure identified but contained or still under validation.",
    low: "No direct financial exposure; minor process gap.",
    classificationNote:
      "Escalate potential charge exposure promptly while validation is ongoing.",
  },
  Compliance: {
    category: "Compliance",
    high: "Data privacy breach or serious contractual/regulatory non-compliance.",
    medium: "Procedural non-compliance without critical impact.",
    low: "Minor deviation with no material compliance exposure.",
    classificationNote:
      "Any confirmed critical breach should be High regardless of frequency.",
  },
  Documentation: {
    category: "Documentation",
    high: "Missing/falsified records affecting transactions or investigations.",
    medium: "Incomplete records requiring correction.",
    low: "Minor documentation inconsistency.",
    classificationNote:
      "Assess whether the gap affected traceability, resolution, or transaction accuracy.",
  },
};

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

const BUSINESS_DAY_START_HOUR = 8; // 8:00 AM
const BUSINESS_DAY_END_HOUR = 17; // 5:00 PM (9 business hours/day)

function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function advanceToBusinessStart(date: Date): Date {
  const d = new Date(date.getTime());
  while (isWeekend(d)) {
    d.setDate(d.getDate() + 1);
    d.setHours(BUSINESS_DAY_START_HOUR, 0, 0, 0);
  }
  const startOfDay = new Date(d.getTime());
  startOfDay.setHours(BUSINESS_DAY_START_HOUR, 0, 0, 0);

  const endOfDay = new Date(d.getTime());
  endOfDay.setHours(BUSINESS_DAY_END_HOUR, 0, 0, 0);

  if (d.getTime() < startOfDay.getTime()) {
    return startOfDay;
  }
  if (d.getTime() >= endOfDay.getTime()) {
    d.setDate(d.getDate() + 1);
    d.setHours(BUSINESS_DAY_START_HOUR, 0, 0, 0);
    return advanceToBusinessStart(d);
  }
  return d;
}

export function addBusinessHours(
  startIso: string,
  businessHoursToAdd: number
): string {
  const parsed = new Date(startIso);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + businessHoursToAdd * 3600 * 1000).toISOString();
  }
  if (businessHoursToAdd <= 0) {
    return advanceToBusinessStart(parsed).toISOString();
  }

  let cursor = advanceToBusinessStart(parsed);
  let remainingMs = businessHoursToAdd * 60 * 60 * 1000;

  while (remainingMs > 0) {
    cursor = advanceToBusinessStart(cursor);
    const endOfDay = new Date(cursor.getTime());
    endOfDay.setHours(BUSINESS_DAY_END_HOUR, 0, 0, 0);

    const availableTodayMs = Math.max(0, endOfDay.getTime() - cursor.getTime());
    if (remainingMs <= availableTodayMs) {
      cursor = new Date(cursor.getTime() + remainingMs);
      remainingMs = 0;
    } else {
      remainingMs -= availableTodayMs;
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(BUSINESS_DAY_START_HOUR, 0, 0, 0);
    }
  }

  return cursor.toISOString();
}

export function addBusinessDays(
  startIso: string,
  businessDaysToAdd: number
): string {
  const parsed = new Date(startIso);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(
      Date.now() + businessDaysToAdd * 24 * 3600 * 1000
    ).toISOString();
  }

  let cursor = advanceToBusinessStart(parsed);
  let added = 0;
  while (added < businessDaysToAdd) {
    cursor.setDate(cursor.getDate() + 1);
    if (!isWeekend(cursor)) {
      added += 1;
    }
  }
  return cursor.toISOString();
}

export function computePriorityDeadlines(
  priority: PriorityLevel,
  createdAtIso: string = new Date().toISOString()
): { ackDueAt: string; interventionDueAt: string } {
  const safeIso = Number.isNaN(new Date(createdAtIso).getTime())
    ? new Date().toISOString()
    : createdAtIso;

  if (priority === "High") {
    return {
      ackDueAt: addBusinessHours(safeIso, 1),
      interventionDueAt: addBusinessDays(safeIso, 1),
    };
  }
  if (priority === "Medium") {
    return {
      ackDueAt: addBusinessDays(safeIso, 1),
      interventionDueAt: addBusinessDays(safeIso, 3),
    };
  }
  return {
    ackDueAt: addBusinessDays(safeIso, 2),
    interventionDueAt: addBusinessDays(safeIso, 5),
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