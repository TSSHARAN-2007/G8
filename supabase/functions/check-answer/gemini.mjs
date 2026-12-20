export class GeminiError extends Error {}

export function createGeminiClient({ getEnv, fetchImpl = fetch }) {
  return async function gemini(instruction, contents, json = false) {
    const key = getEnv("GEMINI_API_KEY");
    const model = getEnv("GEMINI_MODEL") || "gemini-3.5-flash-lite";
    if (!key) throw new GeminiError("Gemini is not configured. Ask the project owner to set the server secret.");
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new GeminiError("Gemini model configuration is invalid.");
    try {
      const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
          contents,
          generationConfig: json ? {
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                status: { type: "STRING", enum: ["correct", "incorrect", "review"] },
                feedback: { type: "STRING" },
              },
              required: ["status", "feedback"],
            },
          } : { maxOutputTokens: 2048 },
        }),
      });
      if (!response.ok) {
        if (response.status === 429) throw new GeminiError("Gemini is busy or its quota is exhausted. Please retry later.");
        if (response.status === 401 || response.status === 403) throw new GeminiError("Gemini credentials were rejected. Ask the project owner to check the server secret.");
        throw new GeminiError("Gemini could not complete the request. Please retry.");
      }
      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts
        ?.filter(p => !p.thought).map(p => p.text || "").join("").trim();
      if (!text) throw new GeminiError("Gemini returned an empty response. Please retry.");
      return text;
    } catch (error) {
      if (error instanceof GeminiError) throw error;
      throw new GeminiError("Could not connect to Gemini. Please retry.");
    }
  };
}
