"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PulseSidePanel } from "@/components/PulseSidePanel";

type DashboardRole = "qa" | "trainer" | "management";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [role, setRole] = useState<DashboardRole | null>(null);
  const [roleLabel, setRoleLabel] = useState("Dashboard");
  const [unreadCount, setUnreadCount] = useState(0);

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
        .select("id, is_read, read_by_user_ids")
        .in("target_role", [dashboardRole, "all"]);

      if (!active) return;
      const count = (notifications || []).filter((item) => {
        const readers = Array.isArray(item.read_by_user_ids) ? item.read_by_user_ids : [];
        return !Boolean(item.is_read) && (!readers.includes(user.id));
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
  }, [router, supabase]);

  const handleSignOut = async () => {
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
    </div>
  );
}
