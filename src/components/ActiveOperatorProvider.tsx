"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { DirectoryProfileRecord } from "@/lib/accountDirectory";

interface ActiveOperatorContextValue {
  authUserId: string | null;
  authEmail: string | null;
  matchingProfiles: DirectoryProfileRecord[];
  activeOperator: DirectoryProfileRecord | null;
  actorKey: string | null;
  openPicker: () => void;
  selectOperator: (profile: DirectoryProfileRecord) => void;
}

const ActiveOperatorContext = createContext<ActiveOperatorContextValue>({
  authUserId: null,
  authEmail: null,
  matchingProfiles: [],
  activeOperator: null,
  actorKey: null,
  openPicker: () => {},
  selectOperator: () => {},
});

const STORAGE_KEY = "pulse_active_operator_v1";

export function ActiveOperatorProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [matchingProfiles, setMatchingProfiles] = useState<
    DirectoryProfileRecord[]
  >([]);
  const [activeOperator, setActiveOperator] =
    useState<DirectoryProfileRecord | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const loadSessionProfiles = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;
    if (!user) return;

    setAuthUserId(user.id);
    setAuthEmail(user.email ?? null);
    const emailLower = (user.email || "").trim().toLowerCase();

    const { data: rows } = await supabase
      .from("pulse_directory_profiles")
      .select(
        "id, full_name, email, role_category, job_title, accounts, sub_scope, is_active"
      )
      .eq("is_active", true)
      .ilike("email", emailLower)
      .order("full_name", { ascending: true });

    const matches = (rows || []) as DirectoryProfileRecord[];
    setMatchingProfiles(matches);

    const savedRaw = window.sessionStorage.getItem(STORAGE_KEY);
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw) as DirectoryProfileRecord;
        const stillValid = matches.find((profile) => profile.id === parsed.id);
        if (stillValid) {
          setActiveOperator(stillValid);
          return;
        }
      } catch {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    }

    if (matches.length === 1) {
      setActiveOperator(matches[0]);
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(matches[0]));
    } else if (matches.length > 1) {
      setPickerOpen(true);
    }
  }, [supabase]);

  useEffect(() => {
    void loadSessionProfiles();
  }, [loadSessionProfiles]);

  const selectOperator = useCallback((profile: DirectoryProfileRecord) => {
    setActiveOperator(profile);
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    setPickerOpen(false);
  }, []);

  const actorKey =
    authUserId && activeOperator?.id
      ? `${authUserId}:${activeOperator.id}`
      : authUserId;

  return (
    <ActiveOperatorContext.Provider
      value={{
        authUserId,
        authEmail,
        matchingProfiles,
        activeOperator,
        actorKey,
        openPicker: () => setPickerOpen(true),
        selectOperator,
      }}
    >
      {children}
      {pickerOpen && matchingProfiles.length > 0 && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Shared Account Profile ({authEmail})
              </p>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Select Your Profile
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose your name so activity and notification read states remain separate.
              </p>
            </div>
            <div className="grid max-h-72 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {matchingProfiles.map((person) => {
                const isSelected = activeOperator?.id === person.id;
                return (
                  <button
                    key={person.id ?? person.full_name}
                    type="button"
                    onClick={() => selectOperator(person)}
                    className={`rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60"
                        : "border-slate-200 hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {person.full_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {person.job_title}
                      {person.sub_scope ? ` · ${person.sub_scope}` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </ActiveOperatorContext.Provider>
  );
}

export function useActiveOperator() {
  return useContext(ActiveOperatorContext);
}
