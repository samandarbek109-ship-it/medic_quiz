// AI modellari reyestri va provayder chaqiruvlari.
// Oddiy xabarlar = BEPUL Google AI Studio (Gemini) modeli.
// Kuchli (pro) modellar = admin ruxsati yoki balans evaziga.
// Admin istalgan modelni /kalit_model orqali qo'shishi / o'zgartirishi mumkin.

export type Capability = 'chat' | 'vision' | 'image' | 'video';
export type Tier = 'free' | 'pro';
export type Provider = 'google' | 'openai' | 'anthropic' | 'openrouter' | 'groq' | 'pollinations' | 'replicate';

export type ModelSpec = {
  id: string;
  label: string;
  provider: Provider;
  model: string;
  tier: Tier;
  caps: Capability[];
  price: number; // so'm / bitta chaqiruv (free = 0)
  note?: string;
};

export type Keys = Record<string, string>;

export const BASE_MODELS: ModelSpec[] = [
  // ── BEPUL: Google AI Studio (oddiy xabarlarga standart) ──
  { id: 'gemini-flash', label: 'Gemini 2.5 Flash (bepul · tezkor)', provider: 'google', model: 'gemini-2.5-flash', tier: 'free', caps: ['chat', 'vision'], price: 0, note: 'Oddiy savollar + rasm tahlili' },
  { id: 'gemini-lite', label: 'Gemini 2.5 Flash Lite (bepul · yengil)', provider: 'google', model: 'gemini-2.5-flash-lite', tier: 'free', caps: ['chat', 'vision'], price: 0, note: 'Eng tezkor bepul model' },
  { id: 'gemini-3-flash', label: 'Gemini 3 Flash (bepul · yangi)', provider: 'google', model: 'gemini-3-flash-preview', tier: 'free', caps: ['chat', 'vision'], price: 0 },
  { id: 'gemma-3', label: 'Gemma 3 27B (bepul · ochiq)', provider: 'google', model: 'gemma-3-27b-it', tier: 'free', caps: ['chat', 'vision'], price: 0 },
  { id: 'pollinations', label: 'Pollinations Free (kalitsiz zaxira)', provider: 'pollinations', model: 'openai', tier: 'free', caps: ['chat'], price: 0, note: 'Google kaliti yo‘q ishlasa' },

  // ── KUCHLI (PRO): ruxsat yoki balans talab qiladi ──
  { id: 'gemini-pro', label: 'Gemini 2.5 Pro (kuchli)', provider: 'google', model: 'gemini-2.5-pro', tier: 'pro', caps: ['chat', 'vision'], price: 3000, note: '/vazifapro standarti' },
  { id: 'gemini-3-pro', label: 'Gemini 3 Pro Preview (eng kuchli)', provider: 'google', model: 'gemini-3-pro-preview', tier: 'pro', caps: ['chat', 'vision'], price: 5000 },
  { id: 'gpt-5', label: 'GPT-5 (OpenAI kaliti)', provider: 'openai', model: 'gpt-5', tier: 'pro', caps: ['chat', 'vision'], price: 7000 },
  { id: 'gpt-4o', label: 'GPT-4o (OpenAI kaliti)', provider: 'openai', model: 'gpt-4o', tier: 'pro', caps: ['chat', 'vision'], price: 4000 },
  { id: 'o3', label: 'OpenAI o3 (mantiq)', provider: 'openai', model: 'o3', tier: 'pro', caps: ['chat', 'vision'], price: 7000 },
  { id: 'claude-sonnet', label: 'Claude Sonnet 4.5 (Anthropic/OpenRouter)', provider: 'anthropic', model: 'claude-sonnet-4-5', tier: 'pro', caps: ['chat', 'vision'], price: 6000 },
  { id: 'claude-opus', label: 'Claude Opus 4.5 (eng kuchli)', provider: 'anthropic', model: 'claude-opus-4-5', tier: 'pro', caps: ['chat', 'vision'], price: 10000 },
  { id: 'deepseek-r1', label: 'DeepSeek R1 (OpenRouter)', provider: 'openrouter', model: 'deepseek/deepseek-r1', tier: 'pro', caps: ['chat'], price: 2000 },
  { id: 'llama-70b', label: 'Llama 3.3 70B (OpenRouter)', provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct', tier: 'pro', caps: ['chat'], price: 1500 },
  { id: 'groq-llama', label: 'Llama 3.3 70B (Groq · tezkor)', provider: 'groq', model: 'llama-3.3-70b-versatile', tier: 'pro', caps: ['chat'], price: 1000 },

  // ── RASMLAR ──
  { id: 'nano-banana', label: '🍌 Nano Banana · Gemini 2.5 Flash Image (bepul)', provider: 'google', model: 'gemini-2.5-flash-image', tier: 'free', caps: ['image'], price: 0, note: 'Rasm yaratish/tahrirlash' },
  { id: 'nano-banana-pro', label: '🍌 Nano Banana Pro · Gemini 3 Pro Image', provider: 'google', model: 'gemini-3-pro-image-preview', tier: 'pro', caps: ['image'], price: 3000 },
  { id: 'imagen-4', label: 'Imagen 4 (Google)', provider: 'google', model: 'imagen-4.0-generate-001', tier: 'pro', caps: ['image'], price: 3000 },
  { id: 'flux-free', label: 'Flux (Pollinations · bepul)', provider: 'pollinations', model: 'flux', tier: 'free', caps: ['image'], price: 0 },
  { id: 'flux-pro', label: 'Flux Pro (Replicate)', provider: 'replicate', model: 'black-forest-labs/flux-pro', tier: 'pro', caps: ['image'], price: 2500 },

  // ── VIDEO ──
  { id: 'veo-3-fast', label: '🎬 Veo 3 Fast (Google)', provider: 'google', model: 'veo-3.0-fast-generate-001', tier: 'pro', caps: ['video'], price: 6000 },
  { id: 'veo-3', label: '🎬 Veo 3 (Google · ovozli)', provider: 'google', model: 'veo-3.0-generate-001', tier: 'pro', caps: ['video'], price: 10000 },
  { id: 'veo-2', label: '🎬 Veo 2 (Google)', provider: 'google', model: 'veo-2.0-generate-001', tier: 'pro', caps: ['video'], price: 6000 },
  { id: 'sora-2', label: '🎬 Sora 2 (OpenAI kaliti)', provider: 'openai', model: 'sora-2', tier: 'pro', caps: ['video'], price: 15000 },
  { id: 'kling', label: '🎬 Kling 2.1 (Replicate)', provider: 'replicate', model: 'kwaivgi/kling-v2.1', tier: 'pro', caps: ['video'], price: 8000 },
];

export const DEFAULT_FREE = (Deno.env.get('AI_MODEL') ?? '').trim() || 'gemini-flash';
export const DEFAULT_PRO = (Deno.env.get('AI_PRO_MODEL') ?? '').trim() || 'gemini-pro';

export function catalog(custom: ModelSpec[] = []): ModelSpec[] {
  const map = new Map<string, ModelSpec>();
  for (const m of BASE_MODELS) map.set(m.id, m);
  for (const m of (Array.isArray(custom) ? custom : [])) {
    if (!m?.id || !m?.model) continue;
    map.set(String(m.id), {
      id: String(m.id),
      label: String(m.label ?? m.id),
      provider: (String(m.provider ?? 'google') as Provider),
      model: String(m.model),
      tier: m.tier === 'pro' ? 'pro' : 'free',
      caps: Array.isArray(m.caps) && m.caps.length ? m.caps : ['chat'],
      price: m.tier === 'pro' ? Math.max(0, Number(m.price) || 0) : 0,
      note: m.note ? String(m.note) : undefined,
    });
  }
  return [...map.values()];
}

/** Modelning real provider imkoni ham tekshiriladi: matn-only zaxira rasmga tushmaydi. */
export function supportsCapability(spec: ModelSpec, cap: Capability): boolean {
  if (!Array.isArray(spec?.caps) || !spec.caps.includes(cap)) return false;
  if (cap === 'vision' && spec.provider === 'pollinations') return false;
  return true;
}

/** Qisqa nom / alias / to'liq model id bo'yicha topish. Nomatch — null. */
export function findModel(input: string | undefined | null, custom: ModelSpec[] = []): ModelSpec | null {
  const list = catalog(custom);
  const q = String(input ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!q) return null;
  const exact = list.find((m) => m.id.toLowerCase() === q)
    ?? list.find((m) => m.model.toLowerCase() === q);
  if (exact) return exact;
  const partial = list.filter((m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q));
  return partial.length === 1 ? partial[0] : null;
}

/** Qisqa nom / alias / to'liq model id bo'yicha topish; noma'lum qiymat zaxiraga tushadi. */
export function resolveModel(input: string | undefined | null, custom: ModelSpec[] = [], fallback = DEFAULT_FREE): ModelSpec {
  const list = catalog(custom);
  const q = String(input ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!q) return list.find((m) => m.id === fallback) ?? list[0];
  return findModel(input, custom)
    ?? list.find((m) => m.id === fallback)
    ?? list[0];
}

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string };

