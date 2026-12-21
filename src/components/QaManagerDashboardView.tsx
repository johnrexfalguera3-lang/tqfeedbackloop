"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  QA_TEAM_LEADER_ROSTERS,
  QaRosterDrillDown,
  QaTeamLeaderGroup,
} from "@/components/QaRosterDrillDown";

interface QaManagerDashboardViewProps {
  displayName: string;
  email: string;
  roleLabel: string;
}

const FALLBACK_TEAM_LEADER: QaTeamLeaderGroup = QA_TEAM_LEADER_ROSTERS[0] ?? {
  leaderName: "Jenny May Operario",
  leaderEmail: "jenny.ducut@gicf.ph",
  roleTitle: "QA Team Leader",
  accounts: ["Watsons", "Alaska", "Amber"],
  specialists: [
    { name: "Erly Carreon", account: "Watsons", subScope: "WTSN:L4", email: "qa_wtsn@gicf.ph" },
    { name: "Jenny Tabucol", account: "Watsons", subScope: "WTSN:L4", email: "qa_wtsn@gicf.ph" },
    { name: "Annie Tiu", account: "Watsons; Alaska", subScope: "WTSN & ALASKA", email: "qa_wtsn@gicf.ph" },
    { name: "Janice Lapuz", account: "Amber", subScope: "AMB", email: "qa_amber@gicf.ph" },
  ],
};

export function QaManagerDashboardView({
  displayName,
  email,
  roleLabel,
}: QaManagerDashboardViewProps) {
  const [selectedSpecialist, setSelectedSpecialist] = useState<string | null>(null);
  const [selectedLeaderEmail, setSelectedLeaderEmail] = useState<string>(
    FALLBACK_TEAM_LEADER.leaderEmail
  );

  const activeTeamLeader = useMemo(() => {
    return (
      QA_TEAM_LEADER_ROSTERS.find(
        (group) => group.leaderEmail.toLowerCase() === selectedLeaderEmail.toLowerCase()
      ) ?? FALLBACK_TEAM_LEADER
    );
  }, [selectedLeaderEmail]);

  const handleSelectTeamLeader = (group: QaTeamLeaderGroup) => {
    setSelectedLeaderEmail(group.leaderEmail);
    setSelectedSpecialist(null);
  };

  const handleSelectSpecialist = (
    specName: string | null,
    group?: QaTeamLeaderGroup
  ) => {
    setSelectedSpecialist(specName);
    if (group) {
      setSelectedLeaderEmail(group.leaderEmail);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Pulse</h1>
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
            TQ Feedback Loop · QA Manager Console
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/intake"
            className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            Open QA Audit Intake
          </Link>
          <Link
            href="/dashboard/review"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            Coaching Reviews
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Session
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Welcome, {displayName}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Oversee QA Team Leaders, inspect specialist rosters across accounts, and jump into QA intake or review queues.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="text-xs font-medium text-slate-500">Role:</span>
            <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              {roleLabel}
            </span>
          </div>
        </section>

        <QaRosterDrillDown
          viewerRole="qa_manager"
          viewerEmail={email}
          selectedSpecialistName={selectedSpecialist}
          onSelectTeamLeader={handleSelectTeamLeader}
          onSelectSpecialist={handleSelectSpecialist}
        />

        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Selected Team Leader:</span>{" "}
            {activeTeamLeader.leaderName} ({activeTeamLeader.accounts.join(", ")} ·{" "}
            {activeTeamLeader.specialists.length} Specialists)
            {selectedSpecialist ? (
              <>
                {" · "}
                <span className="font-semibold text-indigo-700">
                  Selected Specialist: {selectedSpecialist}
                </span>
              </>
            ) : (
              " · Showing full roster for this Team Leader"
            )}
          </div>
          <Link
            href="/dashboard/intake"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            Go to QA Audit Queue →
          </Link>
        </section>
      </main>
    </div>
  );
}