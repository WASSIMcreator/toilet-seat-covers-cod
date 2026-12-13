import type { IncomingMessage, ServerResponse } from "node:http";
import {
  buildCustomerWhatsAppUrl,
  generateOrderId,
  isValidMoroccanPhone,
  normalizeMoroccanPhone,
  toLocalMoroccanPhone,
  type OrderPayload,
} from "../src/lib/order";

const GENERIC_RETRY_ERROR = "وقع مشكل تقني بسيط، عاود الضغط على تأكيد الطلب";
const DEFAULT_ALBARAKA_WEBHOOK_URL =
  "https://script.google.com/macros/s/AKfycbw9bqHm5sMdjRlY6XCopMk5S5Fnhsn74mLirwllox8x_ef28kxWh0Ja46yyI-K9q96yYA/exec";

interface NodeApiRequest extends IncomingMessage {
  body?: unknown;
}

interface NodeApiResponse extends ServerResponse {
  status?: (code: number) => NodeApiResponse;
  json?: (data: unknown) => void;
}

function sendJson(res: NodeApiResponse, statusCode: number, data: unknown): void {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode);
    res.json(data);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: NodeApiRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const MAX_BYTES = 64 * 1024;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BYTES) {
      throw new Error("Payload too large");
    }
    chunks.push(buf);
  }

  const rawText = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(rawText);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCasablancaTime(date: Date): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Casablanca",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function cleanString(value: unknown, maxLength = 250): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

interface WebhookDispatchResult {
  ok: boolean;
  telegram?: boolean;
  error?: string;
}

function buildWebhookPayload(
  order: OrderPayload,
  casablancaTime: string
): Record<string, unknown> {
  const isTestOrder = /(^|\s)(test|تيست)(\s|$)/i.test(order.name);
  const localPhone = toLocalMoroccanPhone(order.phone);
  const waUrl = buildCustomerWhatsAppUrl(order.phone);
  const addressWithWa = order.address ? `${order.address} | ${waUrl}` : waUrl;

  return {
    product: "bathroom",
    id: order.order_id,
    order_id: order.order_id,
    timestamp: new Date().toISOString(),
    timestamp_casablanca: casablancaTime,
    name: order.name,
    full_name: order.name,
    phone: localPhone,
    whatsapp: waUrl,
    whatsapp_url: waUrl,
    city: order.city,
    address: addressWithWa,
    size_note: order.address
      ? `${order.address} — WhatsApp: ${waUrl}`
      : `WhatsApp: ${waUrl}`,
    pack: order.pack_label,
    pack_label: order.pack_label,
    q: order.quantity_boxes,
    quantity_boxes: order.quantity_boxes,
    price: order.total_price,
    total_price: order.total_price,
    source_url: order.source_url,
    user_agent: order.user_agent,
    is_test: isTestOrder,
    src: isTestOrder ? "test" : "direct",
  };
}

async function postToGoogleSheetsWebhook(
  webhookUrl: string,
  order: OrderPayload,
  casablancaTime: string,
  timeoutMs: number
): Promise<WebhookDispatchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const isAppsScript = webhookUrl.includes("script.google.com");
    const response = await fetch(webhookUrl, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": isAppsScript
          ? "text/plain;charset=UTF-8"
          : "application/json",
      },
      body: JSON.stringify(buildWebhookPayload(order, casablancaTime)),
      signal: controller.signal,
    });

    const responseText = await response.text().catch(() => "");
    if (!response.ok) {
      return {
        ok: false,
        error: `HTTP ${response.status}: ${responseText.slice(0, 300)}`,
      };
    }

    if (responseText.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(responseText) as {
          ok?: boolean;
          telegram?: boolean;
          error?: string;
        };
        if (parsed.ok === false) {
          return {
            ok: false,
            error: parsed.error || "Webhook returned ok:false",
          };
        }
        return { ok: true, telegram: parsed.telegram };
      } catch {
        // Non-JSON 200 response from generic webhook is still considered OK
      }
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildTelegramMessage(
  order: OrderPayload,
  casablancaTime: string
): string {
  const addressDisplay = order.address ? order.address : "غير محدد";
  const waUrl = buildCustomerWhatsAppUrl(order.phone);

  return [
    "🛒 <b>طلب جديد — أغطية المراحيض المعقمة</b>",
    "",
    `🆔 <b>رقم الطلب:</b> <code>${escapeHtml(order.order_id)}</code>`,
    `📦 <b>العرض:</b> ${escapeHtml(order.pack_label)} (${escapeHtml(String(order.total_price))} DH)`,
    `👤 <b>الاسم:</b> ${escapeHtml(order.name)}`,
    `📞 <b>الهاتف:</b> ${escapeHtml(order.phone)}`,
    `📍 <b>المدينة:</b> ${escapeHtml(order.city)}`,
    `🏠 <b>العنوان:</b> ${escapeHtml(addressDisplay)}`,
    ...(waUrl
      ? [`💬 <b>WhatsApp:</b> <a href="${escapeHtml(waUrl)}">${escapeHtml(waUrl)}</a>`]
      : []),
    `🕒 <b>التوقيت:</b> ${escapeHtml(casablancaTime)}`,
  ].join("\n");
}