const GEMINI_NATIVE = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const OPENAI_BASE = (Deno.env.get('OPENAI_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const ANTHROPIC_BASE = (Deno.env.get('ANTHROPIC_BASE_URL') ?? 'https://api.anthropic.com/v1').replace(/\/$/, '');
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const GROQ_BASE = 'https://api.groq.com/openai/v1';
const REPLICATE_BASE = 'https://api.replicate.com/v1';

function keyFor(provider: Provider, keys: Keys): string {
  const map: Record<Provider, string[]> = {
    google: ['google', 'gemini', 'ai_studio', 'aistudio'],
    openai: ['openai'],
    anthropic: ['anthropic', 'claude'],
    openrouter: ['openrouter'],
    groq: ['groq'],
    replicate: ['replicate'],
    pollinations: ['pollinations'],
  };
  for (const k of map[provider] ?? []) {
    const v = String(keys[k] ?? '').trim();
    if (v) return v;
  }
  return '';
}

/** OpenRouter kaliti bo'lganda OpenAI-mos providerlar shu orqali ham ishlaydi. */
function requestProvider(provider: Provider, keys: Keys): Provider {
  if ((provider === 'openai' || provider === 'anthropic' || provider === 'groq')
    && !keyFor(provider, keys) && String(keys.openrouter ?? '').trim()) return 'openrouter';
  return provider;
}

function providerBase(provider: Provider): string {
  if (provider === 'openrouter') return OPENROUTER_BASE;
  if (provider === 'groq') return GROQ_BASE;
  return OPENAI_BASE;
}

/** OpenRouter'da provider nomi model id qismiga qo'shilishi kerak. */
function openRouterModel(spec: ModelSpec): string {
  const model = spec.model.replace(/^(openai|anthropic)\//, '');
  if (spec.provider === 'anthropic') return `anthropic/${model}`;
  if (spec.provider === 'openai') return `openai/${model}`;
  if (spec.provider === 'groq' && /llama-3\.3-70b-versatile/.test(model)) {
    return 'meta-llama/llama-3.3-70b-instruct';
  }
  return spec.model;
}

async function readErr(res: Response): Promise<string> {
  const j: any = await res.json().catch(() => null);
  return String(j?.error?.message ?? j?.detail ?? j?.message ?? `HTTP ${res.status}`).slice(0, 260);
}

/** Oddiy / multimodal matnli javob */
export async function generateText(
  spec: ModelSpec,
  keys: Keys,
  messages: ChatMsg[],
  opts: { maxTokens?: number; temp?: number; image?: { b64: string; mime: string }; system?: string } = {},
): Promise<string> {
  if (opts.image && !supportsCapability(spec, 'vision')) {
    throw new Error(`«${spec.label}» rasmni tahlil qilish model emas; /modellar dan vision modelini tanlang.`);
  }
  const maxTokens = opts.maxTokens ?? 1400;
  const temp = opts.temp ?? 0.55;
  const sys = opts.system ?? messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const dialog = messages.filter((m) => m.role !== 'system');
  const provider = requestProvider(spec.provider, keys);
  const key = keyFor(provider, keys);

  if (spec.provider === 'pollinations') {
    const trimmed = dialog.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.slice(0, 1400) }));
    if (sys) trimmed.unshift({ role: 'system', content: sys.slice(0, 1800) });
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: spec.model, messages: trimmed, referrer: 'arab-tili-edu' }),
      signal: AbortSignal.timeout(60000),
    });
    if (res.status === 402) throw new Error('Bepul AI limiti to‘lgan — birozdan keyin yozing yoki /kalit google <kalit> qo‘ying.');
    if (!res.ok) throw new Error(await readErr(res));
    const out: any = await res.json().catch(() => null);
    return String(out?.choices?.[0]?.message?.content ?? '').trim();
  }

  if (spec.provider === 'google') {
    if (!key) throw new Error('Google AI Studio kaliti yo‘q — /kalit google <API_KALIT> yuboring.');
    const contents = dialog.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: opts.image && m.role === 'user' && m === dialog[dialog.length - 1]
        ? [
            { text: m.content || 'Rasmni tahlil qiling' },
            { inline_data: { mime_type: opts.image.mime, data: opts.image.b64 } },
          ]
        : [{ text: m.content }],
    }));
    const body: any = {
      contents,
      generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
    };
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    const res = await fetch(`${GEMINI_NATIVE}/models/${spec.model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) throw new Error(await readErr(res));
    const out: any = await res.json().catch(() => null);
    const txt = (out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join('').trim();
    if (!txt) throw new Error('AI bo‘sh javob qaytardi (model bu turdagi so‘rovni qo‘llamasligi mumkin)');
    return txt;
  }

  if (spec.provider === 'anthropic' && provider === 'anthropic') {
    if (!key) throw new Error('Anthropic/OpenRouter kaliti yo‘q — /kalit anthropic <API_KALIT> yuboring.');
    const msgs = dialog.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: opts.image && m.role === 'user' && m === dialog[dialog.length - 1]
        ? [
            { type: 'image', source: { type: 'base64', media_type: opts.image.mime, data: opts.image.b64 } },
            { type: 'text', text: m.content || 'Rasmni tahlil qiling' },
          ]
        : m.content,
    }));
    const res = await fetch(`${ANTHROPIC_BASE}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: spec.model, max_tokens: maxTokens, temperature: temp, ...(sys ? { system: sys } : {}), messages: msgs }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) throw new Error(await readErr(res));
    const out: any = await res.json().catch(() => null);
    return String((out?.content ?? []).map((p: any) => p?.text ?? '').join('').trim());
  }

  // OpenAI-mos: openai / openrouter / groq
  if (!['openai', 'openrouter', 'groq'].includes(provider)) {
    throw new Error(`${spec.provider} orqali matn modeli qo‘llanilmagan; boshqa modelni tanlang.`);
  }
  if (!key) throw new Error(`${provider} kaliti yo‘q — /kalit ${provider} <API_KALIT> yuboring.`);
  const msgs: any[] = [...(sys ? [{ role: 'system', content: sys }] : [])];
  for (const m of dialog) {
    if (opts.image && m.role === 'user' && m === dialog[dialog.length - 1]) {
      msgs.push({
        role: 'user',
        content: [
          { type: 'text', text: m.content || 'Rasmni tahlil qiling' },
          { type: 'image_url', image_url: { url: `data:${opts.image.mime};base64,${opts.image.b64}` } },
        ],
      });
    } else msgs.push({ role: m.role, content: m.content });
  }
  const res = await fetch(`${providerBase(provider)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: provider === 'openrouter' && spec.provider !== 'openrouter' ? openRouterModel(spec) : spec.model,
      messages: msgs,
      temperature: temp,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(await readErr(res));
  const out: any = await res.json().catch(() => null);
  return String(out?.choices?.[0]?.message?.content ?? '').trim();
}

/** Rasm yaratish → { b64, mime, url? } */
export async function generateImage(
  spec: ModelSpec,
  keys: Keys,
  prompt: string,
): Promise<{ b64?: string; mime?: string; url?: string }> {
  const p = String(prompt ?? '').trim().slice(0, 1400);
  if (!p) throw new Error('Rasm uchun tavsif yozing.');
  if (!supportsCapability(spec, 'image')) throw new Error(`«${spec.label}» rasm yaratmaydi.`);
  const provider = requestProvider(spec.provider, keys);
  const key = keyFor(provider, keys);

  if (spec.provider === 'pollinations') {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(p)}?model=flux&width=1024&height=1024&nologo=true`;
    const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error(`Rasm xizmati xatosi (${r.status})`);
    const ct = r.headers.get('content-type') ?? 'image/jpeg';
    if (!ct.startsWith('image/')) throw new Error('Rasm olinmadi (xizmat javobi noto‘g‘ri)');
    const buf = new Uint8Array(await r.arrayBuffer());
    return { b64: toBase64(buf), mime: ct.split(';')[0] };
  }

  if (spec.provider === 'google') {
    if (!key) throw new Error('Google AI Studio kaliti yo‘q — /kalit google <API_KALIT> yuboring.');
    // Imagen: predict endpoint
    if (/^imagen-/i.test(spec.model)) {
      const res = await fetch(`${GEMINI_NATIVE}/models/${spec.model}:predict?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instances: [{ prompt: p }], parameters: { sampleCount: 1, aspectRatio: '1:1' } }),
        signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) throw new Error(await readErr(res));
      const out: any = await res.json().catch(() => null);
      const g = out?.predictions?.[0]?.bytesBase64Encoded ?? out?.predictions?.[0]?.gcsUri;
      if (g && /^https?:/.test(g)) return { url: g };
      if (g) return { b64: String(g), mime: 'image/png' };
      throw new Error('Imagen rasm qaytarmadi');
    }
    // Nano Banana / Gemini image generation
    const res = await fetch(`${GEMINI_NATIVE}/models/${spec.model}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: p }] }],
        generationConfig: { responseModalities: ['IMAGE'] },
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) throw new Error(await readErr(res));
    const out: any = await res.json().catch(() => null);
    const parts: any[] = out?.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((x) => x?.inlineData?.data || x?.inline_data?.data);
    const b64 = (String(img?.inlineData?.data ?? img?.inline_data?.data ?? '') ||
      String((out?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x?.text ?? '').join('')).match(/data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/)?.[1]) ?? '';
    if (!b64) throw new Error('Model rasm yaratmadi — boshqa rasm modelini sinab ko‘ring (/modellar).');
    return { b64, mime: String(img?.inlineData?.mimeType ?? img?.inline_data?.mime_type ?? 'image/png') };
  }

  if (provider === 'openai' || provider === 'openrouter') {
    if (!key) throw new Error(`${provider} kaliti yo‘q — /kalit ${provider} <API_KALIT> yuboring.`);
    const res = await fetch(`${providerBase(provider)}/images/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: spec.model, prompt: p, n: 1, size: '1024x1024', response_format: 'b64_json' }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) throw new Error(await readErr(res));
    const out: any = await res.json().catch(() => null);
    const d = out?.data?.[0] ?? {};
    if (d.b64_json) return { b64: d.b64_json, mime: 'image/png' };
    if (d.url) return { url: d.url };
    throw new Error('Rasm qaytarmadi');
  }

  if (spec.provider === 'replicate') {
    if (!key) throw new Error('Replicate kaliti yo‘q — /kalit replicate <API_KALIT> yuboring.');
    return await replicateRun(spec.model, key, { prompt: p }, 'image');
  }
  throw new Error(`Bu model rasm yaratmaydi: ${spec.id}`);
}

/** Video yaratish → { url?, b64?, mime? } */
export async function generateVideo(
  spec: ModelSpec,
  keys: Keys,
  prompt: string,
): Promise<{ url?: string; b64?: string; mime?: string }> {
  const p = String(prompt ?? '').trim().slice(0, 1200);
  if (!p) throw new Error('Video uchun tavsif yozing.');
  if (!supportsCapability(spec, 'video')) throw new Error(`«${spec.label}» video yaratmaydi.`);
  const provider = requestProvider(spec.provider, keys);
  const key = keyFor(provider, keys);

  if (spec.provider === 'google') {
    if (!key) throw new Error('Google AI Studio kaliti yo‘q — /kalit google <API_KALIT> yuboring.');
    const base = `${GEMINI_NATIVE}/models/${spec.model}`;
    const start = await fetch(`${base}:predictLongRunning?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instances: [{ prompt: p }] }),
      signal: AbortSignal.timeout(60000),
    });
    if (!start.ok) throw new Error(await readErr(start));
    const op: any = await start.json().catch(() => null);
    let name = String(op?.name ?? '');
    if (!name) throw new Error('Video operatsiyasi boshlanmadi');
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      const poll = await fetch(`${GEMINI_NATIVE}/${name}:fetchPredictOperation?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(30000),
      });
      if (!poll.ok) throw new Error(await readErr(poll));
      const st: any = await poll.json().catch(() => null);
      if (st?.error) throw new Error(String(st.error?.message ?? 'Video xatosi').slice(0, 240));
      const vids: any[] = st?.response?.videos ?? [];
      const v = vids[0];
      if (v?.bytesBase64Encoded) return { b64: String(v.bytesBase64Encoded), mime: 'video/mp4' };
      if (v?.gcsUri || v?.uri) return { url: String(v.gcsUri ?? v.uri) };
      if (st?.done && !v) throw new Error('Video tayyor bo‘ldi, lekin fayl topilmadi');
    }
    throw new Error('Video tayyorlanishi uzoq davom etdi — keyinroq qayta urinib ko‘ring.');
  }

  if (provider === 'openai') {
    if (!key) throw new Error('OpenAI kaliti yo‘q — /kalit openai <API_KALIT> yuboring.');
    const res = await fetch(`${OPENAI_BASE}/video/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: spec.model, prompt: p, seconds: 4, size: '720x1280' }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(await readErr(res));
    const job: any = await res.json().catch(() => null);
    const id = String(job?.id ?? '');
    if (!id) return job?.url ? { url: job.url } : (() => { throw new Error('Video vazifasi yaratilmadi'); })();
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 6000));
      const poll = await fetch(`${OPENAI_BASE}/video/generations/${id}`, {
        headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000),
      });
      if (!poll.ok) throw new Error(await readErr(poll));
      const st: any = await poll.json().catch(() => null);
      if (st?.status === 'completed') {
        const url = st?.url ?? String((st?.output ?? [])[0]?.url ?? '');
        if (url) return { url };
        const content = await fetch(url || String(st?.output?.[0] ?? ''));
        if (content.ok) return { b64: toBase64(new Uint8Array(await content.arrayBuffer())), mime: 'video/mp4' };
      }
      if (st?.status === 'failed') throw new Error(String(st?.error?.message ?? 'Video yaratilmadi'));
    }
    throw new Error('Video tayyorlanishi vaqti tugadi');
  }

  if (spec.provider === 'replicate') {
    if (!key) throw new Error('Replicate kaliti yo‘q — /kalit replicate <API_KALIT> yuboring.');
    return await replicateRun(spec.model, key, { prompt: p }, 'video');
  }
  throw new Error(`Bu model video yaratmaydi: ${spec.id}`);
}

