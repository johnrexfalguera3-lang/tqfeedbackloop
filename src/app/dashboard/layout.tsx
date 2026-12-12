"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ActiveOperatorProvider, useActiveOperator } from "@/components/ActiveOperatorProvider";
import { PulseSidePanel } from "@/components/PulseSidePanel";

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
        onOpenAgentProfiles={() =>
          window.dispatchEvent(new CustomEvent("pulse:open-agent-profiles"))
        }
        onSignOut={handleSignOut}
      />

      <main className="flex-1 min-w-0 overflow-y-auto">{children}</main>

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