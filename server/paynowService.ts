import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type {
  CartItem,
  PaynowConfigStatus,
  PaynowInitResult,
  PaynowPaymentMode,
  PaynowStatusResult,
  Product,
} from '../src/types/store.ts';
import {
  appendSyncLogOnServer,
  computeServerOrderTotals,
  getEffectivePaynowCredentialsConfig,
  getPaynowTransactionByReference,
  HttpError,
  savePaynowTransactionOnServer,
  updatePaynowTransactionOnServer,
} from './authStore.ts';

const require = createRequire(import.meta.url);
const { Paynow } = require('paynow') as typeof import('paynow');

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const PAYNOW_ALLOWED_HOSTS = new Set(['www.paynow.co.zw', 'paynow.co.zw']);

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;
let cachedFirebaseProjectId: string | null = null;

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId && typeof parsed.projectId === 'string') {
        cachedFirebaseProjectId = parsed.projectId.trim();
        return cachedFirebaseProjectId;
      }
    }
  } catch {
    // Fallback below
  }
  cachedFirebaseProjectId = (process.env.FIREBASE_PROJECT_ID || 'polar-ground-h8gvj').trim();
  return cachedFirebaseProjectId;
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public verification certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Number(maxAgeMatch[1])) : 3600;
  cachedCerts = {
    certs,
    expiresAtMs: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

export async function verifyFirebaseIdToken(
  token: string
): Promise<{ uid: string; email: string; name?: string } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(
      Buffer.from(encodedHeader, 'base64url').toString('utf8')
    ) as { alg?: string; kid?: string };
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const projectId = getFirebaseProjectId();
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300 ||
      payload.email_verified !== true ||
      !payload.email
    ) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, Buffer.from(encodedSignature, 'base64url'));
    if (!signatureValid) return null;

    return {
      uid: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export function getPaynowConfigStatus(): PaynowConfigStatus {
  const { integrationId, integrationKey, credentialSource } = getEffectivePaynowCredentialsConfig();
  return {
    configured: Boolean(integrationId && integrationKey),
    credentialSource,
    modes: ['web', 'ecocash', 'onemoney'],
  };
}

function getPaynowCredentials(): { integrationId: string; integrationKey: string } {
  const { integrationId, integrationKey } = getEffectivePaynowCredentialsConfig();
  if (!integrationId || !integrationKey) {
    throw new HttpError(
      503,
      'Paynow service credentials are not configured. Set PAYNOW_INTEGRATION_ID and PAYNOW_INTEGRATION_KEY in environment secrets or save them in Admin -> Commerce Core.'
    );
  }
  return { integrationId, integrationKey };
}

function isTrustedPaynowUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return PAYNOW_ALLOWED_HOSTS.has(host) || host.endsWith('.paynow.co.zw');
  } catch {
    return false;
  }
}

function resolveCallbackBaseUrl(requestOriginHint?: string): string {
  const isLocalOrigin = (host: string): boolean => {
    const clean = host.toLowerCase();
    return (
      clean.startsWith('localhost') ||
      clean.startsWith('127.0.0.1') ||
      clean.startsWith('0.0.0.0')
    );
  };

  if (requestOriginHint) {
    try {
      const parsed = new URL(requestOriginHint);
      if (parsed.protocol === 'https:' && !isLocalOrigin(parsed.hostname)) {
        return parsed.origin;
      }
    } catch {
      // Fallback to APP_URL
    }
  }

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback below
    }
  }

  if (requestOriginHint) {
    try {
      const parsed = new URL(requestOriginHint);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback below
    }
  }
  return `http://localhost:${Number(process.env.PORT) || 3000}`;
}

function resolveResultAndReturnUrls(reference: string, originHint?: string): {
  resultUrl: string;
  returnUrl: string;
} {
  const baseUrl = resolveCallbackBaseUrl(originHint);
  return {
    resultUrl: `${baseUrl}/api/payments/paynow/result`,
    returnUrl: `${baseUrl}/?paynow_ref=${encodeURIComponent(reference)}`,
  };
}

