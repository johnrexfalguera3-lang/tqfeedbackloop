"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useActiveOperator } from "./ActiveOperatorProvider";
import { ACCOUNT_CODE } from "@/types/qaTicket";
import {
  canAccessAccount,
  resolveAllowedAccounts,
} from "@/lib/accountScope";

export interface LoopNotification {
  id: number;
  ticket_id: string;
  coaching_status: string;
  message: string;
  target_role: string;
  actor_name: string | null;
  is_read: boolean;
  read_by_user_ids?: string[] | null;
  read_by_actor_keys?: string[] | null;
  created_at: string;
}

interface RoleNotificationsFeedProps {
  viewerRole: "qa" | "trainer" | "management";
  title?: string;
  onSelectTicket?: (
    ticketId: string,
    status: string,
    focusAction?: string
  ) => void;
  onAfterNavigate?: () => void;
}

export function resolveNotificationDestination(
  item: Pick<
    LoopNotification,
    "ticket_id" | "coaching_status" | "target_role"
  >,
  viewerRole: "qa" | "trainer" | "management"
): { pathname: string; focus: string; url: string } {
  const status = (item.coaching_status || "").toLowerCase();
  const ticket = encodeURIComponent(item.ticket_id);

  let pathname = "/dashboard/coaching";
  let focus = "ticket";

  if (viewerRole === "trainer") {
    pathname = "/dashboard/coaching";
    if (
      status.includes("declined") ||
      status.includes("update requested")
    ) {
      focus = "redo";
    } else if (status.includes("approved")) {
      focus = "forward-qa";
    } else if (status.includes("intervention")) {
      focus = "intervention";
    } else {
      focus = "acknowledge";
    }
  } else if (viewerRole === "qa") {
    pathname = "/dashboard/intake";
    if (status.includes("forwarded to qa")) {
      focus = "validate";
    } else if (status.includes("intervention")) {
      focus = "intervention";
    } else {
      focus = "ticket";
    }
  } else {
    pathname = "/dashboard/review";
    focus = "review";
  }

  return {
    pathname,
    focus,
    url: `${pathname}?ticket=${ticket}&focus=${encodeURIComponent(focus)}`,
  };
}

