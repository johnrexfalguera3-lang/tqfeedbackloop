import { createClient } from "@/lib/supabase/client";
import { notifyPulseEvent } from "@/lib/notifyLoop";

export async function reopenTicketWithIntervention(params: {
  ticketId: string;
  account: string;
  agentName: string;
  agentId?: string;
  priorityLevel?: string;
  actorName: string;
  actorEmail?: string | null;
  actorRole: "qa" | "trainer" | "management";
  reason: string;
  interventionRequired: boolean;
  interventionOwnerRole?: "qa" | "trainer";
  interventionAssigneeName?: string;
}) {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("reopen_ticket_for_infraction", {
    p_ticket_id: params.ticketId,
    p_actor_name: params.actorName,
    p_actor_email: params.actorEmail ?? null,
    p_actor_role: params.actorRole,
    p_reason: params.reason,
    p_intervention_required: params.interventionRequired,
    p_intervention_owner_role: params.interventionRequired ? params.interventionOwnerRole ?? "trainer" : null,
    p_intervention_assignee_name: params.interventionRequired ? params.interventionAssigneeName ?? params.actorName : null,
  });
  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  const reopenCount = row?.new_reopen_count ?? 1;
  const interventionNum = row?.new_intervention_number ?? 0;
  const owner = params.interventionOwnerRole?.toUpperCase();
  const statusBadge = params.interventionRequired
    ? `Reopened (#${reopenCount}) · Intervention #${interventionNum} (${owner})`
    : `Reopened (#${reopenCount})`;

  await supabase.from("qa_notifications").insert([
    { ticket_id: params.ticketId, coaching_status: statusBadge, message: `${params.actorName} reopened ${params.ticketId} (#${reopenCount}) for ${params.agentName}: ${params.reason}`, target_role: "trainer", actor_name: params.actorName, is_read: false },
    { ticket_id: params.ticketId, coaching_status: statusBadge, message: `${params.actorName} reopened ${params.ticketId} (#${reopenCount}) for ${params.agentName}: ${params.reason}`, target_role: "qa", actor_name: params.actorName, is_read: false },
  ]);

  await notifyPulseEvent({
    eventType: "ticket_reopened",
    ticketId: params.ticketId,
    account: params.account,
    agentName: params.agentName,
    agentId: params.agentId,
    priorityLevel: params.priorityLevel,
    actorName: params.actorName,
    actorRole: params.actorRole.toUpperCase(),
    headline: `Ticket Reopened (#${reopenCount}): ${params.ticketId}`,
    summary: params.reason,
    details: {
      "Reopen #": String(reopenCount),
      "Intervention Needed": params.interventionRequired ? "Yes" : "No",
      "Intervention Owner": params.interventionRequired ? `${params.interventionAssigneeName || params.interventionOwnerRole} (${params.interventionOwnerRole})` : "N/A",
    },
    targetPath: params.interventionOwnerRole === "qa" ? "/dashboard/intake" : "/dashboard/coaching",
    actionButtonLabel: "Open Reopened Ticket",
  });

  return { reopenCount, interventionNum };
}

export async function logFollowUpOrCompleteIntervention(params: {
  ticketId: string;
  account: string;
  agentName: string;
  reopenOccurrence: number;
  actorName: string;
  actorRole: "qa" | "trainer";
  reopenedByName?: string | null;
  reopenedByRole?: string | null;
  notes: string;
  markCompleted: boolean;
}) {
  const supabase = createClient();
  const { data: existing } = await supabase
    .from("ticket_intervention_logs")
    .select("entry_type, sequence_number")
    .eq("ticket_id", params.ticketId);
  const entryType = params.markCompleted ? "INTERVENTION_COMPLETED" : "FOLLOW_UP";
  const sameTypeCount =
    ((existing ?? []) as Array<{ entry_type: string }>).filter(
      (row) => row.entry_type === entryType
    ).length + 1;
  const { error: logErr } = await supabase.from("ticket_intervention_logs").insert({
    ticket_id: params.ticketId,
    account: params.account,
    reopen_occurrence: params.reopenOccurrence,
    entry_type: entryType,
    sequence_number: sameTypeCount,
    assigned_role: params.actorRole,
    actor_name: params.actorName,
    actor_role: params.actorRole,
    recipient_name: params.reopenedByName ?? null,
    recipient_role: params.reopenedByRole ?? null,
    notes: params.notes.trim(),
  });
  if (logErr) throw logErr;

  if (params.markCompleted) {
    await supabase
      .from("qa_audit_tickets")
      .update({
        intervention_status: "Completed",
        intervention_completed_at: new Date().toISOString(),
        intervention_completed_by: params.actorName,
        intervention_summary: params.notes.trim(),
      })
      .eq("ticket_id", params.ticketId);
  }

  const label = params.markCompleted ? `Intervention #${sameTypeCount} Completed` : `Follow-Up #${sameTypeCount} Logged`;
  const targetRole =
    params.reopenedByRole === "qa" || params.reopenedByRole === "trainer"
      ? params.reopenedByRole
      : params.actorRole === "trainer" ? "qa" : "trainer";
  await supabase.from("qa_notifications").insert({
    ticket_id: params.ticketId,
    coaching_status: `${label} · Ready for Closure Review`,
    message: `${params.actorName} (${params.actorRole.toUpperCase()}) recorded ${label} on ${params.ticketId} and updated ${params.reopenedByName || "reopener"}: ${params.notes.trim()}`,
    target_role: targetRole,
    actor_name: params.actorName,
    is_read: false,
  });

  return { entryType, sequenceNumber: sameTypeCount };
}
