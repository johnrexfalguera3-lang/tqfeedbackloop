export type PulseRole =
  | "qa_manager"
  | "qa_team_leader"
  | "qa_specialist"
  | "trainer"
  | "training_manager"
  | "unknown";

export interface AccountRouteEntry {
  accountKey: string;
  trainerEmail?: string;
  trainerName?: string;
  qaGroupEmail?: string;
  qaTeamLeaderEmails: string[];
  trainingManagerEmails?: string[];
  active: boolean;
}

export interface ScopedRecipient {
  email: string;
  role: PulseRole;
  channel: "bell" | "teams" | "email";
  reason: string;
}

export interface CommsEvaluationInput {
  eventType: string;
  account?: string;
  actorEmail?: string;
  actorRole?: string;
  assignedQaEmail?: string;
  assignedTrainerEmail?: string;
  isTrainingManagerFlow?: boolean;
  includeQaManagerOnBell?: boolean;
}

export interface CommsEvaluationResult {
  allowed: boolean;
  normalizedAccount: string;
  recipients: ScopedRecipient[];
  suppressedReason?: string;
}

const QA_MANAGER_EMAIL = "rhenjie.tabinas@gicf.ph";

const ACCOUNT_ALIAS_MAP: Record<string, string> = {
  alk: "amc",
  alaska: "amc",
  amc: "amc",
  amb: "amber",
  amber: "amber",
  hw: "healthway",
  healthway: "healthway",
  laz: "lazada psc",
  lazada: "lazada psc",
  "lazada_psc": "lazada psc",
  "lazada psc": "lazada psc",
  mrv: "miravia",
  miravia: "miravia",
  phc: "philcare",
  philcare: "philcare",
  wtsn: "watsons",
  watsons: "watsons",
  yk: "yakap",
  yakap: "yakap",
};

// Normalized account map (safe defaults; extend as missing accounts are finalized)
const ACCOUNT_DIRECTORY: Record<string, AccountRouteEntry> = {
  spavi: {
    accountKey: "spavi",
    trainerEmail: "trainer_spavi@gicf.ph",
    trainerName: "Spavi Trainer",
    qaGroupEmail: "qa_spavi@gicf.ph",
    qaTeamLeaderEmails: ["maryann.magday@gicf.ph"],
    active: true,
  },
  "lazada psc": {
    accountKey: "lazada psc",
    trainerEmail: "trainer_laz-psc@gicf.ph",
    trainerName: "Lazada PSC Trainer",
    qaGroupEmail: "qa_laz-psc@gicf.ph",
    qaTeamLeaderEmails: ["josette.hangsitang@gicf.ph"],
    active: true,
  },
  healthway: {
    accountKey: "healthway",
    trainerEmail: "trainer_healthway@gicf.ph",
    trainerName: "Trainer Healthway",
    qaGroupEmail: "qa_healthway@gicf.ph",
    qaTeamLeaderEmails: ["josette.hangsitang@gicf.ph"],
    active: true,
  },
  philcare: {
    accountKey: "philcare",
    trainerEmail: "trainer_philcare@gicf.ph",
    trainerName: "PhilCare Trainer",
    qaGroupEmail: "qa_philcare@gicf.ph",
    qaTeamLeaderEmails: ["nelson.juanerio@gicf.ph"],
    active: true,
  },
  watsons: {
    accountKey: "watsons",
    trainerEmail: "trainer_wtsn@gicf.ph",
    trainerName: "Watsons Trainer",
    qaGroupEmail: "qa_wtsn@gicf.ph",
    qaTeamLeaderEmails: ["jenny.ducut@gicf.ph"],
    active: true,
  },
  amber: {
    accountKey: "amber",
    trainerEmail: "trainer_amber@gicf.ph",
    trainerName: "Amber Trainer",
    qaGroupEmail: "qa_amber@gicf.ph",
    qaTeamLeaderEmails: ["jenny.ducut@gicf.ph"],
    active: true,
  },
  yakap: {
    accountKey: "yakap",
    trainerEmail: "trainer_yakap@gicf.ph",
    trainerName: "Yakap Trainer",
    qaGroupEmail: "qa_yakap@gicf.ph",
    qaTeamLeaderEmails: ["josette.hangsitang@gicf.ph"],
    active: true,
  },
  amc: {
    accountKey: "amc",
    trainerEmail: "trainer_amc@gicf.ph",
    trainerName: "AMC Trainer",
    qaGroupEmail: "qa_amc@gicf.ph",
    qaTeamLeaderEmails: ["jenny.ducut@gicf.ph"],
    active: true,
  },
  collections: {
    accountKey: "collections",
    trainerEmail: "trainer_collections@gicf.ph",
    trainerName: "Trainer Collections",
    qaTeamLeaderEmails: [],
    active: false,
  },
  miravia: {
    accountKey: "miravia",
    trainerName: "Miravia Trainer",
    qaGroupEmail: "qa_miravia@gicf.ph",
    qaTeamLeaderEmails: [],
    active: false,
  },
  sroci: {
    accountKey: "sroci",
    trainerEmail: "trainer_sroci@gicf.ph",
    trainerName: "Trainer Sroci",
    qaTeamLeaderEmails: [],
    active: false,
  },
  tmc: {
    accountKey: "tmc",
    trainerName: "TMC Trainer",
    qaTeamLeaderEmails: [],
    active: false,
  },
};