async function dispatchToTelegram(
  botToken: string,
  chatId: string,
  messageHtml: string
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const apiBaseUrl =
      process.env.TELEGRAM_API_BASE_URL?.trim().replace(/\/+$/, "") ||
      "https://api.telegram.org";
    const telegramEndpoint = `${apiBaseUrl}/bot${botToken}/sendMessage`;

    const response = await fetch(telegramEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: messageHtml,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;

    if (!response.ok || !data?.ok) {
      throw new Error(
        `Telegram API error (${response.status}): ${data?.description ?? "Unknown error"}`
      );
    }
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(
  req: NodeApiRequest,
  res: NodeApiResponse
): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { ok: false, error: "Method Not Allowed" });
    return;
  }

  let rawBody: Record<string, unknown>;
  try {
    const parsed = await readJsonBody(req);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      sendJson(res, 400, {
        ok: false,
        error: "بيانات الطلب غير صالحة، يرجى المحاولة مرة أخرى.",
      });
      return;
    }
    rawBody = parsed as Record<string, unknown>;
  } catch {
    sendJson(res, 400, {
      ok: false,
      error: "تعذر قراءة بيانات الطلب، يرجى المحاولة مرة أخرى.",
    });
    return;
  }

  const name = cleanString(rawBody.name, 120);
  const rawPhone = cleanString(rawBody.phone, 40);
  const city = cleanString(rawBody.city, 100);
  const address = cleanString(rawBody.address, 250);

  if (!name || !rawPhone || !city) {
    sendJson(res, 400, {
      ok: false,
      error:
        "يرجى ملء جميع الحقول المطلوبة: الاسم الكامل، رقم الهاتف، والمدينة.",
    });
    return;
  }

  if (name.length < 2) {
    sendJson(res, 400, {
      ok: false,
      error: "يرجى إدخال الاسم الكامل بشكل صحيح.",
    });
    return;
  }

  if (!isValidMoroccanPhone(rawPhone)) {
    sendJson(res, 400, {
      ok: false,
      error: "يرجى إدخال رقم هاتف مغربي صحيح (مثال: 0612345678).",
    });
    return;
  }

  const normalizedPhone = normalizeMoroccanPhone(rawPhone);
  const orderId = cleanString(rawBody.order_id, 40) || generateOrderId();

  const quantityBoxes =
    typeof rawBody.quantity_boxes === "number" &&
    Number.isFinite(rawBody.quantity_boxes) &&
    rawBody.quantity_boxes > 0
      ? Math.round(rawBody.quantity_boxes)
      : 2;

  const totalPrice =
    typeof rawBody.total_price === "number" &&
    Number.isFinite(rawBody.total_price) &&
    rawBody.total_price > 0
      ? Math.round(rawBody.total_price)
      : quantityBoxes === 4
        ? 199
        : 139;

  const packLabel =
    cleanString(rawBody.pack_label, 120) ||
    (quantityBoxes === 4 ? "عرض 4 علب (200 غطاء)" : "عرض العلبتين (100 غطاء)");

  const headerUa =
    typeof req.headers["user-agent"] === "string"
      ? req.headers["user-agent"].slice(0, 400)
      : "";

  const order: OrderPayload = {
    order_id: orderId,
    name,
    phone: normalizedPhone,
    city,
    address,
    pack_label: packLabel,
    quantity_boxes: quantityBoxes,
    total_price: totalPrice,
    source_url: cleanString(rawBody.source_url, 500),
    user_agent: cleanString(rawBody.user_agent, 400) || headerUa,
  };

  const casablancaTime = formatCasablancaTime(new Date());

  try {
    const googleSheetWebhookUrl =
      process.env.GOOGLE_SHEET_WEBHOOK_URL?.trim() ||
      DEFAULT_ALBARAKA_WEBHOOK_URL;
    const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    const telegramChatId = process.env.TELEGRAM_CHAT_ID?.trim();
    const hasDirectTelegram = Boolean(telegramBotToken && telegramChatId);

    if (hasDirectTelegram && telegramBotToken && telegramChatId) {
      // Step A (Backup First): Google Sheets webhook with 5s timeout (non-blocking)
      if (googleSheetWebhookUrl) {
        const backupResult = await postToGoogleSheetsWebhook(
          googleSheetWebhookUrl,
          order,
          casablancaTime,
          5000
        );
        if (!backupResult.ok) {
          console.error(
            "[/api/order] Google Sheets backup failed (non-blocking):",
            {
              order_id: order.order_id,
              error: backupResult.error,
            }
          );
        }
      }

      // Step B (Telegram Dispatch): Direct server-side Bot API
      const messageHtml = buildTelegramMessage(order, casablancaTime);
      await dispatchToTelegram(telegramBotToken, telegramChatId, messageHtml);
    } else if (googleSheetWebhookUrl) {
      // Unified AL BARAKA Backend Mode (writes to Google Sheets + dispatches to @Albaraka_collagene_bot)
      const unifiedResult = await postToGoogleSheetsWebhook(
        googleSheetWebhookUrl,
        order,
        casablancaTime,
        12000
      );
      if (!unifiedResult.ok) {
        throw new Error(
          `Unified AL BARAKA webhook failed: ${unifiedResult.error ?? "Unknown error"}`
        );
      }
    } else {
      console.error(
        "[/api/order] Missing Telegram and Google Sheet webhook configuration.",
        { order }
      );
      sendJson(res, 500, { ok: false, error: GENERIC_RETRY_ERROR });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      order_id: order.order_id,
    });
  } catch (error) {
    // Step C (Error Visibility): Log exact error + payload and return polite Arabic retry message
    console.error("[/api/order] Order dispatch failed:", {
      error: error instanceof Error ? error.message : String(error),
      order,
      timestamp: casablancaTime,
    });

    sendJson(res, 500, { ok: false, error: GENERIC_RETRY_ERROR });
  }
}
