import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { colors } from "../src/theme/tokens";
import config from "../app.json";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const value = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const values = [a, b].map(luminance);
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

test("dark surfaces and action labels retain readable text contrast", () => {
  for (const surface of [colors.background, colors.surface, colors.surfaceElevated, colors.surfaceMuted]) {
    for (const text of [colors.textPrimary, colors.textSecondary, colors.textTertiary, colors.actionText,
      colors.mint, colors.warning, colors.danger]) {
      expect(contrast(surface, text), surface + " / " + text).toBeGreaterThanOrEqual(4.5);
    }
  }
  expect(contrast(colors.primary, colors.textPrimary)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.surface, colors.borderStrong)).toBeGreaterThanOrEqual(3);
});

test("native launch and welcome use the same background and local square brand assets", () => {
  const { expo } = config;
  const plugin = expo.plugins.find(entry => entry[0] === "expo-splash-screen");
  expect(plugin?.[1]).toMatchObject({ backgroundColor: colors.background, image: "./assets/mark.png" });
  expect(expo.backgroundColor).toBe(colors.background);
  expect(expo.android.adaptiveIcon.backgroundColor).toBe(colors.background);
  for (const file of [expo.icon, expo.android.adaptiveIcon.foregroundImage, "./assets/mark.png"]) {
    const png = readFileSync(new URL("../" + file, import.meta.url));
    expect(png.toString("ascii", 1, 4)).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
    if (file === expo.icon) {
      expect(png.readUInt32BE(16)).toBe(1024);
      expect(png[25]).toBe(2); // Opaque RGB icon for iOS.
    }
  }
});
