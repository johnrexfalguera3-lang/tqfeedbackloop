const ACCOUNT_ALIAS_MAP: Record<string, string> = {
  spavi: "SPAVI",
  laz: "Lazada",
  lazada: "Lazada",
  "lazada psc": "Lazada",
  wtsn: "Watsons",
  watsons: "Watsons",
  "watsons (l4)": "Watsons",
  hw: "Healthway",
  healthway: "Healthway",
  phc: "Philcare",
  philcare: "Philcare",
  alk: "AMC",
  alaska: "AMC",
  amb: "Amber",
  amber: "Amber",
  mrv: "Miravia",
  miravia: "Miravia",
  amc: "AMC",
};

export function canonicalizeAccountName(account?: string | null): string {
  const trimmed = (account || "").trim();
  const key = trimmed.toLowerCase();
  return ACCOUNT_ALIAS_MAP[key] || trimmed;
}

export function normalizeTeamLeaderAccountKey(account?: string | null): string {
  const cleaned = (account || "").trim().toLowerCase();
  if (cleaned === "lazada psc" || cleaned === "lazada" || cleaned === "laz") {
    return "lazada_psc";
  }
  if (cleaned === "watsons (l4)" || cleaned === "watsons" || cleaned === "wtsn") {
    return "watsons";
  }
  if (cleaned === "philcare" || cleaned === "phc") {
    return "philcare";
  }
  if (cleaned === "spavi") return "spavi";
  if (cleaned === "healthway" || cleaned === "hw") return "healthway";
  if (cleaned === "alaska" || cleaned === "alk" || cleaned === "amc") {
    return "amc";
  }
  if (cleaned === "amber" || cleaned === "amb") return "amber";
  if (cleaned === "miravia" || cleaned === "mrv") return "miravia";
  if (cleaned === "yakap") return "yakap";
  return cleaned;
}

export function normalizeSpecialistName(name?: string | null): string {
  return (name || "").trim().toLowerCase();
}

export function normalizeAccountName(account?: string | null): string {
  return canonicalizeAccountName(account).toLowerCase();
}

export function isManagementRole(role?: string | null): boolean {
  const r = (role || "").trim().toLowerCase();
  return (
    r === "manager" ||
    r === "training_manager" ||
    r === "senior_training_manager" ||
    r === "admin"
  );
}

export function resolveDisplayRoleTitle(params: {
  email?: string | null;
  fullName?: string | null;
  role?: string | null;
  jobTitle?: string | null;
}): string {
  const email = (params.email || "").trim().toLowerCase();
  const fullName = (params.fullName || "").trim().toLowerCase();

  if (
    email === "joselorenzo.eusebio@gicf.ph" ||
    fullName.includes("jose lorenzo")
  ) {
    return "Senior Manager";
  }
  if (
    email === "john.borromeo@gicf.ph" ||
    fullName.includes("john borromeo")
  ) {
    return "Training Manager";
  }
  if (
    email === "mark.ignacio@gicf.ph" ||
    fullName.includes("mark ignacio") ||
    fullName.includes("mark joseph ignacio")
  ) {
    return "Senior Training Team Lead";
  }
  if (
    email === "rhenjie.tabinas@gicf.ph" ||
    fullName.includes("rhenjie tabinas")
  ) {
    return "QA Manager";
  }

  const normalizedRole = (params.role || "").trim().toLowerCase();
  if (normalizedRole === "qa_team_leader") return "QA Team Leader";
  if (normalizedRole === "qa_specialist") return "QA Specialist";
  if (normalizedRole === "qa") return "QA";
  if (normalizedRole === "trainer") return "Trainer";
  if (normalizedRole === "training_manager") return "Training Manager";
  if (normalizedRole === "senior_manager") return "Senior Manager";

  if (params.jobTitle?.trim()) return params.jobTitle.trim();
  return params.role ? params.role.toUpperCase() : "USER";
}

const TRAINER_EMAIL_TO_ACCOUNT: Record<string, string> = {
  "trainer_alaska@gicf.ph": "AMC",
  "trainer_philcare@gicf.ph": "PhilCare",
  "trainer_amc@gicf.ph": "AMC",
  "trainer_amber@gicf.ph": "Amber",
  "trainer_collections@gicf.ph": "Collections",
  "trainer_healthway@gicf.ph": "Healthway",
  "trainer_laz-psc@gicf.ph": "Lazada PSC",
  "trainer_spavi@gicf.ph": "SPAVI",
  "trainer_sroci@gicf.ph": "Sroci",
  "trainer_wtsn@gicf.ph": "Watsons",
  "trainer_yakap@gicf.ph": "Yakap",
};

const QA_EMAIL_TO_ACCOUNT: Record<string, string> = {
  "qa_amc@gicf.ph": "AMC",
  "qa_amber@gicf.ph": "Amber",
  "qa_miravia@gicf.ph": "Miravia",
  "qa_philcare@gicf.ph": "PhilCare",
  "nelson.juanerio@gicf.ph": "PhilCare",
};

export const SHARED_ACCOUNT_EMAIL_MAP: Record<string, string[]> = {
  "qa_amc@gicf.ph": ["AMC"],
  "trainer_alaska@gicf.ph": ["AMC"],
  "trainer_amc@gicf.ph": ["AMC"],
  "qa_wtsn@gicf.ph": ["Watsons", "AMC"],
  "jenny.ducut@gicf.ph": ["Watsons", "AMC", "Amber"],
  "qa_philcare@gicf.ph": ["PhilCare"],
  "nelson.juanerio@gicf.ph": ["PhilCare"],
  "qa_amber@gicf.ph": ["Amber"],
  "qa_miravia@gicf.ph": ["Miravia"],
  "qa_healthway@gicf.ph": ["Healthway"],
  "qa_laz-psc@gicf.ph": ["Lazada PSC"],
  "qa_spavi@gicf.ph": ["SPAVI"],
  "maryann.magday@gicf.ph": ["SPAVI"],
  "josette.hangsitang@gicf.ph": ["Lazada PSC", "Healthway", "Yakap"],
};