function createPaynowClient(resultUrl?: string, returnUrl?: string) {
  const { integrationId, integrationKey } = getPaynowCredentials();
  const client = new Paynow(integrationId, integrationKey);
  if (resultUrl) client.resultUrl = resultUrl;
  if (returnUrl) client.returnUrl = returnUrl;
  return client;
}

function normalizePaynowPhone(rawPhone: string | undefined, mode: PaynowPaymentMode): string {
  if (mode === 'web') return '';
  let digits = String(rawPhone || '').replace(/[\s()-]+/g, '');
  if (digits.startsWith('+263')) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith('263') && digits.length === 12) {
    digits = `0${digits.slice(3)}`;
  }
  if (!/^07[0-9]{8}$/.test(digits)) {
    throw new HttpError(
      400,
      'Enter a valid Zimbabwe mobile number (e.g. 0771234567 for EcoCash or 0711234567 for OneMoney).'
    );
  }
  if (mode === 'ecocash' && !digits.startsWith('077') && !digits.startsWith('078')) {
    throw new HttpError(400, 'EcoCash mobile money requires an Econet number starting with 077 or 078.');
  }
  if (mode === 'onemoney' && !digits.startsWith('071')) {
    throw new HttpError(400, 'OneMoney mobile money requires a NetOne number starting with 071.');
  }
  return digits;
}

