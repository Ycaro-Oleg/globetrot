/**
 * @globetrot/push: Expo Push for the application's `PushPort` (ADR-0040). Expo forwards to Firebase (Android) and
 * Apple (iOS) with the credentials stored on the EAS project, so no store key lives here. Tokens are device
 * identifiers: never logged.
 */
import type { PushMessage, PushPort } from '@globetrot/application';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo's limit per request. */
export const EXPO_BATCH = 100;

type Ticket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export interface ExpoPushOptions {
  /** Only when "enhanced push security" is on for the Expo project (`EXPO_ACCESS_TOKEN`). */
  readonly accessToken?: string;
  readonly fetch?: typeof fetch;
}

export function createExpoPush(options: ExpoPushOptions = {}): PushPort {
  const send = options.fetch ?? fetch;
  return {
    async send(messages: readonly PushMessage[]) {
      const invalidTokens: string[] = [];
      for (let start = 0; start < messages.length; start += EXPO_BATCH) {
        const batch = messages.slice(start, start + EXPO_BATCH);
        const response = await send(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
          },
          body: JSON.stringify(
            batch.map((message) => ({
              to: message.to,
              title: message.title,
              body: message.body,
              data: message.data ?? {},
              sound: 'default',
              channelId: 'reminders',
            })),
          ),
        });
        if (!response.ok) {
          throw Object.assign(new Error('Expo push refused the request'), {
            code: `EXPO_${response.status}`,
          });
        }
        const { data } = (await response.json()) as { data?: Ticket[] };
        (data ?? []).forEach((ticket, index) => {
          if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
            const token = batch[index]?.to;
            if (token) invalidTokens.push(token);
          }
        });
      }
      return { invalidTokens };
    },
  };
}
