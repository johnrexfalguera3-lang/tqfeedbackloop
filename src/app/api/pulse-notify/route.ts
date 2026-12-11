import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import type { PulseNotifyPayload } from "@/lib/notifyLoop";
import {
  ACCOUNT_DIRECTORY,
  QA_ROSTER,
  resolveAccountRecipientsAsync,
  loadDirectoryProfilesFromSupabase,
} from "@/lib/accountDirectory";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";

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

function getAssignedPeople(accountName: string) {
  const normalized = accountName.trim().toLowerCase();
  const account = ACCOUNT_DIRECTORY.find(
    (entry) => entry.account.toLowerCase() === normalized
  );
  const rosterQa = QA_ROSTER.filter((qa) =>
    qa.accounts.some((accountNameItem) =>
      accountNameItem.toLowerCase().includes(normalized)
    )
  );

  const trainerLabel = account?.trainerEmail
    ? `${account.trainerName} (${account.trainerEmail})`
    : account?.trainerName || "Assigned Trainer";

  const qaParts: string[] = [];
  for (const qa of rosterQa) {
    qaParts.push(`${qa.name} <${qa.email}>`);
  }
  for (const qaEmail of account?.qaEmails || []) {
    if (!qaParts.some((part) => part.includes(qaEmail))) {
      qaParts.push(qaEmail);
    }
  }

  return {
    trainerLabel,
    qaLabel: qaParts.length > 0 ? qaParts.join(", ") : "Assigned QA",
  };
}

function getAssignedPeopleFromProfiles(
  accountName: string,
  profiles: Awaited<ReturnType<typeof loadDirectoryProfilesFromSupabase>>,
  fallback: { trainerLabel: string; qaLabel: string }
) {
  const normalized = accountName.trim().toLowerCase();
  const trainer = profiles.find(
    (profile) =>
      profile.role_category === "trainer" &&
      profile.accounts.some((account) => account.toLowerCase() === normalized)
  );
  const qaProfiles = profiles.filter(
    (profile) =>
      profile.role_category === "qa" &&
      profile.email &&
      profile.accounts.some((account) =>
        account.toLowerCase().includes(normalized)
      )
  );

  const trainerLabel = trainer?.email
    ? `${trainer.full_name} (${trainer.email})`
    : trainer?.full_name || fallback.trainerLabel;
  const qaLabel = qaProfiles.length
    ? qaProfiles
        .map((qa) => qa.email ? `${qa.full_name} <${qa.email}>` : qa.full_name)
        .join(", ")
    : fallback.qaLabel;

  return { trainerLabel, qaLabel };
}

