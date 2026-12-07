export const LANGUAGE_NONE = "none";
export const LANGUAGE_NONE_LABEL = "Language not a problem";

export const COMMON_LANGUAGES = ["English", "Dutch", "German", "Italian", "French", "Spanish", "Czech", "Russian", "Arabic"];

export function formatLanguages(languages: string[] | null | undefined): string | null {
  if (!languages?.length) return null;
  if (languages.includes(LANGUAGE_NONE)) return LANGUAGE_NONE_LABEL;
  return languages.join(" · ");
}

export function defaultLanguage(type: string): string[] {
  if (["ballet", "dance", "circus"].includes(type)) return [LANGUAGE_NONE];
  if (type === "exhibition") return [];
  return ["English"];
}
