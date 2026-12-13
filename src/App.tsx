import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  PACK_OPTIONS,
  buildCustomerWhatsAppUrl,
  generateOrderId,
  isValidMoroccanPhone,
  normalizeMoroccanPhone,
  toLocalMoroccanPhone,
  type OrderPayload,
  type PackOption,
} from "@/lib/order";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

interface FormFields {
  name: string;
  phone: string;
  city: string;
  address: string;
}

interface FieldErrors {
  name?: string;
  phone?: string;
  city?: string;
}

interface CompletedOrder {
  orderId: string;
  packLabel: string;
  totalPrice: number;
  phone: string;
  city: string;
  name: string;
}

const FAQ_ITEMS = [
  {
    q: "شحال من غطاء كاين فالعرض؟",
    a: "كل علبة فيها 50 غطاء مغلفين كل واحد بوحدو (1PC) باش يبقاو معقمين. عرض العلبتين فيه 100 غطاء بـ 139 درهم فقط، وعرض 4 علب فيه 200 غطاء بـ 199 درهم (أقل من درهم للوحدة).",
  },
  {
    q: "شحال كياخد التوصيل للمدن المغربية؟",
    a: "التوصيل مجاني وسريع لجميع مدن المغرب خلال 24 إلى 48 ساعة فقط من بعد تأكيد الطلب عبر الهاتف.",
  },
  {
    q: "كيفاش كيكون الدفع؟ واش كاين شي تسبيق؟",
    a: "لا، ما كاين حتى تسبيق. الدفع كيكون نقداً عند الاستلام (COD) حتى يوصلك الليفرور وتشد لاكوموند فيديك.",
  },
] as const;

const RAW_WHATSAPP_NUMBER =
  (import.meta.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "212706828446").replace(
    /[^\d]/g,
    ""
  );

// Public AL BARAKA unified Google Apps Script Web App (Telegram token stays strictly on Google's servers)
const ALBARAKA_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbw9bqHm5sMdjRlY6XCopMk5S5Fnhsn74mLirwllox8x_ef28kxWh0Ja46yyI-K9q96yYA/exec";

function isStaticGitHubPagesHost(): boolean {
  if (typeof window === "undefined") return false;
  return /\.github\.io$/i.test(window.location.hostname);
}

function getUtmSummary(): string {
  if (typeof window === "undefined") return "direct";
  try {
    const params = new URLSearchParams(window.location.search);
    const parts: string[] = [];
    const source = params.get("utm_source");
    const medium = params.get("utm_medium");
    const campaign = params.get("utm_campaign");
    const content = params.get("utm_content");
    if (source) parts.push(`source:${source}`);
    if (medium) parts.push(`medium:${medium}`);
    if (campaign) parts.push(`campaign:${campaign}`);
    if (content) parts.push(`content:${content}`);
    return parts.length > 0 ? parts.join(" | ") : "direct";
  } catch {
    return "direct";
  }
}

function getCookieValue(name: string): string {
  try {
    if (typeof document === "undefined") return "";
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : "";
  } catch {
    return "";
  }
}

function getFbcValue(): string {
  const existing = getCookieValue("_fbc");
  if (existing) return existing;
  try {
    if (typeof window === "undefined") return "";
    const fbclid = new URLSearchParams(window.location.search).get("fbclid");
    if (fbclid) return `fb.1.${Date.now()}.${fbclid}`;
  } catch {
    // ignore
  }
  return "";
}

