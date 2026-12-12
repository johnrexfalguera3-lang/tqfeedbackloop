import { NextRequest, NextResponse } from "next/server";

function toText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const webhookUrl = process.env.TEAMS_TQ_FEEDBACK_WEBHOOK_URL?.trim();

  const ticketId = toText(body.ticketId);
  const account = toText(body.account) || "Philcare";
  const agentName = toText(body.agentName);
  const agentId = toText(body.agentId);
  const actorName = toText(body.actorName);
  const actorRole = toText(body.actorRole);
  const eventType = toText(body.eventType);
  const statusLabel = toText(body.statusLabel);
  const actionUrl = toText(body.actionUrl) || "http://localhost:3000/dashboard/intake";

  // Extract remark safely as a single string — NEVER Object.entries() on a string
  const rawDetails = body.details;
  const rawComments = body.comments;
  const extraFacts: Array<{ title: string; value: string }> = [];
  const remarkParts: string[] = [];

  if (typeof rawDetails === "string" && rawDetails.trim()) {
    remarkParts.push(rawDetails.trim());
  } else if (
    typeof rawDetails === "object" &&
    rawDetails !== null &&
    !Array.isArray(rawDetails)
  ) {
    for (const [k, v] of Object.entries(rawDetails as Record<string, unknown>)) {
      const cleanVal = toText(v);
      if (cleanVal) {
        extraFacts.push({ title: toText(k), value: cleanVal });
      }
    }
  }

  if (typeof rawComments === "string" && rawComments.trim()) {
    remarkParts.push(rawComments.trim());
  } else if (
    typeof rawComments === "object" &&
    rawComments !== null &&
    !Array.isArray(rawComments)
  ) {
    for (const [k, v] of Object.entries(rawComments as Record<string, unknown>)) {
      const cleanVal = toText(v);
      if (cleanVal) {
        extraFacts.push({ title: toText(k), value: cleanVal });
      }
    }
  }

  const summaryText = toText(body.summary);
  const remarkMessage =
    remarkParts.join(" — ") ||
    summaryText ||
    "Coaching log validated.";

  const headline =
    toText(body.headline) ||
    `${eventType || "coaching_validated_closed"}${ticketId ? ` (${ticketId})` : ""}`;

  const facts: Array<{ title: string; value: string }> = [
    ...(ticketId ? [{ title: "Ticket ID", value: ticketId }] : []),
    { title: "Account", value: account },
    ...(agentName
      ? [
          {
            title: "Agent",
            value: agentId ? `${agentName} (${agentId})` : agentName,
          },
        ]
      : []),
    ...(actorName
      ? [
          {
            title: "Actor",
            value: actorRole ? `${actorName} (${actorRole})` : actorName,
          },
        ]
      : []),
    ...(statusLabel ? [{ title: "Status", value: statusLabel }] : []),
    ...extraFacts,
  ];

  const cardBody: Array<Record<string, unknown>> = [
    {
      type: "TextBlock",
      text: headline,
      weight: "Bolder",
      size: "Medium",
      wrap: true,
    },
    ...(summaryText && summaryText !== remarkMessage
      ? [
          {
            type: "TextBlock",
            text: summaryText,
            wrap: true,
            spacing: "Small",
          },
        ]
      : []),
    ...(facts.length > 0
      ? [
          {
            type: "FactSet",
            facts,
            spacing: "Medium",
          },
        ]
      : []),
    {
      type: "Container",
      style: "emphasis",
      spacing: "Medium",
      items: [
        {
          type: "TextBlock",
          text: "QA Remark",
          weight: "Bolder",
          size: "Small",
        },
        {
          type: "TextBlock",
          text: remarkMessage,
          wrap: true,
          spacing: "ExtraSmall",
        },
      ],
    },
  ];

  const adaptiveCardPayload = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: cardBody,
          actions: [
            {
              type: "Action.OpenUrl",
              title: "Open in Pulse",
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
      remarkMessage,
      actionUrl,
    });
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(adaptiveCardPayload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          ok: false,
          teamsSent: false,
          error: `Teams webhook error (${res.status}): ${errText || res.statusText}`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      teamsSent: true,
      remarkMessage,
      actionUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        teamsSent: false,
        error: err instanceof Error ? err.message : "Failed to post to Teams webhook",
      },
      { status: 502 }
    );
  }
}