export function RoleNotificationsFeed({
  viewerRole,
  title = "Activity Notifications",
  onSelectTicket,
  onAfterNavigate,
}: RoleNotificationsFeedProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const currentPathname = usePathname();
  const [items, setItems] = useState<LoopNotification[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const { actorKey, activeOperator, authEmail } = useActiveOperator();
  const allowedAccounts = useMemo(
    () =>
      resolveAllowedAccounts({
        role: userRole,
        operatorAccounts: activeOperator?.accounts,
        email: authEmail,
      }),
    [userRole, activeOperator, authEmail]
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadCurrentUser() {
      const { data } = await supabase.auth.getUser();
      if (active) {
        setCurrentUserId(data?.user?.id ?? null);
        if (data?.user) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", data.user.id)
            .maybeSingle();
          if (active) setUserRole(profile?.role || null);
        }
      }
    }

    void loadCurrentUser();

    return () => {
      active = false;
    };
  }, [supabase]);

  const isItemReadForUser = useCallback(
    (item: LoopNotification, userId: string | null, currentActorKey: string | null) => {
      if (currentActorKey && Array.isArray(item.read_by_actor_keys)) {
        if (item.read_by_actor_keys.includes(currentActorKey)) return true;
      }
      if (userId && Array.isArray(item.read_by_user_ids)) {
        return item.read_by_user_ids.includes(userId);
      }
      return Boolean(item.is_read);
    },
    []
  );

  const loadNotifications = useCallback(async () => {
    const { data, error } = await supabase
      .from("qa_notifications")
      .select("*")
      .in("target_role", [viewerRole, "all"])
      .order("created_at", { ascending: false })
      .limit(25);

    if (!error && data) {
      const notificationRows = data as LoopNotification[];
      const ticketIds = notificationRows.map((item) => item.ticket_id).filter(Boolean);
      const { data: ticketRows } = ticketIds.length
        ? await supabase
            .from("qa_audit_tickets")
            .select("ticket_id, account_code")
            .in("ticket_id", ticketIds)
        : { data: [] };
      const codeToName = Object.fromEntries(
        Object.entries(ACCOUNT_CODE).map(([name, code]) => [code, name])
      );
      const allowedTicketIds = new Set(
        ((ticketRows || []) as Array<{ ticket_id: string; account_code: string }>)
          .filter((row) =>
            canAccessAccount(codeToName[row.account_code], allowedAccounts)
          )
          .map((row) => row.ticket_id)
      );
      setItems(
        allowedAccounts === null
          ? notificationRows
          : notificationRows.filter((item) => allowedTicketIds.has(item.ticket_id))
      );
    }
    setLoading(false);
  }, [allowedAccounts, supabase, viewerRole]);

  useEffect(() => {
    void loadNotifications();
    const channel = supabase
      .channel(`pulse-notifications-${viewerRole}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "qa_notifications" },
        () => void loadNotifications()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications, supabase, viewerRole]);

  const markRead = useCallback(
    async (item: LoopNotification) => {
      const existingReaders = Array.isArray(item.read_by_user_ids)
        ? item.read_by_user_ids
        : [];
      const existingActorReaders = Array.isArray(item.read_by_actor_keys)
        ? item.read_by_actor_keys
        : [];
      const nextActorReaders =
        actorKey && !existingActorReaders.includes(actorKey)
          ? [...existingActorReaders, actorKey]
          : existingActorReaders;
      const nextReaders =
        currentUserId && !existingReaders.includes(currentUserId)
          ? [...existingReaders, currentUserId]
          : existingReaders;

      setItems((previous) =>
        previous.map((row) =>
          row.id === item.id
            ? {
                ...row,
                is_read: true,
                read_by_user_ids: nextReaders,
                read_by_actor_keys: nextActorReaders,
              }
            : row
        )
      );

      const { error } = await supabase
        .from("qa_notifications")
        .update({
          is_read: true,
          read_by_user_ids: nextReaders,
          read_by_actor_keys: nextActorReaders,
        })
        .eq("id", item.id);
      if (error) {
        console.error(
          "Failed to persist notification read state:",
          error.message
        );
      }
    },
    [actorKey, currentUserId, supabase]
  );

  const markAllRead = async () => {
    const unreadItems = items.filter(
      (item) => !isItemReadForUser(item, currentUserId, actorKey)
    );
    await Promise.all(unreadItems.map((item) => markRead(item)));
  };

  const handleNotificationClick = async (item: LoopNotification) => {
    if (!isItemReadForUser(item, currentUserId, actorKey)) {
      await markRead(item);
    }
    const destination = resolveNotificationDestination(item, viewerRole);
    if (currentPathname === destination.pathname && onSelectTicket) {
      onSelectTicket(
        item.ticket_id,
        item.coaching_status,
        destination.focus
      );
      router.replace(destination.url, { scroll: false });
    } else {
      router.push(destination.url);
    }
    onAfterNavigate?.();
  };

  const unreadCount = items.filter(
    (item) => !isItemReadForUser(item, currentUserId, actorKey)
  ).length;

  return (
    <section id="pulse-notifications-section" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {title}{" "}
            <span className="ml-1.5 inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {unreadCount} unread
            </span>
          </h3>
          <p className="text-xs text-slate-500">
            Click to mark read and jump to the ticket &amp; action.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Mark All Read
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading notifications...</p>
      ) : items.length === 0 ? (
        <p className="py-2 text-xs text-slate-500">
          No notifications yet.
        </p>
      ) : (
        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {items.map((item) => {
            const read = isItemReadForUser(item, currentUserId, actorKey);
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => void handleNotificationClick(item)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    void handleNotificationClick(item);
                  }
                }}
                className={`cursor-pointer rounded-xl border p-3.5 flex flex-col gap-3 transition sm:flex-row sm:items-center sm:justify-between ${
                  read
                    ? "border-slate-200 bg-slate-50/70 text-slate-600"
                    : "border-indigo-200 bg-indigo-50/60 text-slate-900"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {!read && (
                      <span className="h-2 w-2 rounded-full bg-indigo-600" />
                    )}
                    <span className="font-mono font-bold text-indigo-700">
                      {item.ticket_id}
                    </span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {item.coaching_status}
                    </span>
                    {item.actor_name && (
                      <span className="text-[11px] font-medium text-slate-500">
                        by {item.actor_name}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed">{item.message}</p>
                </div>
                <div
                  className="flex shrink-0 items-center gap-2"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleNotificationClick(item)}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Open Action
                  </button>
                  {!read ? (
                    <button
                      type="button"
                      onClick={() => void markRead(item)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Mark Read
                    </button>
                  ) : (
                    <span className="px-2 py-1 text-[11px] font-medium text-slate-400">
                      Read
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}