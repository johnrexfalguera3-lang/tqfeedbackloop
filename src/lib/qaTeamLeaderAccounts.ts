export interface QaTeamLeaderProfileInput {
  full_name?: string | null;
  email?: string | null;
  accounts?: string[] | string | null;
  sub_scope?: string | null;
}

export const QA_TEAM_LEADER_DIRECTORY: Record<string, string[]> = {
  "nelson.juanerio@gicf.ph": ["Philcare"],
  "josette.hangsitang@gicf.ph": ["Lazada PSC", "Healthway", "Yakap"],
  "maryann.magday@gicf.ph": ["SPAVI"],
  "jenny.ducut@gicf.ph": ["Watsons", "Alaska", "Amber"],
};

export function parseAssignedAccounts(
  profile?: QaTeamLeaderProfileInput | null,
  fallbackAccount = "Philcare"
): string[] {
  const emailKey = String(profile?.email ?? "")
    .trim()
    .toLowerCase();

  const rawAccounts = profile?.accounts;
  if (Array.isArray(rawAccounts)) {
    const cleaned = rawAccounts.map((a) => String(a).trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  } else if (typeof rawAccounts === "string" && rawAccounts.trim()) {
    try {
      const parsed = JSON.parse(rawAccounts);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.map((a) => String(a).trim()).filter(Boolean);
        if (cleaned.length > 0) return cleaned;
      }
    } catch {
      const split = rawAccounts
        .split(/[,;|]+/)
        .map((a) => a.trim())
        .filter(Boolean);
      if (split.length > 0) return split;
    }
  }

  if (emailKey && QA_TEAM_LEADER_DIRECTORY[emailKey]?.length) {
    return QA_TEAM_LEADER_DIRECTORY[emailKey];
  }

  return [fallbackAccount];
}

export function resolveTrainerForAccount(
  accountName: string,
  rawTrainer?: unknown
): { name: string; email: string } {
  const cleanAccount = String(accountName || "Philcare").trim();
  const lower = cleanAccount.toLowerCase();

  const knownEmails: Record<string, string> = {
    philcare: "trainer_philcare@gicf.ph",
    lazada: "trainer_laz-psc@gicf.ph",
    "lazada psc": "trainer_laz-psc@gicf.ph",
    healthway: "trainer_healthway@gicf.ph",
    yakap: "trainer_yakap@gicf.ph",
    spavi: "trainer_spavi@gicf.ph",
    watsons: "trainer_wtsn@gicf.ph",
    amber: "trainer_amber@gicf.ph",
  };

  const defaultName =
    lower === "philcare" ? "PhilCare Trainer" : `${cleanAccount} Trainer`;
  const defaultEmail = knownEmails[lower] || "";

  if (typeof rawTrainer === "string" && rawTrainer.trim()) {
    const trimmed = rawTrainer.trim();
    if (trimmed.includes("@")) {
      return { name: defaultName, email: trimmed };
    }
    return { name: trimmed, email: defaultEmail };
  }

  return { name: defaultName, email: defaultEmail };
}
