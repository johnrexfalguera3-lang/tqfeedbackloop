import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import type {
  PulseMentionTarget,
  PulseNotifyEventInput,
} from "@/lib/notifyLoop";
import {
  ACCOUNT_DIRECTORY,
  QA_ROSTER,
  resolveAccountRecipients,
} from "@/lib/accountDirectory";

export const runtime = "nodejs";

interface ResolvedMention {
  name: string;
  email?: string;
  role: "trainer" | "qa" | "manager" | "all";
  aadObjectId?: string;
  cardToken: string;
  plainLabel: string;
}

interface AccountTrainerAssignment {
  trainerName: string;
  trainerEmail?: string;
}

const ACCOUNT_ALIAS_MAP: Record<string, string> = {
  alk: "alaska",
  alaska: "alaska",
  amc: "amc",
  amb: "amber",
  amber: "amber",
  collections: "collections",
  hw: "healthway",
  healthway: "healthway",
  laz: "lazada psc",
  lazada: "lazada psc",
  "laz-psc": "lazada psc",
  "lazada psc": "lazada psc",
  mrv: "miravia",
  miravia: "miravia",
  phc: "philcare",
  philcare: "philcare",
  spavi: "spavi",
  sroci: "sroci",
  tmc: "tmc",
  wtsn: "watsons",
  watsons: "watsons",
  "watsons (l4)": "watsons",
  yakap: "yakap",
};

const ASSIGNED_TRAINERS_BY_ACCOUNT: Record<
  string,
  AccountTrainerAssignment[]
> = {
  alaska: [
    {
      trainerName: "Alaska Trainer",
      trainerEmail: "trainer_alaska@gicf.ph",
    },
  ],
  amc: [
    {
      trainerName: "AMC Trainer",
      trainerEmail: "trainer_amc@gicf.ph",
    },
  ],
  amber: [
    {
      trainerName: "Amber Trainer",
      trainerEmail: "trainer_amber@gicf.ph",
    },
  ],
  collections: [
    {
      trainerName: "Trainer Collections",
      trainerEmail: "trainer_collections@gicf.ph",
    },
  ],
  healthway: [
    {
      trainerName: "Trainer Healthway",
      trainerEmail: "trainer_healthway@gicf.ph",
    },
  ],
  "lazada psc": [
    {
      trainerName: "Lazada PSC Trainer",
      trainerEmail: "trainer_laz-psc@gicf.ph",
    },
  ],
  miravia: [
    {
      trainerName: "Miravia Trainer",
    },
  ],
  philcare: [
    {
      trainerName: "PhilCare Trainer",
      trainerEmail: "trainer_philcare@gicf.ph",
    },
  ],
  spavi: [
    {
      trainerName: "Spavi Trainer",
      trainerEmail: "trainer_spavi@gicf.ph",
    },
  ],
  sroci: [
    {
      trainerName: "Trainer Sroci",
      trainerEmail: "trainer_sroci@gicf.ph",
    },
  ],
  tmc: [
    {
      trainerName: "TMC Trainer",
    },
  ],
  watsons: [
    {
      trainerName: "Watsons Trainer",
      trainerEmail: "trainer_wtsn@gicf.ph",
    },
  ],
  yakap: [
    {
      trainerName: "Yakap Trainer",
      trainerEmail: "trainer_yakap@gicf.ph",
    },
  ],
};

function canonicalAccountKey(rawAccount: string): string {
  const cleaned = rawAccount.trim().toLowerCase();
  return ACCOUNT_ALIAS_MAP[cleaned] || cleaned;
}

function normalizeRoleTag(
  rawRole?: string | null
): "trainer" | "qa" | "manager" | "all" {
  const r = (rawRole || "").trim().toLowerCase();
  if (r.includes("trainer")) return "trainer";
  if (r === "qa" || r.includes("quality")) return "qa";
  if (r.includes("manager") || r.includes("lead")) return "manager";
  return "all";
}

function isKnownQaIdentity(name?: string, email?: string): boolean {
  const cleanName = (name || "").trim().toLowerCase();
  const cleanEmail = (email || "").trim().toLowerCase();

  if (cleanEmail.startsWith("qa_")) return true;
  if (
    QA_ROSTER.some(
      (q) =>
        q.email.toLowerCase() === cleanEmail ||
        q.name.toLowerCase() === cleanName
    )
  ) {
    return true;
  }
  if (
    ACCOUNT_DIRECTORY.some((acct) =>
      acct.qaEmails.some((qe) => qe.toLowerCase() === cleanEmail)
    )
  ) {
    return true;
  }
  return false;
}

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
    .map((s) => s.trim())
    .filter(Boolean);
}

