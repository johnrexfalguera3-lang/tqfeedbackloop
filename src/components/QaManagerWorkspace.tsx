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

const JANICE_LAPUZ_SPECIALIST = {
  name: "Janice Lapuz",
  account: "Amber",
  subScope: "AMB",
  email: "qa_amber@gicf.ph",
};

function getNormalizedRosterGroups(): QaTeamLeaderGroup[] {
  return QA_TEAM_LEADER_ROSTERS.map((group) => {
    const isJennyGroup =
      group.leaderEmail.trim().toLowerCase() === "jenny.ducut@gicf.ph" ||
      group.leaderName.trim().toLowerCase().includes("jenny may operario");

    if (!isJennyGroup) return group;

    const hasJanice = group.specialists.some(
      (spec) => spec.name.trim().toLowerCase() === "janice lapuz"
    );
    const hasAmber = group.accounts.some(
      (acc) => acc.trim().toLowerCase() === "amber"
    );
    const hasAmc = group.accounts.some(
      (acc) => acc.trim().toLowerCase() === "amc"
    );

    return {
      ...group,
      accounts: [
        ...group.accounts.filter((acc) => acc.trim().toLowerCase() !== "alaska"),
        ...(hasAmc ? [] : ["AMC"]),
        ...(hasAmber ? [] : ["Amber"]),
      ],
      specialists: hasJanice
        ? group.specialists
        : [...group.specialists, JANICE_LAPUZ_SPECIALIST],
    };
  });
}

const QA_ALIAS_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["janice lapuz", "lapuz janice", "amber qa specialist", "qa_amber@gicf.ph", "qa amber"],
  ["amc qa specialist", "qa_amc@gicf.ph", "qa amc"],
];

function expandQaAliases(raw?: string | null): string[] {
  const normalized = normalizePersonName(raw);
  const lower = (raw || "").trim().toLowerCase();
  const values = new Set<string>();
  if (normalized) values.add(normalized);
  if (lower) values.add(lower);

  for (const group of QA_ALIAS_GROUPS) {
    if (
      group.some(
        (alias) =>
          alias === normalized ||
          alias === lower ||
          (normalized && (alias.includes(normalized) || normalized.includes(alias)))
      )
    ) {
      for (const alias of group) {
        values.add(alias);
        const aliasNorm = normalizePersonName(alias);
        if (aliasNorm) values.add(aliasNorm);
      }
    }
  }

  return Array.from(values);
}

function normalizeManagerAccount(raw?: string | null): string {
  const cleaned = (raw || "").trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("lazada")) return "lazada_psc";
  if (cleaned.includes("watsons") || cleaned === "wtsn") return "watsons";
  if (cleaned.includes("philcare") || cleaned === "phc") return "philcare";
  if (cleaned.includes("spavi")) return "spavi";
  if (cleaned.includes("healthway") || cleaned === "hw") return "healthway";
  if (cleaned.includes("alaska") || cleaned === "alk" || cleaned === "amc") return "amc";
  if (cleaned.includes("amber") || cleaned === "amb") return "amber";
  if (cleaned.includes("miravia") || cleaned === "mrv") return "miravia";
  if (cleaned.includes("yakap")) return "yakap";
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

function normalizeFindingCategory(raw?: string | null): string {
  const cleaned = (raw || "").trim();
  if (!cleaned) return "Process Error";
  const lower = cleaned.toLowerCase();
  if (lower.includes("process")) return "Process Error";
  if (lower.includes("compliance")) return "Compliance";
  if (lower.includes("call-out") || lower.includes("callout") || lower.includes("call out")) {
    return "Call-outs";
  }
  if (lower.includes("behav")) return "Behavioral";
  if (lower.includes("soft")) return "Soft Skills";
  if (lower.includes("charg")) return "Charges";
  if (lower.includes("product") || lower.includes("knowledge")) return "Product Knowledge";
  if (lower.includes("doc")) return "Documentation";
  if (lower.includes("markdown")) return "Markdowns";
  return cleaned;
}

function getLeaderAccountsDisplay(group: QaTeamLeaderGroup): string[] {
  if (
    group.leaderEmail === "josette.hangsitang@gicf.ph" &&
    !group.accounts.includes("Yakap")
  ) {
    return [...group.accounts, "Yakap (Temp)"];
  }
  return group.accounts;
}

