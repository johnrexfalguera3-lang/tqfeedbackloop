export interface PulseNotifyEventInput {
  eventType:
    | "ticket_created"
    | "ticket_acknowledged"
    | "coaching_logged"
    | "coaching_redone"
    | "manager_review"
    | "coaching_forwarded_to_qa"
    | "intervention_required"
    | "ticket_closed"
    | "ticket_reopened";
  ticketId: string;
  account: string;
  agentName: string;
  agentId?: string;
  priorityLevel?: string;
  actorName: string;
  actorRole: string;
  headline: string;
  summary: string;
  details?: Record<string, string>;
  targetPath?: string;
  focusAction?: string;
  actionButtonLabel?: string;
  recipients?: {
    to?: string[];
    cc?: string[];
  };
}

export async function notifyPulseEvent(
  payload: PulseNotifyEventInput
): Promise<{ ok: boolean; teamsSent?: boolean; teamsError?: string | null }> {
  try {
    const res = await fetch("/api/pulse-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({ ok: res.ok }));
    return {
      ok: Boolean(res.ok && data?.ok !== false),
      teamsSent: Boolean(data?.teamsSent),
      teamsError: data?.teamsError ?? null,
    };
  } catch (error) {
    return {
      ok: false,
      teamsSent: false,
      teamsError:
        error instanceof Error ? error.message : "Network error calling /api/pulse-notify",
    };
  }
}