function buildAppsScriptBody(payload: OrderPayload): string {
  const isTestOrder =
    /(^|\s)(test|تيست)(\s|$)/i.test(payload.name) ||
    (typeof window !== "undefined" &&
      /[?&]test=1\b/i.test(window.location.search || ""));
  const localPhone = toLocalMoroccanPhone(payload.phone);
  const waUrl = buildCustomerWhatsAppUrl(payload.phone);

  return JSON.stringify({
    product: "housses_jetables",
    id: payload.order_id,
    order_id: payload.order_id,
    event_id: `lead_${payload.order_id}`,
    purchase_event_id: `pur_${payload.order_id}`,
    timestamp: new Date().toISOString(),
    name: payload.name,
    full_name: payload.name,
    phone: localPhone,
    whatsapp: waUrl,
    whatsapp_url: waUrl,
    city: payload.city,
    address: payload.address || "",
    size_note: payload.address || "أغطية مقاعد المراحيض المعقمة والمقاومة للماء",
    pack: payload.pack_label,
    pack_label: payload.pack_label,
    q: payload.quantity_boxes,
    quantity_boxes: payload.quantity_boxes,
    price: payload.total_price,
    total_price: payload.total_price,
    fbp: isTestOrder ? "" : getCookieValue("_fbp"),
    fbc: isTestOrder ? "" : getFbcValue(),
    source_url: payload.source_url,
    user_agent: payload.user_agent,
    is_test: isTestOrder,
    src: isTestOrder ? "test" : getUtmSummary(),
  });
}

function safeTrackPurchase(order: {
  orderId: string;
  totalPrice: number;
  packLabel: string;
  quantityBoxes: number;
  customerName: string;
}) {
  try {
    const isTestOrder =
      /(^|\s)(test|تيست)(\s|$)/i.test(order.customerName) ||
      (typeof window !== "undefined" &&
        /[?&]test=1\b/i.test(window.location.search || ""));
    if (isTestOrder) return;

    if (typeof window !== "undefined" && typeof window.fbq === "function") {
      window.fbq(
        "track",
        "Lead",
        {
          value: order.totalPrice,
          currency: "MAD",
          content_ids: ["housses-jetables"],
          content_type: "product",
          content_name: order.packLabel,
          num_items: order.quantityBoxes,
        },
        { eventID: `lead_${order.orderId}` }
      );
      window.fbq(
        "track",
        "Purchase",
        {
          value: order.totalPrice,
          currency: "MAD",
          content_ids: ["housses-jetables"],
          content_type: "product",
          content_name: order.packLabel,
          num_items: order.quantityBoxes,
        },
        { eventID: `pur_${order.orderId}` }
      );
    }
  } catch {
    // Never let a blocked or failing Meta Pixel script break order submission
  }
}