function cleanCardText(val: unknown, fallback = "—"): string {
  if (val === undefined || val === null) return fallback;
  const str = String(val).replace(/\r?\n+/g, " ").trim();
  return str.length > 0 ? str : fallback;
}

function resolveIntendedMentions(
  accountName: string,
  explicitMentions?: PulseMentionTarget[]
): ResolvedMention[] {
  const canonical = canonicalAccountKey(accountName);
  const acct = ACCOUNT_DIRECTORY.find(
    (e) => canonicalAccountKey(e.account) === canonical
  );
  const rosterQa = QA_ROSTER.filter((q) =>
    q.accounts.some(
      (a) =>
        canonicalAccountKey(a) === canonical ||
        a.toLowerCase().includes(canonical)
    )
  );

  const combined: PulseMentionTarget[] = [];

  // Filter any caller-supplied mentions so QA accounts are never misclassified as trainers
  for (const item of explicitMentions || []) {
    const cleanName = cleanCardText(item.name, "");
    const cleanEmail = cleanCardText(item.email, "");
    const inferredRole =
      item.role === "trainer" && isKnownQaIdentity(cleanName, cleanEmail)
        ? "qa"
        : normalizeRoleTag(item.role);
    combined.push({
      ...item,
      name: cleanName || cleanEmail,
      email: cleanEmail || undefined,
      role: inferredRole,
    });
  }

  // Always include the dedicated trainer(s) assigned to this account
  const mappedTrainers = ASSIGNED_TRAINERS_BY_ACCOUNT[canonical] || [];
  const hasExplicitTrainer = combined.some(
    (m) => normalizeRoleTag(m.role) === "trainer"
  );

  if (!hasExplicitTrainer) {
    if (mappedTrainers.length > 0) {
      for (const mt of mappedTrainers) {
        combined.unshift({
          name: mt.trainerName,
          email: mt.trainerEmail || acct?.trainerEmail,
          role: "trainer",
        });
      }
    } else if (acct?.trainerName || acct?.trainerEmail) {
      combined.unshift({
        name: acct.trainerName || `${acct.account} Trainer`,
        email: acct.trainerEmail,
        role: "trainer",
      });
    }
  }

  // Include account QA roster and shared/TL QA aliases with role "qa"
  const hasExplicitQa = combined.some((m) => normalizeRoleTag(m.role) === "qa");
  if (!hasExplicitQa) {
    for (const q of rosterQa) {
      combined.push({
        name: q.name,
        email: q.email,
        role: "qa",
      });
    }
    for (const qEmail of acct?.qaEmails || []) {
      if (
        !combined.some((m) => m.email?.toLowerCase() === qEmail.toLowerCase())
      ) {
        combined.push({
          name: qEmail,
          email: qEmail,
          role: "qa",
        });
      }
    }
  }

  const deduped = new Map<string, PulseMentionTarget>();
  for (const item of combined) {
    const cleanName = cleanCardText(item.name, "");
    const cleanEmail = cleanCardText(item.email, "");
    const key = (cleanEmail || cleanName).toLowerCase();
    if (!key) continue;

    const existing = deduped.get(key);
    const mergedRole =
      existing?.role === "trainer" || item.role === "trainer"
        ? "trainer"
        : normalizeRoleTag(item.role || existing?.role);

    deduped.set(key, {
      name: cleanName || cleanEmail,
      email: cleanEmail || existing?.email,
      role: mergedRole,
      aadObjectId: item.aadObjectId || existing?.aadObjectId,
    });
  }

  return Array.from(deduped.values()).map((m) => {
    const roleTag = normalizeRoleTag(m.role);
    const plainLabel = m.email ? `${m.name} (${m.email})` : m.name;
    const cardToken = m.aadObjectId
      ? `<at>${m.name}</at>${m.email ? ` (${m.email})` : ""}`
      : `**${m.name}**${m.email ? ` (${m.email})` : ""}`;

    return {
      name: m.name,
      email: m.email,
      role: roleTag,
      aadObjectId: m.aadObjectId,
      cardToken,
      plainLabel,
    };
  });
}