export function normalizeAccountName(raw?: string): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw
    .toLowerCase()
    .replace(/\(l4\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return ACCOUNT_ALIAS_MAP[cleaned] || cleaned;
}

export function normalizeEmail(raw?: string): string {
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().toLowerCase();
}

export function normalizeRole(raw?: string): PulseRole {
  const v = (raw || "").toLowerCase().trim();
  if (v.includes("training manager")) return "training_manager";
  if (v.includes("qa manager")) return "qa_manager";
  if (v.includes("team leader") || v === "tl" || v.includes("qa tl")) return "qa_team_leader";
  if (v.includes("specialist") || v === "qa") return "qa_specialist";
  if (v.includes("trainer")) return "trainer";
  return "unknown";
}

function dedupeRecipients(items: ScopedRecipient[]): ScopedRecipient[] {
  const seen = new Set<string>();
  const out: ScopedRecipient[] = [];
  for (const item of items) {
    const email = normalizeEmail(item.email);
    if (!email) continue;
    const key = `${email}::${item.channel}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, email });
  }
  return out;
}

export function evaluateCommsFlow(input: CommsEvaluationInput): CommsEvaluationResult {
  const accountKey = normalizeAccountName(input.account);
  const actorEmail = normalizeEmail(input.actorEmail);
  const role = normalizeRole(input.actorRole);
  const entry = accountKey ? ACCOUNT_DIRECTORY[accountKey] : undefined;

  // Training Manager flow stays untouched as requested
  if (input.isTrainingManagerFlow || role === "training_manager") {
    return {
      allowed: true,
      normalizedAccount: accountKey,
      recipients: [],
    };
  }

  if (!entry || !entry.active) {
    return {
      allowed: false,
      normalizedAccount: accountKey,
      recipients: [],
      suppressedReason: accountKey
        ? `Account "${accountKey}" is inactive or unmapped in Comms Flow.`
        : "Missing account on event payload.",
    };
  }

  const recipients: ScopedRecipient[] = [];
  const trainerTarget = normalizeEmail(input.assignedTrainerEmail) || normalizeEmail(entry.trainerEmail);
  const qaTarget = normalizeEmail(input.assignedQaEmail) || normalizeEmail(entry.qaGroupEmail);

  switch (input.eventType) {
    case "ticket_created":
    case "ticket_reopened": {
      if (trainerTarget) {
        recipients.push({
          email: trainerTarget,
          role: "trainer",
          channel: "teams",
          reason: "Cross-dept same-account trainer",
        });
      }
      if (role === "qa_specialist") {
        for (const tl of entry.qaTeamLeaderEmails) {
          recipients.push({
            email: tl,
            role: "qa_team_leader",
            channel: "bell",
            reason: "Own account QA TL",
          });
        }
      }
      if (input.includeQaManagerOnBell && input.eventType === "ticket_reopened") {
        recipients.push({
          email: QA_MANAGER_EMAIL,
          role: "qa_manager",
          channel: "bell",
          reason: "Reopen visibility",
        });
      }
      break;
    }

    case "ticket_acknowledged":
    case "coaching_logged":
    case "coaching_redone":
    case "coaching_forwarded_to_qa": {
      if (qaTarget) {
        recipients.push({
          email: qaTarget,
          role: "qa_specialist",
          channel: "bell",
          reason: "Same-account QA assignee",
        });
      }
      if (input.eventType === "coaching_redone") {
        for (const tl of entry.qaTeamLeaderEmails) {
          recipients.push({
            email: tl,
            role: "qa_team_leader",
            channel: "bell",
            reason: "Redo escalation to same-account TL",
          });
        }
      }
      break;
    }

    case "ticket_forwarded_to_qa": {
      if (qaTarget) {
        recipients.push({
          email: qaTarget,
          role: "qa_specialist",
          channel: "bell",
          reason: "Same-account QA handover",
        });
      }
      for (const tl of entry.qaTeamLeaderEmails) {
        recipients.push({
          email: tl,
          role: "qa_team_leader",
          channel: "bell",
          reason: "Own account QA TL",
        });
      }
      break;
    }

    case "manager_review": {
      for (const tl of entry.qaTeamLeaderEmails) {
        recipients.push({
          email: tl,
          role: "qa_team_leader",
          channel: "bell",
          reason: "Manager review for own account",
        });
      }
      if (qaTarget) {
        recipients.push({
          email: qaTarget,
          role: "qa_specialist",
          channel: "bell",
          reason: "Manager review for assigned QA",
        });
      }
      break;
    }

    default:
      break;
  }

  const filtered = dedupeRecipients(recipients).filter((r) => r.email !== actorEmail);

  return {
    allowed: true,
    normalizedAccount: accountKey,
    recipients: filtered,
  };
}

const recentDispatchCache = new Map<string, number>();
const DEFAULT_DEDUPE_TTL_MS = 30_000;

export function shouldSuppressDuplicateBell(
  dedupeKey: string,
  ttlMs: number = DEFAULT_DEDUPE_TTL_MS
): boolean {
  try {
    const now = Date.now();
    const prev = recentDispatchCache.get(dedupeKey);
    if (typeof prev === "number" && now - prev < ttlMs) {
      return true;
    }
    recentDispatchCache.set(dedupeKey, now);

    if (recentDispatchCache.size > 500) {
      for (const [k, ts] of recentDispatchCache.entries()) {
        if (now - ts > ttlMs * 2) {
          recentDispatchCache.delete(k);
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}