export default function LandingPageClient() {
  const [selectedPackId, setSelectedPackId] =
    useState<PackOption["id"]>("pack-2");
  const [fields, setFields] = useState<FormFields>({
    name: "",
    phone: "",
    city: "",
    address: "",
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [completedOrder, setCompletedOrder] = useState<CompletedOrder | null>(
    null
  );
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Sticky bar visibility state
  const [isOrderSectionVisible, setIsOrderSectionVisible] =
    useState<boolean>(false);
  const [isHeroCtaVisible, setIsHeroCtaVisible] = useState<boolean>(true);
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);

  const orderSectionRef = useRef<HTMLElement | null>(null);
  const heroCtaRef = useRef<HTMLButtonElement | null>(null);
  const isSubmittingRef = useRef<boolean>(false);

  const selectedPack =
    PACK_OPTIONS.find((p) => p.id === selectedPackId) ?? PACK_OPTIONS[0];

  const scrollToOrderForm = useCallback(() => {
    const target = orderSectionRef.current;
    if (!target) return;
    try {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      target.scrollIntoView(true);
    }
  }, []);

  // Automatically hide sticky bar when #order-form OR the Hero CTA is in view
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const orderEl = orderSectionRef.current;
    const heroCtaEl = heroCtaRef.current;

    const orderObserver = orderEl
      ? new IntersectionObserver(
          (entries) => {
            if (entries[0]) setIsOrderSectionVisible(entries[0].isIntersecting);
          },
          { threshold: 0.12 }
        )
      : null;

    const heroObserver = heroCtaEl
      ? new IntersectionObserver(
          (entries) => {
            if (entries[0]) setIsHeroCtaVisible(entries[0].isIntersecting);
          },
          { threshold: 0.1 }
        )
      : null;

    if (orderEl && orderObserver) orderObserver.observe(orderEl);
    if (heroCtaEl && heroObserver) heroObserver.observe(heroCtaEl);

    return () => {
      orderObserver?.disconnect();
      heroObserver?.disconnect();
    };
  }, []);

  // Automatically hide sticky bar when any form field is focused (prevents virtual keyboard overlap)
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        setIsInputFocused(true);
      }
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const tag = active?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          setIsInputFocused(false);
        }
      }, 120);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const handleFieldChange = (key: keyof FormFields, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key as keyof FieldErrors]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (serverError) {
      setServerError("");
    }
  };

  const validateFields = (current: FormFields): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedName = current.name.trim();
    const trimmedPhone = current.phone.trim();
    const trimmedCity = current.city.trim();

    if (!trimmedName || trimmedName.length < 2) {
      errors.name = "يرجى إدخال الاسم الكامل";
    }
    if (!trimmedPhone) {
      errors.phone = "يرجى إدخال رقم الهاتف";
    } else if (!isValidMoroccanPhone(trimmedPhone)) {
      errors.phone =
        "رقم الهاتف غير صحيح (مثال: 0612345678 أو +212612345678)";
    }
    if (!trimmedCity) {
      errors.city = "يرجى إدخال المدينة";
    }
    return errors;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Strict double-submit protection
    if (isSubmittingRef.current) return;

    // Merge React state with live FormData so silent iOS/Android autofill is never missed
    const formData = new FormData(event.currentTarget);
    const resolvedFields: FormFields = {
      name: fields.name || String(formData.get("name") ?? ""),
      phone: fields.phone || String(formData.get("phone") ?? ""),
      city: fields.city || String(formData.get("city") ?? ""),
      address: fields.address || String(formData.get("address") ?? ""),
    };
    if (
      resolvedFields.name !== fields.name ||
      resolvedFields.phone !== fields.phone ||
      resolvedFields.city !== fields.city ||
      resolvedFields.address !== fields.address
    ) {
      setFields(resolvedFields);
    }

    setServerError("");
    const errors = validateFields(resolvedFields);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const orderId = generateOrderId();
    const normalizedPhone = normalizeMoroccanPhone(resolvedFields.phone.trim());

    const payload: OrderPayload = {
      order_id: orderId,
      name: resolvedFields.name.trim(),
      phone: normalizedPhone,
      city: resolvedFields.city.trim(),
      address: resolvedFields.address.trim(),
      pack_label: selectedPack.label,
      quantity_boxes: selectedPack.quantityBoxes,
      total_price: selectedPack.price,
      source_url:
        typeof window !== "undefined" ? window.location.href : "",
      user_agent:
        typeof navigator !== "undefined" ? navigator.userAgent : "",
    };

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), 20000)
      : null;

    try {
      let response: Response;
      if (isStaticGitHubPagesHost()) {
        // GitHub Pages static host: dispatch directly to AL BARAKA unified Apps Script (zero CORS preflight)
        response = await fetch(ALBARAKA_APPS_SCRIPT_URL, {
          method: "POST",
          redirect: "follow",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: buildAppsScriptBody(payload),
          signal: controller?.signal,
        });
      } else {
        response = await fetch("/api/order", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller?.signal,
        });
        // Fallback if hosted on a custom domain pointed to GitHub Pages (where /api/order returns 404/405)
        if (response.status === 404 || response.status === 405) {
          response = await fetch(ALBARAKA_APPS_SCRIPT_URL, {
            method: "POST",
            redirect: "follow",
            headers: { "Content-Type": "text/plain;charset=UTF-8" },
            body: buildAppsScriptBody(payload),
            signal: controller?.signal,
          });
        }
      }

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        order_id?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.ok) {
        setServerError(
          data?.error || "وقع مشكل تقني بسيط، عاود الضغط على تأكيد الطلب"
        );
        return;
      }

      const confirmedOrderId = data.order_id || orderId;

      // Fire Meta Pixel Lead + Purchase strictly AFTER confirmed HTTP 200 inside try/catch
      safeTrackPurchase({
        orderId: confirmedOrderId,
        totalPrice: selectedPack.price,
        packLabel: selectedPack.label,
        quantityBoxes: selectedPack.quantityBoxes,
        customerName: payload.name,
      });

      setCompletedOrder({
        orderId: confirmedOrderId,
        packLabel: selectedPack.label,
        totalPrice: selectedPack.price,
        phone: normalizedPhone,
        city: payload.city,
        name: payload.name,
      });

      window.setTimeout(() => {
        try {
          orderSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        } catch {
          orderSectionRef.current?.scrollIntoView(true);
        }
      }, 60);
    } catch (err) {
      const isTimeout =
        err instanceof DOMException && err.name === "AbortError";
      setServerError(
        isTimeout
          ? "انتهت مهلة الاتصال، تأكد من الأنترنت وعاود الضغط على تأكيد الطلب."
          : "تعذر الاتصال بالخادم، تأكد من الأنترنت وعاود الضغط على تأكيد الطلب."
      );
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleResetForNewOrder = () => {
    setCompletedOrder(null);
    setFields({ name: "", phone: "", city: "", address: "" });
    setFieldErrors({});
    setServerError("");
  };

  const shouldHideStickyBar =
    isOrderSectionVisible ||
    isHeroCtaVisible ||
    isInputFocused ||
    completedOrder !== null;

  const optionalWhatsAppHref =
    RAW_WHATSAPP_NUMBER && completedOrder
      ? `https://wa.me/${RAW_WHATSAPP_NUMBER}?text=${encodeURIComponent(
          `السلام عليكم، سجلت الطلب رقم ${completedOrder.orderId} (${completedOrder.packLabel} - ${completedOrder.totalPrice} DH).`
        )}`
      : "";

  return (
    <div className="page-shell">
      {/* 1. Top Urgency Bar */}
      <header role="banner">
        <div className="urgency-bar">
          🚚 توصيل مجاني لجميع مدن المغرب • الدفع عند الاستلام 🇲🇦
        </div>

        {/* Clean Slim Brand Bar (Reference Structure) */}
        <div className="brand-nav">
          <div className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <div>
              <span className="brand-name">SafeCover</span>
              <span className="brand-tagline">حماية ونظافة يومية</span>
            </div>
          </div>

          <button
            type="button"
            className="nav-cart-btn"
            onClick={scrollToOrderForm}
            aria-label="الانتقال إلى استمارة الطلب"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            <span>اطلب الآن</span>
            <span className="nav-cart-badge">{selectedPack.quantityBoxes}</span>
          </button>
        </div>
      </header>

      <main>
        {/* 2. Hero Showcase Stage (Reference Design Structure in Medical Navy & Ocean Blue) */}
        <section className="hero-stage" aria-labelledby="hero-heading">
          <h1 id="hero-heading" className="hero-title">
            حماية فورية{" "}
            <span className="hero-title-accent">ونظافة مضمونة في كل مكان</span>
          </h1>
          <p className="hero-subtitle">
            100 غطاء مرحاض معقم ومقاوم للماء (علبتان) — أقل من 1.40 درهم للوحدة
          </p>

          <div className="hero-media-card">
            <img
              src="./images/hero.jpg"
              alt="أغطية مقاعد المراحيض المعقمة والمقاومة للماء — 50 قطعة في كل علبة"
              className="hero-image"
              width={448}
              height={415}
              fetchPriority="high"
            />
            <div className="hero-badge-row">
              <span className="hero-floating-badge">
                <span className="hero-badge-dot" aria-hidden="true" />
                معقم 100% • مقاوم للماء
              </span>
            </div>
          </div>

          <div className="hero-offer-pill">عرض خاص: العلبتين (100 غطاء)</div>

          <div className="hero-price-row">
            <span className="hero-price-main price-ltr">139 DH</span>
            <div className="hero-price-meta">
              <span className="hero-price-only">فقط</span>
              <span className="hero-price-old">
                بدلاً من <span className="price-ltr">180 DH</span>
              </span>
            </div>
          </div>

          <p className="hero-delivery-sub">
            الدفع عند الاستلام • التوصيل بالمجان
          </p>

          <button
            ref={heroCtaRef}
            type="button"
            className="primary-cta"
            onClick={scrollToOrderForm}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            <span>
              اطلب الآن — <span className="price-ltr">139 DH</span>
            </span>
          </button>

          <p className="hero-urgency-note">
            التوصيل خلال 24-48 ساعة • عرض محدود اليوم
          </p>

          {/* 2-Column Side-by-Side Benefit Cards (Reference Structure) */}
          <h2 className="hero-pair-heading">لماذا تختار عرض العلبتين؟</h2>
          <div className="hero-pair-grid">
            <div className="hero-feature-card">
              <h3 className="hero-feature-title">🛡️ حماية طبية فورية</h3>
              <ul className="hero-feature-list">
                <li>• عازل 100% للماء والبكتيريا</li>
                <li>• طبقة قوية ما كتقطعش</li>
                <li>• آمن للكبار والأطفال</li>
              </ul>
            </div>
            <div className="hero-feature-card">
              <h3 className="hero-feature-title">✈️ عملي ومغلف فردياً</h3>
              <ul className="hero-feature-list">
                <li>• كل غطاء فكيس معقم بوحدو</li>
                <li>• كيدخل فالصاك أو الجيب</li>
                <li>• مثالي للعمل والسفر</li>
              </ul>
            </div>
          </div>

          {/* Social Proof Rating Row (Reference Structure) */}
          <div className="social-proof-bar">
            <div className="proof-avatars" aria-hidden="true">
              <span className="proof-avatar">س</span>
              <span className="proof-avatar">م</span>
              <span className="proof-avatar">ن</span>
            </div>
            <div className="proof-rating-copy">
              <div className="proof-stars-line">
                <span className="proof-star-icon" aria-hidden="true">
                  ★
                </span>
                4.9/5 (أكثر من 2,400 طلب ناجح في المغرب)
              </div>
              <div className="proof-sub-line">
                معقم 100% • جودة مضمونة • توصيل لجميع المدن
              </div>
            </div>
          </div>

          {/* 4-Icon Horizontal Trust Strip (Reference Structure) */}
          <div className="hero-trust-strip" aria-label="ضمانات الجودة">
            <div className="hero-trust-item">
              <span className="hero-trust-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <span className="hero-trust-label">معقم 100%</span>
            </div>
            <div className="hero-trust-item">
              <span className="hero-trust-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                </svg>
              </span>
              <span className="hero-trust-label">مقاوم للماء</span>
            </div>
            <div className="hero-trust-item">
              <span className="hero-trust-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="1" y="3" width="15" height="13" />
                  <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                  <circle cx="5.5" cy="18.5" r="2.5" />
                  <circle cx="18.5" cy="18.5" r="2.5" />
                </svg>
              </span>
              <span className="hero-trust-label">توصيل سريع</span>
            </div>
            <div className="hero-trust-item">
              <span className="hero-trust-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="2" y="6" width="20" height="12" rx="2" />
                  <circle cx="12" cy="12" r="2" />
                  <path d="M6 12h.01M18 12h.01" />
                </svg>
              </span>
              <span className="hero-trust-label">الدفع عند الاستلام</span>
            </div>
          </div>
        </section>

        {/* 3. COD Order Form — Directly Below Hero Showcase */}
        <section
          id="order-form"
          ref={orderSectionRef}
          className="order-section"
          aria-labelledby="order-heading"
        >
          {completedOrder ? (
            <div className="thank-you-card" role="status" aria-live="polite">
              <div className="thank-you-icon" aria-hidden="true">
                <svg
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <h2 id="order-heading" className="thank-you-title">
                شكراً لك! تم تسجيل طلبك بنجاح ✅
              </h2>
              <p className="thank-you-subtitle">
                غادي نتواصلو معاك قريباً لتأكيد التوصيل.
              </p>

              <div className="thank-you-summary">
                <div className="summary-row">
                  <span className="summary-key">رقم الطلب</span>
                  <span className="summary-val summary-val--code">
                    {completedOrder.orderId}
                  </span>
                </div>
                <div className="summary-row">
                  <span className="summary-key">العرض المختار</span>
                  <span className="summary-val">
                    {completedOrder.packLabel}
                  </span>
                </div>
                <div className="summary-row">
                  <span className="summary-key">المجموع (توصيل مجاني)</span>
                  <span className="summary-val summary-val--price price-ltr">
                    {completedOrder.totalPrice} DH
                  </span>
                </div>
                <div className="summary-row">
                  <span className="summary-key">رقم الهاتف</span>
                  <span className="summary-val" dir="ltr">
                    {completedOrder.phone}
                  </span>
                </div>
                <div className="summary-row">
                  <span className="summary-key">المدينة</span>
                  <span className="summary-val">{completedOrder.city}</span>
                </div>
              </div>

              {optionalWhatsAppHref ? (
                <a
                  href={optionalWhatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whatsapp-optional-btn"
                >
                  تواصل معنا عبر واتساب (اختياري)
                </a>
              ) : null}

              <button
                type="button"
                className="secondary-reset-btn"
                onClick={handleResetForNewOrder}
              >
                تسجيل طلب آخر
              </button>
            </div>
          ) : (
            <div className="order-card">
              <div className="order-card-header">
                <span className="order-eyebrow">⚡ طلب سريع في ثوانٍ</span>
                <h2 id="order-heading" className="section-title">
                  عمّر معلوماتك لتأكيد الطلب
                </h2>
                <p className="section-desc">
                  التوصيل مجاني لجميع مدن المغرب والدفع نقداً عند الاستلام
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate>
                {/* Interactive Pack Selector */}
                <fieldset className="pack-group">
                  <legend className="pack-group-legend">
                    1. اختر العرض المناسب لك:
                  </legend>
                  <div className="pack-list">
                    {PACK_OPTIONS.map((pack) => {
                      const isSelected = pack.id === selectedPack.id;
                      return (
                        <label
                          key={pack.id}
                          className={`pack-card${
                            isSelected ? " pack-card--selected" : ""
                          }${pack.highlighted ? " pack-card--upsell" : ""}`}
                        >
                          <input
                            type="radio"
                            name="pack_option"
                            value={pack.id}
                            checked={isSelected}
                            onChange={() => setSelectedPackId(pack.id)}
                            className="pack-radio-input"
                          />
                          <div className="pack-top-row">
                            <div className="pack-left">
                              <span
                                className="pack-radio-visual"
                                aria-hidden="true"
                              >
                                <span className="pack-radio-dot" />
                              </span>
                              <div>
                                <span className="pack-title">{pack.label}</span>
                                <span
                                  className={`pack-badge${
                                    pack.highlighted ? " pack-badge--hot" : ""
                                  }`}
                                >
                                  {pack.badge}
                                </span>
                              </div>
                            </div>
                            <div className="pack-price-col">
                              <span className="pack-price price-ltr">
                                {pack.price} DH
                              </span>
                              <span className="pack-compare price-ltr">
                                {pack.compareAtPrice} DH
                              </span>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Customer Details */}
                <div className="form-fields">
                  <div className="field-group">
                    <label htmlFor="order-name" className="field-label">
                      <span>
                        الاسم الكامل
                        <span className="field-required" aria-hidden="true">
                          *
                        </span>
                      </span>
                    </label>
                    <input
                      id="order-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder="مثال: سلمى العلمي"
                      value={fields.name}
                      onChange={(e) =>
                        handleFieldChange("name", e.target.value)
                      }
                      className={`field-input${
                        fieldErrors.name ? " field-input--error" : ""
                      }`}
                      aria-invalid={Boolean(fieldErrors.name)}
                    />
                    {fieldErrors.name ? (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.name}
                      </p>
                    ) : null}
                  </div>

                  <div className="field-group">
                    <label htmlFor="order-phone" className="field-label">
                      <span>
                        رقم الهاتف
                        <span className="field-required" aria-hidden="true">
                          *
                        </span>
                      </span>
                    </label>
                    <input
                      id="order-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      placeholder="06 12 34 56 78"
                      value={fields.phone}
                      onChange={(e) =>
                        handleFieldChange("phone", e.target.value)
                      }
                      className={`field-input field-input--ltr${
                        fieldErrors.phone ? " field-input--error" : ""
                      }`}
                      aria-invalid={Boolean(fieldErrors.phone)}
                    />
                    {fieldErrors.phone ? (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.phone}
                      </p>
                    ) : null}
                  </div>

                  <div className="field-group">
                    <label htmlFor="order-city" className="field-label">
                      <span>
                        المدينة
                        <span className="field-required" aria-hidden="true">
                          *
                        </span>
                      </span>
                    </label>
                    <input
                      id="order-city"
                      name="city"
                      type="text"
                      autoComplete="address-level2"
                      required
                      placeholder="مثال: الدار البيضاء، الرباط، طنجة..."
                      value={fields.city}
                      onChange={(e) =>
                        handleFieldChange("city", e.target.value)
                      }
                      className={`field-input${
                        fieldErrors.city ? " field-input--error" : ""
                      }`}
                      aria-invalid={Boolean(fieldErrors.city)}
                    />
                    {fieldErrors.city ? (
                      <p className="field-error-text" role="alert">
                        {fieldErrors.city}
                      </p>
                    ) : null}
                  </div>

                  <div className="field-group">
                    <label htmlFor="order-address" className="field-label">
                      <span>العنوان</span>
                      <span className="field-optional">اختياري</span>
                    </label>
                    <input
                      id="order-address"
                      name="address"
                      type="text"
                      autoComplete="street-address"
                      placeholder="الحي أو الشارع (اختياري)"
                      value={fields.address}
                      onChange={(e) =>
                        handleFieldChange("address", e.target.value)
                      }
                      className="field-input"
                    />
                  </div>
                </div>

                {/* Live Total Summary */}
                <div className="order-summary-strip">
                  <span>
                    {selectedPack.shortLabel} •{" "}
                    <span className="order-summary-free">توصيل مجاني</span>
                  </span>
                  <span className="order-summary-total price-ltr">
                    {selectedPack.price} DH
                  </span>
                </div>

                {serverError ? (
                  <div className="form-alert" role="alert">
                    <span aria-hidden="true">⚠️</span>
                    <span>{serverError}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  className="primary-cta"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>جاري تسجيل طلبك...</span>
                    </>
                  ) : (
                    <span>تأكيد الطلب الآن — توصيل مجاني</span>
                  )}
                </button>

                <p className="cod-reassurance">
                  🔒 معلوماتك آمنة وتُستعمل فقط لتأكيد وتوصيل طلبك
                </p>
              </form>
            </div>
          )}
        </section>

        {/* 4A. Benefits & Visual Proof Sections */}
        <section className="content-section" aria-labelledby="benefits-heading">
          <h2 id="benefits-heading" className="section-heading">
            علاش كل أسرة ومسافر كيحتاجو هاد الأغطية؟
          </h2>

          <div className="proof-stack">
            <article className="proof-card">
              <div className="proof-image-wrap">
                <img
                  src="./images/lifestyle.jpg"
                  alt="أكياس فردية صغيرة كدخل فالصاك أو الجيب — مثالية للعمل، السفر والأطفال"
                  className="proof-image"
                  width={448}
                  height={336}
                  loading="lazy"
                />
                <span className="proof-tag">تغليف فردي عملي</span>
              </div>
              <div className="proof-body">
                <h3 className="proof-title">
                  أكياس فردية صغيرة كدخل فالصاك أو الجيب — مثالية للعمل، السفر
                  والأطفال
                </h3>
                <p className="proof-text">
                  كل غطاء مغلف بوحدو في كيس محكم الإغلاق، خفيف وصغير بزاف. ديه
                  معاك للخدمة، المدرسة، المطار، القهاوي أو السفر وبقى ديما
                  مرتاح البال.
                </p>
              </div>
            </article>

            <article className="proof-card">
              <div className="proof-image-wrap">
                <img
                  src="./images/waterproof.jpg"
                  alt="عازل 100% للماء والبكتيريا — حماية كاملة لمقعد المرحاض"
                  className="proof-image"
                  width={448}
                  height={336}
                  loading="lazy"
                />
                <span className="proof-tag">حماية طبية فورية</span>
              </div>
              <div className="proof-body">
                <h3 className="proof-title">عازل 100% للماء والبكتيريا</h3>
                <p className="proof-text">
                  مصنوع من طبقة واقية عالية الجودة مقاومة للماء وما كتقطعش
                  بالزربة، كتمنع أي تلامس مباشر مع السطح وكتحمي صحتك وصحة
                  وليداتك فالمراحيض العمومية.
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* 4B. 3-Step Trust Strip */}
        <section
          className="content-section content-section--tinted"
          aria-labelledby="steps-heading"
        >
          <h2 id="steps-heading" className="section-heading">
            كيفاش تطلب في 3 خطوات ساهلين؟
          </h2>

          <div className="steps-grid">
            <div className="step-card">
              <div className="step-number">1</div>
              <p className="step-label">1. عمّر معلوماتك</p>
            </div>
            <div className="step-card">
              <div className="step-number">2</div>
              <p className="step-label">2. نأكدوا معاك الطلب</p>
            </div>
            <div className="step-card">
              <div className="step-number">3</div>
              <p className="step-label">3. خلّص حتى تشد لاكوموند فيديك</p>
            </div>
          </div>
        </section>

        {/* 4C. Compact FAQ Accordion */}
        <section className="content-section" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="section-heading">
            أسئلة متكررة
          </h2>

          <div className="faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q} className="faq-item">
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <span className="faq-chevron" aria-hidden="true">
                      {isOpen ? "−" : "+"}
                    </span>
                  </button>
                  {isOpen ? <div className="faq-answer">{item.a}</div> : null}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="page-footer">
        <p>توصيل مجاني لجميع مدن المغرب • الدفع عند الاستلام</p>
        <p>أغطية مقاعد المراحيض المعقمة والمقاومة للماء</p>
      </footer>

      {/* 5. Sticky Bottom Bar (Mobile) — Auto-hides when form is in view or input is focused */}
      <div
        className={`sticky-bar${
          shouldHideStickyBar ? " sticky-bar--hidden" : ""
        }`}
        aria-hidden={shouldHideStickyBar}
      >
        <div className="sticky-bar-inner">
          <div className="sticky-price-info">
            <span className="sticky-pack-text">
              {selectedPack.shortLabel} —{" "}
              <span className="price-ltr">{selectedPack.price} DH</span>
            </span>
            <span className="sticky-delivery-text">
              توصيل مجاني • الدفع عند الاستلام
            </span>
          </div>
          <button
            type="button"
            className="sticky-cta-btn"
            onClick={scrollToOrderForm}
          >
            اطلب الآن
          </button>
        </div>
      </div>
    </div>
  );
}
