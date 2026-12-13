import { NextRequest, NextResponse } from "next/server";

function toStr(val: unknown): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return "";
  }
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function resolveTargetUrl(req: NextRequest, body: Record<string, unknown>): string {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    req.nextUrl.origin ||
    "https://tqfeedbackloop.vercel.app";

  const cleanOrigin = origin.replace(/\/+$/, "");
  const ticketId = toStr(body.ticketId);
  const focusAction = toStr(body.focusAction);

  const explicitUrl = toStr(body.actionUrl);
  let destinationUrl: URL;

  if (explicitUrl) {
    try {
      destinationUrl = new URL(explicitUrl, cleanOrigin);
    } catch {
      const fallbackPath = toStr(body.targetPath) || "/dashboard/intake";
      destinationUrl = new URL(fallbackPath, cleanOrigin);
    }
  } else {
    const rawTargetPath = toStr(body.targetPath) || "/dashboard/intake";
    destinationUrl = new URL(rawTargetPath, cleanOrigin);
  }

  if (destinationUrl.pathname === "/login") {
    const existingRedirect = destinationUrl.searchParams.get("redirect");
    if (
      existingRedirect &&
      existingRedirect.startsWith("/") &&
      !existingRedirect.startsWith("//")
    ) {
      destinationUrl = new URL(existingRedirect, cleanOrigin);
    } else {
      destinationUrl.pathname = toStr(body.targetPath) || "/dashboard/intake";
    }
  }

  if (ticketId && !destinationUrl.searchParams.has("ticket")) {
    destinationUrl.searchParams.set("ticket", ticketId);
  }
  if (focusAction && !destinationUrl.searchParams.has("focus")) {
    destinationUrl.searchParams.set("focus", focusAction);
  }

  const relativeDestination = `${destinationUrl.pathname}${destinationUrl.search}`;
  const loginUrl = new URL("/login", cleanOrigin);
  loginUrl.searchParams.set("redirect", relativeDestination);

  return loginUrl.toString();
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

  const ticketId = toStr(body.ticketId);
  const account = toStr(body.account) || "Philcare";
  const agentName = toStr(body.agentName);
  const agentId = toStr(body.agentId);
  const actorName = toStr(body.actorName);
  const actorRole = toStr(body.actorRole);
  const eventType = toStr(body.eventType);
  const statusLabel = toStr(body.statusLabel);
  let qaNotes = toStr(body.qaNotes);
  if (!qaNotes && isPlainObject(body.details)) {
    const detailEntry = Object.entries(body.details).find(
      ([key]) => key.toLowerCase() === "qa notes"
    );
    qaNotes = detailEntry ? toStr(detailEntry[1]) : "";
  }
  const actionUrl = resolveTargetUrl(req, body);

  const extraFacts: Array<{ title: string; value: string }> = [];
  const remarkChunks: string[] = [];

  if (isPlainObject(body.details)) {
    for (const [key, value] of Object.entries(body.details)) {
      const title = toStr(key);
      const cleanValue = toStr(value);
      if (
        title &&
        cleanValue &&
        title.toLowerCase() !== "qa notes" &&
        title.toLowerCase() !== "status"
      ) {
        extraFacts.push({ title, value: cleanValue });
      }
    }
  }

  for (const field of [body.comments, body.notes]) {
    if (typeof field === "string" && field.trim()) {
      remarkChunks.push(field.trim());
    }
  }

  if (qaNotes && qaNotes !== "—") {
    extraFacts.push({ title: "QA Notes", value: qaNotes });
  }

  const summaryText = toStr(body.summary);
  const messageText =
    remarkChunks.join(" — ") || summaryText || "Activity logged in Pulse.";

  const headline =
    toStr(body.headline) ||
    `${eventType || "Pulse Update"}${ticketId ? ` (${ticketId})` : ""}`;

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
              type: "FactSet",
              facts,
              spacing: "Medium",
            },
            {
              type: "Container",
              style: "emphasis",
              spacing: "Medium",
              items: [
                {
                  type: "TextBlock",
                  text: "Remarks / Details",
                  weight: "Bolder",
                  size: "Small",
                },
                {
                  type: "TextBlock",
                  text: messageText,
                  wrap: true,
                  spacing: "ExtraSmall",
                },
              ],
            },
          ],
          actions: [
            {
              type: "Action.OpenUrl",
              title: toStr(body.actionButtonLabel) || "Open in Pulse",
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
      const teamsError = `Teams webhook error (${res.status}): ${errText || res.statusText}`;
      return NextResponse.json({
        ok: false,
        teamsSent: false,
        teamsError,
        actionUrl,
      });
    }

    return NextResponse.json({
      ok: true,
      teamsSent: true,
      teamsError: null,
      actionUrl,
    });
  } catch (err) {
    const teamsError =
      err instanceof Error ? err.message : "Failed to post to Teams webhook";
    return NextResponse.json({
      ok: false,
      teamsSent: false,
      teamsError,
      actionUrl,
    });
  }
}