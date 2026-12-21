export async function fetchProvider(url: URL, maxBytes: number): Promise<unknown> {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid provider URL");
  const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "error" });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Provider unavailable");
  }

  // Cap decoded bytes even if the upstream omits Content-Length or uses compression.
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Provider response too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
