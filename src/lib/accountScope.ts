export function normalizeAccountName(account?: string | null): string {
  return (account || "").trim().toLowerCase();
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
 * Resolves the accounts an operator is allowed to access.
 * Management roles are unrestricted; QA and Trainer roles use their
 * directory assignments, profile account, or known account email fallback.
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
    .map((account) => account.trim())
    .filter(Boolean);
  if (fromOperator.length > 0) {
    return fromOperator;
  }

  if (params.profileAccount?.trim()) {
    return [params.profileAccount.trim()];
  }

  const email = (params.email || "").trim().toLowerCase();
  if (
    email === "qa_philcare@gicf.ph" ||
    email === "trainer_philcare@gicf.ph" ||
    email === "nelson.juanerio@gicf.ph"
  ) {
    return ["PhilCare"];
  }

  return [];
}

export function canAccessAccount(
  targetAccount: string | null | undefined,
  allowedAccounts: string[] | null
): boolean {
  if (allowedAccounts === null) return true;
  if (allowedAccounts.length === 0) return false;

  const target = normalizeAccountName(targetAccount);
  return allowedAccounts.some(
    (account) => normalizeAccountName(account) === target
  );
}
