export function readPreference(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(`office-agent:${key}`) ?? "null"); }
  catch { return null; }
}

export function savePreference(key: string, value: unknown) {
  try { localStorage.setItem(`office-agent:${key}`, JSON.stringify(value)); }
  catch { /* The current page still uses the selected preferences. */ }
}

export const REPLY_TONES = ["default", "professional", "casual", "direct"] as const;
export const REPLY_LEVELS = ["default", "more", "less"] as const;
export interface ReplyPreferences {
  tone: typeof REPLY_TONES[number];
  friendliness: typeof REPLY_LEVELS[number];
  enthusiasm: typeof REPLY_LEVELS[number];
  emoji: typeof REPLY_LEVELS[number];
}

export function loadReplyPreferences(): ReplyPreferences {
  const saved = readPreference("reply") as Partial<ReplyPreferences> | null;
  const level = (key: "friendliness" | "enthusiasm" | "emoji") => {
    const value = saved?.[key];
    return value && REPLY_LEVELS.includes(value) ? value : "default";
  };
  const tone = saved?.tone;
  return { tone: tone && REPLY_TONES.includes(tone) ? tone : "default",
    friendliness: level("friendliness"), enthusiasm: level("enthusiasm"), emoji: level("emoji") };
}
