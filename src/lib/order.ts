export interface PackOption {
  id: "pack-2" | "pack-4";
  label: string;
  shortLabel: string;
  quantityBoxes: number;
  pieces: number;
  price: number;
  compareAtPrice: number;
  badge: string;
  highlighted?: boolean;
}

export const PACK_OPTIONS: readonly PackOption[] = [
  {
    id: "pack-2",
    label: "عرض العلبتين (100 غطاء)",
    shortLabel: "100 غطاء",
    quantityBoxes: 2,
    pieces: 100,
    price: 139,
    compareAtPrice: 180,
    badge: "1.39 DH للوحدة",
    highlighted: false,
  },
  {
    id: "pack-4",
    label: "عرض 4 علب (200 غطاء)",
    shortLabel: "200 غطاء",
    quantityBoxes: 4,
    pieces: 200,
    price: 199,
    compareAtPrice: 320,
    badge: "الأكثر طلباً 🔥 • أقل من درهم للوحدة",
    highlighted: true,
  },
] as const;

export interface OrderPayload {
  order_id: string;
  name: string;
  phone: string;
  city: string;
  address: string;
  pack_label: string;
  quantity_boxes: number;
  total_price: number;
  source_url: string;
  user_agent: string;
}

/**
 * Strips spaces, dashes, dots, and parentheses from a phone input,
 * then validates Moroccan mobile/landline formats:
 * - 05XXXXXXXX, 06XXXXXXXX, 07XXXXXXXX
 * - +2125XXXXXXXX, +2126XXXXXXXX, +2127XXXXXXXX
 * - 00212[567]XXXXXXXX or 212[567]XXXXXXXX
 */
export function normalizeMoroccanPhone(raw: string): string {
  const arabicDigitsNormalized = raw
    // Strip invisible Unicode bidi/direction/BOM marks injected by iPhone Contacts & autofill
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

  const cleaned = arabicDigitsNormalized.replace(/[\s\-().]/g, "");

  if (/^00212[567]\d{8}$/.test(cleaned)) {
    return `+${cleaned.slice(2)}`;
  }
  if (/^212[567]\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export function isValidMoroccanPhone(raw: string): boolean {
  const normalized = normalizeMoroccanPhone(raw);
  return /^(?:0[567]\d{8}|\+212[567]\d{8})$/.test(normalized);
}

/**
 * Converts any valid Moroccan phone (06..., +2126...) to local 10-digit format (06XXXXXXXX).
 */
export function toLocalMoroccanPhone(raw: string): string {
  const normalized = normalizeMoroccanPhone(raw);
  if (normalized.startsWith("+212") && normalized.length === 13) {
    return `0${normalized.slice(4)}`;
  }
  return normalized;
}

/**
 * Converts any valid Moroccan phone to WhatsApp international digits (2126XXXXXXXX).
 */
export function toMoroccanWhatsAppNumber(raw: string): string {
  const normalized = normalizeMoroccanPhone(raw);
  if (normalized.startsWith("+212") && normalized.length === 13) {
    return normalized.slice(1);
  }
  if (/^0[567]\d{8}$/.test(normalized)) {
    return `212${normalized.slice(1)}`;
  }
  return normalized.replace(/[^\d]/g, "");
}

export function buildCustomerWhatsAppUrl(rawPhone: string): string {
  const waDigits = toMoroccanWhatsAppNumber(rawPhone);
  return waDigits ? `https://wa.me/${waDigits}` : "";
}

export function generateOrderId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      suffix += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `ORD-${suffix}`;
}
