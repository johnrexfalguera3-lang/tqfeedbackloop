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
  details?: Record<string, string>;
  targetPath?: string;
  focusAction?: string;
  actionButtonLabel?: string;
  recipients?: {
    to?: string[];
    cc?: string[];
  };
}

function buildActionUrl(req: NextRequest, body: PulseNotifyBody): string {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    req.nextUrl.origin ||
    "http://localhost:3000";

  const basePath = body.targetPath || "/dashboard/coaching";
  const targetUrl = new URL(basePath, origin);

  if (body.ticketId) {
    targetUrl.searchParams.set("ticket", body.ticketId);
  }
  if (body.focusAction) {
    targetUrl.searchParams.set("focus", body.focusAction);
  }

  const relativeDestination = `${targetUrl.pathname}${targetUrl.search}`;
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("redirect", relativeDestination);

  return loginUrl.toString();
}

export async function POST(req: NextRequest) {
  let body: PulseNotifyBody = {};
  try {
    body = (await req.json()) as PulseNotifyBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const webhookUrl = process.env.TEAMS_TQ_FEEDBACK_WEBHOOK_URL?.trim();
  const actionUrl = buildActionUrl(req, body);
  const actionLabel = body.actionButtonLabel || "Open in Pulse";
  const headline =
    body.headline ||
    `${body.eventType || "Pulse Update"}${body.ticketId ? ` (${body.ticketId})` : ""}`;
  const summary = body.summary || "Activity logged in Pulse.";

  const factItems = [
    body.ticketId ? { title: "Ticket ID", value: body.ticketId } : null,
    body.account ? { title: "Account", value: body.account } : null,
    body.agentName
      ? {
          title: "Agent",
          value: body.agentId ? `${body.agentName} (${body.agentId})` : body.agentName,
        }
      : null,
    body.priorityLevel ? { title: "Priority", value: body.priorityLevel } : null,
    body.actorName
      ? {
          title: "Actor",
          value: body.actorRole ? `${body.actorName} (${body.actorRole})` : body.actorName,
        }
      : null,
    ...Object.entries(body.details || {}).map(([title, value]) => ({
      title,
      value: String(value),
    })),
  ].filter((item): item is { title: string; value: string } => Boolean(item));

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

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return NextResponse.json(
        {
          ok: false,
          teamsSent: false,
          teamsError: `Teams webhook responded with ${response.status}: ${errorText || response.statusText}`,
          actionUrl,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      skipped: false,
      teamsSent: true,
      teamsError: null,
      actionUrl,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reach Teams webhook";
    return NextResponse.json(
      {
        ok: false,
        teamsSent: false,
        teamsError: message,
        actionUrl,
      },
      { status: 502 }
    );
  }
}