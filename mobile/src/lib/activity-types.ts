export type ActivityPreset = {
  name: string;
  emoji: string;
};

/**
 * Suggested hangout types. These are only suggestions: the API stores
 * `activity_type` as free text, so people can create anything they like
 * via the "Something else" option on the create screen.
 */
export const ACTIVITY_PRESETS: ActivityPreset[] = [
  { name: "Coffee", emoji: "☕" },
  { name: "Football", emoji: "⚽" },
  { name: "Cricket", emoji: "🏏" },
  { name: "Beach", emoji: "🏖️" },
  { name: "Shopping", emoji: "🛍️" },
  { name: "Gaming", emoji: "🎮" },
  { name: "Movies", emoji: "🎬" },
  { name: "Sports", emoji: "🏃" },
];

export const DEFAULT_ACTIVITY_TYPE = "Hangout";

/**
 * Longest `activity_type` the backend accepts (`max_length=100`).
 */
export const MAX_ACTIVITY_TYPE_LENGTH = 40;

// Ordered from most to least specific so words that contain another
// keyword (e.g. "brunch" contains "run", "party" contains "art") win.
const EMOJI_KEYWORDS: [keyword: string, emoji: string][] = [
  ["football", "⚽"],
  ["soccer", "⚽"],
  ["cricket", "🏏"],
  ["badminton", "🏸"],
  ["tennis", "🎾"],
  ["basketball", "🏀"],
  ["volleyball", "🏐"],
  ["pickleball", "🏓"],
  ["table tennis", "🏓"],
  ["gym", "🏋️"],
  ["workout", "🏋️"],
  ["fitness", "🏋️"],
  ["swim", "🏊"],
  ["hike", "🥾"],
  ["trek", "🥾"],
  ["cycle", "🚴"],
  ["bike", "🚴"],
  ["skate", "🛹"],
  ["sport", "🏃"],
  ["brunch", "🥐"],
  ["breakfast", "🥐"],
  ["coffee", "☕"],
  ["cafe", "☕"],
  ["chai", "🍵"],
  ["tea", "🍵"],
  ["dinner", "🍽️"],
  ["lunch", "🍽️"],
  ["restaurant", "🍽️"],
  ["food", "🍜"],
  ["cook", "🍳"],
  ["bake", "🧁"],
  ["beach", "🏖️"],
  ["shopping", "🛍️"],
  ["market", "🛍️"],
  ["gaming", "🎮"],
  ["esports", "🎮"],
  ["game", "🎮"],
  ["movie", "🎬"],
  ["cinema", "🎬"],
  ["film", "🎬"],
  ["theatre", "🎭"],
  ["theater", "🎭"],
  ["concert", "🎤"],
  ["karaoke", "🎤"],
  ["music", "🎵"],
  ["sing", "🎤"],
  ["dance", "💃"],
  ["party", "🎉"],
  ["club", "🎉"],
  ["book", "📚"],
  ["study", "📚"],
  ["read", "📚"],
  ["library", "📚"],
  ["paint", "🎨"],
  ["pottery", "🏺"],
  ["art", "🎨"],
  ["craft", "🧶"],
  ["photo", "📷"],
  ["travel", "✈️"],
  ["trip", "✈️"],
  ["road", "🚗"],
  ["camp", "🏕️"],
  ["picnic", "🧺"],
  ["park", "🌳"],
  ["dog", "🐕"],
  ["cat", "🐈"],
  ["pet", "🐾"],
  ["volunteer", "🤝"],
  ["network", "🤝"],
  ["meet", "🤝"],
  ["yoga", "🧘"],
  ["meditate", "🧘"],
  ["relax", "🌤️"],
];

/**
 * Best-effort emoji for any activity type, including custom ones.
 */
export function emojiForActivity(type: string): string {
  const value = (type ?? "").toLowerCase();

  for (const [keyword, emoji] of EMOJI_KEYWORDS) {
    if (value.includes(keyword)) {
      return emoji;
    }
  }

  return "✨";
}

/**
 * Trim and normalise a user-supplied type, falling back to "Hangout".
 */
export function normalizeActivityType(type: string | null | undefined): string {
  const value = (type ?? "")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!value) {
    return DEFAULT_ACTIVITY_TYPE;
  }

  return value.slice(0, MAX_ACTIVITY_TYPE_LENGTH);
}

/**
 * Merge newly seen activity types into an existing option list without
 * creating case-insensitive duplicates. Keeps the first spelling seen.
 */
export function mergeActivityTypes(
  existing: string[],
  incoming: string[]
): string[] {
  const seen = new Set(existing.map((value) => value.toLowerCase()));
  const merged = [...existing];

  for (const raw of incoming) {
    const value = (raw ?? "").trim();

    if (!value) {
      continue;
    }

    const key = value.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      merged.push(value);
    }
  }

  return merged;
}
