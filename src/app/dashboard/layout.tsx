"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ActiveOperatorProvider, useActiveOperator } from "@/components/ActiveOperatorProvider";
import { PulseSidePanel } from "@/components/PulseSidePanel";
import { RoleNotificationsFeed } from "@/components/RoleNotificationsFeed";

function formatLayoutRoleLabel(rawRole?: string | null): string {
  const normalized = (rawRole || "").trim().toLowerCase();
  if (normalized === "qa_manager") return "QA Manager";
  if (normalized === "qa_team_leader") return "QA Team Leader";
  if (normalized === "qa_specialist") return "QA Specialist";
  if (normalized === "senior_manager") return "Senior Manager";
  if (normalized === "trainer") return "Trainer";
  if (normalized === "qa") return "QA";
  return rawRole || "User";
}

function resolveViewerRole(rawRole?: string | null): "qa" | "trainer" | "management" {
  const normalized = (rawRole || "").trim().toLowerCase();
  if (normalized === "trainer") return "trainer";
  if (
    normalized === "qa" ||
    normalized === "qa_specialist" ||
    normalized === "qa_team_leader"
  ) {
    return "qa";
  }
  return "management";
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const { activeOperator } = useActiveOperator();

  const [rawRole, setRawRole] = useState<string>("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const operatorRole = (activeOperator as unknown as { role?: string } | null)?.role;

  const loadRoleAndUnread = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const resolvedRole = operatorRole || profile?.role || "";
    setRawRole(resolvedRole);

    const { data: notifRows } = await supabase
      .from("qa_notifications")
      .select("id, is_read")
      .order("created_at", { ascending: false })
      .limit(50);

    if (notifRows) {
      const unread = notifRows.filter((n: { is_read?: boolean }) => !n.is_read).length;
      setUnreadCount(unread);
    }
  }, [operatorRole, supabase]);

  useEffect(() => {
    loadRoleAndUnread();
  }, [loadRoleAndUnread, pathname]);

  useEffect(() => {
    const onOpenNotifications = () => {
      if (
        rawRole.trim().toLowerCase() !== "qa_team_leader"
      ) {
        setNotificationsOpen(true);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotificationsOpen(false);
      }
    };

    window.addEventListener("pulse:open-notifications", onOpenNotifications);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pulse:open-notifications", onOpenNotifications);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [rawRole]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const normalizedRole = (rawRole || "").trim().toLowerCase();
  const isRootQaManagerView = pathname === "/dashboard" && normalizedRole === "qa_manager";

  if (isRootQaManagerView) {
    return <>{children}</>;
  }

  const viewerRole = resolveViewerRole(rawRole);

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 dark:bg-slate-950">
      <PulseSidePanel
        activeRoleLabel={formatLayoutRoleLabel(rawRole)}
        unreadCount={unreadCount}
        isQaTeamLeader={normalizedRole === "qa_team_leader"}
        onOpenQaIntake={() =>
          window.dispatchEvent(new Event("pulse:open-qa-intake"))
        }
        onOpenNotifications={() =>
          normalizedRole === "qa_team_leader"
            ? undefined
            : setNotificationsOpen(true)
        }
        onOpenAgentProfiles={() =>
          window.dispatchEvent(new CustomEvent("pulse:open-agent-profiles"))
        }
        onSignOut={handleSignOut}
      />

      <main className="flex-1 min-w-0 overflow-y-auto">{children}</main>

      {notificationsOpen && normalizedRole !== "qa_team_leader" && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Notification Center
              </span>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Close (Esc)
              </button>
            </div>
            <RoleNotificationsFeed
              viewerRole={viewerRole}
              title={
                viewerRole === "trainer"
                  ? "Trainer Notifications"
                  : viewerRole === "management"
                  ? "Management Notifications"
                  : "QA Notifications"
              }
              onSelectTicket={(ticketId: string, status: string, focusAction?: string) => {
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