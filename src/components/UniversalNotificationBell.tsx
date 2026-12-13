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
}

export interface UniversalNotificationBellProps {
  activities?: UniversalActivityNotification[];
  defaultPath?: string;
  onSelectActivity?: (item: UniversalActivityNotification) => void;
  managerOnly?: boolean;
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
}: UniversalNotificationBellProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator, authEmail, authUserId, actorKey } =
    useActiveOperator();
  const [open, setOpen] = useState(false);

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
  const visibleActivities = useMemo(
    () =>
      managerOnly
        ? activities.filter(isQaManagerRelevantItem)
        : activities,
    [activities, managerOnly]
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

  return (
    <div className="relative flex flex-col items-end">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-label="Universal Notifications"
        title="Universal Notifications"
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
                Universal Notifications ({unreadCount} unread)
              </div>
              <div className="text-[11px] text-slate-500">
                All user activities, requests &amp; ticket updates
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
                No activity notifications yet.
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
                        onClick={(event) =>
                          handleToggleRead(item, event)
                        }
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
