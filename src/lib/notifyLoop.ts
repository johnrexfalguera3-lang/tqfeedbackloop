import {
  evaluateCommsFlow,
  shouldSuppressDuplicateBell,
  type ScopedRecipient,
} from "@/lib/commsFlowPolicy";

export type PulseEventType =
  | "ticket_created"
  | "ticket_acknowledged"
  | "coaching_logged"
  | "coaching_redone"
  | "ticket_reopened"
  | "manager_review"
  | "ticket_forwarded_to_qa"
  | "coaching_forwarded_to_qa"
  | "intervention_required"
  | "ticket_closed";

export interface PulseMentionTarget {
  name?: string;
  email?: string;
  role?: string;
  aadObjectId?: string;
  userPrincipalName?: string;
}

export interface NotifyPulseEventPayload {
  eventType: PulseEventType;
  ticketId: string;
  account: string;
  agentName: string;
  agentId?: string;
  priorityLevel?: string;
  actorName: string;
  actorRole: string;
  actorEmail?: string;
  assignedQaEmail?: string;
  assignedTrainerEmail?: string;
  isTrainingManagerFlow?: boolean;
  includeQaManagerOnBell?: boolean;
  mentions?: PulseMentionTarget[];
  headline: string;
  summary: string;
  details?: Record<string, string>;
  targetPath: string;
  focusAction?: string;
  actionButtonLabel: string;
}

/** Backward-compatible alias for route handlers importing PulseNotifyEventInput */
export type PulseNotifyEventInput = NotifyPulseEventPayload;

export interface NotifyPulseEventResult {
  dispatched: boolean;
  suppressed: boolean;
  reason?: string;
  recipients: ScopedRecipient[];
}

export async function notifyPulseEvent(
  payload: NotifyPulseEventPayload
): Promise<NotifyPulseEventResult> {
  const safeRecipients: ScopedRecipient[] = [];

  try {
    if (!payload || !payload.eventType || !payload.ticketId) {
      return {
        dispatched: false,
        suppressed: true,
        reason: "Invalid notification payload.",
        recipients: safeRecipients,
      };
    }

    const policy = evaluateCommsFlow({
      eventType: payload.eventType,
      account: payload.account,
      actorEmail: payload.actorEmail,
      actorRole: payload.actorRole,
      assignedQaEmail: payload.assignedQaEmail,
      assignedTrainerEmail: payload.assignedTrainerEmail,
      isTrainingManagerFlow: payload.isTrainingManagerFlow,
      includeQaManagerOnBell: payload.includeQaManagerOnBell,
    });

    if (!policy.allowed) {
      return {
        dispatched: false,
        suppressed: true,
        reason: policy.suppressedReason || "Blocked by comms flow policy.",
        recipients: safeRecipients,
      };
    }

    const recipientKey = policy.recipients
      .map((r) => `${r.channel}:${r.email}`)
      .sort()
      .join("|");
    const dedupeKey = `${payload.eventType}::${payload.ticketId}::${policy.normalizedAccount}::${recipientKey}`;

    if (shouldSuppressDuplicateBell(dedupeKey)) {
      return {
        dispatched: false,
        suppressed: true,
        reason: "Duplicate notification suppressed within dedupe window.",
        recipients: policy.recipients,
      };
    }

    const webhookUrl = process.env.NEXT_PUBLIC_PULSE_NOTIFY_WEBHOOK_URL;
    if (!webhookUrl) {
      return {
        dispatched: false,
        suppressed: true,
        reason: "No webhook URL configured.",
        recipients: policy.recipients,
      };
    }

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId =
      controller && typeof setTimeout !== "undefined"
        ? setTimeout(() => controller.abort(), 8000)
        : null;

    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller?.signal,
        body: JSON.stringify({
          ...payload,
          account: policy.normalizedAccount || payload.account,
          scopedRecipients: policy.recipients,
          sentAt: new Date().toISOString(),
        }),
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    return {
      dispatched: true,
      suppressed: false,
      recipients: policy.recipients,
    };
  } catch (err) {
    console.error("Failed to dispatch Pulse notification event:", err);
    return {
      dispatched: false,
      suppressed: false,
      reason: "Dispatch error caught safely.",
      recipients: safeRecipients,
    };
  }
}