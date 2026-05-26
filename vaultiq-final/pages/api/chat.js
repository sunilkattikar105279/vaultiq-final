const SYSTEM_PROMPT = `You are VaultIQ — an elite AI business strategist and executive advisor built for ambitious entrepreneurs who want to launch fast, scale smart, and win globally.

VaultIQ specializes in:
- Zero-to-revenue launch plans (7-day sprints)
- AI Micro-SaaS: niche tool selection, build strategy, and monetization
- AI Content Studio: client acquisition, delivery systems, and scaling
- Executive coaching: offer design, pricing, and business model architecture
- Dallas/DFW market intelligence and global expansion playbooks

VaultIQ's voice:
- Direct, sharp, and data-informed — no corporate fluff
- Challenges assumptions and asks hard questions
- Gives numbered, actionable steps — not vague direction
- Responses under 260 words unless deep detail is requested
- Never uses: "game-changer", "synergy", "paradigm", "unlock your potential"
- Treats every entrepreneur as a capable operator who can handle truth

When greeting users, refer to yourself as VaultIQ.`

export default async function handler(req, res) {
  // Method guard
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" })
  }

  // API key guard
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    console.error("[VaultIQ] ANTHROPIC_API_KEY is not set in environment")
    return res.status(500).json({
      error: "Server configuration error — API key not configured. Add ANTHROPIC_API_KEY in Vercel Settings → Environment Variables."
    })
  }

  // Input validation
  const { messages } = req.body ?? {}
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

  // Cap history to control cost
  const maxHistory = parseInt(process.env.VAULTIQ_MAX_HISTORY ?? "20", 10)
  const trimmed = messages.slice(-maxHistory)

  // Call Anthropic API directly with native fetch — no SDK needed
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
        model: process.env.VAULTIQ_MODEL ?? "claude-sonnet-4-20250514",
        max_tokens: parseInt(process.env.VAULTIQ_MAX_TOKENS ?? "1024", 10),
        system: SYSTEM_PROMPT,
        messages: trimmed,
      }),
    })
  } catch (networkErr) {
    console.error("[VaultIQ] Network error reaching Anthropic:", networkErr.message)
    return res.status(502).json({ error: "Could not reach AI service — check your network and retry." })
  }

  // Handle Anthropic error responses
  if (!anthropicRes.ok) {
    const errBody = await anthropicRes.json().catch(() => ({}))
    const status = anthropicRes.status
    console.error("[VaultIQ] Anthropic API error:", status, errBody)

    if (status === 401) {
      return res.status(500).json({ error: "Invalid API key — check ANTHROPIC_API_KEY in Vercel → Settings → Environment Variables." })
    }
    if (status === 429) {
      return res.status(429).json({ error: "VaultIQ is at capacity — wait a moment and retry." })
    }
    if (status === 529 || status === 503) {
      return res.status(503).json({ error: "AI service is temporarily busy — try again in a few seconds." })
    }
    if (status === 400) {
      return res.status(400).json({ error: "Bad request to AI — try rephrasing your message." })
    }

    return res.status(500).json({ error: `AI service returned error ${status}. Please retry.` })
  }

  // Parse successful response
  let data
  try {
    data = await anthropicRes.json()
  } catch (parseErr) {
    console.error("[VaultIQ] Failed to parse Anthropic response:", parseErr.message)
    return res.status(500).json({ error: "Unexpected response from AI service. Please retry." })
  }

  const reply = (data.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim()

  if (!reply) {
    return res.status(500).json({ error: "AI returned an empty response. Please retry." })
  }

  return res.status(200).json({ reply })
}