interface RosterMemberMeta {
  email: string;
  accounts: string[];
  role?: string;
  subScope?: string;
}

function findRosterMemberMeta(profileName: string): RosterMemberMeta {
  const rosterGroups = getNormalizedRosterGroups();
  const targetAliases = expandQaAliases(profileName);
  for (const coverage of QA_ACCOUNTS_COVERAGE) {
    const member = coverage.members.find((item) => {
      const memberAliases = expandQaAliases(`${item.name} ${item.email}`);
      return targetAliases.some(
        (target) =>
          memberAliases.includes(target) ||
          memberAliases.some((alias) => alias.includes(target) || target.includes(alias))
      );
    });
    if (member) {
      return {
        email: member.email,
        accounts: [coverage.account],
        role: member.role,
      };
    }
  }
  for (const group of rosterGroups) {
    const specialist = group.specialists.find((item) => {
      const specAliases = expandQaAliases(`${item.name} ${item.email}`);
      return targetAliases.some(
        (target) =>
          specAliases.includes(target) ||
          specAliases.some((alias) => alias.includes(target) || target.includes(alias))
      );
    });
    if (specialist) {
      return {
        email: specialist.email,
        accounts: group.accounts,
        role: "QA Specialist",
        subScope: specialist.subScope,
      };
    }
  }
  if (targetAliases.includes("janice lapuz")) {
    return {
      email: "qa_amber@gicf.ph",
      accounts: ["Amber"],
      role: "QA Specialist",
      subScope: "AMB",
    };
  }
  if (targetAliases.includes("amc qa specialist")) {
    return {
      email: "qa_amc@gicf.ph",
      accounts: ["AMC"],
      role: "QA Specialist",
      subScope: "AMC",
    };
  }
  return { email: "", accounts: [] };
}

function matchesDedicatedQaRecord(params: {
  profileName: string;
  profileEmail?: string | null;
  candidateNames: Array<string | null | undefined>;
  candidateEmails: Array<string | null | undefined>;
}): boolean {
  const targetNameAliases = expandQaAliases(params.profileName);
  const targetEmailAliases = expandQaAliases(params.profileEmail);
  const candidateNameAliases = params.candidateNames.flatMap((name) => expandQaAliases(name));
  const candidateEmailAliases = params.candidateEmails.flatMap((email) => expandQaAliases(email));

  if (targetNameAliases.length > 0) {
    const nameMatch = candidateNameAliases.some(
      (candidate) =>
        targetNameAliases.includes(candidate) ||
        targetNameAliases.some(
          (target) =>
            target.length > 2 &&
            (candidate.includes(target) || target.includes(candidate))
        )
    );
    if (nameMatch) return true;
  }

  const allEmails = [...targetEmailAliases, ...targetNameAliases.filter((v) => v.includes("@"))];
  if (allEmails.length > 0) {
    const emailMatch = candidateEmailAliases.some((email) =>
      allEmails.some((target) => {
        const targetLocal = target.split("@")[0] || "";
        return (
          email === target ||
          (targetLocal.length > 2 &&
            (email.includes(targetLocal) || targetLocal.includes(email)))
        );
      })
    );
    if (emailMatch) return true;
  }

  return false;
}