function buildMsTeamsMentionEntities(mentions: ResolvedMention[]) {
  return mentions
    .filter((m) => Boolean(m.aadObjectId))
    .map((m) => ({
      type: "mention",
      text: `<at>${m.name}</at>`,
      mentioned: {
        id: m.aadObjectId,
        name: m.name,
      },
    }));
}

function getStagePresentation(
  payload: PulseNotifyEventInput,
  mentions: ResolvedMention[]
) {
  const trainerMentions = mentions.filter((m) => m.role === "trainer");
  const qaMentions = mentions.filter((m) => m.role === "qa");
  const managerMentions = mentions.filter((m) => m.role === "manager");

  const trainerText =
    trainerMentions.map((m) => m.cardToken).join(", ") || "Assigned Trainer";
  const qaText =
    qaMentions.map((m) => m.cardToken).join(", ") || "Assigned QA";
  const managerText =
    managerMentions.map((m) => m.cardToken).join(", ") || "";

  switch (payload.eventType) {
    case "ticket_created":
    case "ticket_reopened":
      return {
        badge:
          payload.eventType === "ticket_reopened"
            ? "TICKET REOPENED · TRAINER ACTION NEEDED"
            : "QA AUDIT LOG · TRAINER ACTION NEEDED",
        accent: "Accent" as const,
        mentionBlock: `**Intended Trainer:** ${trainerText}  \n**Logged By QA:** ${cleanCardText(payload.actorName)} (${cleanCardText(payload.actorRole)})  \n**Account QA:** ${qaText}`,
      };
    case "ticket_acknowledged":
    case "coaching_logged":
    case "coaching_redone":
      return {
        badge: "TRAINER COACHING UPDATE · READY FOR MANAGER REVIEW",
        accent: "Good" as const,
        mentionBlock: `**Trainer:** ${cleanCardText(payload.actorName)} (${trainerText})  \n**QA Looped In:** ${qaText}${managerText ? `  \n**Managers:** ${managerText}` : ""}`,
      };
    case "manager_review":
      return {
        badge: "MANAGEMENT REVIEW DECISION · TRAINER & QA LOOPED",
        accent: "Warning" as const,
        mentionBlock: `**Intended Trainer:** ${trainerText}  \n**QA Looped In:** ${qaText}  \n**Reviewed By:** ${cleanCardText(payload.actorName)} (${cleanCardText(payload.actorRole)})`,
      };
    case "coaching_forwarded_to_qa":
      return {
        badge: "COACHING LOG FORWARDED TO QA · VALIDATION / INTERVENTION",
        accent: "Accent" as const,
        mentionBlock: `**Intended QA:** ${qaText}  \n**Forwarded By Trainer:** ${cleanCardText(payload.actorName)} (${trainerText})`,
      };
    case "intervention_required":
      return {
        badge: "PRIORITY INTERVENTION REQUIRED · TRAINER & QA",
        accent: "Attention" as const,
        mentionBlock: `**Intended Trainer:** ${trainerText}  \n**QA Coordinating:** ${qaText}`,
      };
    case "coaching_validated":
    case "ticket_closed":
    default:
      return {
        badge: "TICKET CLOSED & VALIDATED · MANAGERS, QA & TRAINER NOTIFIED",
        accent: "Good" as const,
        mentionBlock: `**Intended QA:** ${qaText}  \n**Intended Trainer:** ${trainerText}  \n**Updated By:** ${cleanCardText(payload.actorName)} (${cleanCardText(payload.actorRole)})`,
      };
  }
}

