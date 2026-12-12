"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export interface UniversalActivityNotification {
  id: string;
  ticketId: string;
  account: string;
  actorName: string;
  actorRole?: string;
  category:
    | "Audit Created"
    | "Coaching Update"
    | "Review Action"
    | "Intervention"
    | "Reopen"
    | "Request / Update";
  title: string;
  detail: string;
  createdAt: string;
  targetPath?: string;
}

interface UniversalNotificationBellProps {
  activities: UniversalActivityNotification[];
  defaultPath?: string;
}

function BellIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function UniversalNotificationBell({
  activities,
  defaultPath = "/dashboard/intake",
}: UniversalNotificationBellProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});

  const unreadCount = useMemo(
    () => activities.filter((item) => !readIds[item.id]).length,
    [activities, readIds]
  );

  const handleToggleRead = (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setReadIds((previous) => ({ ...previous, [id]: !previous[id] }));
  };

  const handleOpenItem = (item: UniversalActivityNotification) => {
    setReadIds((previous) => ({ ...previous, [item.id]: true }));
    setOpen(false);
    const basePath = item.targetPath || defaultPath;
    const separator = basePath.includes("?") ? "&" : "?";
    router.push(
      `${basePath}${separator}ticket=${encodeURIComponent(item.ticketId)}`
    );
  };

  return (
    <div className="relative flex flex-col items-end">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-label="Universal Notifications"
        title="Universal Notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50"
      >
        <BellIcon className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Universal Activity Notifications"
          className="absolute top-11 right-0 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <div className="text-xs font-bold text-slate-900">
                Universal Notifications ({unreadCount} unread)
              </div>
              <div className="text-[11px] text-slate-500">
                All user activities, requests &amp; ticket updates
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications popover"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100"
            >
              x
            </button>
          </div>

          <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {activities.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No activity notifications yet.
              </p>
            ) : (
              activities.map((item) => {
                const isRead = Boolean(readIds[item.id]);
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 text-xs transition ${
                      isRead
                        ? "border-slate-200 bg-slate-50/70 text-slate-600"
                        : "border-indigo-200 bg-indigo-50/40 text-slate-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="text-left font-bold text-indigo-700 hover:underline"
                      >
                        {item.title}
                      </button>
                      <button
                        type="button"
                        onClick={(event) =>
                          handleToggleRead(item.id, event)
                        }
                        className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {isRead ? "Mark Unread" : "Mark Read"}
                      </button>
                    </div>
                    <div className="mt-1 text-[10px] font-semibold text-slate-500">
                      {item.category} · {item.actorName}
                      {item.actorRole ? ` (${item.actorRole})` : ""} ·{" "}
                      {item.account}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {item.detail}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
