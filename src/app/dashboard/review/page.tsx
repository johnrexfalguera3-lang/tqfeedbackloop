"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  CoachingLogForReview,
  ManagerReviewPanel,
} from "@/components/ManagerReviewPanel";

export default function DashboardReviewPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [displayName, setDisplayName] = useState("Manager");
  const [roleLabel, setRoleLabel] = useState("MANAGER");
  const [logs, setLogs] = useState<CoachingLogForReview[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReviewData = useCallback(async () => {
    setLoading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, email, role")
      .eq("id", user.id)
      .maybeSingle();

    const normalizedRole = profile?.role?.toLowerCase().trim() || "";
    if (normalizedRole === "qa") {
      router.replace("/dashboard/intake");
      return;
    }
    if (normalizedRole === "trainer") {
      router.replace("/dashboard/coaching");
      return;
    }

    setDisplayName(
      profile?.full_name || (user.email ? user.email.split("@")[0] : "Manager")
    );
    setRoleLabel((profile?.role || "manager").toUpperCase());

    const { data } = await supabase
      .from("trainer_coaching_logs")
      .select("*")
      .order("created_at", { ascending: false });

    setLogs(
      ((data || []) as CoachingLogForReview[]).map((log) => ({
        ...log,
        review_status:
          log.review_status ||
          ("Pending Review" as CoachingLogForReview["review_status"]),
        reviewed_by: log.reviewed_by || null,
        reviewed_at: log.reviewed_at || null,
        polish_suggestions: log.polish_suggestions || null,
        follow_up_required: Boolean(log.follow_up_required),
        follow_up_details: log.follow_up_details || null,
      }))
    );
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    loadReviewData();
  }, [loadReviewData]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleReviewSaved = (updated: CoachingLogForReview) => {
    setLogs((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Pulse
            </h1>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
              TQ Feedback Loop
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Review trainer coaching logs, provide polish suggestions, assign
              required follow-ups, and approve or return submissions.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="text-xs font-medium text-slate-500">Role:</span>
            <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              {roleLabel}
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 border-b border-slate-100 pb-4">
            <h3 className="text-lg font-bold text-slate-900">
              Coaching Log Reviews ({logs.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Approve, decline, or request updates on coaching logs with polish
              notes and required follow-ups.
            </p>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">Loading coaching logs...</p>
          ) : (
            <ManagerReviewPanel
              logs={logs}
              reviewerName={displayName}
              reviewerRole={roleLabel}
              onReviewSaved={handleReviewSaved}
            />
          )}
        </section>
      </main>
    </div>
  );
}
