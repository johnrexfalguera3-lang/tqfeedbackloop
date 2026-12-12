"use client";

import React, { useMemo, useState } from "react";

export interface QaRosterSpecialist {
  name: string;
  account: string;
  subScope?: string;
  email: string;
}

export interface QaTeamLeaderGroup {
  leaderName: string;
  leaderEmail: string;
  roleTitle: "QA Team Leader";
  accounts: string[];
  specialists: QaRosterSpecialist[];
}

export const QA_TEAM_LEADER_ROSTERS: QaTeamLeaderGroup[] = [
  {
    leaderName: "Nelson Juanerio",
    leaderEmail: "nelson.juanerio@gicf.ph",
    roleTitle: "QA Team Leader",
    accounts: ["PhilCare"],
    specialists: [
      { name: "Annalyn Afable", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Mary Jane Bobis", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Shane Ann Chenilla", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Cecilia Domingo", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Timothy Mercolita", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Rachelle Rada", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
      { name: "Marie Fe Villaruel", account: "PhilCare", subScope: "PHC", email: "qa_philcare@gicf.ph" },
    ],
  },
  {
    leaderName: "Mary Ann Magday",
    leaderEmail: "maryann.magday@gicf.ph",
    roleTitle: "QA Team Leader",
    accounts: ["SPAVI"],
    specialists: [
      { name: "Jan Ericka Maerich Alvero", account: "SPAVI", subScope: "SPAVI", email: "qa_spavi@gicf.ph" },
      { name: "Clarisse Docot", account: "SPAVI", subScope: "SPAVI", email: "qa_spavi@gicf.ph" },
    ],
  },
  {
    leaderName: "Josette Hangsitang",
    leaderEmail: "josette.hangsitang@gicf.ph",
    roleTitle: "QA Team Leader",
    accounts: ["Lazada PSC", "Healthway"],
    specialists: [
      { name: "Nova Jean Acacio", account: "Lazada PSC", subScope: "LAZ", email: "qa_laz-psc@gicf.ph" },
      { name: "Rimalyn Clar", account: "Healthway", subScope: "HW", email: "qa_healthway@gicf.ph" },
    ],
  },
  {
    leaderName: "Jenny May Operario",
    leaderEmail: "jenny.ducut@gicf.ph",
    roleTitle: "QA Team Leader",
    accounts: ["Watsons", "Alaska", "Amber"],
    specialists: [
      { name: "Erly Carreon", account: "Watsons", subScope: "WTSN:L4", email: "qa_wtsn@gicf.ph" },
      { name: "Jenny Tabucol", account: "Watsons", subScope: "WTSN:L4", email: "qa_wtsn@gicf.ph" },
      { name: "Annie Tiu", account: "Watsons; Alaska", subScope: "WTSN & ALASKA", email: "qa_wtsn@gicf.ph" },
    ],
  },
];

interface QaRosterDrillDownProps {
  viewerRole: string;
  viewerEmail?: string | null;
  selectedSpecialistName?: string | null;
  onSelectSpecialist?: (specialistName: string | null, group?: QaTeamLeaderGroup) => void;
  onSelectTeamLeader?: (group: QaTeamLeaderGroup) => void;
}

export function QaRosterDrillDown({
  viewerRole,
  viewerEmail,
  selectedSpecialistName = null,
  onSelectSpecialist,
  onSelectTeamLeader,
}: QaRosterDrillDownProps) {
  const normalizedRole = (viewerRole || "").trim().toLowerCase();
  const normalizedEmail = (viewerEmail || "").trim().toLowerCase();
  const isQaManager = normalizedRole === "qa_manager";

  const visibleGroups = useMemo(() => {
    if (isQaManager) return QA_TEAM_LEADER_ROSTERS;
    const matched = QA_TEAM_LEADER_ROSTERS.filter(
      (group) => group.leaderEmail.toLowerCase() === normalizedEmail
    );
    return matched.length > 0 ? matched : [];
  }, [isQaManager, normalizedEmail]);

  const [selectedLeaderEmail, setSelectedLeaderEmail] = useState<string>(
    visibleGroups[0]?.leaderEmail ?? ""
  );

  const activeGroup = useMemo(() => {
    if (!isQaManager) return visibleGroups[0] ?? null;
    return (
      visibleGroups.find((group) => group.leaderEmail === selectedLeaderEmail) ??
      visibleGroups[0] ??
      null
    );
  }, [isQaManager, visibleGroups, selectedLeaderEmail]);

  if (!activeGroup) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            {isQaManager ? "QA Team Leaders & Rosters" : "Assigned QA Specialist Roster"}
          </p>
          <h3 className="mt-1 text-lg font-bold text-slate-900">
            {activeGroup.leaderName} — {activeGroup.accounts.join(", ")}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Click a QA specialist to filter records; click again or reset to view all.
          </p>
        </div>

        {selectedSpecialistName && onSelectSpecialist && (
          <button
            type="button"
            onClick={() => onSelectSpecialist(null, activeGroup)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            Clear Filter ({selectedSpecialistName})
          </button>
        )}
      </div>

      {isQaManager && (
        <div className="flex flex-wrap gap-2">
          {visibleGroups.map((group) => {
            const isSelectedLeader = group.leaderEmail === activeGroup.leaderEmail;
            return (
              <button
                key={group.leaderEmail}
                type="button"
                onClick={() => {
                  setSelectedLeaderEmail(group.leaderEmail);
                  onSelectTeamLeader?.(group);
                  onSelectSpecialist?.(null, group);
                }}
                className={`rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                  isSelectedLeader
                    ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div>{group.leaderName}</div>
                <div className="text-[11px] text-slate-500">
                  {group.accounts.join(" · ")} ({group.specialists.length})
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {activeGroup.specialists.map((spec) => {
          const isSelected = selectedSpecialistName === spec.name;
          return (
            <button
              key={`${activeGroup.leaderEmail}-${spec.name}`}
              type="button"
              onClick={() =>
                onSelectSpecialist?.(isSelected ? null : spec.name, activeGroup)
              }
              className={`rounded-xl border p-3.5 text-left transition ${
                isSelected
                  ? "border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-600"
                  : "border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  {spec.name}
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
                  QA Specialist
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {spec.account}
                {spec.subScope ? ` · ${spec.subScope}` : ""}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export interface CoordinatingCountersBarProps {
  totalTickets?: number;
  openCount?: number;
  inProgressCount?: number;
  closedCount?: number;
  reopenedCount?: number;
  interventionCount?: number;
  followUpCount?: number;
}

export function CoordinatingCountersBar({
  totalTickets = 0,
  openCount = 0,
  inProgressCount = 0,
  closedCount = 0,
  reopenedCount = 0,
  interventionCount = 0,
  followUpCount = 0,
}: CoordinatingCountersBarProps) {
  const stats = [
    { label: "Total Tickets", value: totalTickets },
    { label: "Open", value: openCount },
    { label: "In Progress", value: inProgressCount },
    { label: "Closed", value: closedCount },
    { label: "Reopen #", value: reopenedCount },
    { label: "Intervention #", value: interventionCount },
    { label: "Follow-Up #", value: followUpCount },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
      {stats.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 px-3 py-2"
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {item.label}
          </div>
          <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}