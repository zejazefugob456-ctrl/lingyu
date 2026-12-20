// The services Opensky works with, in the words people see. Shared by the main
// process and its windows, so a key is recognized before anything is sent.
// “connection” is the id used in preferences. Live models hear you directly.
const terra = "Sees your screen well, and answers quickly.";
const services = [
  {
    name: "OpenAI",
    key: /^sk-(?:proj|svcacct|admin)-/,
    keyPage: "api",
    models: [
      {
        connection: "openai",
        id: "gpt-4.1-mini",
        name: "GPT-4.1 mini",
        detail: "Fast, accurate vision & tool calling via official OpenAI API.",
      },
      {
        connection: "openai",
        id: "gpt-4.1",
        name: "GPT-4.1",
        detail: "Stronger reasoning for complex multi-step tasks.",
      },
      {
        connection: "openai",
        id: "gpt-4o",
        name: "GPT-4o",
        detail: "Classic flagship multimodal vision model.",
      },
      {
        connection: "api",
        id: "gpt-4o-realtime-preview",
        name: "GPT-4o Realtime",
        detail: "Hears you directly, so your voice goes to OpenAI.",
        live: true,
      },
    ],
  },
  {
    name: "Google",
    key: /^(?:AIza|AQ\.)/,
    keyPage: "gemini",
    models: [
      {
        connection: "google",
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        detail: "Fast & accurate official Gemini vision model (local voice).",
      },
      {
        connection: "google",
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        detail: "Top reasoning for complex workflows (local voice).",
      },
      {
        connection: "google",
        id: "gemini-2.0-flash",
        name: "Gemini 2.0 Flash",
        detail: "Ultra-fast low-latency vision model (local voice).",
      },
      {
        connection: "gemini",
        id: "gemini-2.5-flash-native-audio-preview-09-2025",
        name: "Gemini 2.5 Live",
        detail: "Follows along live. Your voice and screen go to Google.",
        live: true,
      },
    ],
  },
  {
    name: "OpenRouter",
    key: /^sk-or-/,
    keyPage: "openrouter",
    models: [
      {
        connection: "openrouter",
        id: "openai/gpt-4o-mini",
        name: "GPT-4o mini",
        detail: terra,
      },
      {
        connection: "openrouter",
        id: "openai/gpt-4o",
        name: "GPT-4o",
        detail: "OpenAI flagship vision model via OpenRouter.",
      },
      {
        connection: "openrouter",
        id: "anthropic/claude-sonnet-4",
        name: "Claude Sonnet 4",
        detail: "Anthropic’s top coding & desktop-control vision model.",
      },
      {
        connection: "openrouter",
        id: "google/gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        detail: "Google’s fast vision model via OpenRouter.",
      },
    ],
  },
  {
    name: "Vercel",
    key: /^vck[_-]/,
    keyPage: "vercel",
    models: [
      {
        connection: "vercel",
        id: "openai/gpt-4o-mini",
        name: "GPT-4o mini",
        detail: terra,
      },
      {
        connection: "vercel",
        id: "anthropic/claude-sonnet-4",
        name: "Claude Sonnet 4",
        detail: "Anthropic’s top vision model via Vercel AI Gateway.",
      },
      {
        connection: "vercel",
        id: "google/gemini-2.5-flash",
        name: "Gemini 2.5 Flash",
        detail: "Google’s quick vision model via Vercel AI Gateway.",
      },
    ],
  },
  {
    name: "DeepSeek",
    keyPage: "deepseek",
    models: [
      {
        connection: "deepseek",
        id: "deepseek-chat",
        name: "DeepSeek-V3 (deepseek-chat)",
        detail: "Official DeepSeek API powered by LingTong Live-DOM controls.",
      },
      {
        connection: "deepseek",
        id: "deepseek-reasoner",
        name: "DeepSeek-R1 (deepseek-reasoner)",
        detail: "Deep reasoning model via official DeepSeek API.",
      },
    ],
  },
  {
    name: "TrustedRouter",
    key: /^sk-tr-v1-/,
    keyPage: "trustedrouter",
    models: [
      {
        connection: "trustedrouter",
        id: "anthropic/claude-sonnet-4",
        name: "Claude Sonnet 4",
        detail: terra,
      },
    ],
  },
];
// Services whose whole catalogue can be browsed one level down.
const browsable = ["openrouter", "vercel", "deepseek", "trustedrouter"];
const chatModels = [
  {
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    detail: "Quick, and sees your screen well.",
  },
  {
    id: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    detail: "Better at long tasks. Uses more of your plan.",
  },
  {
    id: "gpt-6.3-astra",
    name: "GPT-6.3 Astra",
    detail: "The most capable. Uses the most of your plan.",
  },
];

// Happens on this computer. A key that two services share needs an answer.
function recognize(value) {
  const key = value.trim();
  const found = services.find((s) => s.key?.test(key));
  if (found) return { service: found.name };
  if (key.startsWith("sk-") && key.length > 8)
    return { ask: ["OpenAI", "DeepSeek"] };
  return { unknown: key.length > 8 };
}
const serviceFor = (connection) =>
  services.find((s) => s.models.some((m) => m.connection === connection));
const own = {
  chatgpt: "ChatGPT",
  custom: "Your server",
  ollama: "Ollama",
  studio: "MonstarX Studio",
  minicpm: "MiniCPM",
  here: "On-device AI",
};
const serviceName = (connection) =>
  own[connection] || serviceFor(connection)?.name || "ChatGPT";
const known = [
  ...services.flatMap((s) => s.models),
  ...chatModels,
  { id: "qwen3-vl-2b", name: "Qwen3-VL 2B" },
];
const modelName = (id) => known.find((m) => m.id === id)?.name || id || "";
const isLive = (connection) =>
  ["api", "gemini", "routerlive", "minicpm"].includes(connection);
// A live model next to one that keeps speech here, for the same key.
function livePair(connection) {
  const models = serviceFor(connection)?.models || [];
  const live = models.find((m) => m.live);
  const quiet = models.find((m) => !m.live);
  return live && quiet ? { live, quiet } : null;
}
if (typeof module !== "undefined")
  module.exports = {
    services,
    browsable,
    chatModels,
    recognize,
    serviceFor,
    serviceName,
    modelName,
    isLive,
    livePair,
  };
