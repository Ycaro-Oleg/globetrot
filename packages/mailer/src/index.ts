import { renderEmail, type EmailPort } from '@globetrot/application';
import nodemailer from 'nodemailer';
/** Email settings, read by each app's own config (the API and the worker both send email). */
export interface EmailConfig {
  readonly host: string;
  readonly port: number;
  /** `Name <address>` shown as the sender. */
  readonly from: string;
  readonly user: string | undefined;
  readonly password: string | undefined;
  /**
   * Resend's API key. When set, email goes through Resend's HTTPS API instead of SMTP (hosts such as Railway's
   * trial plan block outgoing SMTP). Unset: SMTP, as in development with Mailpit.
   */
  readonly resendApiKey?: string | undefined;
  /** Requests per second to Resend's API from this process (`RESEND_MAX_PER_SECOND`); unset: the default. */
  readonly resendMaxPerSecond?: number | undefined;
}

/** Delivery failed. The message holds only a code such as `ECONNREFUSED`: no address, no link. */
export class EmailDeliveryError extends Error {
  constructor(readonly code: string) {
    super(`email delivery failed (${code})`);
    this.name = 'EmailDeliveryError';
  }
}

/**
 * The extra headers of a list email (ADR-0037, #191): one-click unsubscribe from the mail client itself
 * (RFC 2369, RFC 8058). The URL is re-serialised through `URL`, so a header can never carry a line break.
 */
