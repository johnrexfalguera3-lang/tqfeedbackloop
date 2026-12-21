export type BellRole =
  | "qa_manager"
  | "qa_team_leader"
  | "qa_specialist"
  | "trainer"
  | "training_manager"
  | "unknown";

export interface BellViewerScope {
  email?: string | null;
  role?: string | null;
  /** Accounts assigned to this user (e.g. ["Amber"], ["Watsons", "Alaska"], or ["*"] for QA Manager) */
  accounts?: string[] | null;
  /** Optional explicit flag if viewer is on an untouched Training Manager flow */
  isTrainingManagerFlow?: boolean;
}

export interface BellNotificationItem {
  id?: string;
  account?: string | null;
  recipientEmail?: string | null;
  actorEmail?: string | null;
  isTrainingManagerFlow?: boolean;
}

export function normalizeBellAccount(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .toLowerCase()
    .replace(/\(l4\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeBellEmail(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().toLowerCase();
}

export function normalizeBellRole(raw?: string | null): BellRole {
  const v = (raw || "").toLowerCase().trim();
  if (v.includes("training manager")) return "training_manager";
  if (v.includes("qa manager")) return "qa_manager";
  if (v.includes("team leader") || v === "tl" || v.includes("qa tl")) return "qa_team_leader";
  if (v.includes("specialist") || v === "qa") return "qa_specialist";
  if (v.includes("trainer")) return "trainer";
  return "unknown";
}

/**
 * Fail-closed check: returns true ONLY if the item belongs to the viewer's
 * account scope (or explicit recipient match). Training Manager items stay untouched.
 */
export function canUserSeeBellNotification(
  item: BellNotificationItem,
  viewer: BellViewerScope
): boolean {
  try {
    if (!item || !viewer) return false;

    const viewerRole = normalizeBellRole(viewer.role);
    if (viewer.isTrainingManagerFlow || viewerRole === "training_manager") {
      return true;
    }

    // QA Manager has all-account visibility
    if (viewerRole === "qa_manager") {
      return true;
    }

    const viewerEmail = normalizeBellEmail(viewer.email);
    const recipientEmail = normalizeBellEmail(item.recipientEmail);

    // If an explicit recipient email is stamped, require an exact match
    if (recipientEmail && viewerEmail && recipientEmail !== viewerEmail) {
      return false;
    }

    const itemAccount = normalizeBellAccount(item.account);
    const allowedAccounts = new Set(
      (viewer.accounts || [])
        .map((a) => normalizeBellAccount(a))
        .filter(Boolean)
    );

    if (allowedAccounts.has("*")) {
      return true;
    }

    // Fail closed: never leak PhilCare/other accounts into Amber's bell if account is missing/mismatched
    if (!itemAccount || allowedAccounts.size === 0) {
      return recipientEmail !== "" && recipientEmail === viewerEmail;
    }

    return allowedAccounts.has(itemAccount);
  } catch {
    return false;
  }
}

export function filterBellNotifications<T extends BellNotificationItem>(
  items: T[] | null | undefined,
  viewer: BellViewerScope
): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => canUserSeeBellNotification(item, viewer));
}