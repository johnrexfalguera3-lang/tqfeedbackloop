"use client";

import React, { useState } from "react";
import { QaAuditIntakeForm } from "@/components/QaAuditIntakeForm";
import { AccountName, QaAuditTicket } from "@/types/qaTicket";

export default function DashboardPage() {
  const [tickets, setTickets] = useState<QaAuditTicket[]>([]);
  const [sequences, setSequences] = useState<Record<string, number>>({});

  const getNextSequence = (account: AccountName, year: number) => {
    const key = `${account}-${year}`;
    const next = (sequences[key] || 0) + 1;
    setSequences((prev) => ({ ...prev, [key]: next }));
    return next;
  };

  const handleSubmitTicket = (ticket: QaAuditTicket) => {
    setTickets((prev) => [ticket, ...prev]);
  };

  return (
    <main className="p-6 space-y-6">
      <h1>QA Training Feedback Loop — Dashboard & Intake</h1>

      <QaAuditIntakeForm
        onSubmitTicket={handleSubmitTicket}
        getNextSequence={getNextSequence}
      />

      {tickets.length > 0 && (
        <section>
          <h2>Created Tickets ({tickets.length})</h2>
          <ul>
            {tickets.map((t) => (
              <li key={t.ticketId}>
                <strong>{t.ticketId}</strong> | {t.account} | {t.agentName} ({t.agentId} · {t.agentTenure}) | {t.priorityLevel} | {t.issueCategory} | Call Ref: {t.callReference}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}