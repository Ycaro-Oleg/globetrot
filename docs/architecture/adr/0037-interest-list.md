# 0037. An interest list with double opt-in

- Status: Accepted (the owner accepted it on 2026-11-29 with the merge of #191; the CTO asked for it on 2026-11-27)
- Date: 2026-11-27

## Context
The site is live, but a visitor who is not ready to sign up has no way to leave an email. The owner decided (2026-11-27) that email capture comes before posts and Stripe. Until now the product stored the email only of people with an account, so this is a new kind of personal data: the address of someone who has no account, given for one purpose, with its own consent and its own retention. Email goes through the existing port and SMTP ([ADR-0012](0012-email-delivery-and-verified-sign-in.md)); the free Resend plan sends 100 emails a day, and sign-up emails must not lose that room to abuse of a public form.

## Decision
- **What is stored** (`interest_list_entry`): the address (trimmed, lower case, nothing else changed), the language (`en` or `pt-BR`), the form's `source` (`landing` or `itinerary`), the first visit's origin (`utm_source`, `utm_medium`, `utm_campaign`, `referrer_domain`, `landing_path`: no query string, no full referrer URL), `internal`, the consent time and the consent text version (set by the server), when it was confirmed, the hash of the pending confirmation token and its expiry, and how many confirmation emails went out in the current 24 hours. **No IP address**: the client address is used only by the in-memory rate limit.
- **What the list promises** (approved by the owner on 2026-11-27): "news about Globetrot and trip-planning tips, at most 2 emails a month, unsubscribe in one click" (pt-BR: "novidades do Globetrot e dicas de planejamento de viagem, no máximo 2 e-mails por mês, cancele em um clique"). The form and the confirmation email say it. The consent version `2026-11-27` (`INTEREST_LIST.consentVersion`) is this wording; a new wording gets a new version in the same change.
- **Double opt-in.** `POST /v1/leads` (no session) answers the same `202` in every case and sends the confirmation in the background, so neither the answer nor its timing says whether the address was already there. Only confirmed entries are on the list. The confirmation link works for 48 hours; the token is 128 random bits, stored only as a SHA-256 hash and compared in constant time.
- **Retention.** Unconfirmed entries are deleted by the worker's housekeeping 7 days after they were made. Confirmed entries are kept until the person unsubscribes or deletes their account.
- **Unsubscribing** is one click and needs no sign-in: every list email has the link and the `List-Unsubscribe` and `List-Unsubscribe-Post` headers (RFC 8058). The link opens a web page with a button, so link scanners unsubscribe nobody; the header is a `POST`. The unsubscribe token is the entry's id with an HMAC of it, so any later email can carry it without storing a secret. Unsubscribing deletes the entry and keeps **only an HMAC-SHA256 of the address** (`interest_list_suppression`), with the time.
- **A suppressed address is never emailed again by the list.** Signing up again answers the same `202` and sends nothing, because anyone can type someone else's address. Coming back is left to a later path where the person proves they own the address without us emailing it at a stranger's request, for example a verified account rejoining from Settings, which clears the hash. That path is out of scope here.
- **The key** for both HMACs is derived with HKDF-SHA256 from `BETTER_AUTH_SECRET` with its own label: no new secret. **Rotating `BETTER_AUTH_SECRET` empties the suppression list** (old hashes no longer match) and voids unsubscribe links in emails already sent.
- **Anti-flooding.** On top of the per-client-address limit: at most 3 confirmation emails per address in 24 hours, and a global daily ceiling on confirmation emails (`INTEREST_LIST_DAILY_EMAILS`, default 50). Over either, the answer is the same `202` and nothing is sent; the log says only that the ceiling was hit.
- **Internal entries** (sent with `internal: true`, or an address in `ADMIN_EMAILS` or on a reserved test domain) go through the whole flow and never count. The confirm result says `internal` as a boolean only.
- **Accounts.** When an account's email is verified and matches an entry, the account export includes the entry and deleting the account deletes it.
- **Nothing personal outside the table.** The address never goes to logs, audit metadata, analytics or tests (tests use made-up addresses on reserved domains).
- **No campaigns.** This only collects and confirms. Sending anything to the list is out of scope, and needs the owner's yes each time. The Privacy policy must name the list (owner).

## Alternatives considered
- **Delete on unsubscribe with no trace:** anyone could resubmit the form and start emailing the person again.
- **Store the unsubscribe token's hash:** later emails could not carry the link without storing the token; an HMAC of the id needs nothing stored.
- **A newsletter provider's hosted form:** another processor of personal data, chosen by nobody yet, and no tie to account export and deletion.
- **Re-subscribing a suppressed address by a new confirmation:** a stranger could make us email someone who asked us to stop.

## Consequences
- The web pages for confirming and unsubscribing, and the form, are #192. The counts for the owner come with #202.
- The Privacy policy and the owner-dependent items gain the list.
- A suppressed person cannot rejoin until the account path exists.
- **The daily ceiling is counted before the entry is written.** The count itself is one atomic upsert, so two requests never read the same number. When two requests for the same new address race, the one that loses the insert has already counted an email that is never sent. The ceiling can therefore stop one email early, never let one more through.
- **`internal` comes from the client.** It is trusted on purpose: it can only take an entry out of the counts, never send more email or reach anyone's data. The worst misuse makes the numbers smaller, and the address rule (team and reserved test domains) applies whatever the client sends.

## Later changes
- #217 (#192): the form (on the landing and the public itineraries) and the `/list/confirm` and `/list/unsubscribe` pages are built. The form shows only with `FEATURE_INTEREST_LIST=true`; the two pages stay on either way, so links already sent keep working.
- #221: the API reads the same `FEATURE_INTEREST_LIST`. While it is not `true`, `POST /v1/leads` answers `404` and nothing is stored or sent, so the list cannot be joined by calling the API while the form is hidden; confirm and unsubscribe stay on, and the worker's sweep runs either way. The owner sets it on `web` and `api` together.
- #202: the counts for the owner (confirmed, pending and unsubscribed, by language and origin) are in the internal dashboard ([ADR-0031](0031-partner-links-and-metrics.md)). `METRICS_EXCLUDED_EMAILS` joins the internal-address rule. The `interest.unsubscribe` audit event now records the entry's language and whether it was internal (a language and a boolean, never the address), because the entry is deleted and the dashboard still counts unsubscribes by language.
