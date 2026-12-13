import type { DirectoryProfileRecord } from "@/lib/accountDirectory";

export type OpenInPulseDecision =
  | { mode: "redirect_home"; redirectTo: string; reason: string }
  | { mode: "view_readonly"; creatorLabel: string }
  | { mode: "interactive"; creatorLabel: string };

export interface TicketAccessTarget {
  ticketId: string;
  account?: string | null;
  createdByName?: string | null;
  createdByEmail?: string | null;
  actorName?: string | null;
}

function normalizeList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
      }
    } catch {
      return raw
        .split(/[,;|]+/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
    }
  }
  return [];
}

function isLeadershipOrManagement(operator: DirectoryProfileRecord): boolean {
  const roleCat = String(operator.role_category ?? "").toLowerCase();
  const jobTitle = String(operator.job_title ?? "").toLowerCase();
  return (
    roleCat.includes("manager") ||
    roleCat.includes("lead") ||
    roleCat.includes("admin") ||
    jobTitle.includes("manager") ||
    jobTitle.includes("director") ||
    jobTitle.includes("head")
  );
}

export function evaluateOpenInPulseAccess(params: {
  operator: DirectoryProfileRecord | null;
  authEmail?: string | null;
  ticket: TicketAccessTarget;
  defaultWorkspacePath?: string;
}): OpenInPulseDecision {
  const {
    operator,
    authEmail,
    ticket,
    defaultWorkspacePath = "/dashboard/intake",
  } = params;

  const creatorLabel =
    String(ticket.createdByName || ticket.actorName || ticket.createdByEmail || "Unknown").trim();

  if (!operator) {
    return {
      mode: "redirect_home",
      redirectTo: defaultWorkspacePath,
      reason: "Operator profile not yet resolved",
    };
  }

  if (isLeadershipOrManagement(operator)) {
    return {
      mode: "redirect_home",
      redirectTo: defaultWorkspacePath,
      reason: "Leadership/management routed to own workspace",
    };
  }

  const allowedAccounts = normalizeList(operator.accounts);
  const ticketAccount = String(ticket.account ?? "").trim().toLowerCase();

  if (ticketAccount && allowedAccounts.length > 0 && !allowedAccounts.includes(ticketAccount)) {
    return {
      mode: "redirect_home",
      redirectTo: defaultWorkspacePath,
      reason: "Ticket belongs to an unassigned account",
    };
  }

  const opName = String(operator.full_name ?? "").trim().toLowerCase();
  const opEmail = String(operator.email || authEmail || "").trim().toLowerCase();
  const creatorName = String(ticket.createdByName || ticket.actorName || "")
    .trim()
    .toLowerCase();
  const creatorEmail = String(ticket.createdByEmail ?? "").trim().toLowerCase();

  const isOwner =
    (opEmail && creatorEmail && opEmail === creatorEmail) ||
    (opName && creatorName && (creatorName === opName || creatorName.startsWith(`${opName} (`)));

  const isMultiAccountUser = allowedAccounts.length > 1;

  if (isMultiAccountUser && !isOwner) {
    return {
      mode: "view_readonly",
      creatorLabel,
    };
  }

  return {
    mode: "interactive",
    creatorLabel,
  };
}

export function canQaSpecialistMutateTicket(params: {
  isReadOnlyFromPulse?: boolean;
  hasAccountAccess: boolean;
  roleCategory?: string | null;
  jobTitle?: string | null;
}): boolean {
  const { isReadOnlyFromPulse, hasAccountAccess, roleCategory, jobTitle } = params;
  if (!hasAccountAccess || isReadOnlyFromPulse) return false;

  const combined = `${roleCategory ?? ""} ${jobTitle ?? ""}`.toLowerCase();
  return combined.includes("qa") || combined.includes("quality assurance");
}
