"use client";

import React, { useMemo, useState } from "react";

export interface QaAssignedMember {
  name: string;
  email: string;
  role: "QA Team Leader" | "QA Specialist";
  subScope?: string;
}

export interface QaAccountCoverageItem {
  account: string;
  badgeNote?: string;
  members: QaAssignedMember[];
}

export const QA_ACCOUNTS_COVERAGE: QaAccountCoverageItem[] = [
  {
    account: "Alaska",
    members: [
      {
        name: "Jenny May Operario",
        email: "jenny.ducut@gicf.ph",
        role: "QA Team Leader",
        subScope: "Watsons · Alaska · Amber",
      },
      {
        name: "Annie Tiu",
        email: "qa_wtsn@gicf.ph",
        role: "QA Specialist",
        subScope: "WTSN & ALASKA",
      },
    ],
  },
  {
    account: "AMC",
    members: [
      { name: "AMC QA Specialist", email: "qa_amc@gicf.ph", role: "QA Specialist", subScope: "AMC Account" },
    ],
  },
  {
    account: "Amber",
    members: [
      { name: "Jenny May Operario", email: "jenny.ducut@gicf.ph", role: "QA Team Leader", subScope: "Amber · Watsons · Alaska" },
      { name: "Amber QA Specialist", email: "qa_amber@gicf.ph", role: "QA Specialist", subScope: "Amber Account" },
    ],
  },
  {
    account: "Healthway",
    members: [
      { name: "Josette Hangsitang", email: "josette.hangsitang@gicf.ph", role: "QA Team Leader", subScope: "Lazada PSC · Healthway · Yakap (Temp)" },
      { name: "Rimalyn Clar", email: "qa_healthway@gicf.ph", role: "QA Specialist", subScope: "Healthway (HW)" },
    ],
  },
  {
    account: "Lazada PSC",
    members: [
      { name: "Josette Hangsitang", email: "josette.hangsitang@gicf.ph", role: "QA Team Leader", subScope: "Lazada PSC · Healthway · Yakap (Temp)" },
      { name: "Nova Jean Acacio", email: "qa_laz-psc@gicf.ph", role: "QA Specialist", subScope: "Lazada PSC (LAZ)" },
    ],
  },
  {
    account: "Miravia",
    members: [
      { name: "Miravia QA Specialist", email: "qa_miravia@gicf.ph", role: "QA Specialist", subScope: "Miravia Account" },
    ],
  },
  {
    account: "PhilCare",
    members: [
      { name: "Nelson Juanerio", email: "Nelson.Juanerio@gicf.ph", role: "QA Team Leader", subScope: "PhilCare (PHC)" },
      { name: "Annalyn Afable", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Mary Jane Bobis", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Shane Ann Chenilla", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Cecilia Domingo", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Timothy Mercolita", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Rachelle Rada", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
      { name: "Marie Fe Villaruel", email: "qa_philcare@gicf.ph", role: "QA Specialist", subScope: "PHC" },
    ],
  },
  {
    account: "SPAVI",
    members: [
      { name: "Mary Ann Magday", email: "MaryAnn.Magday@gicf.ph", role: "QA Team Leader", subScope: "SPAVI" },
      { name: "Jan Ericka Maerich Alvero", email: "qa_spavi@gicf.ph", role: "QA Specialist", subScope: "SPAVI" },
      { name: "Clarisse Docot", email: "qa_spavi@gicf.ph", role: "QA Specialist", subScope: "SPAVI" },
    ],
  },
  {
    account: "Watsons (L4)",
    members: [
      { name: "Jenny May Operario", email: "jenny.ducut@gicf.ph", role: "QA Team Leader", subScope: "Watsons · Alaska · Amber" },
      { name: "Erly Carreon", email: "qa_wtsn@gicf.ph", role: "QA Specialist", subScope: "WTSN:L4" },
      { name: "Jenny Tabucol", email: "qa_wtsn@gicf.ph", role: "QA Specialist", subScope: "WTSN:L4" },
      { name: "Annie Tiu", email: "qa_wtsn@gicf.ph", role: "QA Specialist", subScope: "WTSN & ALASKA" },
    ],
  },
  {
    account: "Yakap (Temp: Josette Hangsitang)",
    badgeNote: "Assigned temporarily to Josette Hangsitang",
    members: [
      { name: "Josette Hangsitang", email: "josette.hangsitang@gicf.ph", role: "QA Team Leader", subScope: "Temporary Yakap Lead" },
    ],
  },
];

interface QaAccountsCoverageCardProps {
  onSelectQaMember?: (member: QaAssignedMember, accountName: string) => void;
}

export function QaAccountsCoverageCard({ onSelectQaMember }: QaAccountsCoverageCardProps) {
  const [hoveredAccount, setHoveredAccount] = useState<string | null>(null);
  const [pinnedAccount, setPinnedAccount] = useState<string | null>(null);
  const activeAccountName = pinnedAccount || hoveredAccount;
  const activeAccount = useMemo(
    () => QA_ACCOUNTS_COVERAGE.find((item) => item.account === activeAccountName) || null,
    [activeAccountName]
  );

  return (
    <section
      id="qa-accounts-coverage"
      aria-labelledby="qa-accounts-coverage-heading"
      className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      onMouseLeave={() => setHoveredAccount(null)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="qa-accounts-coverage-heading" className="text-base font-bold text-slate-900 dark:text-white">
            QA Accounts Coverage (9 Accounts + Yakap)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hover an account to preview assigned QA members, and click a member to view their Audits &amp; Logs.
          </p>
        </div>
        {pinnedAccount && (
          <button type="button" onClick={() => setPinnedAccount(null)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
            Clear selection
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {QA_ACCOUNTS_COVERAGE.map((item) => {
          const isSelected = activeAccountName === item.account;
          return (
            <button
              key={item.account}
              type="button"
              onMouseEnter={() => setHoveredAccount(item.account)}
              onFocus={() => setHoveredAccount(item.account)}
              onClick={() => setPinnedAccount((previous) => previous === item.account ? null : item.account)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                isSelected
                  ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300"
                  : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:border-indigo-500"
              }`}
            >
              {item.account}
            </button>
          );
        })}
      </div>

      {activeAccount && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="border-b border-slate-200/80 pb-2.5 dark:border-slate-700">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              {activeAccount.account} - Assigned QA Roster ({activeAccount.members.length})
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeAccount.badgeNote || "Click a QA member to open their Audits & Logs."}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {activeAccount.members.map((member, index) => (
              <button
                key={`${activeAccount.account}-${member.name}-${index}`}
                type="button"
                onClick={() => onSelectQaMember?.(member, activeAccount.account)}
                className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-500"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{member.name}</span>
                <span className="mt-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                  {member.role}{member.subScope ? ` · ${member.subScope}` : ""}
                </span>
                <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{member.email}</span>
                <span className="mt-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">View Audits &amp; Logs →</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
