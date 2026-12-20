const { WhisperGateway } = require("./vercel");
const { validModel } = require("./providers");

const base = "https://api.deepseek.com";
async function deepseekModels(key, request = fetch) {
  if (!key) return [];
  const response = await request(base + "/models", {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) throw Error("DeepSeek model list unavailable.");
  const { data } = await response.json();
  const list = (Array.isArray(data) ? data : [])
    .filter((m) => validModel("deepseek", m?.id))
    .map(({ id }) => ({ id }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return list.length ? list : [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }];
}

class DeepSeek extends WhisperGateway {
  static stream = true;
  static label = "DeepSeek";
  static endpoint = base + "/chat/completions";
  // Official DeepSeek API (deepseek-chat / deepseek-reasoner) is text-only and rejects image_url parts!
  // Strip image_url parts and rely on LingTong Live-DOM Semantic Map + screen context so it works cleanly.
  payload(messages, dialogue) {
    const textOnlyMessages = messages.map((m) => {
      if (!Array.isArray(m.content)) return m;
      const textParts = m.content
        .filter((p) => p && p.type === "text" && typeof p.text === "string")
        .map((p) => p.text)
        .join("\n");
      return {
        ...m,
        content: textParts || "Inspect the live semantic control coordinates above and call desktop.",
      };
    });
    return super.payload(textOnlyMessages, dialogue);
  }
  options() {
    return { ...super.options?.() };
  }
}
module.exports = { DeepSeek, deepseekModels };