function buildEmailContent(
  payload: PulseNotifyEventInput,
  coachingUrl: string,
  intakeUrl: string,
  reviewUrl: string,
  primaryActionUrl: string,
  actionLabel: string,
  mentions: ResolvedMention[]
) {
  const trainerList =
    mentions
      .filter((m) => m.role === "trainer")
      .map((m) => m.plainLabel)
      .join(", ") || "Assigned Trainer";
  const qaList =
    mentions
      .filter((m) => m.role === "qa")
      .map((m) => m.plainLabel)
      .join(", ") || "Assigned QA";
  const subject = `[Pulse · ${cleanCardText(payload.account, "General")}] ${cleanCardText(payload.ticketId)} — ${cleanCardText(payload.headline)}`;
  const detailLines = payload.details
    ? Object.entries(payload.details)
        .filter(
          ([, v]) => v !== undefined && v !== null && String(v).trim() !== ""
        )
        .map(([k, v]) => `- ${k}: ${String(v)}`)
        .join("\n")
    : "";

  const text = [
    "Hi Team,",
    "",
    `Intended Trainer: ${trainerList}`,
    `Account QA: ${qaList}`,
    `Event: ${payload.eventType}`,
    "",
    `${cleanCardText(payload.actorName)} (${cleanCardText(payload.actorRole)}) logged an update in Pulse:`,
    cleanCardText(payload.summary),
    "",
    `Ticket ID: ${cleanCardText(payload.ticketId)}`,
    `Account: ${cleanCardText(payload.account, "General")}`,
    `Agent: ${cleanCardText(payload.agentName, "Agent")}${payload.agentId ? ` (${payload.agentId})` : ""}`,
    payload.priorityLevel ? `Priority: ${payload.priorityLevel}` : "",
    detailLines,
    "",
    `${actionLabel}: ${primaryActionUrl}`,
    `Trainer Coaching (/dashboard/coaching): ${coachingUrl}`,
    `QA Intake & Validation (/dashboard/intake): ${intakeUrl}`,
    `Management Review (/dashboard/review): ${reviewUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <p><strong>Hi Team,</strong></p>
      <p>
        <strong>Intended Trainer:</strong> ${trainerList}<br/>
        <strong>Account QA:</strong> ${qaList}<br/>
        <strong>Workflow Event:</strong> ${payload.eventType}
      </p>
      <p><strong>${cleanCardText(payload.actorName)}</strong> (${cleanCardText(payload.actorRole)}) logged an update in <strong>Pulse</strong>:</p>
      <p>${cleanCardText(payload.summary)}</p>
      <ul>
        <li><strong>Ticket ID:</strong> ${cleanCardText(payload.ticketId)}</li>
        <li><strong>Account:</strong> ${cleanCardText(payload.account, "General")}</li>
        <li><strong>Agent:</strong> ${cleanCardText(payload.agentName, "Agent")}${payload.agentId ? ` (${payload.agentId})` : ""}</li>
        ${payload.priorityLevel ? `<li><strong>Priority:</strong> ${payload.priorityLevel}</li>` : ""}
        ${
          payload.details
            ? Object.entries(payload.details)
                .filter(
                  ([, v]) =>
                    v !== undefined && v !== null && String(v).trim() !== ""
                )
                .map(
                  ([k, v]) => `<li><strong>${k}:</strong> ${String(v)}</li>`
                )
                .join("")
            : ""
        }
      </ul>
      <p style="display:flex;gap:12px;flex-wrap:wrap;">
        <a href="${primaryActionUrl}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          ${actionLabel}
        </a>
        <a href="${coachingUrl}" style="display:inline-block;padding:10px 16px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          Trainer View
        </a>
        <a href="${intakeUrl}" style="display:inline-block;padding:10px 16px;background:#e2e8f0;color:#0f172a;text-decoration:none;border-radius:8px;font-weight:600;">
          QA View
        </a>
        <a href="${reviewUrl}" style="display:inline-block;padding:10px 16px;background:#f1f5f9;color:#0f172a;text-decoration:none;border-radius:8px;font-weight:600;">
          Management Review
        </a>
      </p>
    </div>
  `;

  return { subject, text, html };
}

async function postToTeamsWebhook(
  webhookUrl: string,
  payload: PulseNotifyEventInput,
  primaryActionUrl: string,
  actionLabel: string,
  mentions: ResolvedMention[]
) {
  const stage = getStagePresentation(payload, mentions);
  const mentionEntities = buildMsTeamsMentionEntities(mentions);
  const trainerMentions = mentions.filter((m) => m.role === "trainer");
  const qaMentions = mentions.filter((m) => m.role === "qa");

  const facts: Array<{ title: string; value: string }> = [
    { title: "Ticket", value: cleanCardText(payload.ticketId) },
    { title: "Account", value: cleanCardText(payload.account, "General") },
    {
      title: "Agent",
      value: `${cleanCardText(payload.agentName, "Agent")}${payload.agentId ? ` (${payload.agentId})` : ""}`,
    },
    {
      title: "Actor",
      value: `${cleanCardText(payload.actorName)} (${cleanCardText(payload.actorRole)})`,
    },
  ];

  if (payload.priorityLevel) {
    facts.push({
      title: "Priority",
      value: cleanCardText(payload.priorityLevel),
    });
  }

  if (trainerMentions.length > 0) {
    facts.push({
      title: "Assigned Trainer",
      value: trainerMentions.map((m) => m.plainLabel).join(", "),
    });
  }

  if (qaMentions.length > 0) {
    facts.push({
      title: "Account QA",
      value: qaMentions.map((m) => m.plainLabel).join(", "),
    });
  }

  if (payload.details) {
    for (const [k, v] of Object.entries(payload.details)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        facts.push({ title: cleanCardText(k), value: cleanCardText(v) });
      }
    }
  }

  const adaptiveCard: Record<string, unknown> = {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    type: "AdaptiveCard",
    version: "1.4",
    msteams: {
      width: "Full",
      ...(mentionEntities.length > 0 ? { entities: mentionEntities } : {}),
    },
    body: [
      {
        type: "TextBlock",
        text: stage.badge,
        size: "Small",
        weight: "Bolder",
        color: stage.accent,
        spacing: "None",
      },
      {
        type: "TextBlock",
        text: cleanCardText(payload.headline),
        size: "Large",
        weight: "Bolder",
        wrap: true,
        spacing: "Small",
      },
      {
        type: "TextBlock",
        text: cleanCardText(payload.summary),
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
            text: stage.mentionBlock,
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
        title: cleanCardText(actionLabel, "Open in Pulse"),
        url: primaryActionUrl,
      },
    ],
  };

  const teamsBody = {
    type: "message",
    mentions: mentions.map((m) => ({
      name: m.name,
      email: m.email || null,
      role: m.role,
      aadObjectId: m.aadObjectId || null,
      atToken: `<at>${m.name}</at>`,
    })),
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: adaptiveCard,
      },
    ],
  };

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(teamsBody),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Teams webhook failed (${res.status}): ${errText}`);
  }
}

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as PulseNotifyEventInput;

    if (!payload?.ticketId || !payload?.headline) {
      return NextResponse.json(
        { error: "Missing required ticketId or headline" },
        { status: 400 }
      );
    }

    const baseUrl = getAppBaseUrl(req);
    const encodedTicket = encodeURIComponent(payload.ticketId);
    const focusQuery = payload.focusAction
      ? `&focus=${encodeURIComponent(payload.focusAction)}`
      : "";

    const coachingUrl = `${baseUrl}/dashboard/coaching?ticket=${encodedTicket}`;
    const intakeUrl = `${baseUrl}/dashboard/intake?ticket=${encodedTicket}`;
    const reviewUrl = `${baseUrl}/dashboard/review?ticket=${encodedTicket}`;

    const targetPath = payload.targetPath || "/dashboard/coaching";
    const separator = targetPath.includes("?") ? "&" : "?";
    const primaryActionUrl = `${baseUrl}${targetPath}${separator}ticket=${encodedTicket}${focusQuery}`;
    const actionLabel =
      payload.actionButtonLabel || "Acknowledge & Log Coaching in Pulse";

    const mentions = resolveIntendedMentions(
      payload.account || "",
      payload.mentions
    );
    const email = buildEmailContent(
      payload,
      coachingUrl,
      intakeUrl,
      reviewUrl,
      primaryActionUrl,
      actionLabel,
      mentions
    );

    const envTo = parseRecipients(process.env.PULSE_NOTIFY_TO);
    const envCc = parseRecipients(process.env.PULSE_NOTIFY_CC);
    const { to, cc, trainerName } = resolveAccountRecipients(
      payload.account || "",
      envTo,
      envCc
    );

    let teamsSent = false;
    let teamsError: string | null = null;
    const teamsWebhookUrl = process.env.TEAMS_TQ_FEEDBACK_WEBHOOK_URL?.trim();

    if (teamsWebhookUrl) {
      try {
        await postToTeamsWebhook(
          teamsWebhookUrl,
          payload,
          primaryActionUrl,
          actionLabel,
          mentions
        );
        teamsSent = true;
      } catch (err) {
        teamsError = err instanceof Error ? err.message : "Teams webhook error";
      }
    }

    let emailSent = false;
    let emailSkipped = false;

    if (
      !process.env.SMTP_HOST ||
      !process.env.SMTP_USER ||
      !process.env.SMTP_PASS ||
      to.length === 0
    ) {
      emailSkipped = true;
    } else {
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
      emailSent = true;
    }

    return NextResponse.json({
      ok: true,
      teamsSent,
      teamsError,
      emailSent,
      emailSkipped,
      actionUrl: primaryActionUrl,
      coachingUrl,
      intakeUrl,
      reviewUrl,
      mentions,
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