function listHeaders(listUnsubscribe: string | undefined): Record<string, string> | undefined {
  return listUnsubscribe
    ? {
        'List-Unsubscribe': `<${new URL(listUnsubscribe).href}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      }
    : undefined;
}

/**
 * The `EmailPort` over SMTP (nodemailer). Locally it talks to Mailpit, which catches everything. It renders the
 * message in the user's language and sends the plain text and the HTML together. It never logs the recipient or
 * the link, and nodemailer's own error messages (which quote addresses) never leave this function: callers get
 * an error that has only a code.
 */
export function createSmtpEmail(config: EmailConfig): EmailPort {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    // 465 is implicit TLS; the other ports upgrade with STARTTLS when the server offers it.
    secure: config.port === 465,
    ...(config.user === undefined || config.password === undefined
      ? {}
      : { auth: { user: config.user, pass: config.password } }),
    connectionTimeout: 5_000,
    socketTimeout: 10_000,
  });

  return {
    async send(message) {
      const { to, template, locale, data } = message;
      const { subject, text, html } = renderEmail(template, locale, data);
      const headers = listHeaders(message.listUnsubscribe);
      try {
        await transport.sendMail({
          from: config.from,
          to,
          subject,
          text,
          html,
          ...(headers ? { headers } : {}),
        });
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        throw new EmailDeliveryError(typeof code === 'string' ? code : 'UNKNOWN');
      }
    },
  };
}

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';
/** How long a send may take before it counts as failed (`RESEND_TIMEOUT`). */
export const RESEND_TIMEOUT_MS = 10_000;
/**
 * Requests per second one process makes to Resend, unless `RESEND_MAX_PER_SECOND` says otherwise. Resend allows
 * 10 per second per team by default, shared by every key; the API and the worker each stay under half of it.
 */
export const RESEND_MAX_PER_SECOND = 4;
/** Attempts per email when Resend answers `429`: the first one and up to two retries. */
export const RESEND_MAX_ATTEMPTS = 3;
/** The longest `Retry-After` worth waiting for. Longer (a daily quota, say): give up with `RESEND_429`. */
export const RESEND_MAX_RETRY_WAIT_MS = 10_000;
/** The wait before a retry when a `429` has no usable `Retry-After`. */
const DEFAULT_RETRY_WAIT_MS = 1_000;

/** `Retry-After` in milliseconds: whole seconds or an HTTP date; `undefined` when absent or unreadable. */
function retryAfterMs(response: Response, now: number): number | undefined {
  const value = response.headers.get('retry-after')?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export interface ResendOptions {
  /** Stands in for the network in tests. */
  readonly fetch?: typeof fetch | undefined;
  readonly timeoutMs?: number | undefined;
  /** Requests per second this process makes, retries included (`RESEND_MAX_PER_SECOND`). */
  readonly maxPerSecond?: number | undefined;
  /** Stand-ins for the clock and for waiting, in tests. */
  readonly now?: (() => number) | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  /** The `Idempotency-Key` of each email; random by default. */
  readonly newKey?: (() => string) | undefined;
}

/**
 * The `EmailPort` over Resend's HTTPS API (`POST /emails`, bearer key). Same rendering as SMTP.
 *
 * - **Paced:** requests leave at most `maxPerSecond` a second from this process, so the worker's batches stay
 *   under Resend's rate limit (#218). Sends queue for their turn; nothing is dropped.
 * - **A `429` is retried** after its `Retry-After`, up to `RESEND_MAX_ATTEMPTS` attempts, and only when the wait
 *   is at most `RESEND_MAX_RETRY_WAIT_MS`. A `429` means Resend did not accept the email, and every attempt
 *   carries the same `Idempotency-Key`, so a retry never sends it twice. Nothing else is retried.
 * - **Failures carry a code only**, in an `EmailDeliveryError`: `RESEND_<status>` for an error answer,
 *   `RESEND_TIMEOUT` after `timeoutMs`, `RESEND_NETWORK` when Resend cannot be reached.
 *
 * Resend's answer is never read, on success or failure: the body is cancelled to free the connection, because
 * it can quote the address. The key is never logged.
 */
export function createResendEmail(
  config: { readonly from: string; readonly apiKey: string },
  options: ResendOptions = {},
): EmailPort {
  const call = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? RESEND_TIMEOUT_MS;
  const gapMs = 1000 / (options.maxPerSecond ?? RESEND_MAX_PER_SECOND);
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const newKey = options.newKey ?? (() => crypto.randomUUID());
  // The time the next request may leave. Taken synchronously, so concurrent sends queue one after another.
  let nextAt = 0;
  const turn = async () => {
    const at = Math.max(now(), nextAt);
    nextAt = at + gapMs;
    const wait = at - now();
    if (wait > 0) await sleep(wait);
  };

  return {
    async send(message) {
      const { to, template, locale, data } = message;
      const { subject, text, html } = renderEmail(template, locale, data);
      const headers = listHeaders(message.listUnsubscribe);
      const body = JSON.stringify({
        from: config.from,
        to: [to],
        subject,
        text,
        html,
        ...(headers ? { headers } : {}),
      });
      const idempotencyKey = newKey();
      for (let attempt = 1; ; attempt += 1) {
        await turn();
        let response: Response;
        try {
          response = await call(RESEND_ENDPOINT, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${config.apiKey}`,
              'content-type': 'application/json',
              'idempotency-key': idempotencyKey,
            },
            body,
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (error) {
          const name = (error as { name?: unknown }).name;
          throw new EmailDeliveryError(
            name === 'TimeoutError' || name === 'AbortError' ? 'RESEND_TIMEOUT' : 'RESEND_NETWORK',
          );
        }
        // Release the connection without reading what Resend said, whatever it said.
        await response.body?.cancel().catch(() => {});
        if (response.ok) return;
        if (response.status === 429 && attempt < RESEND_MAX_ATTEMPTS) {
          const wait = retryAfterMs(response, now()) ?? DEFAULT_RETRY_WAIT_MS;
          if (wait <= RESEND_MAX_RETRY_WAIT_MS) {
            // Hold every send of this process back too: the limit is Resend's, for all of them.
            nextAt = Math.max(nextAt, now() + wait);
            continue;
          }
        }
        throw new EmailDeliveryError(`RESEND_${response.status}`);
      }
    },
  };
}

/** Resend's HTTPS API when its key is set, SMTP otherwise. What the API and the worker use. */
export function createEmail(
  config: EmailConfig,
  options: Pick<ResendOptions, 'fetch'> = {},
): EmailPort {
  return config.resendApiKey
    ? createResendEmail(
        { from: config.from, apiKey: config.resendApiKey },
        { ...options, maxPerSecond: config.resendMaxPerSecond },
      )
    : createSmtpEmail(config);
}
