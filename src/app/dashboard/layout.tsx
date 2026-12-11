"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PulseSidePanel } from "@/components/PulseSidePanel";
import { RoleNotificationsFeed } from "@/components/RoleNotificationsFeed";
import {
  ActiveOperatorProvider,
  useActiveOperator,
} from "@/components/ActiveOperatorProvider";
import { ACCOUNT_CODE } from "@/types/qaTicket";
import {
  canAccessAccount,
  resolveAllowedAccounts,
} from "@/lib/accountScope";

type DashboardRole = "qa" | "trainer" | "management";

interface NotificationReadRow {
  id: number;
  ticket_id: string;
  is_read: boolean | null;
  read_by_user_ids?: string[] | null;
  read_by_actor_keys?: string[] | null;
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { actorKey, activeOperator, authEmail } = useActiveOperator();
  const [role, setRole] = useState<DashboardRole | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const allowedAccounts = useMemo(
    () =>
      resolveAllowedAccounts({
        role: userRole,
        operatorAccounts: activeOperator?.accounts,
        email: authEmail,
      }),
    [userRole, activeOperator, authEmail]
  );
  const [roleLabel, setRoleLabel] = useState("Dashboard");
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    const handleOpenNotifications = () => setNotificationsOpen(true);
    window.addEventListener("pulse:open-notifications", handleOpenNotifications);
    return () => window.removeEventListener("pulse:open-notifications", handleOpenNotifications);
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [notificationsOpen]);

  useEffect(() => {
    let active = true;

    const loadProfileAndUnread = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", user.id)
        .maybeSingle();

      const rawRole = String(profile?.role || "").toLowerCase().trim();
      setUserRole(profile?.role || null);
      const dashboardRole: DashboardRole =
        rawRole === "qa"
          ? "qa"
          : rawRole === "trainer"
            ? "trainer"
            : "management";

      if (!active) return;
      setRole(dashboardRole);
      setRoleLabel(rawRole === "qa" ? "QA" : rawRole === "trainer" ? "Trainer" : "Management");

      const { data: notifications } = await supabase
        .from("qa_notifications")
        .select("id, ticket_id, is_read, read_by_user_ids, read_by_actor_keys")
        .in("target_role", [dashboardRole, "all"]);

      if (!active) return;
      const typedNotifications = (notifications || []) as Array<
        NotificationReadRow & { ticket_id: string }
      >;
      const ticketIds = typedNotifications
        .map((item) => item.ticket_id)
        .filter(Boolean);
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
      const scopedNotifications = typedNotifications.filter((item) =>
        allowedAccounts === null
          ? true
          : allowedTicketIds.has(item.ticket_id)
      );
      const count = scopedNotifications.filter((item: NotificationReadRow) => {
        const readers = Array.isArray(item.read_by_user_ids) ? item.read_by_user_ids : [];
        const actorReaders = Array.isArray(item.read_by_actor_keys)
          ? item.read_by_actor_keys
          : [];
        const readByActor = actorKey ? actorReaders.includes(actorKey) : false;
        return !Boolean(item.is_read) && !readers.includes(user.id) && !readByActor;
      }).length;
      setUnreadCount(count);
    };

    void loadProfileAndUnread();

    const channel = supabase
      .channel("pulse-dashboard-notifications")
      .on("postgres_changes", { event: "*", schema: "public", table: "qa_notifications" }, () => {
        void loadProfileAndUnread();
      })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [actorKey, allowedAccounts, router, supabase]);

  const handleSignOut = async () => {
    window.sessionStorage.removeItem("pulse_active_operator_v1");
    await supabase.auth.signOut();
    router.replace("/login");
  };

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 dark:bg-slate-950">
      <PulseSidePanel
        activeRoleLabel={roleLabel}
        unreadCount={unreadCount}
        onOpenNotifications={() => window.dispatchEvent(new CustomEvent("pulse:open-notifications"))}
        onOpenAgentProfiles={() => window.dispatchEvent(new CustomEvent("pulse:open-agent-profiles"))}
        onSignOut={handleSignOut}
      />
      <main className="flex-1 min-w-0 overflow-y-auto">
        {children}
      </main>
      {notificationsOpen && role && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Notification Center</span>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Close (Esc)
              </button>
            </div>
            <RoleNotificationsFeed
              viewerRole={role}
              title={
                role === "trainer"
                  ? "Trainer Notifications"
                  : role === "management"
                    ? "Management Notifications"
                    : "QA Notifications"
              }
              onSelectTicket={(ticketId, status, focusAction) => {
                setNotificationsOpen(false);
                window.dispatchEvent(
                  new CustomEvent("pulse:select-ticket", {
                    detail: { ticketId, status, focusAction },
                  })
                );
              }}
              onAfterNavigate={() => setNotificationsOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ActiveOperatorProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </ActiveOperatorProvider>
  );
}