export const ALL_QA_ACCOUNTS = [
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

export const STANDARD_FINDING_CATEGORIES = [
  "Process Error",
  "Compliance",
  "Call-outs",
  "Behavioral",
  "Soft Skills",
  "Charges",
  "Product Knowledge",
  "Documentation",
  "Markdowns",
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
  const rosterGroups = useMemo(() => getNormalizedRosterGroups(), []);
  const [auditSubTab, setAuditSubTab] = useState<"conduct" | "all_logs">("all_logs");
  const [selectedQaProfileName, setSelectedQaProfileName] = useState<string | null>(null);
  const [selectedQaAccount, setSelectedQaAccount] = useState<string | null>(null);
  const [selectedQaProfileEmail, setSelectedQaProfileEmail] = useState<string | null>(null);
  const [isQaProfileModalOpen, setIsQaProfileModalOpen] = useState<boolean>(false);
  const [selectedRosterLeaderEmail, setSelectedRosterLeaderEmail] = useState<string>(
    rosterGroups[0]?.leaderEmail || "ALL"
  );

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

  useEffect(() => {
    if (!isQaProfileModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsQaProfileModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isQaProfileModalOpen]);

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

  const [priorityFilter, setPriorityFilter] = useState<"ALL" | "Low" | "Medium" | "High">("ALL");
  const [breakdownView, setBreakdownView] = useState<"account" | "agent">("account");
  const [breakdownAccountFilter, setBreakdownAccountFilter] = useState<string>("ALL");
  const [breakdownAgentFilter, setBreakdownAgentFilter] = useState<string>("ALL");
  const [breakdownCategoryFilter, setBreakdownCategoryFilter] = useState<string>("ALL");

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

  const selectedQaMeta = useMemo(() => {
    if (!selectedQaProfileName) return null;
    return findRosterMemberMeta(selectedQaProfileName);
  }, [selectedQaProfileName]);

  const selectedQaAudits = useMemo(() => {
    if (!selectedQaProfileName) return [];
    const meta = selectedQaMeta || findRosterMemberMeta(selectedQaProfileName);
    return sortedAudits.filter((item) =>
      matchesDedicatedQaRecord({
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
      })
    );
  }, [sortedAudits, selectedQaProfileName, selectedQaProfileEmail, selectedQaMeta]);

  const selectedQaLogs = useMemo(() => {
    if (!selectedQaProfileName) return [];
    const meta = selectedQaMeta || findRosterMemberMeta(selectedQaProfileName);
    return coachingLogs.filter((item) =>
      matchesDedicatedQaRecord({
        profileName: selectedQaProfileName,
        profileEmail: selectedQaProfileEmail || meta.email,
        candidateNames: [
          item.qa_name,
          item.qa_name_alt,
          item.trainerName,
          item.trainer_name,
          item.loggedByName,
          item.actorName,
          item.submittedBy,
          item.createdByName,
          item.qa_email,
        ],
        candidateEmails: [item.qa_email, item.qaEmail],
      })
    );
  }, [coachingLogs, selectedQaProfileName, selectedQaProfileEmail, selectedQaMeta]);

  const activeRosterGroup = useMemo(() => {
    if (selectedRosterLeaderEmail === "ALL") return null;
    return (
      rosterGroups.find(
        (group) => group.leaderEmail === selectedRosterLeaderEmail
      ) || rosterGroups[0] || null
    );
  }, [selectedRosterLeaderEmail, rosterGroups]);

  const visibleRosterGroups = useMemo(() => {
    if (selectedRosterLeaderEmail === "ALL") return rosterGroups;
    return activeRosterGroup ? [activeRosterGroup] : rosterGroups;
  }, [selectedRosterLeaderEmail, activeRosterGroup, rosterGroups]);

  const handleOpenQaProfileModal = (params: {
    name: string;
    account?: string | null;
    email?: string | null;
  }) => {
    setSelectedQaProfileName(params.name);
    setSelectedQaAccount(params.account || null);
    setSelectedQaProfileEmail(params.email || null);
    setIsQaProfileModalOpen(true);
  };

  const handleCloseQaProfileModal = () => {
    setIsQaProfileModalOpen(false);
  };

  const handleSelectQaMember = (
    member: QaAssignedMember,
    accountName: string
  ) => {
    handleOpenQaProfileModal({
      name: member.name,
      account: accountName,
      email: member.email,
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

      const cat = normalizeFindingCategory(item.finding_category);
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

      priorityCounts[item.priority_level] = (priorityCounts[item.priority_level] || 0) + 1;
    }

    return {
      filteredAudits: filtered,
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

  const agentFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of slaMetrics.filteredAudits) {
      const agent = (item.agent_name || "").trim();
      if (agent) names.add(agent);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [slaMetrics.filteredAudits]);

  const categoryFilterOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_FINDING_CATEGORIES);
    for (const item of slaMetrics.filteredAudits) {
      set.add(normalizeFindingCategory(item.finding_category));
    }
    return Array.from(set);
  }, [slaMetrics.filteredAudits]);

  const accountAndAgentBreakdown = useMemo(() => {
    const scoped = slaMetrics.filteredAudits.filter((item) => {
      const acctMatches =
        breakdownAccountFilter === "ALL" ||
        normalizeAccountKey(item.account) ===
          normalizeAccountKey(breakdownAccountFilter);
      const agentMatches =
        breakdownAgentFilter === "ALL" ||
        normalizePersonName(item.agent_name) ===
          normalizePersonName(breakdownAgentFilter);
      const catMatches =
        breakdownCategoryFilter === "ALL" ||
        normalizeFindingCategory(item.finding_category).toLowerCase() ===
          breakdownCategoryFilter.toLowerCase();
      return acctMatches && agentMatches && catMatches;
    });

    const isClosedOrValidated = (status?: string | null) => {
      const s = (status || "").trim().toLowerCase();
      return s === "closed" || s === "validated";
    };

    const isInProgressOrAck = (status?: string | null) => {
      const s = (status || "").trim().toLowerCase();
      return (
        s.includes("progress") ||
        s.includes("acknowledged") ||
        s.includes("intervention") ||
        s.includes("coaching") ||
        s.includes("reported")
      );
    };

    type BucketAccumulator = {
      name: string;
      contextLabel: string;
      totalAudits: number;
      openCount: number;
      inProgressCount: number;
      closedCount: number;
      highCount: number;
      compliantCount: number;
      categoryCounts: Record<string, number>;
    };

    const accountBuckets = new Map<string, BucketAccumulator>();
    const agentBuckets = new Map<string, BucketAccumulator>();

    for (const item of scoped) {
      const acctLabel = (item.account || "Unassigned").trim();
      const acctKey = normalizeAccountKey(acctLabel) || acctLabel.toLowerCase();
      const agentLabel = (item.agent_name || "Unknown Agent").trim();
      const agentKey = `${acctKey}::${normalizePersonName(agentLabel) || agentLabel.toLowerCase()}`;
      const catLabel = normalizeFindingCategory(item.finding_category);

      const closed = isClosedOrValidated(item.ticket_status);
      const inProg = !closed && isInProgressOrAck(item.ticket_status);
      const open = !closed && !inProg;
      const high = item.priority_level === "High";
      const compliant = closed || Boolean(item.trainer_response);

      const acctEntry = accountBuckets.get(acctKey) || {
        name: acctLabel,
        contextLabel: acctLabel,
        totalAudits: 0,
        openCount: 0,
        inProgressCount: 0,
        closedCount: 0,
        highCount: 0,
        compliantCount: 0,
        categoryCounts: {},
      };
      acctEntry.totalAudits += 1;
      if (open) acctEntry.openCount += 1;
      if (inProg) acctEntry.inProgressCount += 1;
      if (closed) acctEntry.closedCount += 1;
      if (high) acctEntry.highCount += 1;
      if (compliant) acctEntry.compliantCount += 1;
      acctEntry.categoryCounts[catLabel] =
        (acctEntry.categoryCounts[catLabel] || 0) + 1;
      accountBuckets.set(acctKey, acctEntry);

      const agentEntry = agentBuckets.get(agentKey) || {
        name: agentLabel,
        contextLabel: item.agent_id ? `${acctLabel} · ${item.agent_id}` : acctLabel,
        totalAudits: 0,
        openCount: 0,
        inProgressCount: 0,
        closedCount: 0,
        highCount: 0,
        compliantCount: 0,
        categoryCounts: {},
      };
      agentEntry.totalAudits += 1;
      if (open) agentEntry.openCount += 1;
      if (inProg) agentEntry.inProgressCount += 1;
      if (closed) agentEntry.closedCount += 1;
      if (high) agentEntry.highCount += 1;
      if (compliant) agentEntry.compliantCount += 1;
      agentEntry.categoryCounts[catLabel] =
        (agentEntry.categoryCounts[catLabel] || 0) + 1;
      agentBuckets.set(agentKey, agentEntry);
    }

    const finalize = (map: Map<string, BucketAccumulator>) =>
      Array.from(map.values())
        .map((row) => {
          const sortedCategories = Object.entries(row.categoryCounts)
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([label, count]) => ({
              label,
              count,
              percent:
                row.totalAudits === 0
                  ? "0.0%"
                  : `${((count / row.totalAudits) * 100).toFixed(1)}%`,
            }));

          const topFinding =
            sortedCategories.length > 0
              ? `${sortedCategories[0].label} (${sortedCategories[0].count})`
              : "—";

          const categoryText =
            sortedCategories.length === 0
              ? "—"
              : sortedCategories
                  .map((c) => `${c.label}: ${c.count} (${c.percent})`)
                  .join("; ");

          return {
            ...row,
            sortedCategories,
            topFinding,
            categoryText,
            compliancePct:
              row.totalAudits === 0
                ? "0.0%"
                : `${((row.compliantCount / row.totalAudits) * 100).toFixed(1)}%`,
          };
        })
        .sort((a, b) => b.totalAudits - a.totalAudits || a.name.localeCompare(b.name));

    return {
      byAccount: finalize(accountBuckets),
      byAgent: finalize(agentBuckets),
    };
  }, [
    slaMetrics.filteredAudits,
    breakdownAccountFilter,
    breakdownAgentFilter,
    breakdownCategoryFilter,
  ]);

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
    const escapeCell = (cell: unknown) =>
      `"${String(cell ?? "").replace(/"/g, '""')}"`;

    const auditHeader = [
      "Ticket ID",
      "Account",
      "QA Name",
      "Agent Name",
      "Priority",
      "Finding Category",
      "Ticket Status",
      "Created At",
    ];
    const auditRows = slaMetrics.filteredAudits.map((r) => [
      r.ticket_id,
      r.account,
      r.qa_name,
      r.agent_name,
      r.priority_level,
      normalizeFindingCategory(r.finding_category),
      r.ticket_status,
      r.created_at,
    ]);

    const breakdownHeader = [
      "Group Type",
      "Name",
      "Account / Scope",
      "Top Finding",
      "Total Audits",
      "Open",
      "In Progress",
      "Closed",
      "High Priority",
      ...STANDARD_FINDING_CATEGORIES,
      "Finding Category Breakdown",
      "Compliance %",
    ];

    const buildBreakdownCsvRows = (
      groupType: "Per Account" | "Per Agent",
      rows: typeof accountAndAgentBreakdown.byAccount
    ) =>
      rows.map((row) => [
        groupType,
        row.name,
        row.contextLabel,
        row.topFinding,
        row.totalAudits,
        row.openCount,
        row.inProgressCount,
        row.closedCount,
        row.highCount,
        ...STANDARD_FINDING_CATEGORIES.map((cat) => row.categoryCounts[cat] || 0),
        row.categoryText,
        row.compliancePct,
      ]);

    const lines: string[] = [
      "QA AUDIT RECORDS",
      auditHeader.map(escapeCell).join(","),
      ...auditRows.map((line) => line.map(escapeCell).join(",")),
      "",
      "PER-ACCOUNT & PER-AGENT BREAKDOWN (NUMERIC)",
      breakdownHeader.map(escapeCell).join(","),
      ...buildBreakdownCsvRows("Per Account", accountAndAgentBreakdown.byAccount).map(
        (line) => line.map(escapeCell).join(",")
      ),
      ...buildBreakdownCsvRows("Per Agent", accountAndAgentBreakdown.byAgent).map(
        (line) => line.map(escapeCell).join(",")
      ),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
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
        .print-only-breakdown-block {
          display: block !important;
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

  const activeBreakdownRows =
    breakdownView === "account"
      ? accountAndAgentBreakdown.byAccount
      : accountAndAgentBreakdown.byAgent;

  const showInProgressColumn = activeBreakdownRows.some(
    (row) => row.inProgressCount > 0
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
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

      {activeSection === "audits" && (
        <div id="qa-manager-audits" className="space-y-6 scroll-mt-6">
          <QaAccountsCoverageCard onSelectQaMember={handleSelectQaMember} />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAuditSubTab("conduct")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
                auditSubTab === "conduct"
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              Conduct Audit (Audit Review)
            </button>
            <button
              type="button"
              onClick={() => setAuditSubTab("all_logs")}
              className={`rounded-xl px-4 py-2 text-xs font-semibold border transition ${
                auditSubTab === "all_logs"
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              See All Audits &amp; Logs ({sortedAudits.length})
            </button>
          </div>

          {auditSubTab === "conduct" ? (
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
                      {STANDARD_FINDING_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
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
                              const itemAliases = expandQaAliases(`${item.qa_name} ${item.qa_email || ""}`);
                              const coverageMember =
                                QA_ACCOUNTS_COVERAGE.flatMap((coverage) =>
                                  coverage.members
                                ).find((member) => {
                                  const memberAliases = expandQaAliases(`${member.name} ${member.email}`);
                                  return itemAliases.some(
                                    (alias) =>
                                      memberAliases.includes(alias) ||
                                      memberAliases.some(
                                        (m) => m.includes(alias) || alias.includes(m)
                                      )
                                  );
                                }) || {
                                  name: item.qa_name,
                                  email: item.qa_email || "",
                                  role: "QA Specialist" as const,
                                };
                              handleOpenQaProfileModal({
                                name: coverageMember.name,
                                account: item.account,
                                email: coverageMember.email || item.qa_email || "",
                              });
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

      {activeSection === "rosters" && (
        <div id="qa-manager-roster" className="space-y-6 scroll-mt-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                QA Accounts Coverage (8 Accounts + Yakap)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Includes AMC, Amber, Healthway, Lazada PSC, Miravia, PhilCare, SPAVI, Watsons (L4), and Yakap (assigned temporarily to Josette Hangsitang).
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

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1 max-w-xl">
                <label
                  htmlFor="qa-team-leader-dropdown"
                  className="block text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-1.5"
                >
                  Select QA Team Leader
                </label>
                <select
                  id="qa-team-leader-dropdown"
                  value={selectedRosterLeaderEmail}
                  onChange={(e) => setSelectedRosterLeaderEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {rosterGroups.map((group) => (
                    <option key={group.leaderEmail} value={group.leaderEmail}>
                      {group.leaderName} ({getLeaderAccountsDisplay(group).join(", ")} · {group.specialists.length} Specialists)
                    </option>
                  ))}
                  <option value="ALL">
                    All Team Leaders ({rosterGroups.length})
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRosterLeaderEmail((prev) =>
                      prev === "ALL"
                        ? rosterGroups[0]?.leaderEmail || "ALL"
                        : "ALL"
                    )
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                >
                  {selectedRosterLeaderEmail === "ALL"
                    ? "Single Team Leader View"
                    : "Show All Team Leaders"}
                </button>
              </div>
            </div>

            {activeRosterGroup && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {activeRosterGroup.leaderName}
                  </span>{" "}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({activeRosterGroup.leaderEmail}) · {activeRosterGroup.roleTitle}
                  </span>
                </div>
                <div className="font-medium text-slate-700 dark:text-slate-300">
                  Accounts: {getLeaderAccountsDisplay(activeRosterGroup).join(", ")} ·{" "}
                  <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                    {activeRosterGroup.specialists.length} Specialists
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {visibleRosterGroups.map((group: QaTeamLeaderGroup) => {
                const accountsWithTempYakap = getLeaderAccountsDisplay(group);

                return (
                  <div
                    key={group.leaderEmail}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
                  >
                    {selectedRosterLeaderEmail === "ALL" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div>
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {group.leaderName}
                          </span>{" "}
                          <span className="text-xs text-slate-500">
                            ({group.leaderEmail})
                          </span>
                        </div>
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          Accounts: {accountsWithTempYakap.join(", ")} · {group.specialists.length} Specialists
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {group.specialists.map((spec) => (
                        <div
                          key={`${group.leaderEmail}-${spec.name}`}
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            handleOpenQaProfileModal({
                              name: spec.name,
                              account: spec.account,
                              email: spec.email,
                            })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              handleOpenQaProfileModal({
                                name: spec.name,
                                account: spec.account,
                                email: spec.email,
                              });
                            }
                          }}
                          className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-3 text-left hover:-translate-y-0.5 hover:border-indigo-500 hover:bg-indigo-50/80 dark:hover:bg-indigo-950/60 hover:ring-2 hover:ring-indigo-400/50 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-[0.99] transition cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition">
                              {spec.name}
                            </span>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleOpenQaProfileModal({
                                  name: spec.name,
                                  account: spec.account,
                                  email: spec.email,
                                });
                              }}
                              className="shrink-0 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 group-hover:border-indigo-500 group-hover:bg-indigo-600 group-hover:text-white hover:bg-indigo-700 transition cursor-pointer"
                            >
                              Profile
                            </button>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 mt-0.5 transition">
                            {spec.account}
                            {spec.subScope ? ` · ${spec.subScope}` : ""}
                          </div>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleOpenQaProfileModal({
                                name: spec.name,
                                account: spec.account,
                                email: spec.email,
                              });
                            }}
                            className="mt-1.5 inline-flex items-center text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-800 dark:group-hover:text-indigo-200 hover:underline transition cursor-pointer"
                          >
                            View QA Audits &amp; Responses →
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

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
                  Audit volume, priority distribution, finding categories, and account/agent compliance metrics.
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

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Per-Account &amp; Per-Agent Breakdown
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Audit counts, top &amp; category-level findings, and compliance rate by account or agent.
                  </p>
                </div>

                <div className="no-print-in-report flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1">
                    <button
                      type="button"
                      onClick={() => setBreakdownView("account")}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                        breakdownView === "account"
                          ? "bg-white dark:bg-slate-950 text-indigo-700 dark:text-indigo-400 shadow-2xs"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Per Account ({accountAndAgentBreakdown.byAccount.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownView("agent")}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                        breakdownView === "agent"
                          ? "bg-white dark:bg-slate-950 text-indigo-700 dark:text-indigo-400 shadow-2xs"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Per Agent ({accountAndAgentBreakdown.byAgent.length})
                    </button>
                  </div>

                  <select
                    aria-label="Filter breakdown by account"
                    value={breakdownAccountFilter}
                    onChange={(e) => setBreakdownAccountFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Accounts</option>
                    {ALL_QA_ACCOUNTS.map((acc) => (
                      <option key={acc} value={acc}>
                        {acc}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Select agent for breakdown"
                    value={breakdownAgentFilter}
                    onChange={(e) => {
                      const nextAgent = e.target.value;
                      setBreakdownAgentFilter(nextAgent);
                      if (nextAgent !== "ALL") {
                        setBreakdownView("agent");
                      }
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Agents ({agentFilterOptions.length})</option>
                    {agentFilterOptions.map((agent) => (
                      <option key={agent} value={agent}>
                        {agent}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter breakdown by finding category"
                    value={breakdownCategoryFilter}
                    onChange={(e) => setBreakdownCategoryFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Findings</option>
                    {categoryFilterOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  {(breakdownAccountFilter !== "ALL" ||
                    breakdownAgentFilter !== "ALL" ||
                    breakdownCategoryFilter !== "ALL") && (
                    <button
                      type="button"
                      onClick={() => {
                        setBreakdownAccountFilter("ALL");
                        setBreakdownAgentFilter("ALL");
                        setBreakdownCategoryFilter("ALL");
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {activeBreakdownRows.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No audit records match the active filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2">
                          {breakdownView === "account" ? "Account" : "Agent"}
                        </th>
                        {breakdownView === "agent" && (
                          <th className="px-3 py-2">Account</th>
                        )}
                        <th className="px-3 py-2">Top Finding</th>
                        <th className="px-3 py-2 text-right">Total</th>
                        <th className="px-3 py-2 text-right">Open</th>
                        {showInProgressColumn && (
                          <th className="px-3 py-2 text-right">In Progress</th>
                        )}
                        <th className="px-3 py-2 text-right">Closed</th>
                        <th className="px-3 py-2 text-right">High</th>
                        <th className="px-3 py-2">Finding Categories</th>
                        <th className="px-3 py-2 text-right">Compliance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activeBreakdownRows.map((row) => (
                        <tr
                          key={`${breakdownView}-${row.name}-${row.contextLabel}`}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-middle"
                        >
                          <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            {row.name}
                          </td>
                          {breakdownView === "agent" && (
                            <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {row.contextLabel}
                            </td>
                          )}
                          <td className="px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.topFinding}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {row.totalAudits}
                          </td>
                          <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                            {row.openCount}
                          </td>
                          {showInProgressColumn && (
                            <td className="px-3 py-2.5 text-right text-indigo-700 dark:text-indigo-400 whitespace-nowrap">
                              {row.inProgressCount}
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {row.closedCount}
                          </td>
                          <td className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {row.highCount}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300 min-w-[340px]">
                            <div className="flex flex-wrap gap-1">
                              {row.sortedCategories.map((cat) => (
                                <span
                                  key={cat.label}
                                  className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-200"
                                >
                                  <span className="font-semibold mr-1">{cat.label}</span>
                                  <span>
                                    {cat.count} ({cat.percent})
                                  </span>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {row.compliancePct}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="print-only-breakdown-block hidden pt-4 border-t border-slate-200 space-y-4">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                    Complete Per-Account Numeric Breakdown
                  </h4>
                  <table className="min-w-full divide-y divide-slate-200 text-left text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600">
                        <th className="px-2 py-1.5">Account</th>
                        <th className="px-2 py-1.5">Top Finding</th>
                        <th className="px-2 py-1.5 text-right">Total</th>
                        <th className="px-2 py-1.5 text-right">Open</th>
                        <th className="px-2 py-1.5 text-right">In Prog</th>
                        <th className="px-2 py-1.5 text-right">Closed</th>
                        <th className="px-2 py-1.5 text-right">High</th>
                        <th className="px-2 py-1.5">Finding Counts &amp; %</th>
                        <th className="px-2 py-1.5 text-right">Compliance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accountAndAgentBreakdown.byAccount.map((row) => (
                        <tr key={`pdf-acct-${row.name}`}>
                          <td className="px-2 py-1.5 font-semibold">{row.name}</td>
                          <td className="px-2 py-1.5">{row.topFinding}</td>
                          <td className="px-2 py-1.5 text-right font-bold">{row.totalAudits}</td>
                          <td className="px-2 py-1.5 text-right">{row.openCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.inProgressCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.closedCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.highCount}</td>
                          <td className="px-2 py-1.5">{row.categoryText}</td>
                          <td className="px-2 py-1.5 text-right font-semibold">{row.compliancePct}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                    Complete Per-Agent Numeric Breakdown
                  </h4>
                  <table className="min-w-full divide-y divide-slate-200 text-left text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600">
                        <th className="px-2 py-1.5">Agent</th>
                        <th className="px-2 py-1.5">Account</th>
                        <th className="px-2 py-1.5">Top Finding</th>
                        <th className="px-2 py-1.5 text-right">Total</th>
                        <th className="px-2 py-1.5 text-right">Open</th>
                        <th className="px-2 py-1.5 text-right">In Prog</th>
                        <th className="px-2 py-1.5 text-right">Closed</th>
                        <th className="px-2 py-1.5 text-right">High</th>
                        <th className="px-2 py-1.5">Finding Counts &amp; %</th>
                        <th className="px-2 py-1.5 text-right">Compliance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accountAndAgentBreakdown.byAgent.map((row) => (
                        <tr key={`pdf-agent-${row.name}-${row.contextLabel}`}>
                          <td className="px-2 py-1.5 font-semibold">{row.name}</td>
                          <td className="px-2 py-1.5">{row.contextLabel}</td>
                          <td className="px-2 py-1.5">{row.topFinding}</td>
                          <td className="px-2 py-1.5 text-right font-bold">{row.totalAudits}</td>
                          <td className="px-2 py-1.5 text-right">{row.openCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.inProgressCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.closedCount}</td>
                          <td className="px-2 py-1.5 text-right">{row.highCount}</td>
                          <td className="px-2 py-1.5">{row.categoryText}</td>
                          <td className="px-2 py-1.5 text-right font-semibold">{row.compliancePct}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {isQaProfileModalOpen && selectedQaProfileName && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`QA Profile for ${selectedQaProfileName}`}
          onClick={handleCloseQaProfileModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="max-h-[88vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  QA Profile · Personal Audits, Responses &amp; Logs
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {selectedQaProfileName}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {(selectedQaProfileEmail || selectedQaMeta?.email) ? (
                    <>
                      <span>{selectedQaProfileEmail || selectedQaMeta?.email}</span>
                      {" · "}
                    </>
                  ) : null}
                  <span>
                    {selectedQaAccount ||
                      selectedQaMeta?.accounts.join(", ") ||
                      "QA Roster"}
                  </span>
                  {selectedQaMeta?.subScope ? ` · ${selectedQaMeta.subScope}` : ""}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Showing audits, trainer responses by ticket status, and logs dedicated to {selectedQaProfileName}.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseQaProfileModal}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Dedicated QA Audits
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {selectedQaAudits.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Dedicated QA Logs
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {selectedQaLogs.length}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Audit History &amp; Trainer Responses ({selectedQaAudits.length})
              </h3>
              {selectedQaAudits.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-sm font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  No personal audits logged yet for {selectedQaProfileName}.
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
                Dedicated Logs ({selectedQaLogs.length})
              </h3>
              {selectedQaLogs.length === 0 ? (
                <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  No logs dedicated to {selectedQaProfileName} yet.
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
          </div>
        </div>
      )}
    </div>
  );
}