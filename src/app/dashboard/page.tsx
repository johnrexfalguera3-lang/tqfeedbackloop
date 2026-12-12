import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { QaManagerDashboardView } from "@/components/QaManagerDashboardView";

export const dynamic = "force-dynamic";

function formatRoleLabel(rawRole?: string | null): string {
  const normalized = (rawRole || "").trim().toLowerCase();
  if (normalized === "qa_manager") return "QA Manager";
  if (normalized === "qa_team_leader") return "QA Team Leader";
  if (normalized === "qa_specialist") return "QA Specialist";
  if (normalized === "senior_manager") return "Senior Manager";
  if (normalized === "trainer") return "Trainer";
  if (normalized === "qa") return "QA";
  return rawRole || "Unassigned";
}

async function DashboardContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role")
    .eq("id", user.id)
    .maybeSingle();

  const normalizedRole = (profile?.role || "").trim().toLowerCase();

  if (
    normalizedRole === "qa" ||
    normalizedRole === "qa_team_leader" ||
    normalizedRole === "qa_specialist"
  ) {
    redirect("/dashboard/intake");
  }

  if (normalizedRole === "trainer") {
    redirect("/dashboard/coaching");
  }

  const displayName = profile?.full_name || user.email || "User";
  const email = profile?.email || user.email || "";
  const roleLabel = formatRoleLabel(profile?.role);

  if (normalizedRole === "qa_manager") {
    return (
      <QaManagerDashboardView
        displayName={displayName}
        email={email}
        roleLabel={roleLabel}
      />
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="max-w-4xl mx-auto p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Session
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Welcome, {displayName}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Role:{" "}
            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
              {roleLabel}
            </span>
          </p>
        </div>
      </div>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-6 text-sm text-slate-500">
          Loading Pulse dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}