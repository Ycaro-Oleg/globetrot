# 0040. Push notifications through Expo

- Status: Accepted
- Date: 2026-12-01

## Context

The phone app (#236) asks for permission to notify after the onboarding and registers the device (`push_token`, ADR-0039). The owner wants the app to remind people of what matters: saving each week, the free week ending, the trip coming up, someone joining a trip (#237). Reminders today are emails from the worker (ADR-0026, ADR-0019).

## Decision

- **Expo Push** sends them. Expo forwards to Firebase (Android) and Apple (iOS) with the credentials stored on the EAS project; the API and worker only call `https://exp.host/--/api/v2/push/send` (`@globetrot/push`, behind the application's `PushPort`). It is free. `EXPO_ACCESS_TOKEN` is needed only if "enhanced push security" is turned on.
- **What is sent**, each in the account's language (`push` catalog), with the screen a tap opens:
  - the weekly saving nudge, with the weekly email and under the same setting (`weekly_reminder`);
  - "your free week ends soon", with the trial-ending email;
  - the trip countdown, 30, 7 and 1 day before an active trip starts, in the person's time zone, once each (`push_notice`);
  - "someone joined your trip", to the owner, right after an invite is accepted.
- **One new setting**, `trip_notifications` (on by default), covers the countdown and the joins. The free-week notice follows the free week itself.
- A push never decides anything: the email stays the record, a failure is logged with a code and ignored, and a token Expo says is gone is deleted.

## Alternatives considered

- **Firebase Cloud Messaging and APNs directly:** two integrations and two sets of keys on our servers for no gain at our size. Rejected.
- **A paid notification service (OneSignal and the like):** another processor of personal data and a cost; Expo Push is already part of the stack.

## Consequences

- The Privacy Policy lists Expo (and through it Google and Apple) as receiving the device token and the notification text.
- The owner sets up Firebase for Android and, later, the Apple push key, both stored on EAS (not in Railway).
