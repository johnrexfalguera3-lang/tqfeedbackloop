"use client";

import React, { useMemo, useState } from "react";
import {
  CoordinatingCounts,
  findTeamLeaderByEmail,
  isQaManagerEmail,
  QA_ROSTER_HIERARCHY,
  QaSpecialistRosterItem,
} from "@/lib/philcareWorkflow";

interface QaRosterDrillDownProps {
  viewerEmail?: string | null;
  viewerRole?: string | null;
  selectedSpecialistName?: string | null;
  onSelectSpecialist?: (
    | ((specialist: QaSpecialistRosterItem | null) => void)
    | ((specialistName: string | null, group?: typeof QA_ROSTER_HIERARCHY[number]) => void)
  );
}

export function QaRosterDrillDown({
  viewerEmail,
  viewerRole,
  selectedSpecialistName,
  onSelectSpecialist,
}: QaRosterDrillDownProps) {
  const normalizedRole = (viewerRole || "").trim().toLowerCase();
  const isQaMgr = normalizedRole === "qa_manager" || isQaManagerEmail(viewerEmail);
  const matchingTeamLeader = useMemo(() => findTeamLeaderByEmail(viewerEmail), [viewerEmail]);
  const [expandedLeaderEmail, setExpandedLeaderEmail] = useState(QA_ROSTER_HIERARCHY[0]?.leaderEmail ?? "");
  const [internalSelectedSpecialistName, setInternalSelectedSpecialistName] = useState<string | null>(null);
  const activeSpecialistName = selectedSpecialistName ?? internalSelectedSpecialistName;

  if (!isQaMgr && !matchingTeamLeader) return null;
  const leadersToDisplay = isQaMgr ? QA_ROSTER_HIERARCHY : matchingTeamLeader ? [matchingTeamLeader] : [];

  const selectSpecialist = (
    specialist: QaSpecialistRosterItem | null,
    leaderEmail: string
  ) => {
    const nextName = specialist?.name ?? null;
    if (selectedSpecialistName === undefined) {
      setInternalSelectedSpecialistName(nextName);
    }
    if (!onSelectSpecialist) return;

    if (normalizedRole) {
      const nameCallback = onSelectSpecialist as (
        specialistName: string | null,
        group?: typeof QA_ROSTER_HIERARCHY[number]
      ) => void;
      const group = QA_ROSTER_HIERARCHY.find((leader) => leader.leaderEmail === leaderEmail);
      nameCallback(nextName, group);
      return;
    }

    (onSelectSpecialist as (item: QaSpecialistRosterItem | null) => void)(specialist);
  };

  const clearSpecialist = () => {
    if (selectedSpecialistName === undefined) {
      setInternalSelectedSpecialistName(null);
    }
    if (!onSelectSpecialist) return;
    if (normalizedRole) {
      (onSelectSpecialist as (specialistName: string | null) => void)(null);
    } else {
      (onSelectSpecialist as (item: QaSpecialistRosterItem | null) => void)(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">
            {isQaMgr ? "QA Team Leaders & Specialist Rosters" : `${matchingTeamLeader?.leaderName} - QA Specialist Roster`}
          </h4>
          <p className="text-xs text-slate-500">Click a QA Specialist to filter their audit tickets and coaching records.</p>
        </div>
        {activeSpecialistName && (
          <button type="button" onClick={clearSpecialist} className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">
            Clear Filter ({activeSpecialistName})
          </button>
        )}
      </div>
      <div className="space-y-3">
        {leadersToDisplay.map((leader) => {
          const isExpanded = isQaMgr
            ? expandedLeaderEmail === leader.leaderEmail
            : true;
          return (
            <div key={leader.leaderEmail} className="space-y-2.5 rounded-lg border border-slate-200/80 bg-slate-50/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">{leader.leaderName}</span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">{leader.accounts.join(" · ")}</span>
                  <span className="text-[11px] text-slate-500">({leader.specialists.length} QA Specialists)</span>
                </div>
                {isQaMgr && (
                  <button type="button" onClick={() => {
                    setExpandedLeaderEmail((previous) => previous === leader.leaderEmail ? "" : leader.leaderEmail);
                    clearSpecialist();
                  }} className="text-xs font-semibold text-indigo-600 hover:underline">
                    {isExpanded ? "Hide Roster" : "View Roster"}
                  </button>
                )}
              </div>
              {isExpanded && (
                <div className="flex flex-wrap gap-2">
                  {leader.specialists.map((specialist) => {
                    const active = activeSpecialistName === specialist.name;
                    return (
                      <button
                        key={specialist.name}
                        type="button"
                        onClick={() =>
                          selectSpecialist(active ? null : specialist, leader.leaderEmail)
                        }
                        className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${active ? "border-indigo-600 bg-indigo-600 text-white font-semibold" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40"}`}
                      >
                        <div>{specialist.name}</div>
                        <div className={`text-[10px] ${active ? "text-indigo-100" : "text-slate-400"}`}>{specialist.accountScope}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CoordinatingCountersBar({ counts }: { counts: CoordinatingCounts }) {
  const items = [
    ["Reopens", counts.reopenCount, "bg-amber-50 text-amber-800 border-amber-200"],
    ["Interventions", counts.interventionCount, "bg-indigo-50 text-indigo-700 border-indigo-200"],
    ["Follow-Ups", counts.followUpCount, "bg-sky-50 text-sky-700 border-sky-200"],
    ["Completed", counts.completedInterventions, "bg-emerald-50 text-emerald-700 border-emerald-200"],
  ] as const;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([label, count, className]) => (
        <span key={label} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${className}`}>
          {label}: {count}
        </span>
      ))}
    </div>
  );
}
