// Server-only: callers supply backend environment values, never browser settings.
export async function generateStepReply(
  prompt: string,
  input: string,
  options: { key?: string; model?: string; fetcher?: typeof fetch },
) {
  if (!options.key || !options.model)
    throw new Error(
      "AI Step requires OPENAI_API_KEY and AI_STEP_MODEL on the backend.",
    );
  const response = await (options.fetcher || fetch)(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.key}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: options.model,
        store: false,
        max_completion_tokens: 1200,
        messages: [
          {
            role: "system",
            content: `${prompt}\nReply as plain text in at most 900 characters. Do not claim that you have performed actions or changed contact data.`,
          },
          { role: "user", content: input || "Hello" },
        ],
      }),
    },
  );
  if (!response.ok)
    throw new Error(
      `AI reply generation failed (HTTP ${response.status}). No message was sent.`,
    );
  const result = await response.json();
  const text = result.choices?.[0]?.message?.content;
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.trim().length > 1000 ||
    result.choices?.[0]?.finish_reason !== "stop"
  )
    throw new Error(
      "AI returned an empty, incomplete, or oversized reply. No message was sent.",
    );
  return text.trim();
}
