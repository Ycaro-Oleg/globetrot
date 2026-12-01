# 0012. Email through a port and SMTP, and a verified address for password sign-in

- Status: Accepted (the owner confirmed the verified-email policy on 2026-11-14)
- Date: 2026-11-08 (decided while building #54, recorded here)

## Context
Accounts must be tied to a real inbox and people forget passwords (#54). The production email provider (Resend or Postmark) is not chosen, and nothing may send real email before launch. [ADR-0005](0005-authentication.md) chose Better Auth, which calls our code to send the messages.

## Decision
- **`EmailPort`** in `packages/application`: `send({ to, template, locale, data })`. Templates (`verifyEmail`, `resetPassword`) are rendered by `renderEmail` into subject, plain text and simple HTML from the `email` catalog namespace, in the user's language. No remote images, no tracking, one link, everything interpolated is escaped, the link must be `http(s)`.
- **SMTP adapter** in `apps/api` (`nodemailer`, pinned). Locally it talks to Mailpit. A production provider is a change of `SMTP_*` settings, not of code. Production refuses to start without `SMTP_HOST` and `EMAIL_FROM`.
- **Sent in the background**, so response time does not reveal whether an address has an account. Delivery failures are logged as a template name and an error code only, never an address or a link, and never fail the request.
- **Policy: a password sign-in requires a verified email** (`403 EMAIL_NOT_VERIFIED`), and Google sign-in counts as verified. `REQUIRE_VERIFIED_EMAIL=false` turns it off. **The owner confirmed this default on 2026-11-14** (`REQUIRE_VERIFIED_EMAIL=true` in production).
- **Recovery is non-enumerating.** Resend and reset answer identically for known and unknown addresses. One email per kind per address every 30 s (`429 EMAIL_COOLDOWN` with `Retry-After`), applied to the address as typed, plus a per-client limit. The cooldown lives in the existing `rate_limit` table (a hash of the address).
- **Reset links** last one hour, work once (the token row is deleted on use) and revoke every session. **Verification links** last 24 hours; following one signs the person in, and following it again changes nothing.
- **Language of an email:** stored preference, then the language cookie sent with the request, then English. Never `Accept-Language` (changed on 2026-11-30: see [Later changes](#later-changes)).

## Alternatives considered
- **A provider SDK (Resend, Postmark) now:** locks the choice before the owner decides and needs real credentials.
- **Awaiting the send in the request:** simpler, but leaks account existence through timing.
- **Unverified accounts with a banner:** friendlier at sign-up but weakens "tied to a real inbox"; kept as a setting.
- **A dedicated cooldown table:** more schema for the same guarantee.

## Consequences
Local development needs Mailpit (it is in `compose.yaml`, and CI runs it as a service). The integration tests read the mail the API really sent. When the provider is chosen, only configuration and a deliverability check (SPF, DKIM, DMARC) are left. If the owner rejects the policy, change one default and one sentence of the screens' copy.

## Later changes

**Note (2026-11-28, hotfix after the first deploy):** Railway's trial plan blocks outgoing SMTP, so the chosen provider (Resend) is also reached over its HTTPS API. `packages/mailer` sends through `POST https://api.resend.com/emails` when `RESEND_API_KEY` is set, and through SMTP otherwise (development, Mailpit). Production then needs `SMTP_HOST` **or** `RESEND_API_KEY`, and `EMAIL_FROM`. This is a second adapter behind the same `EmailPort`, not a change of the decision: rendering, background sending and code-only failures are unchanged (Resend failures read `RESEND_<status>`, `RESEND_TIMEOUT` or `RESEND_NETWORK`; Resend's answer is never read).

**Note (2026-11-29, #218):** Resend limits its API to 10 requests per second per team by default. The Resend adapter now paces each process to `RESEND_MAX_PER_SECOND` (default 4, so the API and the worker together stay under it), retries a `429` after its `Retry-After` (at most 3 attempts, and only when the wait is 10 seconds or less, so a daily quota fails at once), and sends one `Idempotency-Key` per email, kept across its retries. Timeouts and other errors are not retried, because Resend may have accepted the email. The response body is cancelled unread on success too. In the worker's batches (trial emails, weekly reminders), an email that still fails gives its claim back as before, is counted as an `email.failed` audit event and reported to monitoring with its template and code only, and the batch goes on with the next person. A failure that is the provider's for everyone stops the round's emails there: a `RESEND_429` that outlasts the retries (a daily quota, say), or a `RESEND_401`/`RESEND_403` (a revoked key, a sending domain no longer verified). The rest are neither tried nor claimed, the failure is reported once, the log says `stopped: provider limit` or `stopped: provider refused`, and the next round tries again. Without this, every person would add a row to the append-only `audit_event` (ADR-0011) and a monitoring event every hour.

- #111: the SMTP adapter moved from `apps/api` to `@globetrot/mailer`, shared with the worker ([ADR-0017](0017-worker-housekeeping.md)).
- More templates use the same rules: `trialEnding` and `trialEnded` (#111, [ADR-0019](0019-plans-trial-and-pip-credits.md)), `weeklyCheckin` (#165, [ADR-0026](0026-saving-habit-and-countdown.md)) and `interestConfirm` (#203, [ADR-0037](0037-interest-list.md)). List emails also carry an unsubscribe link and the `List-Unsubscribe` headers.
- #210 (#204): a confirmation or reset email that fails is also reported to error monitoring and counted as an `email.failed` audit event (template and code only), which the admin dashboard shows ([`authentication.md`](../authentication.md#email-verification-and-recovery)).
- **2026-11-30, automatic language:** the owner decided that the site picks the language of someone who has not chosen one ([ADR-0008, later changes](0008-internationalization.md#later-changes)), so "never `Accept-Language`" no longer holds. Without a stored preference, an email's language is the language cookie, or the native app's `X-Globetrot-Locale` header ([ADR-0039](0039-native-clients-bearer-sessions.md)), else the language detected from the same request exactly as the web app detects it for its pages (`detectedLocale` in `apps/api/src/auth.ts`, on `detectLocale` from `@globetrot/i18n`: `Accept-Language`, then the edge's `cf-ipcountry`, then English). Otherwise a visitor reading the site in Portuguese without ever choosing it would get an English account and an English confirmation email. The stored preference still wins, as before.
