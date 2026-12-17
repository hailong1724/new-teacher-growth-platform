import { prisma } from "./prisma";
import { WEBHOOK_EVENT_LABELS, parseWebhookEvents } from "./domain";

export { WEBHOOK_EVENT_LABELS, parseWebhookEvents };

export interface NotificationTarget {
  userId?: string;
  role?: string;
  project?: string;
}

export function buildWebhookPayload(
  platform: string,
  title: string,
  lines: string[],
  linkPath: string
): Record<string, unknown> {
  if (platform === "dingtalk") {
    return {
      msgtype: "markdown",
      markdown: {
        title,
        text: `### ${title}\n\n${lines.map((l) => `- ${l}`).join("\n")}\n\n查看路径：\`${linkPath}\``,
      },
    };
  }
  if (platform === "generic") {
    return {
      title,
      lines,
      linkPath,
      timestamp: new Date().toISOString(),
    };
  }
  // wecom (默认)
  return {
    msgtype: "markdown",
    markdown: {
      content: `### ${title}\n${lines.map((l) => `> ${l}`).join("\n")}\n\n查看路径：\`${linkPath}\``,
    },
  };
}

export async function sendWebhookNotification(params: {
  eventType: string;
  title: string;
  lines: string[];
  linkPath: string;
  forceTest?: boolean;
  overrideUrl?: string;
  overridePlatform?: string;
}): Promise<{ status: "sent" | "skipped" | "failed"; responseCode?: number; errorMessage?: string }> {
  try {
    const config = await prisma.systemConfig.findUnique({ where: { id: "default" } });
    const enabled = config?.webhookEnabled ?? false;
    const platform = String(params.overridePlatform || config?.webhookPlatform || "wecom");
    const url = String(params.overrideUrl ?? config?.webhookUrl ?? "").trim();
    const events = parseWebhookEvents(config?.webhookEventsJson);

    if (!params.forceTest) {
      if (!enabled || !url || !events.includes(params.eventType)) {
        return { status: "skipped" };
      }
    }

    if (!url) {
      const errorMessage = "未配置 Webhook 地址";
      await prisma.webhookDeliveryLog.create({
        data: {
          eventType: params.eventType,
          platform,
          title: params.title,
          payloadSummary: params.lines.join(" | ").slice(0, 200),
          status: "failed",
          errorMessage,
        },
      });
      return { status: "failed", errorMessage };
    }

    const payload = buildWebhookPayload(platform, params.title, params.lines, params.linkPath);
    const payloadSummary = params.lines.join(" | ").slice(0, 200);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      const status = res.ok ? "sent" : "failed";
      const errorMessage = res.ok ? "" : `HTTP ${res.status}`;
      await prisma.webhookDeliveryLog.create({
        data: {
          eventType: params.eventType,
          platform,
          title: params.title,
          payloadSummary,
          status,
          responseCode: res.status,
          errorMessage,
        },
      });
      return { status, responseCode: res.status, errorMessage };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message.slice(0, 180) : "请求失败";
      await prisma.webhookDeliveryLog.create({
        data: {
          eventType: params.eventType,
          platform,
          title: params.title,
          payloadSummary,
          status: "failed",
          errorMessage,
        },
      });
      return { status: "failed", errorMessage };
    }
  } catch (err) {
    console.error("sendWebhookNotification error:", err);
    return { status: "failed", errorMessage: "Webhook 调度异常" };
  }
}

export async function notifyBusinessEvent(params: {
  eventType: string;
  title: string;
  body: string;
  linkUrl: string;
  severity?: "info" | "warning" | "urgent";
  targets: NotificationTarget[];
  webhookLines?: string[];
  webhookLinkUrl?: string;
  skipWebhook?: boolean;
}): Promise<void> {
  try {
    const validTargets = params.targets.filter((t) => t.userId || t.role);
    if (validTargets.length > 0) {
      await prisma.notification.createMany({
        data: validTargets.map((t) => ({
          eventType: params.eventType,
          title: params.title,
          body: params.body,
          linkUrl: params.linkUrl,
          severity: params.severity || "info",
          targetUserId: t.userId || null,
          targetRole: t.role || "",
          targetProject: t.project || "",
          isRead: false,
          readByIdsJson: "[]",
        })),
      });
    }

    if (!params.skipWebhook) {
      await sendWebhookNotification({
        eventType: params.eventType,
        title: params.title,
        lines: params.webhookLines || [params.body],
        linkPath: params.webhookLinkUrl ?? params.linkUrl,
      });
    }
  } catch (err) {
    console.error("notifyBusinessEvent error:", err);
  }
}
