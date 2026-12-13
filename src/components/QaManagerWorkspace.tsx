"use client";

import React, { useEffect, useMemo, useState } from "react";
import { QA_TEAM_LEADER_ROSTERS, QaTeamLeaderGroup } from "@/components/QaRosterDrillDown";
import { QaManagerSection } from "@/components/PulseSidePanel";
import {
  QA_ACCOUNTS_COVERAGE,
  QaAccountsCoverageCard,
  type QaAssignedMember,
} from "@/components/QaAccountsCoverageCard";
import { UniversalNotificationBell } from "@/components/UniversalNotificationBell";
import type { UniversalActivityNotification } from "@/components/UniversalNotificationBell";

function normalizeManagerAccount(raw?: string | null): string {
  const cleaned = (raw || "").trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("lazada")) return "lazada_psc";
  if (cleaned.includes("watsons") || cleaned === "wtsn") return "watsons";
  if (cleaned.includes("philcare") || cleaned === "phc") return "philcare";
  if (cleaned.includes("spavi")) return "spavi";
  if (cleaned.includes("healthway") || cleaned === "hw") return "healthway";
  if (cleaned.includes("alaska") || cleaned === "alk") return "alaska";
  if (cleaned.includes("amber") || cleaned === "amb") return "amber";
  if (cleaned.includes("miravia") || cleaned === "mrv") return "miravia";
  if (cleaned.includes("yakap")) return "yakap";
  if (cleaned === "amc") return "amc";
  return cleaned;
}

