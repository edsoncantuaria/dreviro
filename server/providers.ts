import { createHmac, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";

export function smtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

export async function sendResetEmail(email: string, link: string): Promise<void> {
  if (!smtpConfigured()) throw new Error("smtp-not-configured");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT ?? 587) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: "Dreviro — redefinir senha / reset password / restablecer contraseña",
    text: [
      `Abra o link para definir uma nova senha (válido por 1 hora):\n${link}`,
      `Open the link to set a new password (valid for 1 hour):\n${link}`,
      `Abra el enlace para definir una nueva contraseña (válido por 1 hora):\n${link}`,
    ].join("\n\n"),
  });
}

export function verifyStripeSignature(payload: string, header: string | undefined, secret: string): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = parts["t"];
  const v1 = parts["v1"];
  if (!t || !v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return safeEqual(expected, v1);
}

export function verifyMercadoPagoSignature(
  header: string | undefined, requestId: string | undefined, dataId: string, secret: string,
): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;
  const manifest = `id:${dataId};request-id:${requestId ?? ""};ts:${ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  return safeEqual(expected, v1);
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export interface CheckoutInput {
  planName: string;
  amountCents: number;
  installments: number;
  email: string;
  reference: string;
}

export async function createStripeCheckout(input: CheckoutInput): Promise<string> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("provider-not-configured");
  const appUrl = process.env.APP_URL ?? "http://localhost:8787";
  const form = new URLSearchParams({
    mode: "payment",
    success_url: `${appUrl}/?billing=ok`,
    cancel_url: `${appUrl}/?billing=cancel`,
    customer_email: input.email,
    client_reference_id: input.reference,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "brl",
    "line_items[0][price_data][unit_amount]": String(input.amountCents),
    "line_items[0][price_data][product_data][name]": `Dreviro ${input.planName.toUpperCase()}`,
    "payment_method_types[0]": "card",
  });
  if (input.installments > 1) {
    form.set("payment_method_options[card][installments][enabled]", "true");
    form.set("payment_method_options[card][installments][plan][count]", String(input.installments));
    form.set("payment_method_options[card][installments][plan][interval]", "month");
    form.set("payment_method_options[card][installments][plan][type]", "fixed_count");
  }
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const data = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !data.url) throw new Error(data.error?.message ?? "stripe-error");
  return data.url;
}

export async function createMercadoPagoCheckout(input: CheckoutInput): Promise<string> {
  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  if (!token) throw new Error("provider-not-configured");
  const appUrl = process.env.APP_URL ?? "http://localhost:8787";
  const res = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ title: `Dreviro ${input.planName.toUpperCase()}`, quantity: 1, currency_id: "BRL", unit_price: input.amountCents / 100 }],
      payer: { email: input.email },
      external_reference: input.reference,
      payment_methods: { installments: input.installments },
      back_urls: { success: `${appUrl}/?billing=ok`, failure: `${appUrl}/?billing=cancel`, pending: `${appUrl}/?billing=pending` },
      auto_return: "approved",
      notification_url: `${appUrl}/api/webhooks/mercadopago`,
    }),
  });
  const data = (await res.json()) as { init_point?: string; message?: string };
  if (!res.ok || !data.init_point) throw new Error(data.message ?? "mercadopago-error");
  return data.init_point;
}

export async function emitEcosystemWebhook(event: string, idempotencyKey: string, data: Record<string, unknown>): Promise<void> {
  const url = process.env.WEBHOOK_OUT_URL;
  if (!url) return;
  const body = JSON.stringify({ event, product: "dreviro", occurredAt: new Date().toISOString(), data });
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Idempotency-Key": idempotencyKey,
  };
  if (process.env.WEBHOOK_OUT_SECRET) {
    const sig = createHmac("sha256", process.env.WEBHOOK_OUT_SECRET).update(body).digest("hex");
    headers["X-Dreviro-Signature"] = `sha256=${sig}`;
  }
  await fetch(url, { method: "POST", headers, body }).catch(() => undefined);
}