function sanitizePaynowLabel(raw: string): string {
  return raw
    .replace(/&/g, ' and ')
    .replace(/[=#+?%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'Offside Apparell Item';
}

function isPaynowSdkCompatibleEmail(email: string): boolean {
  return /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/.test(email);
}

export function isPaynowPaidStatus(status: string | undefined): boolean {
  const clean = String(status || '').trim().toLowerCase();
  return clean === 'paid' || clean === 'awaiting delivery';
}

export async function initiatePaynowTransaction(params: {
  callerId: string;
  callerEmail: string;
  items: CartItem[];
  shippingMethod: 'express' | 'standard';
  discountCode?: string;
  discountPercentage?: number;
  email?: string;
  mode: PaynowPaymentMode;
  phone?: string;
  currentProducts?: Product[];
  originHint?: string;
}): Promise<PaynowInitResult> {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new HttpError(400, 'Your cart is empty. Add at least one item before paying with Paynow.');
  }

  const mode: PaynowPaymentMode =
    params.mode === 'ecocash' || params.mode === 'onemoney' ? params.mode : 'web';
  const normalizedPhone = normalizePaynowPhone(params.phone, mode);

  const requestedEmail = String(params.email || params.callerEmail || '').trim().toLowerCase();
  const effectiveEmail = isPaynowSdkCompatibleEmail(requestedEmail)
    ? requestedEmail
    : isPaynowSdkCompatibleEmail(params.callerEmail)
    ? params.callerEmail
    : '';

  if (mode !== 'web' && !effectiveEmail) {
    throw new HttpError(
      400,
      'Mobile money checkout requires a standard contact email address (e.g. name@domain.com).'
    );
  }

  const totals = computeServerOrderTotals({
    items: params.items,
    shippingMethod: params.shippingMethod === 'standard' ? 'standard' : 'express',
    discountCode: params.discountCode,
    discountPercentage: params.discountPercentage,
    currentProducts: params.currentProducts,
  });

  if (totals.total <= 0) {
    throw new HttpError(400, 'Paynow transaction total must be greater than zero.');
  }

  const reference = `PN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const { resultUrl, returnUrl } = resolveResultAndReturnUrls(reference, params.originHint);
  const paynow = createPaynowClient(resultUrl, returnUrl);

  const payment = effectiveEmail
    ? paynow.createPayment(reference, effectiveEmail)
    : paynow.createPayment(reference);

  if (totals.discountAmount === 0) {
    for (const item of totals.resolvedItems) {
      payment.add(
        sanitizePaynowLabel(`${item.title} (${item.size})`),
        Math.round(item.price * 100) / 100,
        item.quantity
      );
    }
    if (totals.shippingAmount > 0) {
      payment.add(
        params.shippingMethod === 'express' ? 'DHL Express Priority' : 'Standard Courier',
        Math.round(totals.shippingAmount * 100) / 100,
        1
      );
    }
    if (totals.taxAmount > 0) {
      payment.add('Estimated Tax', Math.round(totals.taxAmount * 100) / 100, 1);
    }
  } else {
    payment.add(
      sanitizePaynowLabel(`Offside Apparel Order ${reference} (${totals.resolvedItems.length} items)`),
      Math.round(totals.total * 100) / 100,
      1
    );
  }

  // Prevent JS floating-point precision drift (e.g. 34.99 + 2.8 + 12 = 49.790000000000006)
  const exactTotal = Math.round(totals.total * 100) / 100;
  payment.total = () => exactTotal;

  let initResponse;
  try {
    initResponse =
      mode === 'web'
        ? await paynow.send(payment)
        : await paynow.sendMobile(payment, normalizedPhone, mode);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to connect to Paynow service.';
    throw new HttpError(502, `Paynow initiation error: ${msg}`);
  }

  if (!initResponse) {
    throw new HttpError(
      502,
      'Paynow service did not respond. Verify PAYNOW_INTEGRATION_ID, PAYNOW_INTEGRATION_KEY, and network access.'
    );
  }

  if (!initResponse.success) {
    throw new HttpError(400, initResponse.error || 'Paynow rejected the payment initiation request.');
  }

  if (!isTrustedPaynowUrl(initResponse.pollUrl)) {
    throw new HttpError(502, 'Paynow returned an invalid poll URL.');
  }

  const redirectUrl =
    mode === 'web' && initResponse.redirectUrl
      ? isTrustedPaynowUrl(initResponse.redirectUrl)
        ? initResponse.redirectUrl
        : undefined
      : undefined;

  if (mode === 'web' && !redirectUrl) {
    throw new HttpError(502, 'Paynow web checkout did not return a valid HTTPS redirect URL.');
  }

  const now = Date.now();
  savePaynowTransactionOnServer({
    reference,
    userId: params.callerId,
    email: effectiveEmail || requestedEmail,
    mode,
    phone: normalizedPhone || undefined,
    amount: totals.total,
    currency: totals.currency,
    pollUrl: initResponse.pollUrl,
    redirectUrl,
    instructions: initResponse.instructions,
    status: initResponse.status || 'sent',
    paid: false,
    consumed: false,
    createdAtMillis: now,
    updatedAtMillis: now,
  });

  appendSyncLogOnServer(
    'PAYNOW_TX_INITIATED',
    `Initiated ${mode.toUpperCase()} transaction ${reference} for $${totals.total} ${totals.currency}.`,
    'info'
  );

  return {
    reference,
    mode,
    amount: totals.total,
    currency: totals.currency,
    status: initResponse.status || 'sent',
    redirectUrl,
    instructions: initResponse.instructions,
    innbucksInfo: initResponse.innbucks_info,
  };
}

export async function pollPaynowTransactionStatus(params: {
  reference: string;
  callerId: string;
}): Promise<PaynowStatusResult> {
  const tx = getPaynowTransactionByReference(params.reference);
  if (!tx) {
    throw new HttpError(404, 'Paynow transaction reference was not found.');
  }
  if (tx.userId !== params.callerId) {
    throw new HttpError(403, 'You are not authorized to inspect this Paynow transaction.');
  }
  if (!isTrustedPaynowUrl(tx.pollUrl)) {
    throw new HttpError(400, 'Stored Paynow poll URL is invalid.');
  }

  if (tx.paid) {
    return {
      reference: tx.reference,
      mode: tx.mode,
      amount: tx.amount,
      status: tx.status,
      paid: true,
      paynowReference: tx.paynowReference,
      consumed: tx.consumed,
    };
  }

  const paynow = createPaynowClient();
  let statusResp;
  try {
    statusResp = await paynow.pollTransaction(tx.pollUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to poll Paynow service.';
    throw new HttpError(502, `Paynow poll error: ${msg}`);
  }

  if (!statusResp) {
    throw new HttpError(502, 'Paynow status poll returned an empty response.');
  }

  const rawStatus = String(statusResp.status || tx.status || 'sent').toLowerCase();
  const paidMethod = (statusResp as unknown as { paid?: () => boolean }).paid;
  const isPaid =
    typeof paidMethod === 'function' ? Boolean(paidMethod.call(statusResp)) : isPaynowPaidStatus(rawStatus);
  const paynowRefValue = (statusResp as unknown as { paynowReference?: string; paynowreference?: string })
    .paynowReference ||
    (statusResp as unknown as { paynowreference?: string }).paynowreference;

  const updated =
    updatePaynowTransactionOnServer(tx.reference, {
      status: rawStatus,
      paid: isPaid,
      paynowReference: paynowRefValue || tx.paynowReference,
    }) || tx;

  if (isPaid && !tx.paid) {
    appendSyncLogOnServer(
      'PAYNOW_PAYMENT_CONFIRMED',
      `Paynow confirmed payment for ${tx.reference} ($${tx.amount} ${tx.currency}, status=${rawStatus}).`,
      'success'
    );
  }

  return {
    reference: updated.reference,
    mode: updated.mode,
    amount: updated.amount,
    status: updated.status,
    paid: updated.paid,
    paynowReference: updated.paynowReference,
    consumed: updated.consumed,
  };
}

export async function handlePaynowResultWebhook(
  body: Record<string, unknown>
): Promise<{ accepted: boolean; status?: string }> {
  const reference = String(body.reference || '').trim();
  if (!reference) {
    return { accepted: false };
  }

  const tx = getPaynowTransactionByReference(reference);
  if (!tx) {
    return { accepted: false };
  }

  const stringFields: Record<string, string> = {};
  for (const [key, val] of Object.entries(body)) {
    if (typeof val === 'string' || typeof val === 'number') {
      stringFields[key] = String(val);
    }
  }

  const paynow = createPaynowClient();
  if (!paynow.verifyHash(stringFields)) {
    appendSyncLogOnServer(
      'PAYNOW_WEBHOOK_HASH_MISMATCH',
      `Rejected unverified Paynow callback hash for ${reference}.`,
      'warning'
    );
    throw new HttpError(403, 'Invalid Paynow callback hash signature.');
  }

  if (!isTrustedPaynowUrl(tx.pollUrl)) {
    throw new HttpError(400, 'Invalid stored poll URL.');
  }

  // Re-poll Paynow directly using our server-stored trusted pollUrl to verify authoritative status
  const polled = await paynow.pollTransaction(tx.pollUrl);
  const verifiedStatus = String(
    polled?.status || stringFields.status || tx.status || 'sent'
  ).toLowerCase();
  const isPaid = isPaynowPaidStatus(verifiedStatus);

  updatePaynowTransactionOnServer(tx.reference, {
    status: verifiedStatus,
    paid: isPaid,
    paynowReference: stringFields.paynowreference || tx.paynowReference,
  });

  appendSyncLogOnServer(
    isPaid ? 'PAYNOW_WEBHOOK_PAID' : 'PAYNOW_WEBHOOK_UPDATE',
    `Paynow callback for ${tx.reference} verified via pollUrl: status=${verifiedStatus}.`,
    isPaid ? 'success' : 'info'
  );

  return { accepted: true, status: verifiedStatus };
}
