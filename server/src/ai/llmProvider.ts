import type { Env } from "../config/env.js";

export interface LlmCompletionOptions {
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface LlmProvider {
  readonly name: string;
  complete(options: LlmCompletionOptions): Promise<string>;
}

export class FakeLlmProvider implements LlmProvider {
  public readonly name = "fake";

  async complete(options: LlmCompletionOptions): Promise<string> {
    const sys = options.systemPrompt.toLowerCase();
    const usr = options.userPrompt;

    // Chat moderation classification
    if (sys.includes("moderation")) {
      return "SAFE";
    }

    // Commentary batching
    if (sys.includes("commentary")) {
      try {
        const parsed = JSON.parse(usr) as {
          balls?: Array<{
            seq: number;
            striker: string;
            bowler: string;
            runsBat: number;
            extras: { type: string; runs: number };
            wicket: { type: string; playerOut: string } | null;
          }>;
        };
        const lines = (parsed.balls ?? []).map((b) => {
          if (b.wicket) {
            return {
              seq: b.seq,
              line: `${b.bowler} strikes as ${b.wicket.playerOut} departs ${b.wicket.type}!`,
            };
          }
          if (b.runsBat === 6) {
            return {
              seq: b.seq,
              line: `${b.striker} sends ${b.bowler} soaring for a maximum of 6!`,
            };
          }
          if (b.runsBat === 4) {
            return {
              seq: b.seq,
              line: `${b.striker} times it cleanly off ${b.bowler} for 4.`,
            };
          }
          if (b.extras.type !== "none") {
            return {
              seq: b.seq,
              line: `${b.bowler} concedes ${b.extras.runs} ${b.extras.type} extra.`,
            };
          }
          return {
            seq: b.seq,
            line: `${b.striker} takes ${b.runsBat} off ${b.bowler}.`,
          };
        });
        return JSON.stringify({ commentaries: lines });
      } catch {
        return JSON.stringify({ commentaries: [] });
      }
    }

    // Ask intent classification
    if (sys.includes("intent")) {
      return JSON.stringify({ intent: "unsupported" });
    }

    // Innings summary phrasing
    if (sys.includes("innings summary")) {
      return usr;
    }

    return "";
  }
}

export class GeminiLlmProvider implements LlmProvider {
  public readonly name = "gemini";
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  async complete(options: LlmCompletionOptions): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: options.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: options.userPrompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 512,
            ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        }),
      });
      if (!res.ok) {
        throw new Error(`Gemini API HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } finally {
      clearTimeout(timer);
    }
  }
}

export class GroqLlmProvider implements LlmProvider {
  public readonly name = "groq";
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  async complete(options: LlmCompletionOptions): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          max_tokens: 512,
          ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: options.systemPrompt },
            { role: "user", content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`Groq API HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? "";
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createLlmProvider(env: Env): LlmProvider | null {
  if (env.LLM_PROVIDER === "fake") {
    return new FakeLlmProvider();
  }
  if (!env.LLM_API_KEY) {
    return null;
  }
  if (env.LLM_PROVIDER === "gemini") {
    return new GeminiLlmProvider(env.LLM_API_KEY, env.LLM_MODEL);
  }
  if (env.LLM_PROVIDER === "groq") {
    return new GroqLlmProvider(env.LLM_API_KEY, env.LLM_MODEL);
  }
  return null;
}
