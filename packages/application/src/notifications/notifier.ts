import {
  formatMessage,
  SUPPORTED_LOCALES,
  type MessageKey,
  type SupportedLocale,
} from '@globetrot/i18n';

/** One push to one device (ADR-0040). `data.path` is the app screen a tap opens. */
export interface PushMessage {
  readonly to: string;
  readonly title: string;
  readonly body: string;
  readonly data?: Readonly<Record<string, string>>;
}

/** Sends pushes (Expo Push today). Tokens the service says are gone come back so they can be forgotten. */
export interface PushPort {
  send(messages: readonly PushMessage[]): Promise<{ readonly invalidTokens: readonly string[] }>;
}

export interface PushDevice {
  readonly userId: string;
  readonly token: string;
  readonly locale: string;
}

/** Where the devices are (`push_token`). */
export interface PushDeviceStore {
  /** The devices of these people; with `topic: 'trip'`, only of those who keep trip notifications on. */
  devicesOf(userIds: readonly string[], topic?: NoticeTopic): Promise<PushDevice[]>;
  forget(tokens: readonly string[]): Promise<void>;
}

/** The notifications the app sends, each with a title and a body in the catalog (`push.<kind>.*`). */
export type NoticeKind = 'weekly' | 'trialEnding' | 'countdown' | 'memberJoined';

/** A notice the person can turn off in Settings; without one it follows its own setting (or none). */
export type NoticeTopic = 'trip';

export interface Notice {
  readonly kind: NoticeKind;
  readonly topic?: NoticeTopic;
  readonly values?: Readonly<Record<string, string | number>>;
  /** The screen to open, e.g. `/(tabs)`. */
  readonly path: string;
}

const localeOf = (value: string): SupportedLocale =>
  (SUPPORTED_LOCALES as readonly string[]).includes(value) ? (value as SupportedLocale) : 'en';

/**
 * Turns a notice into pushes for every device of the people concerned, each in the language the device's account
 * uses, and forgets tokens the push service no longer knows. Never throws: a push is a nicety, it must not break
 * the action or the batch that sent it (the email, when there is one, is the record).
 */
export function createNotifier(deps: {
  readonly push: PushPort;
  readonly devices: PushDeviceStore;
}) {
  return {
    async notify(userIds: readonly string[], notice: Notice): Promise<number> {
      try {
        const devices = await deps.devices.devicesOf(userIds, notice.topic);
        if (devices.length === 0) return 0;
        const messages = devices.map((device) => {
          const locale = localeOf(device.locale);
          const text = (part: 'title' | 'body') =>
            formatMessage(locale, `push.${notice.kind}.${part}` as MessageKey, notice.values ?? {});
          return {
            to: device.token,
            title: text('title'),
            body: text('body'),
            data: { path: notice.path },
          };
        });
        const { invalidTokens } = await deps.push.send(messages);
        if (invalidTokens.length > 0) await deps.devices.forget(invalidTokens);
        return messages.length - invalidTokens.length;
      } catch (error) {
        console.error(
          `could not send the ${notice.kind} push (${(error as { code?: string })?.code ?? 'error'})`,
        );
        return 0;
      }
    },
  };
}

export type Notifier = ReturnType<typeof createNotifier>;
