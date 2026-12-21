export type TripTheme = "beach" | "mountain" | "city" | "nature" | "desert" | "road";

type CoverOption = {
  id: string;
  label: string;
  theme: TripTheme;
  url: string;
};

const w = "auto=format&fit=crop&w=1200&q=70";

export const coverOptions: CoverOption[] = [
  { id: "beach", label: "Beach", theme: "beach", url: `https://images.unsplash.com/photo-1507525428034-b723cf961d3e?${w}` },
  { id: "island", label: "Island", theme: "beach", url: `https://images.unsplash.com/photo-1559128010-7c1ad6e1b6a5?${w}` },
  { id: "mountain", label: "Mountains", theme: "mountain", url: `https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?${w}` },
  { id: "snow", label: "Snow Peaks", theme: "mountain", url: `https://images.unsplash.com/photo-1491002052546-bf38f186af56?${w}` },
  { id: "city", label: "City", theme: "city", url: `https://images.unsplash.com/photo-1449824913935-59a10b8d2000?${w}` },
  { id: "skyline", label: "Skyline", theme: "city", url: `https://images.unsplash.com/photo-1480714378408-67cf0d13bc1b?${w}` },
  { id: "forest", label: "Nature", theme: "nature", url: `https://images.unsplash.com/photo-1441974231531-c6227db76b6e?${w}` },
  { id: "lake", label: "Lakes", theme: "nature", url: `https://images.unsplash.com/photo-1439066615861-d1af74d74000?${w}` },
  { id: "desert", label: "Desert", theme: "desert", url: `https://images.unsplash.com/photo-1509316785289-025f5b846b35?${w}` },
  { id: "road", label: "Road Trip", theme: "road", url: `https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?${w}` },
];

const themeKeywords: Record<TripTheme, string[]> = {
  beach: ["goa", "beach", "island", "maldives", "bali", "andaman", "coast", "sea", "phuket", "hawaii"],
  mountain: ["manali", "himachal", "kashmir", "leh", "ladakh", "spiti", "alps", "himalaya", "mountain", "hill", "shimla", "everest", "trek"],
  city: ["tokyo", "paris", "london", "new york", "dubai", "singapore", "mumbai", "delhi", "city", "bangkok", "rome"],
  nature: ["forest", "lake", "kerala", "coorg", "meghalaya", "valley", "waterfall", "national park", "safari", "jungle"],
  desert: ["rajasthan", "jaisalmer", "jodhpur", "desert", "sahara", "dune"],
  road: ["road trip", "roadtrip", "highway", "drive", "route"],
};

export function themeOf(destination: string | undefined): TripTheme {
  const text = (destination ?? "").toLowerCase();
  for (const theme of Object.keys(themeKeywords) as TripTheme[]) {
    if (themeKeywords[theme].some((kw) => text.includes(kw))) return theme;
  }
  return "city";
}

const themeToCover: Record<TripTheme, string> = {
  beach: coverOptions[0].url,
  mountain: coverOptions[2].url,
  city: coverOptions[4].url,
  nature: coverOptions[6].url,
  desert: coverOptions[8].url,
  road: coverOptions[9].url,
};

export function resolveCoverImage(destination?: string, provided?: string): string {
  if (provided && provided.trim().length > 0) return provided;
  return themeToCover[themeOf(destination)];
}

export const loginHeroImage = `https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=1400&q=75`;

// Profile rows are 72 pt square. A 216 px crop covers 3x displays without
// rewriting arbitrary remote URLs, signed links or local library paths.
const thumbnails = new Map(coverOptions.map(({ url }) => [
  url, url.replace(w, "auto=format&fit=crop&w=216&h=216&q=70"),
]));

export function profileThumbnail(uri?: string) {
  return uri ? thumbnails.get(uri) ?? uri : uri;
}
