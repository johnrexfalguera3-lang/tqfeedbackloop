"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { DirectoryProfileRecord } from "@/lib/accountDirectory";

interface DirectoryProfilesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfilesUpdated?: (profiles: DirectoryProfileRecord[]) => void;
}

const AVAILABLE_ACCOUNTS = [
  "AMC",
  "Amber",
  "Collections",
  "Healthway",
  "Lazada PSC",
  "Miravia",
  "PhilCare",
  "SPAVI",
  "Sroci",
  "TMC",
  "Watsons",
  "Yakap",
  "Alaska",
];

export function DirectoryProfilesModal({
  isOpen,
  onClose,
  onProfilesUpdated,
}: DirectoryProfilesModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const [profiles, setProfiles] = useState<DirectoryProfileRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [roleFilter, setRoleFilter] =
    useState<"all" | "trainer" | "qa" | "management">("all");
  const [search, setSearch] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleCategory, setRoleCategory] =
    useState<"trainer" | "qa" | "management">("trainer");
  const [jobTitle, setJobTitle] = useState("Trainer");
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>(["SPAVI"]);
  const [subScope, setSubScope] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("pulse_directory_profiles")
      .select("id, full_name, email, role_category, job_title, accounts, sub_scope, is_active")
      .eq("is_active", true)
      .order("role_category", { ascending: true })
      .order("full_name", { ascending: true });

    if (!error && data) {
      const list = data as DirectoryProfileRecord[];
      setProfiles(list);
      onProfilesUpdated?.(list);
    }
    setLoading(false);
  }, [onProfilesUpdated, supabase]);

  useEffect(() => {
    if (isOpen) {
      void loadProfiles();
      setFeedback(null);
    }
  }, [isOpen, loadProfiles]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const toggleAccount = (account: string) => {
    setSelectedAccounts((previous) =>
      previous.includes(account)
        ? previous.filter((item) => item !== account)
        : [...previous, account]
    );
  };

  const handleAddProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!fullName.trim()) {
      setFeedback("Please enter a full name.");
      return;
    }
    if (selectedAccounts.length === 0) {
      setFeedback("Select at least one account.");
      return;
    }

    setSaving(true);
    setFeedback(null);
    const { error } = await supabase.from("pulse_directory_profiles").insert({
      full_name: fullName.trim(),
      email: email.trim() || null,
      role_category: roleCategory,
      job_title: jobTitle.trim() || roleCategory,
      accounts: selectedAccounts,
      sub_scope: subScope.trim() || null,
      is_active: true,
    });
    setSaving(false);

    if (error) {
      setFeedback(`Could not save profile: ${error.message}`);
      return;
    }

    setFullName("");
    setEmail("");
    setSubScope("");
    setFeedback("Profile saved to Supabase directory.");
    await loadProfiles();
  };

  const filteredProfiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return profiles.filter((profile) => {
      const matchesRole =
        roleFilter === "all" || profile.role_category === roleFilter;
      const matchesQuery =
        !query ||
        profile.full_name.toLowerCase().includes(query) ||
        (profile.email || "").toLowerCase().includes(query) ||
        profile.job_title.toLowerCase().includes(query) ||
        profile.accounts.some((account) => account.toLowerCase().includes(query));
      return matchesRole && matchesQuery;
    });
  }, [profiles, roleFilter, search]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-4xl space-y-6 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Pulse Directory
            </p>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Trainers, QA &amp; Management Profiles
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live profiles from <code>pulse_directory_profiles</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>

        <form
          onSubmit={handleAddProfile}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Add Directory Profile
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              placeholder="Full Name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <select
              value={roleCategory}
              onChange={(event) => {
                const nextRole = event.target.value as "trainer" | "qa" | "management";
                setRoleCategory(nextRole);
                setJobTitle(
                  nextRole === "trainer"
                    ? "Trainer"
                    : nextRole === "qa"
                      ? "QA Specialist"
                      : "Training Manager"
                );
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="trainer">Trainer</option>
              <option value="qa">QA</option>
              <option value="management">Management</option>
            </select>
            <input
              type="text"
              placeholder="Job Title"
              value={jobTitle}
              onChange={(event) => setJobTitle(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {AVAILABLE_ACCOUNTS.map((account) => {
              const active = selectedAccounts.includes(account);
              return (
                <button
                  key={account}
                  type="button"
                  onClick={() => toggleAccount(account)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {account}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              placeholder="Sub-scope / notes"
              value={subScope}
              onChange={(event) => setSubScope(event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:w-72 dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </div>
          {feedback && (
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
              {feedback}
            </p>
          )}
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(["all", "trainer", "qa", "management"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRoleFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  roleFilter === tab
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {tab === "all" ? `All (${profiles.length})` : tab}
              </button>
            ))}
          </div>
          <input
            type="text"
            placeholder="Search name, account, or email..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:w-64 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Loading directory profiles...</p>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {filteredProfiles.map((person, index) => (
              <div
                key={person.id ?? `${person.full_name}-${index}`}
                className="flex flex-col gap-2 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:bg-slate-900"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {person.full_name}
                    </span>
                    <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                      {person.role_category}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {person.job_title}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {person.email || "No email on file"}
                    {person.sub_scope ? ` · ${person.sub_scope}` : ""}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {person.accounts.map((account) => (
                    <span
                      key={account}
                      className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {account}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
