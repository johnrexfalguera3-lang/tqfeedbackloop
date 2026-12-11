"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface NotificationRecord {
  id: number | string;
  ticket_id: string;
  coaching_status: string | null;
  message: string;
  is_read: boolean | null;
  created_at?: string | null;
  target_role?: string | null;
  actor_name?: string | null;
}

interface RoleNotificationsFeedProps {
  roleLabel: string;
  viewerRole: "qa" | "trainer" | "management";
  compactLabel?: string;
}

export function RoleNotificationsFeed({
  roleLabel,
  viewerRole,
  compactLabel = "Notifications",
}: RoleNotificationsFeedProps) {
  const supabase = useMemo(() => createClient(), []);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("qa_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (!error) {
      const records = (data as NotificationRecord[]) || [];
      setNotifications(
        records.filter(
          (notification) =>
            !notification.target_role ||
            notification.target_role.toLowerCase() === viewerRole
        )
      );
    }
    setLoading(false);
  }, [supabase, viewerRole]);

  useEffect(() => {
    void loadNotifications();

    const channel = supabase
      .channel("pulse-notifications-feed")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "qa_notifications" },
        () => {
          void loadNotifications();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications, supabase]);

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  const markOneRead = async (id: number | string) => {
    await supabase
      .from("qa_notifications")
      .update({ is_read: true })
      .eq("id", id);
    setNotifications((previous) =>
      previous.map((notification) =>
        notification.id === id
          ? { ...notification, is_read: true }
          : notification
      )
    );
  };

  const markAllRead = async () => {
    const unreadIds = notifications
      .filter((notification) => !notification.is_read)
      .map((notification) => notification.id);
    if (unreadIds.length === 0) return;

    await supabase
      .from("qa_notifications")
      .update({ is_read: true })
      .in("id", unreadIds);
    setNotifications((previous) =>
      previous.map((notification) => ({
        ...notification,
        is_read: true,
      }))
    );
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        className="relative rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
        aria-label={`${compactLabel} for ${roleLabel}`}
        aria-expanded={open}
      >
        {compactLabel}
        {unreadCount > 0 && (
          <span className="absolute -right-2 -top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {roleLabel} Notifications
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Ticket and coaching updates
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto p-2">
            {loading ? (
              <p className="px-3 py-6 text-center text-xs text-slate-500">
                Loading notifications...
              </p>
            ) : notifications.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-500">
                No notifications yet.
              </p>
            ) : (
              notifications.map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => void markOneRead(notification.id)}
                  className={`mb-1 w-full rounded-xl border px-3 py-2.5 text-left transition ${
                    notification.is_read
                      ? "border-slate-100 bg-white"
                      : "border-indigo-100 bg-indigo-50/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-indigo-700">
                      {notification.ticket_id}
                    </span>
                    {notification.coaching_status && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        {notification.coaching_status}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-700">
                    {notification.message}
                  </p>
                  {notification.created_at && (
                    <p className="mt-1 text-[10px] text-slate-400">
                      {new Date(notification.created_at).toLocaleString()}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
