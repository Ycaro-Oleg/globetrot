/**
 * Hermes ships only part of `Intl`. ICU plurals (`use-intl`, `@globetrot/i18n`) need `Intl.PluralRules` and
 * `Intl.Locale`; each polyfill installs itself only when the engine lacks it (or lacks our locales).
 */
import { shouldPolyfill as needsCanonical } from '@formatjs/intl-getcanonicallocales/should-polyfill.js';
import { shouldPolyfill as needsLocale } from '@formatjs/intl-locale/should-polyfill.js';
import { shouldPolyfill as needsPluralRules } from '@formatjs/intl-pluralrules/should-polyfill.js';

if (needsCanonical()) require('@formatjs/intl-getcanonicallocales/polyfill.js');
if (needsLocale()) require('@formatjs/intl-locale/polyfill.js');
if (needsPluralRules('en')) {
  require('@formatjs/intl-pluralrules/polyfill.js');
  require('@formatjs/intl-pluralrules/locale-data/en');
}
if (needsPluralRules('pt')) {
  require('@formatjs/intl-pluralrules/polyfill.js');
  require('@formatjs/intl-pluralrules/locale-data/pt');
}
