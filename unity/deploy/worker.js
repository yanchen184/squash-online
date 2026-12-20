const ENCODINGS = [
  { suffix: ".br", encoding: "br" },
  { suffix: ".gz", encoding: "gzip" },
];

const CONTENT_TYPES = [
  { suffix: ".wasm", type: "application/wasm" },
  { suffix: ".js", type: "application/javascript; charset=utf-8" },
  { suffix: ".json", type: "application/json; charset=utf-8" },
  { suffix: ".data", type: "application/octet-stream" },
];

function precompressed(pathname) {
  const match = ENCODINGS.find((e) => pathname.endsWith(e.suffix));
  if (!match) return null;
  const inner = pathname.slice(0, -match.suffix.length);
  const type = CONTENT_TYPES.find((t) => inner.endsWith(t.suffix));
  return { encoding: match.encoding, type: type ? type.type : "application/octet-stream" };
}

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const info = precompressed(new URL(request.url).pathname);
    if (!info || !response.ok) return response;

    const headers = new Headers(response.headers);
    headers.set("Content-Encoding", info.encoding);
    headers.set("Content-Type", info.type);
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.append("Vary", "Accept-Encoding");
    // The body is already compressed; "manual" stops the runtime from compressing it again.
    return new Response(response.body, { status: response.status, headers, encodeBody: "manual" });
  },
};