function buildEmailContent(
  payload: PulseNotifyPayload,
  coachingUrl: string,
  intakeUrl: string,
  primaryActionUrl: string,
  actionLabel: string,
  trainerLabel: string,
  qaLabel: string
) {
  const subject = `[Pulse · ${payload.account}] ${payload.ticketId} — ${payload.headline}`;
  const detailLines = payload.details
    ? Object.entries(payload.details)
        .filter(([, value]) =>
          value !== undefined &&
          value !== null &&
          String(value).trim() !== ""
        )
        .map(([key, value]) => `- ${key}: ${String(value)}`)
        .join("\n")
    : "";

  const text = [
    "Hi Team (TQ Feedback Loop),",
    "",
    `Assigned QA: ${qaLabel}`,
    `Assigned Trainer: ${trainerLabel}`,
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
    `${actionLabel}: ${primaryActionUrl}`,
    `Trainer Coaching Log (/dashboard/coaching): ${coachingUrl}`,
    `QA Log / Validation (/dashboard/intake): ${intakeUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <p><strong>Hi Team (TQ Feedback Loop),</strong></p>
      <p>
        <strong>Assigned QA:</strong> ${qaLabel}<br/>
        <strong>Assigned Trainer:</strong> ${trainerLabel}
      </p>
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
                .filter(([, value]) =>
                  value !== undefined &&
                  value !== null &&
                  String(value).trim() !== ""
                )
                .map(([key, value]) => `<li><strong>${key}:</strong> ${String(value)}</li>`)
                .join("")
            : ""
        }
      </ul>
      <p>
        <a href="${primaryActionUrl}" style="display:inline-block;padding:10px 16px;margin-right:8px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          ${actionLabel}
        </a>
        <a href="${coachingUrl}" style="display:inline-block;padding:10px 16px;margin-right:8px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          Trainer: Acknowledge &amp; Coach
        </a>
        <a href="${intakeUrl}" style="display:inline-block;padding:10px 16px;background:#e2e8f0;color:#0f172a;text-decoration:none;border-radius:8px;font-weight:600;">
          QA: Complete / View Log
        </a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

function normalizeRoleBucket(
  actorRole?: string
): "qa" | "trainer" | "management" {
  const role = (actorRole || "").toLowerCase();
  if (role.includes("trainer")) return "trainer";
  if (
    role.includes("manager") ||
    role.includes("senior") ||
    role.includes("management") ||
    role.includes("admin") ||
    role.includes("lead")
  ) {
    return "management";
  }
  return "qa";
}

function buildRoleAdaptiveCard(
  payload: PulseNotifyPayload,
  primaryActionUrl: string,
  actionLabel: string,
  trainerLabel: string,
  qaLabel: string
) {
  const roleBucket = normalizeRoleBucket(payload.actorRole);
  const eventBadges: Partial<Record<PulseNotifyPayload["eventType"], string>> = {
    ticket_created: "QA AUDIT LOG · TRAINER ACTION NEEDED",
    ticket_acknowledged: "TICKET ACKNOWLEDGED · COACHING IN PULSE",
    coaching_logged: "TRAINER COACHING LOG · MANAGEMENT REVIEW",
    coaching_redone: "TRAINER COACHING LOG · REVISED",
    manager_review: "MANAGEMENT REVIEW DECISION · TRAINER & QA LOOPED",
    coaching_forwarded_to_qa: "TRAINER COACHING · FORWARDED TO QA",
    coaching_validated: "QA VALIDATION · COACHING VALIDATED",
    intervention_required: "PRIORITY INTERVENTION · QA / TRAINER ACTION",
    ticket_closed: "TICKET CLOSED / VALIDATED · TEAM NOTIFIED",
    ticket_reopened: "TICKET REOPENED · TRAINER ACTION NEEDED",
  };
  const badgeText = eventBadges[payload.eventType] ||
    (roleBucket === "qa"
      ? "QA AUDIT LOG · TRAINER ACTION NEEDED"
      : roleBucket === "trainer"
        ? "TRAINER COACHING UPDATE"
        : "MANAGEMENT REVIEW DECISION · TRAINER & QA LOOPED");
  const accentColor =
    roleBucket === "qa" ? "Accent" : roleBucket === "trainer" ? "Good" : "Warning";
  const mentionLine =
    roleBucket === "qa"
      ? `**Mentioned Trainer:** ${trainerLabel}  \n**QA Logged By:** ${payload.actorName} (${payload.actorRole})`
      : roleBucket === "management"
        ? `**Mentioned Trainer:** ${trainerLabel}  \n**QA Looped In:** ${qaLabel}`
        : `**QA Looped In:** ${qaLabel}  \n**Trainer:** ${trainerLabel}`;

  const facts: Array<{ title: string; value: string }> = [
    { title: "Ticket ID", value: payload.ticketId },
    { title: "Account", value: payload.account },
    { title: "Agent", value: `${payload.agentName}${payload.agentId ? ` (${payload.agentId})` : ""}` },
    { title: "Logged By", value: `${payload.actorName} (${payload.actorRole})` },
  ];
  if (payload.priorityLevel) {
    facts.push({ title: "Priority", value: payload.priorityLevel });
  }
  if (roleBucket === "qa") {
    facts.push({ title: "Target Trainer", value: trainerLabel });
    facts.push({ title: "Account QA", value: qaLabel });
  } else if (roleBucket === "management") {
    facts.push({ title: "Action Owner (Trainer)", value: trainerLabel });
    facts.push({ title: "QA Visibility", value: qaLabel });
  } else {
    facts.push({ title: "QA Recipient", value: qaLabel });
    facts.push({ title: "Trainer", value: trainerLabel });
  }
  if (payload.details) {
    for (const [key, value] of Object.entries(payload.details)) {
      if (value !== undefined && value !== null && String(value).trim()) {
        facts.push({ title: key, value: String(value) });
      }
    }
  }

  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          msteams: { width: "Full" },
          body: [
            {
              type: "TextBlock",
              text: badgeText,
              size: "Small",
              weight: "Bolder",
              color: accentColor,
              spacing: "None",
            },
            {
              type: "TextBlock",
              text: payload.headline,
              size: "Large",
              weight: "Bolder",
              wrap: true,
              spacing: "Small",
            },
            {
              type: "TextBlock",
              text: payload.summary,
              wrap: true,
              spacing: "Small",
            },
            {
              type: "Container",
              style: "emphasis",
              bleed: true,
              spacing: "Medium",
              items: [
                {
                  type: "TextBlock",
                  text: mentionLine,
                  wrap: true,
                  size: "Small",
                },
              ],
            },
            {
              type: "FactSet",
              facts,
              spacing: "Medium",
            },
          ],
          actions: [
            {
              type: "Action.OpenUrl",
              title: actionLabel,
              url: primaryActionUrl,
            },
          ],
        },
      },
    ],
  };
}

async function postToTeamsWebhook(
  webhookUrl: string,
  payload: PulseNotifyPayload,
  primaryActionUrl: string,
  actionLabel: string,
  trainerLabel: string,
  qaLabel: string
) {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      buildRoleAdaptiveCard(
        payload,
        primaryActionUrl,
        actionLabel,
        trainerLabel,
        qaLabel
      )
    ),
  });

  if (!response.ok) {
    const responseText = await response.text();
    throw new Error(
      `Teams webhook returned ${response.status}: ${responseText.slice(0, 500)}`
    );
  }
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
    const encodedTicket = encodeURIComponent(payload.ticketId);
    const coachingUrl = `${baseUrl}/dashboard/coaching?ticket=${encodedTicket}&focus=acknowledge`;
    const intakeUrl = `${baseUrl}/dashboard/intake?ticket=${encodedTicket}&focus=ticket`;
    const targetPath = payload.targetPath || "/dashboard/coaching";
    const focusAction = payload.focusAction || "ticket";
    const separator = targetPath.includes("?") ? "&" : "?";
    const primaryActionUrl = `${baseUrl}${targetPath}${separator}ticket=${encodedTicket}&focus=${encodeURIComponent(focusAction)}`;
    const actionLabel =
      payload.actionButtonLabel || "Acknowledge & Log Coaching in Pulse";

    const fallbackPeople = getAssignedPeople(payload.account || "");
    let profiles: Awaited<ReturnType<typeof loadDirectoryProfilesFromSupabase>> = [];
    const supabase = await createServerSupabaseClient();
    profiles = await loadDirectoryProfilesFromSupabase(supabase);
    const { trainerLabel, qaLabel } = getAssignedPeopleFromProfiles(
      payload.account || "",
      profiles,
      fallbackPeople
    );
    const email = buildEmailContent(
      payload,
      coachingUrl,
      intakeUrl,
      primaryActionUrl,
      actionLabel,
      trainerLabel,
      qaLabel
    );

    const envTo = parseRecipients(process.env.PULSE_NOTIFY_TO);
    const envCc = parseRecipients(process.env.PULSE_NOTIFY_CC);
    const { to, cc, trainerName, managerEmails } =
      await resolveAccountRecipientsAsync(
        supabase,
        payload.account || "",
        envTo,
        envCc
      );

    const teamsWebhookUrl =
      process.env.TEAMS_TQ_FEEDBACK_WEBHOOK_URL ||
      process.env.POWER_AUTOMATE_NOTIFY_URL ||
      "";
    let teamsSent = false;
    let teamsError: string | null = null;

    if (teamsWebhookUrl) {
      try {
        await postToTeamsWebhook(
          teamsWebhookUrl,
          payload,
          primaryActionUrl,
          actionLabel,
          trainerLabel,
          qaLabel
        );
        teamsSent = true;
      } catch (error) {
        teamsError =
          error instanceof Error ? error.message : "Teams webhook failed";
      }
    } else {
      teamsError = "TEAMS_TQ_FEEDBACK_WEBHOOK_URL is not configured";
    }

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
        resolvedRecipients: {
          to,
          cc,
          managerEmails,
          trainerName,
          trainerLabel,
          qaLabel,
        },
        preview: { primaryActionUrl, coachingUrl, intakeUrl, email },
        teamsSent,
        teamsError,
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
      emailSent: true,
      actionUrl: primaryActionUrl,
      coachingUrl,
      intakeUrl,
      resolvedRecipients: {
        to,
        cc,
        managerEmails,
        trainerName,
        trainerLabel,
        qaLabel,
      },
      teamsSent,
      teamsError,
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
