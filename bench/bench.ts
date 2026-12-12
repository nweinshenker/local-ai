// Quick TTFT and decode-rate check against any OpenAI-compatible endpoint.
// Counts streamed chunks (about one per token on llama-server); the server's
// `timings` object in a non-streaming response is the exact figure.
// Run: cd bench && npx tsx bench.ts   (Node 18+)

const BASE = process.env.BASE ?? "http://127.0.0.1:8080/v1";
const MODEL = process.env.MODEL ?? "Qwen3.5-9B-Q4_K_M.gguf";
const prompts = [
  "Plan 3 days in Lisbon on a mid-range budget.",
  "Explain TypeScript discriminated unions with one example.",
];

for (const prompt of prompts) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      max_tokens: 512,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  let first = 0;
  let chunks = 0;
  let buf = "";
  const dec = new TextDecoder();
  for await (const part of res.body!) {
    buf += dec.decode(part, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data: ") || line.includes("[DONE]")) continue;
      const d = JSON.parse(line.slice(6)).choices?.[0]?.delta ?? {};
      if (d.content || d.reasoning_content) {
        if (!first) first = performance.now();
        chunks++;
      }
    }
  }
  const end = performance.now();
  console.log({
    prompt: prompt.slice(0, 30),
    ttft_s: +((first - t0) / 1000).toFixed(2),
    decode_tok_s: +(chunks / ((end - first) / 1000)).toFixed(1),
  });
}
