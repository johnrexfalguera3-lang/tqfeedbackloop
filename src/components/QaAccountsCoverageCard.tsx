"use client";

import React, { useMemo, useState } from "react";

export interface QaAssignedMember {
  name: string;
  role: "QA Team Leader" | "QA Specialist";
  email: string;
  scopeNote: string;
}

export interface QaAccountCoverageItem {
  account: string;
  accountCode: string;
  notes?: string;
  members: QaAssignedMember[];
}

export const QA_ACCOUNTS_COVERAGE: QaAccountCoverageItem[] = [
  {
    account: "Alaska",
    accountCode: "ALK",
    members: [
      {
        name: "Jenny May Operario",
        role: "QA Team Leader",
        email: "jenny.ducut@gicf.ph",
        scopeNote: "Alaska · Watsons · Amber",
      },
      {
        name: "Annie Tiu",
        role: "QA Specialist",
        email: "qa_wtsn@gicf.ph",
        scopeNote: "Watsons; Alaska",
      },
    ],
  },
  {
    account: "AMC",
    accountCode: "AMC",
    members: [
      {
        name: "AMC QA Specialist",
        role: "QA Specialist",
        email: "qa_amc@gicf.ph",
        scopeNote: "AMC Account",
      },
    ],
  },
  {
    account: "Amber",
    accountCode: "AMB",
    members: [
      {
        name: "Jenny May Operario",
        role: "QA Team Leader",
        email: "jenny.ducut@gicf.ph",
        scopeNote: "Amber · Watsons · Alaska",
      },
      {
        name: "Janice Lapuz",
        role: "QA Specialist",
        email: "qa_amber@gicf.ph",
        scopeNote: "Amber Account",
      },
    ],
  },
  {
    account: "Healthway",
    accountCode: "HW",
    members: [
      {
        name: "Josette Hangsitang",
        role: "QA Team Leader",
        email: "josette.hangsitang@gicf.ph",
        scopeNote: "Lazada PSC · Healthway",
      },
      {
        name: "Rimalyn Clar",
        role: "QA Specialist",
        email: "qa_healthway@gicf.ph",
        scopeNote: "Healthway Account",
      },
    ],
  },
  {
    account: "Lazada PSC",
    accountCode: "LAZ",
    members: [
      {
        name: "Josette Hangsitang",
        role: "QA Team Leader",
        email: "josette.hangsitang@gicf.ph",
        scopeNote: "Lazada PSC · Healthway",
      },
      {
        name: "Nova Jean Acacio",
        role: "QA Specialist",
        email: "qa_laz-psc@gicf.ph",
        scopeNote: "Lazada PSC Account",
      },
    ],
  },
  {
    account: "Miravia",
    accountCode: "MRV",
    members: [
      {
        name: "Miravia QA Specialist",
        role: "QA Specialist",
        email: "qa_miravia@gicf.ph",
        scopeNote: "Miravia Account",
      },
    ],
  },
  {
    account: "PhilCare",
    accountCode: "PHC",
    members: [
      {
        name: "Nelson Juanerio",
        role: "QA Team Leader",
        email: "nelson.juanerio@gicf.ph",
        scopeNote: "PhilCare",
      },
      {
        name: "Annalyn Afable",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Mary Jane Bobis",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Shane Ann Chenilla",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Cecilia Domingo",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Timothy Mercolita",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Rachelle Rada",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
      {
        name: "Marie Fe Villaruel",
        role: "QA Specialist",
        email: "qa_philcare@gicf.ph",
        scopeNote: "PhilCare Account",
      },
    ],
  },
  {
    account: "SPAVI",
    accountCode: "SPAVI",
    members: [
      {
        name: "Mary Ann Magday",
        role: "QA Team Leader",
        email: "maryann.magday@gicf.ph",
        scopeNote: "SPAVI",
      },
      {
        name: "Jan Ericka Maerich Alvero",
        role: "QA Specialist",
        email: "qa_spavi@gicf.ph",
        scopeNote: "SPAVI Account",
      },
      {
        name: "Clarisse Docot",
        role: "QA Specialist",
        email: "qa_spavi@gicf.ph",
        scopeNote: "SPAVI Account",
      },
    ],
  },
  {
    account: "Watsons (L4)",
    accountCode: "WTSN",
    members: [
      {
        name: "Jenny May Operario",
        role: "QA Team Leader",
        email: "jenny.ducut@gicf.ph",
        scopeNote: "Amber · Watsons · Alaska",
      },
      {
        name: "Erly Carreon",
        role: "QA Specialist",
        email: "qa_wtsn@gicf.ph",
        scopeNote: "Watsons (L4)",
      },
      {
        name: "Jenny Tabucol",
        role: "QA Specialist",
        email: "qa_wtsn@gicf.ph",
        scopeNote: "Watsons (L4)",
      },
    ],
  },
  {
    account: "Yakap (Temp: Josette Hangsitang)",
    accountCode: "YK",
    notes: "Temporary assignment until final Yakap QA is designated",
    members: [
      {
        name: "Josette Hangsitang",
        role: "QA Team Leader",
        email: "josette.hangsitang@gicf.ph",
        scopeNote: "Temporary Yakap Assignment",
      },
    ],
  },
];

interface QaAccountsCoverageCardProps {
  onSelectQaMember: (member: QaAssignedMember, accountName: string) => void;
}

export function QaAccountsCoverageCard({
  onSelectQaMember,
}: QaAccountsCoverageCardProps) {
  const [selectedAccount, setSelectedAccount] = useState<string>("Amber");
  const [hoveredAccount, setHoveredAccount] = useState<string | null>(null);

  const activeAccountName = hoveredAccount || selectedAccount;

  const activeCoverage = useMemo(
    () =>
      QA_ACCOUNTS_COVERAGE.find((item) => item.account === activeAccountName) ||
      QA_ACCOUNTS_COVERAGE.find((item) => item.account === "Amber") ||
      QA_ACCOUNTS_COVERAGE[0],
    [activeAccountName]
  );

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            QA Accounts Coverage (9 Accounts + Yakap)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Hover an account to preview assigned QA members, and click a member to view their Audits &amp; Logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setHoveredAccount(null);
            setSelectedAccount("Amber");
          }}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          Clear selection
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {QA_ACCOUNTS_COVERAGE.map((item) => {
          const isActive = item.account === activeCoverage.account;
          return (
            <button
              key={item.account}
              type="button"
              onMouseEnter={() => setHoveredAccount(item.account)}
              onMouseLeave={() => setHoveredAccount(null)}
              onClick={() => {
                setHoveredAccount(null);
                setSelectedAccount(item.account);
              }}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 ring-2 ring-indigo-500/20"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:bg-slate-800/70"
              }`}
            >
              {item.account}
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {activeCoverage.account} - Assigned QA Roster ({activeCoverage.members.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click a QA member to open their Audits &amp; Logs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeCoverage.members.map((member) => (
            <button
              key={`${activeCoverage.account}-${member.email}-${member.name}`}
              type="button"
              onClick={() => onSelectQaMember(member, activeCoverage.account)}
              className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left hover:border-indigo-500 hover:ring-2 hover:ring-indigo-500/20 transition cursor-pointer space-y-1"
            >
              <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                {member.name}
              </div>
              <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                {member.role} · {member.scopeNote}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {member.email}
              </div>
              <div className="pt-1 text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                View Audits &amp; Logs →
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}