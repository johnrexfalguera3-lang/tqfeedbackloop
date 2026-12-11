import { NextRequest, NextResponse } from "next/server";

interface PulseNotifyBody {
  eventType?: string;
  ticketId?: string;
  account?: string;
  agentName?: string;
  agentId?: string;
  priorityLevel?: string;
  actorName?: string;
  actorRole?: string;
  headline?: string;
  summary?: string;
  details?: Record<string, string | number | boolean | null | undefined>;
  targetPath?: string;
  focusAction?: string;
  actionButtonLabel?: string;
  recipients?: {
    to?: string[];
    cc?: string[];
  };
}

function cleanText(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  return String(value).replace(/\r?\n+/g, " ").trim() || fallback;
}

function buildActionUrl(req: NextRequest, body: PulseNotifyBody): string {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    req.nextUrl.origin ||
    "http://localhost:3000";
  const basePath = cleanText(body.targetPath, "/dashboard/coaching");
  const url = new URL(basePath, origin);

  const ticketId = cleanText(body.ticketId);
  const focusAction = cleanText(body.focusAction);

  if (ticketId) {
    url.searchParams.set("ticket", ticketId);
  }
  if (focusAction) {
    url.searchParams.set("focus", focusAction);
  }
  return url.toString();
}

export async function POST(req: NextRequest) {
  let body: PulseNotifyBody = {};
  try {
    const raw = await req.json();
    if (raw && typeof raw === "object") {
      body = raw as PulseNotifyBody;
    }
  } catch {
    return NextResponse.json(
      {
        ok: false,
        teamsSent: false,
        teamsError: "Invalid JSON payload sent to /api/pulse-notify",
      },
      { status: 400 }
    );
  }

  const webhookUrl = process.env.TEAMS_TQ_FEEDBACK_WEBHOOK_URL?.trim();
  const actionUrl = buildActionUrl(req, body);
  const actionLabel = cleanText(body.actionButtonLabel, "Open in Pulse");
  const ticketId = cleanText(body.ticketId);
  const eventType = cleanText(body.eventType, "Pulse Update");
  const headline = cleanText(
    body.headline,
    `${eventType}${ticketId ? ` (${ticketId})` : ""}`
  );
  const summary = cleanText(
    body.summary,
    "Activity logged in Pulse TQ Feedback Loop."
  );

  const rawFacts: Array<{ title: string; value: string } | null> = [
    ticketId ? { title: "Ticket ID", value: ticketId } : null,
    cleanText(body.account)
      ? { title: "Account", value: cleanText(body.account) }
      : null,
    cleanText(body.agentName)
      ? {
          title: "Agent",
          value: cleanText(body.agentId)
            ? `${cleanText(body.agentName)} (${cleanText(body.agentId)})`
            : cleanText(body.agentName),
        }
      : null,
    cleanText(body.priorityLevel)
      ? { title: "Priority", value: cleanText(body.priorityLevel) }
      : null,
    cleanText(body.actorName)
      ? {
          title: "Actor",
          value: cleanText(body.actorRole)
            ? `${cleanText(body.actorName)} (${cleanText(body.actorRole)})`
            : cleanText(body.actorName),
        }
      : null,
    ...Object.entries(body.details || {}).map(([key, val]) => {
      const k = cleanText(key);
      const v = cleanText(val);
      return k && v ? { title: k, value: v } : null;
    }),
  ];

  const factItems = rawFacts.filter(
    (item): item is { title: string; value: string } => item !== null
  );

  const adaptiveCardPayload = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            {
              type: "TextBlock",
              text: headline,
              weight: "Bolder",
              size: "Medium",
              wrap: true,
            },
            {
              type: "TextBlock",
              text: summary,
              wrap: true,
              spacing: "Small",
            },
            ...(factItems.length > 0
              ? [
                  {
                    type: "FactSet",
                    facts: factItems,
                    spacing: "Medium",
                  },
                ]
              : []),
          ],
          actions: [
            {
              type: "Action.OpenUrl",
              title: actionLabel,
              url: actionUrl,
            },
          ],
        },
      },
    ],
  };

  if (!webhookUrl) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      teamsSent: false,
      teamsError: "TEAMS_TQ_FEEDBACK_WEBHOOK_URL is not configured",
      actionUrl,
      recipients: body.recipients ?? null,
    });
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(adaptiveCardPayload),
    });

    const responseBody = await response.text().catch(() => "");

    if (!response.ok) {
      return NextResponse.json({
        ok: true,
        skipped: false,
        teamsSent: false,
        teamsError: `Webhook returned ${response.status}: ${responseBody || response.statusText}`,
        actionUrl,
      });
    }

    return NextResponse.json({
      ok: true,
      skipped: false,
      teamsSent: true,
      teamsError: null,
      actionUrl,
    });
  } catch (error) {
    return NextResponse.json({
      ok: true,
      skipped: false,
      teamsSent: false,
      teamsError:
        error instanceof Error
          ? error.message
          : "Network error calling Teams webhook",
      actionUrl,
    });
  }
}