export function resolveOperatorAccounts(params: {
  email?: string | null;
  assignedAccounts?: readonly string[] | null;
  accounts?: readonly string[] | null;
  fallbackAccounts?: readonly string[] | null;
}): string[] {
  const fromProfile = [
    ...(params.assignedAccounts ?? []),
    ...(params.accounts ?? []),
  ]
    .flatMap((acc) => String(acc || "").split(/[;,|]/))
    .map((acc) => acc.trim())
    .filter(Boolean);

  const normalizedEmail = String(params.email || "").trim().toLowerCase();
  const fromEmail = SHARED_ACCOUNT_EMAIL_MAP[normalizedEmail] ?? [];
  const fromFallback = params.fallbackAccounts ?? [];

  const merged =
    fromProfile.length > 0
      ? [...fromProfile, ...fromEmail]
      : [...fromEmail, ...fromFallback];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of merged) {
    const key = normalizeTeamLeaderAccountKey(raw);
    const label = key === "amc" ? "AMC" : canonicalizeAccountName(raw);
    const dedupeKey = key || label.toLowerCase();
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      result.push(label);
    }
  }
  return result;
}

/**
- Returns `null` if the user is in a management role (unrestricted across accounts).
- Returns an array of allowed account names (e.g., ["PhilCare"]) for QA / Trainer.
 */
export function resolveAllowedAccounts(params: {
  role?: string | null;
  operatorAccounts?: string[] | null;
  profileAccount?: string | null;
  email?: string | null;
  fallbackAccount?: string | null;
}): string[] | null {
  if (isManagementRole(params.role)) {
    return null;
  }

  const fromOperator = (params.operatorAccounts || [])
    .flatMap((account) =>
      account
        .split(/[;,]/)
        .map((part) => canonicalizeAccountName(part))
        .filter(Boolean)
    )
    .filter(
      (account, index, accounts) =>
        accounts.findIndex(
          (candidate) =>
            normalizeAccountName(candidate) === normalizeAccountName(account)
        ) === index
    );
  if (fromOperator.length > 0) {
    return fromOperator;
  }

  if (params.profileAccount?.trim()) {
    return [canonicalizeAccountName(params.profileAccount)];
  }

  const normalizedEmail = (params.email || "").trim().toLowerCase();
  if (normalizedEmail && TRAINER_EMAIL_TO_ACCOUNT[normalizedEmail]) {
    return [canonicalizeAccountName(TRAINER_EMAIL_TO_ACCOUNT[normalizedEmail])];
  }

  if (normalizedEmail && QA_EMAIL_TO_ACCOUNT[normalizedEmail]) {
    return [canonicalizeAccountName(QA_EMAIL_TO_ACCOUNT[normalizedEmail])];
  }

  if (normalizedEmail === "qa_laz-psc@gicf.ph") return ["Lazada"];
  if (normalizedEmail === "qa_wtsn@gicf.ph") return ["Watsons", "AMC"];
  if (normalizedEmail === "qa_philcare@gicf.ph") {
    return ["Philcare"];
  }
  if (normalizedEmail === "nelson.juanerio@gicf.ph") return ["Philcare"];
  if (normalizedEmail === "maryann.magday@gicf.ph") return ["SPAVI"];
  if (normalizedEmail === "josette.hangsitang@gicf.ph") {
    return ["Lazada", "Healthway"];
  }
  if (normalizedEmail === "jenny.ducut@gicf.ph") {
    return ["Watsons", "AMC", "Amber"];
  }

  if (params.fallbackAccount?.trim()) {
    return [canonicalizeAccountName(params.fallbackAccount)];
  }

  return [];
}

export function canAccessAccount(
  targetAccount: string | null | undefined,
  allowedAccounts: string[] | null
): boolean {
  if (allowedAccounts === null) return true;
  if (allowedAccounts.length === 0) return false;
  const accountAliases: Record<string, string> = {
    phc: "philcare",
    laz: "lazada",
    wtsn: "watsons",
    hw: "healthway",
    spavi: "spavi",
    alk: "amc",
    alaska: "amc",
    amb: "amber",
    mrv: "miravia",
    amc: "amc",
  };
  const targetRaw = normalizeAccountName(targetAccount);
  const target = accountAliases[targetRaw] || targetRaw;
  return allowedAccounts.some((acct) => normalizeAccountName(acct) === target);
}

/**
- Temporary polishing flag: set `ENABLE_POLISHING_RESET_FOR_ALL = false`
- before finalizing so only explicitly allowed admin/test users can reset.
 */
const ENABLE_POLISHING_RESET_FOR_ALL = false;
const ALLOWED_RESET_EMAILS = new Set([
  "trainer_test@gicf.ph",
  "admin@gicf.ph",
]);

export function canUseTestReset(params: {
  role?: string | null;
  email?: string | null;
}): boolean {
  if (ENABLE_POLISHING_RESET_FOR_ALL) {
    return true;
  }
  const role = (params.role || "").trim().toLowerCase();
  const email = (params.email || "").trim().toLowerCase();
  return role === "admin" || ALLOWED_RESET_EMAILS.has(email);
}