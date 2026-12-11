export type PulseNotifyEventType =
  | "ticket_created"
  | "ticket_acknowledged"
  | "coaching_logged"
  | "coaching_redone"
  | "ticket_reopened"
  | "manager_review"
  | "ticket_validated";

export interface PulseNotifyPayload {
  eventType: PulseNotifyEventType;
  ticketId: string;
  account: string;
  agentName: string;
  agentId?: string;
  priorityLevel?: string;
  actorName: string;
  actorRole: string;
  qaEmail?: string;
  actorEmail?: string;
  headline: string;
  summary: string;
  details?: Record<string, string | number | boolean | null | undefined>;
  targetPath?: string;
  actionButtonLabel?: string;
}

export async function notifyPulseEvent(
  payload: PulseNotifyPayload
): Promise<void> {
  try {
    await fetch("/api/pulse-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn("Pulse notification dispatch skipped or failed:", err);
  }
}
