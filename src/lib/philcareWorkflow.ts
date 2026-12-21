export const TRAINING_MANAGER_EMAILS = new Set([
  "john.borromeo@gicf.ph",
  "joselorenzo.eusebio@gicf.ph",
  "mark.ignacio@gicf.ph",
]);

export const QA_MANAGER_EMAILS = new Set([
  "rhenjie.tabinas@gicf.ph",
]);

export interface QaSpecialistRosterItem {
  name: string;
  accountScope: string;
  sharedEmail: string;
  matchNames: string[];
}

export interface QaTeamLeaderRoster {
  leaderName: string;
  leaderEmail: string;
  accounts: string[];
  specialists: QaSpecialistRosterItem[];
}

export const QA_ROSTER_HIERARCHY: QaTeamLeaderRoster[] = [
  {
    leaderName: "Nelson Juanerio",
    leaderEmail: "nelson.juanerio@gicf.ph",
    accounts: ["PhilCare"],
    specialists: [
      { name: "Annalyn Afable", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Annalyn Afable", "Afable, Annalyn"] },
      { name: "Mary Jane Bobis", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Mary Jane Bobis", "Bobis, Mary Jane"] },
      { name: "Shane Ann Chenilla", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Shane Ann Chenilla", "Chenilla, Shane Ann"] },
      { name: "Cecilia Domingo", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Cecilia Domingo", "Domingo, Cecilia"] },
      { name: "Timothy Mercolita", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Timothy Mercolita", "Mercolita, Timothy"] },
      { name: "Rachelle Rada", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Rachelle Rada", "Rada, Rachelle"] },
      { name: "Marie Fe Villaruel", accountScope: "PhilCare", sharedEmail: "qa_philcare@gicf.ph", matchNames: ["Marie Fe Villaruel", "Villaruel, Marie Fe"] },
    ],
  },
  {
    leaderName: "Mary Ann Magday",
    leaderEmail: "maryann.magday@gicf.ph",
    accounts: ["SPAVI"],
    specialists: [
      { name: "Jan Ericka Maerich Alvero", accountScope: "SPAVI", sharedEmail: "qa_spavi@gicf.ph", matchNames: ["Jan Ericka Maerich Alvero", "Alvero, Jan Ericka Maerich"] },
      { name: "Clarisse Docot", accountScope: "SPAVI", sharedEmail: "qa_spavi@gicf.ph", matchNames: ["Clarisse Docot", "Docot, Clarisse"] },
    ],
  },
  {
    leaderName: "Josette Hangsitang",
    leaderEmail: "josette.hangsitang@gicf.ph",
    accounts: ["Lazada PSC", "Healthway"],
    specialists: [
      { name: "Nova Jean Acacio", accountScope: "Lazada PSC", sharedEmail: "qa_laz-psc@gicf.ph", matchNames: ["Nova Jean Acacio", "Acacio, Nova Jean"] },
      { name: "Rimalyn Clar", accountScope: "Healthway", sharedEmail: "qa_healthway@gicf.ph", matchNames: ["Rimalyn Clar", "Clar, Rimalyn"] },
    ],
  },
  {
    leaderName: "Jenny May Operario",
    leaderEmail: "jenny.ducut@gicf.ph",
    accounts: ["Watsons", "Alaska", "Amber"],
    specialists: [
      { name: "Erly Carreon", accountScope: "Watsons (L4)", sharedEmail: "qa_wtsn@gicf.ph", matchNames: ["Erly Carreon", "Carreon, Erly"] },
      { name: "Jenny Tabucol", accountScope: "Watsons (L4)", sharedEmail: "qa_wtsn@gicf.ph", matchNames: ["Jenny Tabucol", "Tabucol, Jenny"] },
      { name: "Annie Tiu", accountScope: "Watsons; Alaska", sharedEmail: "qa_wtsn@gicf.ph", matchNames: ["Annie Tiu", "Tiu, Annie"] },
      {
        name: "Janice Lapuz",
        accountScope: "Amber",
        sharedEmail: "qa_amber@gicf.ph",
        matchNames: ["Janice Lapuz", "Lapuz, Janice", "Amber QA Specialist"],
      },
    ],
  },
];

export function isTrainingManagerEmail(email?: string | null): boolean {
  if (!email) return false;
  return TRAINING_MANAGER_EMAILS.has(email.trim().toLowerCase());
}

export function isQaManagerEmail(email?: string | null): boolean {
  if (!email) return false;
  return QA_MANAGER_EMAILS.has(email.trim().toLowerCase());
}

export function findTeamLeaderByEmail(email?: string | null): QaTeamLeaderRoster | undefined {
  if (!email) return undefined;
  const normalized = email.trim().toLowerCase();
  return QA_ROSTER_HIERARCHY.find((leader) => leader.leaderEmail.toLowerCase() === normalized);
}

export interface PriorityMatrixRule {
  priority: string;
  defaultInterventionRecommended: boolean;
  defaultOwnerRole: "qa" | "trainer";
  guidanceNote: string;
}

export const QA_PRIORITY_MATRIX: Record<string, PriorityMatrixRule> = {
  Critical: { priority: "Critical", defaultInterventionRecommended: true, defaultOwnerRole: "trainer", guidanceNote: "Immediate / priority attention per QA Priority Matrix; intervention strongly recommended." },
  High: { priority: "High", defaultInterventionRecommended: true, defaultOwnerRole: "trainer", guidanceNote: "High priority per QA Priority Matrix; prompt coaching & targeted intervention check." },
  Medium: { priority: "Medium", defaultInterventionRecommended: false, defaultOwnerRole: "trainer", guidanceNote: "Standard coaching workflow per QA Priority Matrix." },
  Low: { priority: "Low", defaultInterventionRecommended: false, defaultOwnerRole: "trainer", guidanceNote: "Routine reinforcement per QA Priority Matrix." },
};

export function getPriorityMatrixRule(priority?: string | null): PriorityMatrixRule {
  if (!priority) {
    return { priority: "Medium", defaultInterventionRecommended: false, defaultOwnerRole: "trainer", guidanceNote: "Standard coaching workflow." };
  }
  const key = Object.keys(QA_PRIORITY_MATRIX).find((item) => item.toLowerCase() === priority.trim().toLowerCase());
  return key ? QA_PRIORITY_MATRIX[key] : { priority, defaultInterventionRecommended: false, defaultOwnerRole: "trainer", guidanceNote: `Priority: ${priority}` };
}

export interface InterventionLogEntry {
  id: number;
  ticket_id: string;
  account: string;
  reopen_occurrence: number;
  entry_type: "REOPENED" | "INTERVENTION_ASSIGNED" | "FOLLOW_UP" | "INTERVENTION_COMPLETED" | "CLOSED" | "ENDORSED_OPERATIONS";
  sequence_number: number;
  assigned_role?: "qa" | "trainer" | null;
  actor_name: string;
  actor_role: string;
  recipient_name?: string | null;
  recipient_role?: string | null;
  notes: string;
  created_at: string;
}

export interface CoordinatingCounts {
  reopenCount: number;
  interventionCount: number;
  followUpCount: number;
  completedInterventions: number;
  totalActivityLogs: number;
  reopenNumber: number;
  interventionNumber: number;
  followUpNumber: number;
}

export function computeCoordinatingCounts(reopenedCountFromTicket: number | null | undefined, logs: InterventionLogEntry[]): CoordinatingCounts {
  const reopenLogs = logs.filter((log) => log.entry_type === "REOPENED");
  return {
    reopenCount: Math.max(reopenedCountFromTicket ?? 0, reopenLogs.length),
    interventionCount: logs.filter((log) => log.entry_type === "INTERVENTION_ASSIGNED").length,
    followUpCount: logs.filter((log) => log.entry_type === "FOLLOW_UP").length,
    completedInterventions: logs.filter((log) => log.entry_type === "INTERVENTION_COMPLETED").length,
    totalActivityLogs: logs.length,
    reopenNumber: Math.max(reopenedCountFromTicket ?? 0, reopenLogs.length),
    interventionNumber: logs.filter((log) => log.entry_type === "INTERVENTION_ASSIGNED").length,
    followUpNumber: logs.filter((log) => log.entry_type === "FOLLOW_UP").length,
  };
}

export function matchesQaSpecialist(value: string | null | undefined, specialist: QaSpecialistRosterItem): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return specialist.matchNames.some((name) => name.trim().toLowerCase() === normalized);
}