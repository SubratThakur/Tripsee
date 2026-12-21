import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);

const input = createInterface({ input: process.stdin, output: process.stdout });
const answers = input[Symbol.asyncIterator]();
async function ask(label) {
  process.stdout.write(label);
  const response = await answers.next();
  if (response.done) throw new Error("Setup cancelled");
  return response.value.trim();
}
function update(path, entries) {
  let text = "";
  try { text = readFileSync(path, "utf8"); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  for (const [key, value] of Object.entries(entries)) {
    const pattern = new RegExp("^\\s*(?:export\\s+)?" + key + "\\s*=.*$", "gm");
    const line = key + "=" + value;
    text = pattern.test(text) ? text.replace(pattern, line) : text + (text && !text.endsWith("\n") ? "\n" : "") + line + "\n";
  }
  writeFileSync(path, text, { mode: 0o600 });
}

try {
  console.log("Use public OAuth client IDs from one personal Google Cloud project. Never enter a client secret.");
  const web = await ask("Web client ID: ");
  const ios = await ask("iOS client ID (blank for Android only): ");
  const client = /^(\d+)-[\w-]+\.apps\.googleusercontent\.com$/;
  if (!client.test(web) || (ios && (!client.test(ios) || ios === web || ios.split("-")[0] !== web.split("-")[0]))) {
    throw new Error("Use distinct OAuth client IDs from the same Google project.");
  }
  update(".env", { GOOGLE_WEB_CLIENT_ID: web });
  update("apps/mobile/.env.local", { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: web, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: ios });
  console.log("Saved public IDs locally. Restart the API and rebuild the native app. See docs/google-sign-in.md.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { input.close(); }
