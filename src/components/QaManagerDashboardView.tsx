"use client";

import React, { useState } from "react";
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

export function QaManagerDashboardView({
  displayName,
  email,
  roleLabel,
}: QaManagerDashboardViewProps) {
  const [selectedSpecialist, setSelectedSpecialist] = useState<string | null>(null);
  const [activeTeamLeader, setActiveTeamLeader] = useState<QaTeamLeaderGroup>(
    QA_TEAM_LEADER_ROSTERS[0]
  );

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
          onSelectTeamLeader={(group) => setActiveTeamLeader(group)}
          onSelectSpecialist={(specName, group) => {
            setSelectedSpecialist(specName);
            if (group) setActiveTeamLeader(group);
          }}
        />

        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Selected Team Leader:</span>{" "}
            {activeTeamLeader.leaderName} ({activeTeamLeader.accounts.join(", ")})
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