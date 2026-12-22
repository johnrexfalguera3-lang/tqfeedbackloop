"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "@/components/ActiveOperatorProvider";

export interface UniversalActivityNotification {
  id: string;
  dbId?: number | string;
  ticketId: string;
  account: string;
  actorName: string;
  actorRole?: string;
  category:
    | "Audit Created"
    | "Coaching Update"
    | "Review Action"
    | "Intervention"
    | "Reopen"
    | "Request / Update";
  title: string;
  detail: string;
  createdAt: string;
  targetPath?: string;
  source?: "notification" | "ticket";
  recipientEmail?: string;
  recipientEmails?: string[];
  isTrainingManagerFlow?: boolean;
}

export interface UniversalNotificationBellProps {
  activities?: UniversalActivityNotification[];
  defaultPath?: string;
  onSelectActivity?: (item: UniversalActivityNotification) => void;
  managerOnly?: boolean;
  /** Optional explicit account scope override (e.g. ["Amber"] or ["Watsons", "AMC"]) */
  allowedAccounts?: string[];
  /** Optional explicit role override if needed */
  viewerRole?: string;
}

const QA_MANAGER_EMAILS = new Set(["rhenjie.tabinas@gicf.ph"]);

const EMAIL_TO_ACCOUNTS: Record<string, string[]> = {
  "maryann.magday@gicf.ph": ["spavi"],
  "qa_spavi@gicf.ph": ["spavi"],
  "josette.hangsitang@gicf.ph": ["lazada psc", "healthway", "yakap"],
  "qa_laz-psc@gicf.ph": ["lazada psc"],
  "qa_healthway@gicf.ph": ["healthway"],
  "nelson.juanerio@gicf.ph": ["philcare"],
  "qa_philcare@gicf.ph": ["philcare"],
  "jenny.ducut@gicf.ph": ["watsons", "amc", "amber"],
  "qa_wtsn@gicf.ph": ["watsons", "amc"],
  "qa_amc@gicf.ph": ["amc"],
  "qa_amber@gicf.ph": ["amber"],
  "trainer_spavi@gicf.ph": ["spavi"],
  "trainer_laz-psc@gicf.ph": ["lazada psc"],
  "trainer_healthway@gicf.ph": ["healthway"],
  "trainer_philcare@gicf.ph": ["philcare"],
  "trainer_wtsn@gicf.ph": ["watsons"],
  "trainer_amber@gicf.ph": ["amber"],
  "trainer_yakap@gicf.ph": ["yakap"],
  "trainer_amc@gicf.ph": ["amc"],
  "trainer_alaska@gicf.ph": ["amc"],
};

const NAME_TO_ACCOUNTS: Record<string, string[]> = {
  "rhenjie tabinas": ["*"],
  "mary ann magday": ["spavi"],
  "jan ericka maerich alvero": ["spavi"],
  "clarisse docot": ["spavi"],
  "josette hangsitang": ["lazada psc", "healthway", "yakap"],
  "nova jean acacio": ["lazada psc"],
  "rimalyn clar": ["healthway"],
  "nelson juanerio": ["philcare"],
  "annalyn afable": ["philcare"],
  "mary jane bobis": ["philcare"],
  "shane ann chenilla": ["philcare"],
  "cecilia domingo": ["philcare"],
  "timothy mercolita": ["philcare"],
  "rachelle rada": ["philcare"],
  "marie fe villaruel": ["philcare"],
  "jenny may operario": ["watsons", "amc", "amber"],
  "erly carreon": ["watsons"],
  "jenny tabucol": ["watsons"],
  "annie tiu": ["watsons", "amc"],
  "janice lapuz": ["amber"],
};

