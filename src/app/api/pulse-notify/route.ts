import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import type { PulseNotifyPayload } from "@/lib/notifyLoop";
import { resolveAccountRecipients } from "@/lib/accountDirectory";

export const runtime = "nodejs";

function getAppBaseUrl(req: NextRequest): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  const origin = req.headers.get("origin");
  if (origin) return origin.replace(/\/+$/, "");
  return "http://localhost:3000";
}

function parseRecipients(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[;,]+/)
    .map((recipient) => recipient.trim())
    .filter(Boolean);
}

function buildEmailContent(
  payload: PulseNotifyPayload,
  actionUrl: string,
  actionLabel: string
) {
  const subject = `[Pulse · ${payload.account}] ${payload.ticketId} — ${payload.headline}`;
  const detailLines = payload.details
    ? Object.entries(payload.details)
        .filter(([, val]) =>
          val !== undefined &&
          val !== null &&
          String(val).trim() !== ""
        )
        .map(([key, val]) => `- ${key}: ${String(val)}`)
        .join("\n")
    : "";

  const text = [
    "Hi Team (TQ Feedback Loop),",
    "",
    `${payload.actorName} (${payload.actorRole}) logged an update in Pulse:`,
    payload.summary,
    "",
    `Ticket ID: ${payload.ticketId}`,
    `Account: ${payload.account}`,
    `Agent: ${payload.agentName}${payload.agentId ? ` (${payload.agentId})` : ""}`,
    payload.priorityLevel ? `Priority: ${payload.priorityLevel}` : "",
    detailLines,
    "",
    `${actionLabel}: ${actionUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <p><strong>Hi Team (TQ Feedback Loop),</strong></p>
      <p><strong>${payload.actorName}</strong> (${payload.actorRole}) logged an update in <strong>Pulse</strong>:</p>
      <p>${payload.summary}</p>
      <ul>
        <li><strong>Ticket ID:</strong> ${payload.ticketId}</li>
        <li><strong>Account:</strong> ${payload.account}</li>
        <li><strong>Agent:</strong> ${payload.agentName}${payload.agentId ? ` (${payload.agentId})` : ""}</li>
        ${payload.priorityLevel ? `<li><strong>Priority:</strong> ${payload.priorityLevel}</li>` : ""}
        ${
          payload.details
            ? Object.entries(payload.details)
                .filter(([, val]) =>
                  val !== undefined &&
                  val !== null &&
                  String(val).trim() !== ""
                )
                .map(([key, val]) => `<li><strong>${key}:</strong> ${String(val)}</li>`)
                .join("")
            : ""
        }
      </ul>
      <p>
        <a href="${actionUrl}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          ${actionLabel}
        </a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as PulseNotifyPayload;

    if (!payload?.ticketId || !payload?.headline) {
      return NextResponse.json(
        { error: "Missing required ticketId or headline" },
        { status: 400 }
      );
    }

    const baseUrl = getAppBaseUrl(req);
    const targetPath = payload.targetPath || "/dashboard/coaching";
    const separator = targetPath.includes("?") ? "&" : "?";
    const actionUrl = `${baseUrl}${targetPath}${separator}ticket=${encodeURIComponent(
      payload.ticketId
    )}`;
    const actionLabel =
      payload.actionButtonLabel || "Acknowledge & Log Coaching in Pulse";

    const email = buildEmailContent(payload, actionUrl, actionLabel);

    const envTo = parseRecipients(process.env.PULSE_NOTIFY_TO);
    const envCc = parseRecipients(process.env.PULSE_NOTIFY_CC);
    const { to, cc, trainerName } = resolveAccountRecipients(
      payload.account || "",
      envTo,
      envCc
    );

    if (
      !process.env.SMTP_HOST ||
      !process.env.SMTP_USER ||
      !process.env.SMTP_PASS ||
      to.length === 0
    ) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason:
          "SMTP credentials or resolved recipients not configured yet.",
        resolvedRecipients: { to, cc, trainerName },
        preview: { actionUrl, email },
      });
    }

    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === "true" || port === 465;

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: to.join(", "),
      cc: cc.length > 0 ? cc.join(", ") : undefined,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });

    return NextResponse.json({
      ok: true,
      actionUrl,
      resolvedRecipients: { to, cc, trainerName },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      },
      { status: 500 }
    );
  }
}
