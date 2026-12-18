// The languages each speech provider accepts, as ISO 639-1 base codes.
export const TRANSCRIBE_LANGUAGES = [
  "en",
  "fr",
  "de",
  "it",
  "es",
  "pt",
  "el",
  "nl",
  "pl",
  "zh",
  "ja",
  "ko",
  "vi",
  "ar",
] as const;

export const SPEAK_LANGUAGES = [
  "en",
  "fr",
  "de",
  "es",
  "pt",
  "zh",
  "ja",
  "hi",
  "it",
  "ko",
  "nl",
  "pl",
  "ru",
  "sv",
  "tr",
  "tl",
  "bg",
  "ro",
  "ar",
  "cs",
  "el",
  "fi",
  "hr",
  "ms",
  "sk",
  "da",
  "ta",
  "uk",
  "hu",
  "no",
  "vi",
  "bn",
  "th",
  "he",
  "ka",
  "id",
  "te",
  "gu",
  "kn",
  "ml",
  "mr",
  "pa",
  "or",
  "ur",
] as const;

export type TranscribeLanguage = (typeof TRANSCRIBE_LANGUAGES)[number] | "auto";
export type SpeakLanguage = (typeof SPEAK_LANGUAGES)[number];

function baseCode(locale: string): string {
  return locale.split("-")[0].toLowerCase();
}

function pick<T extends string>(
  languages: readonly T[],
  locale: string,
): T | undefined {
  const code = baseCode(locale);
  return languages.find((language) => language === code);
}

// Cohere detects any language it doesn't list.
export function transcribeLanguage(locale: string): TranscribeLanguage {
  return pick(TRANSCRIBE_LANGUAGES, locale) ?? "auto";
}

export function speakLanguage(locale: string): SpeakLanguage {
  return pick(SPEAK_LANGUAGES, locale) ?? "en";
}
