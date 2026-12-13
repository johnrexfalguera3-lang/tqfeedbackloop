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
  alk: "Alaska",
  alaska: "Alaska",
  amb: "Amber",
  amber: "Amber",
  mrv: "Miravia",
  miravia: "Miravia",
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
  if (cleaned === "alaska" || cleaned === "alk") return "alaska";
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

/**
 * Returns `null` if the user is in a management role (unrestricted across accounts).
 * Returns an array of allowed account names (e.g., ["PhilCare"]) for QA / Trainer.
 */
export function resolveAllowedAccounts(params: {
  role?: string | null;
  operatorAccounts?: string[] | null;
  profileAccount?: string | null;
  email?: string | null;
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
          (candidate) => normalizeAccountName(candidate) === normalizeAccountName(account)
        ) === index
    );
  if (fromOperator.length > 0) {
    return fromOperator;
  }

  if (params.profileAccount?.trim()) {
    return [canonicalizeAccountName(params.profileAccount)];
  }

  const email = (params.email || "").trim().toLowerCase();
  if (email === "qa_laz-psc@gicf.ph") return ["Lazada"];
  if (email === "qa_wtsn@gicf.ph") return ["Watsons", "Alaska"];
  if (email === "qa_philcare@gicf.ph" || email === "trainer_philcare@gicf.ph") {
    return ["Philcare"];
  }
  if (email === "nelson.juanerio@gicf.ph") return ["Philcare"];
  if (email === "maryann.magday@gicf.ph") return ["SPAVI"];
  if (email === "josette.hangsitang@gicf.ph") return ["Lazada", "Healthway"];
  if (email === "jenny.ducut@gicf.ph") return ["Watsons", "Alaska", "Amber"];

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
    alk: "alaska",
    amb: "amber",
    mrv: "miravia",
  };
  const targetRaw = normalizeAccountName(targetAccount);
  const target = accountAliases[targetRaw] || targetRaw;
  return allowedAccounts.some((acct) => normalizeAccountName(acct) === target);
}

/**
 * Temporary polishing flag: set `ENABLE_POLISHING_RESET_FOR_ALL = false`
 * before finalizing so only explicitly allowed admin/test users can reset.
 */
const ENABLE_POLISHING_RESET_FOR_ALL = true;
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