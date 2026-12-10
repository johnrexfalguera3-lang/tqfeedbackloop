"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  NewQaAuditTicketInput,
  QaAuditIntakeForm,
} from "@/components/QaAuditIntakeForm";
import {
  ACCOUNT_CODE,
  AccountName,
  AgentTenure,
  IssueCategory,
  PriorityLevel,
  QaAuditTicket,
  TicketStatus,
  TriggerSource,
  formatOptionBTicketId,
} from "@/types/qaTicket";

const CODE_TO_ACCOUNT: Record<string, AccountName> = {
  SPAVI: "SPAVI",
  LAZ: "Lazada",
  WTSN: "Watsons",
  HW: "Healthway",
  PHC: "Philcare",
  ALK: "Alaska",
  AMB: "Amber",
  MRV: "Miravia",
};

interface DbTicketRow {
  ticket_id: string;
  account_code: string;
  agent_name: string;
  agent_id: string;
  agent_tenure: string;
  trigger_source: string;
  issue_category: string;
  priority_level: string;
  call_reference: string | null;
  qa_notes: string;
  ticket_status: string;
  unclosed_reason: string | null;
  created_at: string;
}

function mapRowToTicket(row: DbTicketRow): QaAuditTicket {
  return {
    ticketId: row.ticket_id,
    account: CODE_TO_ACCOUNT[row.account_code] ?? "SPAVI",
    agentName: row.agent_name,
    agentId: row.agent_id,
    agentTenure: row.agent_tenure === "Trainee" ? "Trainee" : "Regular",
    triggerSource: row.trigger_source as TriggerSource,
    issueCategory: row.issue_category as IssueCategory,
    priorityLevel: row.priority_level as PriorityLevel,
    callReference: row.call_reference || "N/A",
    qaNotes: row.qa_notes,
    ticketStatus: row.ticket_status as TicketStatus,
    unclosedReason: row.unclosed_reason || "",
    createdAt: row.created_at,
  };
}

export default function DashboardIntakePage() {
  const supabase = useMemo(() => createClient(), []);
  const [tickets, setTickets] = useState<QaAuditTicket[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("qa_audit_tickets")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      setTickets((data as DbTicketRow[]).map(mapRowToTicket));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleSubmitTicket = async (
    input: NewQaAuditTicketInput
  ): Promise<QaAuditTicket> => {
    const year = new Date().getFullYear();
    const prefix = ACCOUNT_CODE[input.account];
    const pattern = `${prefix}-${year}-%`;

    const { data: existing, error: seqError } = await supabase
      .from("qa_audit_tickets")
      .select("ticket_id")
      .like("ticket_id", pattern);

    if (seqError) {
      throw new Error(seqError.message);
    }

    let maxSeq = 0;
    for (const item of existing ?? []) {
      const parts = String(item.ticket_id).split("-");
      const num = parseInt(parts[2] || "0", 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }

    const ticketId = formatOptionBTicketId(input.account, maxSeq + 1, year);
    const createdAt = new Date().toISOString();

    const { error: insertError } = await supabase
      .from("qa_audit_tickets")
      .insert({
        ticket_id: ticketId,
        account_code: prefix,
        agent_name: input.agentName,
        agent_id: input.agentId,
        agent_tenure: input.agentTenure,
        trigger_source: input.triggerSource,
        issue_category: input.issueCategory,
        priority_level: input.priorityLevel,
        call_reference: input.callReference,
        qa_notes: input.qaNotes,
        ticket_status: input.ticketStatus,
        unclosed_reason: input.unclosedReason || null,
        created_at: createdAt,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }

    const createdTicket: QaAuditTicket = {
      ...input,
      ticketId,
      createdAt,
    };

    setTickets((prev) => [createdTicket, ...prev]);
    return createdTicket;
  };

  return (
    <main className="p-6 space-y-6">
      <h1>QA Training Feedback Loop — Audit Intake</h1>

      <QaAuditIntakeForm onSubmitTicket={handleSubmitTicket} />

      <section>
        <h2>Saved Tickets ({tickets.length})</h2>
        {loading ? (
          <p>Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <p>No tickets logged yet.</p>
        ) : (
          <ul>
            {tickets.map((t) => (
              <li key={t.ticketId}>
                <strong>{t.ticketId}</strong> | {t.account} | {t.agentName} (
                {t.agentId} · {t.agentTenure}) | {t.priorityLevel} |{" "}
                {t.issueCategory} | Call Ref: {t.callReference} | Status:{" "}
                {t.ticketStatus}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}