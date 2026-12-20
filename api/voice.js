const { isIP } = require("node:net");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const formats = new Map([
  ["audio/webm", "webm"], ["audio/mp4", "mp4"], ["audio/ogg", "ogg"],
  ["audio/wav", "wav"], ["audio/mpeg", "mp3"]
]);
const limits = new Map();
const maxAudio = 768_000;

function admitted(req, mode) {
  const forwarded = String(req.headers["x-vercel-forwarded-for"] ?? "").split(",")[0].trim();
  const ip = isIP(forwarded) ? forwarded : req.socket?.remoteAddress ?? "unknown";
  const now = Date.now();
  for (const [key, bucket] of limits) if (bucket.expires <= now) limits.delete(key);
  const key = ip + "/" + mode;
  if (!limits.has(key) && limits.size >= 1200) return false;
  const bucket = limits.get(key) ?? { count: 0, expires: now + 60_000 };
  limits.set(key, bucket);
  return ++bucket.count <= (mode === "speech" ? 14 : 10);
}

module.exports = async function voice(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "POST is required." });
  }
  if (req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw Error();
    } catch {
      return res.status(403).json({ error: "Use voice from the training site." });
    }
  }
  if (!String(req.headers["content-type"]).startsWith("application/json")) {
    return res.status(415).json({ error: "JSON is required." });
  }
  const maxBody = Math.ceil(maxAudio * 4 / 3) + 1024;
  if (Number(req.headers["content-length"]) > maxBody) {
    return res.status(413).json({ error: "Recording is too large. Try a shorter message." });
  }
  let body;
  try {
    const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
    if (raw.length > maxBody) return res.status(413).json({ error: "Recording is too large. Try a shorter message." });
    body = JSON.parse(raw);
  } catch {
    return res.status(400).json({ error: "Invalid voice request." });
  }
  let path, payload, contentType;
  const mode = body?.mode;
  if (mode === "speech") {
    const catalog=require("./_profiles.json");
    const role=Object.hasOwn(catalog,body.profile)?catalog[body.profile].actors.find(a=>a.id===body.actor):null;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 1600) return res.status(400).json({ error: "Reply text must be between 1 and 1,600 characters." });
    path = "speech";
    contentType = "application/json";
    payload = JSON.stringify({
      model: "gpt-4o-mini-tts", voice: role?.voice??(body.world === "law" ? "onyx" : body.world === "law-respondent" ? "ash" : "cedar"), input: text, response_format: "mp3",
      instructions: role?"Read verbatim in clear Nigerian English in the role of "+role.role+". "+role.personality:"Read the text verbatim as a calm adult male Nigerian English " +
        (body.world === "law" ? "courtroom clerk" : ["law-counsel","law-respondent"].includes(body.world) ? "advocate in a simulated hearing" : "data centre instructor") +
        ". Use a natural Nigerian English accent, clear consonants, and a conversational teaching pace."
    });
  } else if (mode === "transcribe") {
    const mime = typeof body.mime === "string" ? body.mime.split(";")[0].toLowerCase() : "";
    const ext = formats.get(mime);
    if (!ext || typeof body.audio !== "string" || !/^[a-z0-9+/]+={0,2}$/i.test(body.audio)) {
      return res.status(400).json({ error: "Unsupported recording. Use Speak again or type your message." });
    }
    const bytes = Buffer.from(body.audio, "base64");
    if (!bytes.length || bytes.length > maxAudio) return res.status(413).json({ error: "Recording is too large or empty." });
    path = "transcriptions";
    payload = new FormData();
    payload.set("model", "gpt-transcribe");
    payload.set("language", "en");
    payload.set("file", new Blob([bytes], { type: mime }), "message." + ext);
  } else return res.status(400).json({ error: "Unknown voice operation." });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "Online voice is unavailable." });
  if (!admitted(req, mode)) {
    res.setHeader("Retry-After", "60");
    return res.status(429).json({ error: "Voice limit reached. Wait a minute or type your message." });
  }

  const controller = new AbortController();
  const disconnect = () => { if (!res.writableEnded) controller.abort(); };
  res.once("close", disconnect);
  const startup = AbortSignal.timeout(18_000);
  const headersController = new AbortController();
  const abortStartup = () => headersController.abort(startup.reason);
  startup.addEventListener("abort", abortStartup, { once: true });
  try {
    const headers = { Authorization: "Bearer " + process.env.OPENAI_API_KEY };
    if (contentType) headers["Content-Type"] = contentType;
    const response = await fetch("https://api.openai.com/v1/audio/" + path, {
      method: "POST", headers, body: payload,
      signal: AbortSignal.any([controller.signal, headersController.signal, AbortSignal.timeout(mode === "speech" ? 90_000 : 18_000)])
    });
    if (mode === "speech" && response.ok) startup.removeEventListener("abort", abortStartup);
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      console.warn("Tutor voice provider status", path, response.status, error?.error?.code ?? "unknown");
      return res.status(503).json({ error: "Online voice is temporarily unavailable. Typed chat is still available." });
    }
    if (mode === "speech") {
      if (!response.body) return res.status(503).json({ error: "No audio was generated." });
      res.setHeader("Content-Type", "audio/mpeg");
      res.status(200);
      await pipeline(Readable.fromWeb(response.body), res, { signal: controller.signal });
      return;
    }
    const result = await response.json();
    return res.status(200).json({ text: typeof result.text === "string" ? result.text.trim().slice(0, 400) : "" });
  } catch {
    if (!controller.signal.aborted && !res.headersSent && !res.destroyed) return res.status(503).json({ error: "Online voice could not connect. Try again or type your message." });
  } finally {
    startup.removeEventListener("abort", abortStartup);
    res.off("close", disconnect);
  }
};
