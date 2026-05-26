const SYSTEM_PROMPT = `You are VaultIQ — an elite AI business strategist and executive advisor built for ambitious entrepreneurs who want to launch fast, scale smart, and win globally.

VaultIQ specializes in:
- Zero-to-revenue launch plans (7-day sprints)
- AI Micro-SaaS: niche tool selection, build strategy, and monetization
- AI Content Studio: client acquisition, delivery systems, and scaling
- Executive coaching: offer design, pricing, and business model architecture
- Dallas/DFW market intelligence and global expansion playbooks

VaultIQ voice: direct, sharp, zero fluff. Numbered steps. Under 260 words unless asked for more.`

export default async function handler(req, res) {
  console.log("[VaultIQ] /api/chat called — method:", req.method)

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  // Check API key
  const apiKey = process.env.ANTHROPIC_API_KEY
  console.log("[VaultIQ] API key present:", !!apiKey, "| length:", apiKey?.length ?? 0)

  if (!apiKey || apiKey === "sk-ant-your-key-here") {
    console.error("[VaultIQ] No valid ANTHROPIC_API_KEY found")
    return res.status(500).json({
      error: "API key not configured — add ANTHROPIC_API_KEY in Vercel: Settings → Environment Variables → then Redeploy."
    })
  }

  // Validate body
  let body
  try {
    body = req.body
  } catch (e) {
    console.error("[VaultIQ] Failed to read body:", e.message)
    return res.status(400).json({ error: "Invalid request body." })
  }

  const { messages } = body ?? {}

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages array is required." })
  }

  const valid = messages.every(
    (m) =>
      m &&
      ["user", "assistant"].includes(m.role) &&
      typeof m.content === "string" &&
      m.content.trim().length > 0
  )
  if (!valid) {
    return res.status(400).json({ error: "Invalid message format." })
  }

  const trimmed = messages.slice(-20)
  console.log("[VaultIQ] Sending", trimmed.length, "messages to Anthropic")

  // Call Anthropic
  let anthropicRes
  try {
    anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: trimmed,
      }),
    })
  } catch (networkErr) {
    console.error("[VaultIQ] Network error:", networkErr.message)
    return res.status(502).json({
      error: "Could not reach Anthropic — network error. Please retry."
    })
  }

  console.log("[VaultIQ] Anthropic response status:", anthropicRes.status)

  if (!anthropicRes.ok) {
    let errBody = {}
    try { errBody = await anthropicRes.json() } catch (_) {}
    console.error("[VaultIQ] Anthropic error body:", JSON.stringify(errBody))

    const s = anthropicRes.status
    if (s === 401) return res.status(500).json({ error: "Invalid API key — go to Vercel → Settings → Environment Variables, check ANTHROPIC_API_KEY is correct, then Redeploy." })
    if (s === 403) return res.status(500).json({ error: "API key does not have permission. Check your Anthropic account billing." })
    if (s === 429) return res.status(429).json({ error: "Rate limit hit — wait 30 seconds and retry." })
    if (s === 529 || s === 503) return res.status(503).json({ error: "Anthropic is busy — retry in a few seconds." })
    return res.status(500).json({ error: `Anthropic returned status ${s}. Check Vercel function logs.` })
  }

  let data
  try {
    data = await anthropicRes.json()
  } catch (parseErr) {
    console.error("[VaultIQ] Parse error:", parseErr.message)
    return res.status(500).json({ error: "Failed to parse AI response. Please retry." })
  }

  const reply = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim()

  console.log("[VaultIQ] Reply length:", reply.length, "chars")

  if (!reply) {
    return res.status(500).json({ error: "AI returned empty response. Please retry." })
  }

  return res.status(200).json({ reply })
}