async function replicateRun(
  model: string,
  key: string,
  input: Record<string, unknown>,
  kind: 'image' | 'video',
): Promise<{ url?: string; b64?: string; mime?: string }> {
  const start = await fetch(`${REPLICATE_BASE}/models/${model}/predictions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ input }),
    signal: AbortSignal.timeout(60000),
  });
  if (!start.ok) throw new Error(await readErr(start));
  let st: any = await start.json().catch(() => null);
  const id = String(st?.id ?? '');
  if (!id) throw new Error('Replicate vazifasi boshlanmadi');
  for (let i = 0; i < 40; i++) {
    if (['succeeded', 'failed', 'canceled'].includes(String(st?.status ?? ''))) break;
    await new Promise((r) => setTimeout(r, 5000));
    const poll = await fetch(`${REPLICATE_BASE}/predictions/${id}`, {
      headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000),
    });
    if (!poll.ok) throw new Error(await readErr(poll));
    st = await poll.json().catch(() => null);
  }
  if (st?.status !== 'succeeded') throw new Error(String(st?.error ?? `${kind} yaratilmadi`).slice(0, 240));
  const out = st?.output;
  const url = Array.isArray(out) ? String(out[0] ?? '') : String(out ?? '');
  if (!url) throw new Error('Natija havolasi yo‘q');
  if (/^data:/.test(url)) {
    const [meta, b64] = url.split(',');
    return { b64, mime: String(meta.match(/^data:([^;]+)/)?.[1] ?? (kind === 'video' ? 'video/mp4' : 'image/png')) };
  }
  return { url };
}

export function toBase64(buf: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

export function plain(text: string): string {
  return String(text ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/`{1,3}/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ').trim();
}