function normalizeAccount(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw
    .toLowerCase()
    .replace(/\(l4\)/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (cleaned === "alaska" || cleaned === "alk") return "amc";
  return cleaned;
}

function normalizeEmail(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().toLowerCase();
}

function extractOperatorAccounts(
  operator: unknown,
  email?: string,
  fullName?: string
): string[] {
  const found: string[] = [];

  if (operator && typeof operator === "object") {
    const record = operator as Record<string, unknown>;
    const candidates = [
      record.account_scope,
      record.accountScope,
      record.accounts,
      record.account,
    ];

    for (const candidate of candidates) {
      if (Array.isArray(candidate)) {
        for (const entry of candidate) {
          if (typeof entry === "string") {
            for (const part of entry.split(/[;,|]/)) {
              const trimmed = part.trim();
              if (trimmed) found.push(trimmed);
            }
          }
        }
      } else if (typeof candidate === "string") {
        for (const part of candidate.split(/[;,|]/)) {
          const trimmed = part.trim();
          if (trimmed) found.push(trimmed);
        }
      }
    }
  }

  if (found.length > 0) return found;

  const normEmail = normalizeEmail(email);
  if (normEmail && EMAIL_TO_ACCOUNTS[normEmail]) {
    return EMAIL_TO_ACCOUNTS[normEmail];
  }

  const normName = (fullName || "").trim().toLowerCase();
  if (normName && NAME_TO_ACCOUNTS[normName]) {
    return NAME_TO_ACCOUNTS[normName];
  }

  return [];
}

function isQaManagerRelevantItem(
  item: UniversalActivityNotification
): boolean {
  const combined =
    `${item.category} ${item.title} ${item.detail} ${item.actorRole || ""}`.toLowerCase();
  const relevantKeywords = [
    "approved",
    "declined",
    "update requested",
    "escalat",
    "training supervisor",
    "senior training manager",
    "abandon",
    "archive",
    "tat",
    "overdue",
    "breach",
    "reopen",
    "closed",
    "high priority",
    "high",
    "urgent",
  ];
  return relevantKeywords.some((keyword) => combined.includes(keyword));
}

function BellIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function UniversalNotificationBell({
  activities = [],
  defaultPath = "/dashboard/intake",
  onSelectActivity,
  managerOnly = false,
  allowedAccounts,
  viewerRole,
}: UniversalNotificationBellProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail, authUserId, actorKey } =
    useActiveOperator();
  const [open, setOpen] = useState(false);

  const effectiveUserEmail = useMemo(
    () => normalizeEmail(activeOperator?.email || authEmail),
    [activeOperator?.email, authEmail]
  );

  const effectiveRole = useMemo(() => {
    const record = (activeOperator || {}) as Record<string, unknown>;
    const raw =
      viewerRole ||
      (typeof record.role === "string" ? record.role : "") ||
      (typeof record.user_role === "string" ? record.user_role : "");
    return raw.trim().toLowerCase();
  }, [activeOperator, viewerRole]);

  const isTrainingManager = useMemo(
    () =>
      effectiveRole.includes("training manager") ||
      effectiveRole.includes("senior training manager"),
    [effectiveRole]
  );

  const isQaManager = useMemo(
    () =>
      managerOnly ||
      effectiveRole.includes("qa manager") ||
      (effectiveUserEmail ? QA_MANAGER_EMAILS.has(effectiveUserEmail) : false),
    [effectiveRole, effectiveUserEmail, managerOnly]
  );

  const scopedAccountSet = useMemo(() => {
    const rawList =
      allowedAccounts && allowedAccounts.length > 0
        ? allowedAccounts
        : extractOperatorAccounts(
            activeOperator,
            effectiveUserEmail,
            activeOperator?.full_name
          );

    return new Set(
      rawList
        .map((acc) => normalizeAccount(acc))
        .filter((acc) => acc && acc !== "all accounts" && acc !== "*")
    );
  }, [activeOperator, allowedAccounts, effectiveUserEmail]);

  const userKey = useMemo(() => {
    const raw =
      activeOperator?.email ||
      authEmail ||
      activeOperator?.full_name ||
      "default_user";
    return raw.trim().toLowerCase().replace(/\s+/g, "_");
  }, [activeOperator?.email, activeOperator?.full_name, authEmail]);

  const storageKey = useMemo(
    () => `pulse_read_notifications::${userKey}`,
    [userKey]
  );

  const readPersistedIds = useCallback((): Set<string> => {
    if (typeof window === "undefined") return new Set<string>();
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem(storageKey) || "[]"
      );
      return Array.isArray(parsed)
        ? new Set(parsed.map((value) => String(value)))
        : new Set<string>();
    } catch {
      return new Set<string>();
    }
  }, [storageKey]);

  const writePersistedIds = useCallback(
    (ids: Set<string>) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(Array.from(ids)));
      } catch {
        // Local read state is best-effort when storage is unavailable.
      }
    },
    [storageKey]
  );

  const [readIds, setReadIds] = useState<Set<string>>(() =>
    readPersistedIds()
  );

  const canViewerSeeItem = useCallback(
    (item: UniversalActivityNotification): boolean => {
      try {
        if (!item) return false;

        // Training Manager flow stays untouched as requested.
        if (isTrainingManager || item.isTrainingManagerFlow) {
          return true;
        }

        // QA Manager sees all accounts (with optional managerOnly filter).
        if (isQaManager) {
          return managerOnly ? isQaManagerRelevantItem(item) : true;
        }

        // Fail-closed account scope check for QA Specialists, TLs, and Trainers.
        const itemAccount = normalizeAccount(item.account);
        if (!itemAccount || scopedAccountSet.size === 0) {
          return false;
        }
        if (!scopedAccountSet.has(itemAccount)) {
          return false;
        }

        // Explicit recipient check if stamped on the item.
        const stampedRecipients = new Set<string>();
        if (item.recipientEmail) {
          const r = normalizeEmail(item.recipientEmail);
          if (r) stampedRecipients.add(r);
        }
        if (Array.isArray(item.recipientEmails)) {
          for (const email of item.recipientEmails) {
            const r = normalizeEmail(email);
            if (r) stampedRecipients.add(r);
          }
        }

        if (stampedRecipients.size > 0 && effectiveUserEmail) {
          const sharedAccountAliases = Object.entries(EMAIL_TO_ACCOUNTS)
            .filter(([, accounts]) => accounts.includes(itemAccount))
            .map(([alias]) => alias);

          const matchesDirect = stampedRecipients.has(effectiveUserEmail);
          const matchesSharedAlias = sharedAccountAliases.some((alias) =>
            stampedRecipients.has(alias)
          );

          if (!matchesDirect && !matchesSharedAlias) {
            return false;
          }
        }

        return true;
      } catch {
        return false;
      }
    },
    [
      effectiveUserEmail,
      isQaManager,
      isTrainingManager,
      managerOnly,
      scopedAccountSet,
    ]
  );

  const visibleActivities = useMemo(
    () => activities.filter(canViewerSeeItem),
    [activities, canViewerSeeItem]
  );

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setReadIds(readPersistedIds());
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [readPersistedIds]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) setReadIds(readPersistedIds());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [readPersistedIds, storageKey]);

  const syncDatabaseReadState = useCallback(
    async (
      item: UniversalActivityNotification,
      isRead: boolean
    ): Promise<void> => {
      if (item.source !== "notification" || item.dbId == null) return;

      try {
        const { data: row } = await supabase
          .from("qa_notifications")
          .select("read_by_user_ids, read_by_actor_keys")
          .eq("id", item.dbId)
          .maybeSingle();

        const existingUserReaders = Array.isArray(row?.read_by_user_ids)
          ? row.read_by_user_ids.map((value: unknown) => String(value))
          : [];
        const existingActorReaders = Array.isArray(row?.read_by_actor_keys)
          ? row.read_by_actor_keys.map((value: unknown) => String(value))
          : [];
        const nextUserReaders =
          isRead && authUserId
            ? Array.from(new Set([...existingUserReaders, authUserId]))
            : existingUserReaders;
        const nextActorReaders =
          isRead && actorKey
            ? Array.from(new Set([...existingActorReaders, actorKey]))
            : existingActorReaders;

        await supabase
          .from("qa_notifications")
          .update({
            is_read: isRead,
            read_by_user_ids: nextUserReaders,
            read_by_actor_keys: nextActorReaders,
          })
          .eq("id", item.dbId);
      } catch {
        // Local persistence remains the source of truth for this notification bell.
      }
    },
    [actorKey, authUserId, supabase]
  );

  const setItemReadState = useCallback(
    async (item: UniversalActivityNotification, isRead: boolean) => {
      const next = new Set(readPersistedIds());
      if (isRead) next.add(item.id);
      else next.delete(item.id);

      writePersistedIds(next);
      setReadIds(new Set(next));
      await syncDatabaseReadState(item, isRead);
    },
    [readPersistedIds, syncDatabaseReadState, writePersistedIds]
  );

  const handleMarkAllRead = useCallback(async () => {
    const next = new Set(readPersistedIds());
    visibleActivities.forEach((item) => next.add(item.id));
    writePersistedIds(next);
    setReadIds(new Set(next));
    await Promise.all(
      visibleActivities.map((item) => syncDatabaseReadState(item, true))
    );
  }, [readPersistedIds, syncDatabaseReadState, visibleActivities, writePersistedIds]);

  const unreadCount = useMemo(
    () => visibleActivities.filter((item) => !readIds.has(item.id)).length,
    [visibleActivities, readIds]
  );

  const handleToggleRead = (
    item: UniversalActivityNotification,
    event: React.MouseEvent
  ) => {
    event.stopPropagation();
    void setItemReadState(item, !readIds.has(item.id));
  };

  const handleOpenItem = async (item: UniversalActivityNotification) => {
    await setItemReadState(item, true);
    setOpen(false);
    if (onSelectActivity) {
      onSelectActivity(item);
      return;
    }
    const basePath = item.targetPath || defaultPath;
    const separator = basePath.includes("?") ? "&" : "?";
    router.push(
      `${basePath}${separator}ticket=${encodeURIComponent(item.ticketId)}`
    );
  };

  const headerTitle =
    isQaManager || isTrainingManager
      ? `Universal Notifications (${unreadCount} unread)`
      : `Account Notifications (${unreadCount} unread)`;

  const headerSubtitle =
    isQaManager || isTrainingManager
      ? "All user activities, requests & ticket updates"
      : "Scoped to your assigned account(s)";

  return (
    <div className="relative flex flex-col items-end">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-label="Universal Notifications"
        title={headerTitle}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50"
      >
        <BellIcon className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notification-unread-dot"
            className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Universal Activity Notifications"
          className="absolute top-11 right-0 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <div className="text-xs font-bold text-slate-900">
                {headerTitle}
              </div>
              <div className="text-[11px] text-slate-500">
                {headerSubtitle}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications popover"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                x
              </button>
            </div>
          </div>

          <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {visibleActivities.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No activity notifications for your account yet.
              </p>
            ) : (
              visibleActivities.map((item) => {
                const isRead = readIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 text-xs transition ${
                      isRead
                        ? "border-slate-200 bg-slate-50/70 text-slate-600"
                        : "border-indigo-200 bg-indigo-50/40 text-slate-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          {!isRead && (
                            <span
                              aria-label="Unread notification"
                              className="inline-block h-2 w-2 shrink-0 rounded-full bg-indigo-600"
                            />
                          )}
                          <span className="font-bold text-indigo-700 hover:underline">
                            {item.title}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] font-semibold text-slate-500">
                          {item.category} · {item.actorName}
                          {item.actorRole ? ` (${item.actorRole})` : ""} ·{" "}
                          {item.account}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">
                          {item.detail}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={(event) => handleToggleRead(item, event)}
                        className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {isRead ? "Mark Unread" : "Mark Read"}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}