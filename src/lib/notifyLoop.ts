export type PulseNotifyEventType =
  | "ticket_created"
  | "ticket_acknowledged"
  | "coaching_logged"
  | "coaching_redone"
  | "manager_review"
  | "coaching_forwarded_to_qa"
  | "coaching_validated"
  | "intervention_required"
  | "ticket_closed"
  | "ticket_reopened";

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
  focusAction?: string;
  actionButtonLabel?: string;
}

function defaultTargetForEvent(eventType: PulseNotifyEventType): {
  targetPath: string;
  focusAction: string;
  actionButtonLabel: string;
} {
  switch (eventType) {
    case "ticket_created":
    case "ticket_reopened":
      return {
        targetPath: "/dashboard/coaching",
        focusAction: "acknowledge",
        actionButtonLabel: "Open Audit / Acknowledge Audit",
      };
    case "ticket_acknowledged":
    case "coaching_logged":
    case "coaching_redone":
      return {
        targetPath: "/dashboard/review",
        focusAction: "review",
        actionButtonLabel: "Review Trainer Coaching Log",
      };
    case "manager_review":
      return {
        targetPath: "/dashboard/coaching",
        focusAction: "forward-qa",
        actionButtonLabel: "Open Coaching Log & Forward to QA",
      };
    case "coaching_forwarded_to_qa":
      return {
        targetPath: "/dashboard/intake",
        focusAction: "validate",
        actionButtonLabel: "Validate Coaching Log in Pulse",
      };
    case "intervention_required":
      return {
        targetPath: "/dashboard/coaching",
        focusAction: "intervention",
        actionButtonLabel: "Coordinate Intervention in Pulse",
      };
    case "ticket_closed":
    case "coaching_validated":
    default:
      return {
        targetPath: "/dashboard/intake",
        focusAction: "ticket",
        actionButtonLabel: "View Ticket in Pulse",
      };
  }
}

export async function notifyPulseEvent(payload: PulseNotifyPayload): Promise<{
  ok: boolean;
  teamsSent?: boolean;
  emailSent?: boolean;
  error?: string;
}> {
  const defaults = defaultTargetForEvent(payload.eventType);
  const enrichedPayload: PulseNotifyPayload = {
    ...payload,
    targetPath: payload.targetPath || defaults.targetPath,
    focusAction: payload.focusAction || defaults.focusAction,
    actionButtonLabel: payload.actionButtonLabel || defaults.actionButtonLabel,
  };

  try {
    const res = await fetch("/api/pulse-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(enrichedPayload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Notification request failed (${res.status})`,
      };
    }
    return data;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Pulse notification failed",
    };
  }
}