function normalizePersonName(raw?: string | null): string {
  return (raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeAccountKey(raw?: string | null): string {
  return normalizeManagerAccount(raw);
}

interface RosterMemberMeta {
  email: string;
  accounts: string[];
}

function findRosterMemberMeta(profileName: string): RosterMemberMeta {
  const target = normalizePersonName(profileName);
  for (const coverage of QA_ACCOUNTS_COVERAGE) {
    const member = coverage.members.find(
      (item) =>
        normalizePersonName(item.name) === target ||
        normalizePersonName(item.name).includes(target) ||
        target.includes(normalizePersonName(item.name))
    );
    if (member) {
      return {
        email: member.email,
        accounts: [coverage.account],
      };
    }
  }
  for (const group of QA_TEAM_LEADER_ROSTERS) {
    const specialist = group.specialists.find(
      (item) =>
        normalizePersonName(item.name) === target ||
        normalizePersonName(item.name).includes(target) ||
        target.includes(normalizePersonName(item.name))
    );
    if (specialist) {
      return { email: specialist.email, accounts: group.accounts };
    }
  }
  return { email: "", accounts: [] };
}

function matchesQaProfileRecord(params: {
  profileName: string;
  profileEmail?: string | null;
  candidateNames: Array<string | null | undefined>;
  candidateEmails: Array<string | null | undefined>;
  recordAccount?: string | null;
  selectedAccount?: string | null;
}): boolean {
  const targetName = normalizePersonName(params.profileName);
  const targetEmail = (params.profileEmail || "").trim().toLowerCase();
  const candidateNames = params.candidateNames
    .map(normalizePersonName)
    .filter(Boolean);
  const candidateEmails = params.candidateEmails
    .map((email) => (email || "").trim().toLowerCase())
    .filter(Boolean);

  const nameMatch = candidateNames.some(
    (candidate) =>
      candidate === targetName ||
      candidate.includes(targetName) ||
      targetName.includes(candidate)
  );
  if (nameMatch) {
    return (
      !params.selectedAccount ||
      normalizeAccountKey(params.recordAccount) ===
        normalizeAccountKey(params.selectedAccount)
    );
  }

  if (targetEmail) {
    const targetLocal = targetEmail.split("@")[0] || "";
    const emailMatch = candidateEmails.some(
      (email) =>
        email === targetEmail ||
        email.includes(targetLocal) ||
        targetLocal.includes(email)
    );
    if (emailMatch) {
      return (
        !params.selectedAccount ||
        normalizeAccountKey(params.recordAccount) ===
          normalizeAccountKey(params.selectedAccount)
      );
    }
  }

  return false;
}

export const ALL_QA_ACCOUNTS = [
  "Alaska",
  "AMC",
  "Amber",
  "Healthway",
  "Lazada PSC",
  "Miravia",
  "PhilCare",
  "SPAVI",
  "Watsons (L4)",
  "Yakap",
] as const;

export interface QaAuditRecordItem {
  id: string;
  ticket_id: string;
  account: string;
  agent_name: string;
  agent_id?: string;
  qa_name: string;
  qa_email?: string | null;
  loggedByName?: string | null;
  actorName?: string | null;
  submittedBy?: string | null;
  createdByName?: string | null;
  qa_role?: string;
  priority_level: "Low" | "Medium" | "High";
  finding_category: string;
  ticket_status: string;
  trainer_response?: string;
  qa_notes?: string;
  created_at: string;
  is_manager_review?: boolean;
  reported_to_senior_manager?: boolean;
  senior_manager_name?: string;
  reported_at?: string | null;
}

export interface QaCoachingLogItem {
  id: string;
  ticket_id?: string;
  account?: string;
  agent_name?: string;
  trainer_name?: string;
  qa_name?: string;
  qa_name_alt?: string;
  trainerName?: string | null;
  qaEmail?: string | null;
  loggedByName?: string | null;
  actorName?: string | null;
  submittedBy?: string | null;
  createdByName?: string | null;
  qa_email?: string;
  coaching_status?: string;
  summary?: string;
  created_at?: string;
}

interface QaManagerWorkspaceProps {
  activeSection: QaManagerSection;
  displayName: string;
  audits: QaAuditRecordItem[];
  coachingLogs?: QaCoachingLogItem[];
  onCreateAuditReview: (input: {
    ticketId: string;
    account: string;
    agentName: string;
    priorityLevel: "Low" | "Medium" | "High";
    findingCategory: string;
    ticketStatus: string;
    qaNotes: string;
    reportedToSeniorManager: boolean;
  }) => Promise<void> | void;
}

export function QaManagerWorkspace({
  activeSection,
  displayName,
  audits,
  coachingLogs = [],
  onCreateAuditReview,
}: QaManagerWorkspaceProps) {
  const [auditSubTab, setAuditSubTab] = useState<"conduct" | "all_logs">("all_logs");
  const [selectedQaProfileName, setSelectedQaProfileName] = useState<string | null>(null);
  const [selectedQaAccount, setSelectedQaAccount] = useState<string | null>(null);
  const [selectedQaProfileEmail, setSelectedQaProfileEmail] = useState<string | null>(null);
  const [expandedLeaderEmails, setExpandedLeaderEmails] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of QA_TEAM_LEADER_ROSTERS) {
      initial[group.leaderEmail] = true;
    }
    return initial;
  });

  // Conduct Audit / Audit Review Form state
  const [ticketId, setTicketId] = useState("");
  const [account, setAccount] = useState<string>("PhilCare");
  const [agentName, setAgentName] = useState("");
  const [priorityLevel, setPriorityLevel] = useState<"Low" | "Medium" | "High">("Medium");
  const [findingCategory, setFindingCategory] = useState("Process Error");
  const [ticketStatus, setTicketStatus] = useState<
    "Open" | "Reported to Senior Training Manager"
  >("Open");
  const [qaNotes, setQaNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [privateManagerLogs, setPrivateManagerLogs] = useState<
    QaAuditRecordItem[]
  >([]);
  const [selectedManagerLogId, setSelectedManagerLogId] = useState<string | null>(
    null
  );
  const [editingLogNotes, setEditingLogNotes] = useState("");

  const privateLogsStorageKey = useMemo(
    () =>
      `pulse-qa-manager-private-logs:${displayName.trim().toLowerCase()}`,
    [displayName]
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(privateLogsStorageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved) as QaAuditRecordItem[];
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(parsed)) setPrivateManagerLogs(parsed);
    } catch {
      // Private local logs should remain usable if storage is unavailable.
    }
  }, [privateLogsStorageKey]);

  const persistPrivateManagerLogs = (nextLogs: QaAuditRecordItem[]) => {
    setPrivateManagerLogs(nextLogs);
    try {
      window.localStorage.setItem(
        privateLogsStorageKey,
        JSON.stringify(nextLogs)
      );
    } catch {
      // Keep the in-memory log even when browser storage is unavailable.
    }
  };

  // SLA Report filters
  const [priorityFilter, setPriorityFilter] = useState<"ALL" | "Low" | "Medium" | "High">("ALL");

  const sortedAudits = useMemo(() => {
    return [...audits].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [audits]);

  const managerActivities = useMemo<UniversalActivityNotification[]>(
    () => [
      ...sortedAudits.map((item): UniversalActivityNotification => {
        const status = item.ticket_status || "Open";
        const category =
          status.toLowerCase().includes("reopen")
            ? "Reopen"
            : status.toLowerCase().includes("closed") ||
                status.toLowerCase().includes("validated")
              ? "Coaching Update"
              : item.priority_level === "High"
                ? "Request / Update"
                : "Audit Created";
        return {
          id: `manager-audit-${item.id}`,
          ticketId: item.ticket_id,
          account: item.account,
          actorName: item.qa_name,
          actorRole: item.qa_role || "QA",
          category,
          title: `${item.ticket_id} · ${item.priority_level} Priority`,
          detail: `${status} · ${item.finding_category}`,
          createdAt: item.created_at,
          targetPath: "/dashboard/intake",
          source: "ticket",
        };
      }),
      ...coachingLogs.map((item, index): UniversalActivityNotification => {
        const status = item.coaching_status || "Coaching Update";
        return {
          id: `manager-log-${item.id || index}`,
          ticketId: item.ticket_id || item.id,
          account: item.account || "Account",
          actorName: item.trainer_name || item.qa_name || "Trainer",
          actorRole: "Trainer",
          category: "Coaching Update",
          title: `${item.ticket_id || item.id} · Coaching Update`,
          detail: `${status} · ${item.summary || "Trainer coaching log updated"}`,
          createdAt: item.created_at || new Date(0).toISOString(),
          targetPath: "/dashboard/intake",
          source: "notification",
        };
      }),
    ].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    ),
    [sortedAudits, coachingLogs]
  );

  const [logAccountFilter, setLogAccountFilter] = useState<string>("ALL");
  const [logStatusFilter, setLogStatusFilter] = useState<string>("ALL");

  const logStatusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of sortedAudits) {
      if (item.ticket_status) set.add(item.ticket_status);
    }
    return Array.from(set);
  }, [sortedAudits]);

  const filteredChronologicalAudits = useMemo(() => {
    const targetAccountKey =
      logAccountFilter === "ALL" ? "" : normalizeAccountKey(logAccountFilter);

    return sortedAudits.filter((item) => {
      const accountMatches =
        !targetAccountKey ||
        normalizeAccountKey(item.account) === targetAccountKey;
      const statusMatches =
        logStatusFilter === "ALL" || item.ticket_status === logStatusFilter;
      return accountMatches && statusMatches;
    });
  }, [sortedAudits, logAccountFilter, logStatusFilter]);

  const myManagerAudits = useMemo(() => {
    const target = displayName.trim().toLowerCase();
    const remoteManagerAudits = sortedAudits.filter(
      (item) =>
        item.is_manager_review || item.qa_name.trim().toLowerCase() === target
    );
    const privateIds = new Set(privateManagerLogs.map((item) => item.id));
    return [
      ...privateManagerLogs,
      ...remoteManagerAudits.filter((item) => !privateIds.has(item.id)),
    ].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [sortedAudits, displayName, privateManagerLogs]);

  const selectedQaAudits = useMemo(() => {
    if (!selectedQaProfileName) return [];
    const meta = findRosterMemberMeta(selectedQaProfileName);

    const directMatches = sortedAudits.filter((item) =>
      matchesQaProfileRecord({
        profileName: selectedQaProfileName,
        profileEmail: selectedQaProfileEmail || meta.email,
        candidateNames: [
          item.qa_name,
          item.loggedByName,
          item.actorName,
          item.submittedBy,
          item.createdByName,
          item.qa_email,
        ],
        candidateEmails: [item.qa_email],
        recordAccount: item.account,
        selectedAccount: selectedQaAccount,
      })
    );
    if (directMatches.length > 0) return directMatches;

    const allowedAccountKeys = new Set<string>();
    if (selectedQaAccount) {
      allowedAccountKeys.add(normalizeAccountKey(selectedQaAccount));
    }
    for (const account of meta.accounts) {
      const key = normalizeAccountKey(account);
      if (key) allowedAccountKeys.add(key);
    }
    if (allowedAccountKeys.size === 0) return [];

    return sortedAudits.filter((item) =>
      allowedAccountKeys.has(normalizeAccountKey(item.account))
    );
  }, [
    sortedAudits,
    selectedQaProfileName,
    selectedQaProfileEmail,
    selectedQaAccount,
  ]);

  const selectedQaLogs = useMemo(() => {
    if (!selectedQaProfileName) return [];
    const meta = findRosterMemberMeta(selectedQaProfileName);

    const directMatches = coachingLogs.filter((item) =>
      matchesQaProfileRecord({
        profileName: selectedQaProfileName,
        profileEmail: selectedQaProfileEmail || meta.email,
        candidateNames: [
          item.qa_name,
          item.trainerName,
          item.trainer_name,
          item.loggedByName,
          item.actorName,
          item.submittedBy,
          item.createdByName,
          item.qa_email,
        ],
        candidateEmails: [item.qa_email],
        recordAccount: item.account,
        selectedAccount: selectedQaAccount,
      })
    );
    if (directMatches.length > 0) return directMatches;

    const allowedAccountKeys = new Set<string>();
    if (selectedQaAccount) {
      allowedAccountKeys.add(normalizeAccountKey(selectedQaAccount));
    }
    for (const account of meta.accounts) {
      const key = normalizeAccountKey(account);
      if (key) allowedAccountKeys.add(key);
    }
    if (allowedAccountKeys.size === 0) return [];

    return coachingLogs.filter((item) =>
      allowedAccountKeys.has(normalizeAccountKey(item.account))
    );
  }, [
    coachingLogs,
    selectedQaProfileName,
    selectedQaProfileEmail,
    selectedQaAccount,
  ]);

  const handleSelectQaMember = (
    member: QaAssignedMember,
    accountName: string
  ) => {
    setAuditSubTab("all_logs");
    setSelectedQaProfileName(member.name);
    setSelectedQaAccount(accountName);
    setSelectedQaProfileEmail(member.email);
    window.requestAnimationFrame(() => {
      document
        .getElementById("qa-manager-audits")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const slaMetrics = useMemo(() => {
    const filtered =
      priorityFilter === "ALL"
        ? sortedAudits
        : sortedAudits.filter((item) => item.priority_level === priorityFilter);

    const total = filtered.length;
    const pct = (count: number) => (total === 0 ? "0.0%" : `${((count / total) * 100).toFixed(1)}%`);

    const statusCounts: Record<string, number> = {};
    const categoryCounts: Record<string, number> = {};
    const priorityCounts: Record<"Low" | "Medium" | "High", number> = {
      Low: 0,
      Medium: 0,
      High: 0,
    };

    for (const item of filtered) {
      const st = item.ticket_status || "Open";
      statusCounts[st] = (statusCounts[st] || 0) + 1;

      const cat = item.finding_category || "Process Error";
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

      priorityCounts[item.priority_level] = (priorityCounts[item.priority_level] || 0) + 1;
    }

    return {
      total,
      pct,
      statusRows: Object.entries(statusCounts).map(([label, count]) => ({
        label,
        count,
        percent: pct(count),
      })),
      categoryRows: Object.entries(categoryCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([label, count]) => ({
          label,
          count,
          percent: pct(count),
        })),
      priorityRows: (["High", "Medium", "Low"] as const).map((level) => ({
        level,
        count: priorityCounts[level],
        percent: pct(priorityCounts[level]),
      })),
    };
  }, [sortedAudits, priorityFilter]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentName.trim() || !qaNotes.trim()) return;
    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const generatedTicketId =
        ticketId.trim() ||
        `MGR-${new Date().getFullYear()}-${String(privateManagerLogs.length + 1).padStart(4, "0")}`;
      const reportedToSeniorManager =
        ticketStatus === "Reported to Senior Training Manager";
      const createdAt = new Date().toISOString();
      const privateLog: QaAuditRecordItem = {
        id: `local-${Date.now()}`,
        ticket_id: generatedTicketId,
        account,
        agent_name: agentName.trim(),
        qa_name: displayName,
        qa_role: "QA Manager",
        priority_level: priorityLevel,
        finding_category: findingCategory,
        ticket_status: reportedToSeniorManager
          ? "Reported to Senior Training Manager"
          : "Open",
        qa_notes: qaNotes.trim(),
        created_at: createdAt,
        is_manager_review: true,
        reported_to_senior_manager: reportedToSeniorManager,
        senior_manager_name: reportedToSeniorManager
          ? "Jose Lorenzo Eusebio"
          : undefined,
        reported_at: reportedToSeniorManager ? createdAt : null,
      };
      await onCreateAuditReview({
        ticketId: generatedTicketId,
        account,
        agentName: agentName.trim(),
        priorityLevel,
        findingCategory,
        ticketStatus: privateLog.ticket_status,
        qaNotes: qaNotes.trim(),
        reportedToSeniorManager,
      });
      persistPrivateManagerLogs([privateLog, ...privateManagerLogs]);
      setSelectedManagerLogId(privateLog.id);
      setEditingLogNotes(privateLog.qa_notes || "");
      setTicketId("");
      setAgentName("");
      setQaNotes("");
      setTicketStatus("Open");
      setSubmitMessage(
        reportedToSeniorManager
          ? "Audit review saved and reported to Jose Lorenzo Eusebio (Senior Training Manager)."
          : "Audit review saved privately."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const updateManagerLog = (
    itemId: string,
    changes: Partial<QaAuditRecordItem>
  ) => {
    const nextLogs = privateManagerLogs.map((item) =>
      item.id === itemId ? { ...item, ...changes } : item
    );
    persistPrivateManagerLogs(nextLogs);
  };

  const toggleManagerLogReport = async (item: QaAuditRecordItem) => {
    const nextReported = !item.reported_to_senior_manager;
    const reportedAt = nextReported ? new Date().toISOString() : null;
    updateManagerLog(item.id, {
      reported_to_senior_manager: nextReported,
      senior_manager_name: nextReported
        ? "Jose Lorenzo Eusebio"
        : undefined,
      reported_at: reportedAt,
      ticket_status: nextReported
        ? "Reported to Senior Training Manager"
        : "Open",
    });
    if (nextReported) {
      await onCreateAuditReview({
        ticketId: item.ticket_id,
        account: item.account,
        agentName: item.agent_name,
        priorityLevel: item.priority_level,
        findingCategory: item.finding_category,
        ticketStatus: "Reported to Senior Training Manager",
        qaNotes: item.qa_notes || "",
        reportedToSeniorManager: true,
      });
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Ticket ID",
      "Account",
      "QA Name",
      "Agent Name",
      "Priority",
      "Finding Category",
      "Ticket Status",
      "Created At",
    ];
    const rows = sortedAudits.map((r) => [
      r.ticket_id,
      r.account,
      r.qa_name,
      r.agent_name,
      r.priority_level,
      r.finding_category,
      r.ticket_status,
      r.created_at,
    ]);
    const csvContent = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qa-sla-compliance-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const target = document.getElementById("qa-sla-compliance-report-printable");
    if (!target) {
      window.print();
      return;
    }

    const styleEl = document.createElement("style");
    styleEl.setAttribute("data-sla-print-only", "true");
    styleEl.textContent = `
      @media print {
        body * {
          visibility: hidden !important;
        }
        #qa-sla-compliance-report-printable,
        #qa-sla-compliance-report-printable * {
          visibility: visible !important;
        }
        #qa-sla-compliance-report-printable {
          position: absolute !important;
          left: 0 !important;
          top: 0 !important;
          width: 100% !important;
          margin: 0 !important;
          padding: 16px !important;
          box-shadow: none !important;
          border: none !important;
        }
        .no-print-in-report {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(styleEl);

    const cleanup = () => {
      styleEl.remove();
      window.removeEventListener("afterprint", cleanup);
    };

    window.addEventListener("afterprint", cleanup);
    window.requestAnimationFrame(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    });
  };

  const toggleLeaderRoster = (email: string) => {
    setExpandedLeaderEmails((prev) => ({
      ...prev,
      [email]: !prev[email],
    }));
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            QA Manager Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Welcome, {displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Use the side panel to switch between Audits, QA Team Leaders &amp; Specialists, and the QA SLA Compliance Report.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <UniversalNotificationBell
            activities={managerActivities}
            managerOnly
          />
        </div>
      </section>

      <QaAccountsCoverageCard onSelectQaMember={handleSelectQaMember} />

      {/* SECTION 1: AUDITS (Conduct Audit Review + See All Audits & Logs + QA Profile Drill-Down) */}
      {activeSection === "audits" && (
        <div id="qa-manager-audits" className="space-y-6 scroll-mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAuditSubTab("conduct");
                setSelectedQaProfileName(null);
                setSelectedQaAccount(null);
                setSelectedQaProfileEmail(null);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
                auditSubTab === "conduct" && !selectedQaProfileName
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              Conduct Audit (Audit Review)
            </button>
            <button
              type="button"
              onClick={() => {
                setAuditSubTab("all_logs");
                setSelectedQaProfileName(null);
                setSelectedQaAccount(null);
                setSelectedQaProfileEmail(null);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
                auditSubTab === "all_logs" && !selectedQaProfileName
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              See All Audits &amp; Logs ({sortedAudits.length})
            </button>
          </div>

          {selectedQaProfileName ? (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    QA Profile &amp; Audit History
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {selectedQaProfileName}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Showing all audits logged by this QA and corresponding trainer responses based on ticket status. To request an update, reach out to the QA directly in person or via email.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedQaProfileName(null);
                    setSelectedQaAccount(null);
                    setSelectedQaProfileEmail(null);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  ← Back to All Audits &amp; Logs
                </button>
              </div>

              <div className="space-y-3">
                {selectedQaAudits.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-sm font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                    No audits available yet for {selectedQaProfileName}.
                  </p>
                ) : (
                  selectedQaAudits.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 bg-slate-50/50 dark:bg-slate-950/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {item.ticket_id} · {item.account} · {item.priority_level} Priority
                        </div>
                        <span className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Status: {item.ticket_status}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Agent: {item.agent_name} · Finding: {item.finding_category}
                      </div>
                      {item.qa_notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          QA Notes: {item.qa_notes}
                        </p>
                      )}
                      <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Trainer Response ({item.ticket_status}):{" "}
                        </span>
                        {item.trainer_response || "Awaiting trainer action/response based on current ticket status."}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Logs ({selectedQaLogs.length})
                </h3>
                {selectedQaLogs.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                    No logs available yet for {selectedQaProfileName}.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {selectedQaLogs.map((log) => (
                      <div key={log.id} className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                            {log.ticket_id || log.id}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {log.account || "Account"} · {log.coaching_status || "Updated"}
                          </span>
                        </div>
                        <div className="mt-1 font-medium text-slate-900 dark:text-white">
                          Agent: {log.agent_name || "Unassigned"} · Trainer: {log.trainer_name || "Trainer"}
                        </div>
                        {log.summary && <p className="mt-1 text-slate-600 dark:text-slate-300">{log.summary}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : auditSubTab === "conduct" ? (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Conduct Audit / Ticket Audit Review
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    As QA Manager, your submitted audits act as audit reviews for tickets reviewed across specialists or QA Team Leaders and appear in your own logs below.
                  </p>
                </div>

                <form onSubmit={handleFormSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Ticket ID (optional—auto-generated if blank)
                    </label>
                    <input
                      type="text"
                      value={ticketId}
                      onChange={(e) => setTicketId(e.target.value)}
                      placeholder="e.g. PHC-2026-0012"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Account
                    </label>
                    <select
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      {ALL_QA_ACCOUNTS.map((acc) => (
                        <option key={acc} value={acc}>
                          {acc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Agent Name
                    </label>
                    <input
                      type="text"
                      required
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      placeholder="Audited agent full name"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Priority Level
                    </label>
                    <select
                      value={priorityLevel}
                      onChange={(e) =>
                        setPriorityLevel(e.target.value as "Low" | "Medium" | "High")
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Finding Category
                    </label>
                    <select
                      value={findingCategory}
                      onChange={(e) => setFindingCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="Process Error">Process Error</option>
                      <option value="Compliance">Compliance</option>
                      <option value="Documentation">Documentation</option>
                      <option value="Complaint">Complaint</option>
                      <option value="Call-Outs">Call-Outs</option>
                      <option value="Markdowns / Charges">Markdowns / Charges</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Audit Review Status
                    </label>
                    <select
                      value={ticketStatus}
                      onChange={(e) =>
                        setTicketStatus(
                          e.target.value as
                            | "Open"
                            | "Reported to Senior Training Manager"
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="Open">Open</option>
                      <option value="Reported to Senior Training Manager">
                        Reported to Senior Training Manager
                      </option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Audit Review Notes
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={qaNotes}
                      onChange={(e) => setQaNotes(e.target.value)}
                      placeholder="Record audit review findings, calibration notes, or validation observations..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2 flex items-center justify-between gap-3">
                    {submitMessage ? (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {submitMessage}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Saved under {displayName} (QA Manager)
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
                    >
                      {submitting ? "Saving..." : "Submit Audit Review"}
                    </button>
                  </div>
                </form>
              </section>

              {/* Rhenjie's Own Logs */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  My Audit Reviews &amp; Logs ({myManagerAudits.length})
                </h3>
                {myManagerAudits.length === 0 ? (
                  <p className="text-xs text-slate-500">No audit reviews logged by {displayName} yet.</p>
                ) : (
                  <div className="space-y-2">
                    {myManagerAudits.map((item) => {
                      const isPrivateLog = item.id.startsWith("local-");
                      const isSelected = selectedManagerLogId === item.id;
                      return (
                        <div
                          key={item.id}
                          id={`ticket-row-${item.ticket_id}`}
                          className={`rounded-xl border p-3 text-xs scroll-mt-6 ${
                            isSelected
                              ? "border-indigo-400 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/30"
                              : "border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedManagerLogId(isSelected ? null : item.id);
                                setEditingLogNotes(item.qa_notes || "");
                              }}
                              className="text-left font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                            >
                              {item.ticket_id} · {item.account} · Agent: {item.agent_name} · {item.finding_category}
                            </button>
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                                {item.ticket_status}
                              </span>
                              {isPrivateLog && (
                                <button
                                  type="button"
                                  onClick={() => void toggleManagerLogReport(item)}
                                  className="rounded-lg border border-slate-200 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  {item.reported_to_senior_manager
                                    ? "Unmark Senior Manager Report"
                                    : "Report to Senior Training Manager"}
                                </button>
                              )}
                            </div>
                          </div>
                          {isSelected && (
                            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                              <p className="mb-2 text-slate-600 dark:text-slate-300">
                                <strong>Access Scope:</strong>{" "}
                                {item.reported_to_senior_manager
                                  ? "Reported to Jose Lorenzo Eusebio (Senior Training Manager)"
                                  : `Stored privately for ${displayName}`}
                              </p>
                              {isPrivateLog ? (
                                <>
                                  <textarea
                                    rows={3}
                                    value={editingLogNotes}
                                    onChange={(event) =>
                                      setEditingLogNotes(event.target.value)
                                    }
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateManagerLog(item.id, {
                                        qa_notes: editingLogNotes.trim(),
                                      });
                                      setSubmitMessage("Private log updated.");
                                    }}
                                    className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                                  >
                                    Save Changes
                                  </button>
                                </>
                              ) : (
                                <p className="text-slate-600 dark:text-slate-300">
                                  {item.qa_notes || "No notes recorded."}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* SEE ALL AUDITS & LOGS IN SEQUENCE */
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    All QA Audits &amp; Logs (Chronological)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hover over any QA name to highlight and click to open their profile, audits, and trainer responses by ticket status. Need an update? Request it directly with the QA in person or by email.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter logs by account"
                    value={logAccountFilter}
                    onChange={(e) => setLogAccountFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">All Accounts</option>
                    {ALL_QA_ACCOUNTS.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter logs by status"
                    value={logStatusFilter}
                    onChange={(e) => setLogStatusFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <option value="ALL">All Statuses</option>
                    {logStatusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  {(logAccountFilter !== "ALL" || logStatusFilter !== "ALL") && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogAccountFilter("ALL");
                        setLogStatusFilter("ALL");
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Sequence / Ticket</th>
                      <th className="px-3 py-2.5">QA (Hover / Click Profile)</th>
                      <th className="px-3 py-2.5">Account</th>
                      <th className="px-3 py-2.5">Agent</th>
                      <th className="px-3 py-2.5">Priority &amp; Finding</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredChronologicalAudits.map((item, idx) => (
                      <tr
                        key={item.id}
                        id={`ticket-row-${item.ticket_id}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition scroll-mt-6"
                      >
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          <span className="text-slate-400 mr-1.5">#{idx + 1}</span>
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {item.ticket_id}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const coverageMember =
                                QA_ACCOUNTS_COVERAGE.flatMap((coverage) =>
                                  coverage.members
                                ).find(
                                  (member) =>
                                    normalizePersonName(member.name) ===
                                      normalizePersonName(item.qa_name) ||
                                    normalizePersonName(member.name).includes(
                                      normalizePersonName(item.qa_name)
                                    ) ||
                                    normalizePersonName(item.qa_name).includes(
                                      normalizePersonName(member.name)
                                    )
                                ) || {
                                  name: item.qa_name,
                                  email: "",
                                  role: "QA Specialist" as const,
                                };
                              setSelectedQaProfileName(item.qa_name);
                              setSelectedQaAccount(item.account);
                              setSelectedQaProfileEmail(coverageMember.email);
                              setAuditSubTab("all_logs");
                            }}
                            title={`View ${item.qa_name}'s audits & trainer responses`}
                            className="group inline-flex flex-col items-start text-left rounded-lg px-2 py-1 -mx-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:ring-1 hover:ring-indigo-300 dark:hover:ring-indigo-700 transition cursor-pointer"
                          >
                            <span className="font-semibold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 underline decoration-dotted underline-offset-2">
                              {item.qa_name}
                            </span>
                            <span className="text-[10px] text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                              {item.qa_role || "QA"} · Open QA Profile →
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-3 font-medium whitespace-nowrap">{item.account}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{item.agent_name}</td>
                        <td className="px-3 py-3">
                          <span className="font-semibold">{item.priority_level}</span> ·{" "}
                          {item.finding_category}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold">
                            {item.ticket_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SECTION 2: QA TEAM LEADERS & SPECIALISTS (All 9 Accounts + Yakap + View/Hide Roster) */}
      {activeSection === "rosters" && (
        <div id="qa-manager-roster" className="space-y-6 scroll-mt-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                QA Accounts Coverage (9 Accounts + Yakap)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Includes Alaska, AMC, Amber, Healthway, Lazada PSC, Miravia, PhilCare, SPAVI, Watsons (L4), and Yakap (assigned temporarily to Josette Hangsitang).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_QA_ACCOUNTS.map((acc) => (
                <span
                  key={acc}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/50 transition"
                >
                  {acc}
                  {acc === "Yakap" ? " (Temp: Josette Hangsitang)" : ""}
                </span>
              ))}
            </div>
          </section>

          <div className="space-y-4">
            {QA_TEAM_LEADER_ROSTERS.map((group: QaTeamLeaderGroup) => {
              const isOpen = !!expandedLeaderEmails[group.leaderEmail];
              const accountsWithTempYakap =
                group.leaderEmail === "josette.hangsitang@gicf.ph" &&
                !group.accounts.includes("Yakap")
                  ? [...group.accounts, "Yakap (Temp)"]
                  : group.accounts;

              return (
                <section
                  key={group.leaderEmail}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        {group.roleTitle}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {group.leaderName}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({group.leaderEmail})
                        </span>
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        Accounts: {accountsWithTempYakap.join(", ")} · {group.specialists.length} Specialists
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleLeaderRoster(group.leaderEmail)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                    >
                      {isOpen ? "Hide Roster" : "View Roster"}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {group.specialists.map((spec) => (
                        <button
                          key={`${group.leaderEmail}-${spec.name}`}
                          type="button"
                          onClick={() => {
                            setSelectedQaProfileName(spec.name);
                            setSelectedQaAccount(spec.account);
                            setSelectedQaProfileEmail(spec.email);
                            setAuditSubTab("all_logs");
                          }}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-3 text-left hover:border-indigo-500 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/50 transition"
                        >
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {spec.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {spec.account}
                            {spec.subScope ? ` · ${spec.subScope}` : ""}
                          </div>
                          <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mt-1">
                            View QA Audits &amp; Responses →
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: QA SLA COMPLIANCE REPORT & EXPORT */}
      {activeSection === "sla_report" && (
        <div id="qa-manager-sla" className="space-y-6 scroll-mt-6">
          <section
            id="qa-sla-compliance-report-printable"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  QA Department Reporting
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  QA SLA Compliance Report
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Total QA audits, status distribution, finding categories, and Low / Medium / High priority percentages across rosters.
                </p>
              </div>

              <div className="no-print-in-report flex flex-wrap items-center gap-2">
                <select
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(e.target.value as "ALL" | "Low" | "Medium" | "High")
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="High">High Priority</option>
                  <option value="Medium">Medium Priority</option>
                  <option value="Low">Low Priority</option>
                </select>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                >
                  Export Excel (.CSV)
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition"
                >
                  Export PDF
                </button>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Total QA Audits</div>
                <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                  {slaMetrics.total}
                </div>
              </div>
              {slaMetrics.priorityRows.map((p) => (
                <div
                  key={p.level}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4"
                >
                  <div className="text-xs text-slate-500">{p.level} Priority</div>
                  <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                    {p.count}{" "}
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      ({p.percent})
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Status & Finding Category Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  By Audit / Ticket Status (% of Total)
                </h3>
                {slaMetrics.statusRows.length === 0 ? (
                  <p className="text-xs text-slate-500">No audit records available.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {slaMetrics.statusRows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {row.label}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {row.count} ({row.percent})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  By QA Finding Category (% of Total)
                </h3>
                {slaMetrics.categoryRows.length === 0 ? (
                  <p className="text-xs text-slate-500">No finding category records available.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {slaMetrics.categoryRows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {row.label}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {row.count} ({row.percent})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}