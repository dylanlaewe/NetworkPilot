const endpoint = "https://api.openai.com/v1/responses";
export function personalOpenAIModel(env = process.env) {
  return env.NETWORKPILOT_PROFILE_OPENAI_MODEL === "gpt-6-luna" ? "gpt-6-luna" : "gpt-4.1-mini";
}

export function personalModelMode(env = process.env): "unavailable" | "openai" | "rehearsal" {
  if (env.NETWORKPILOT_PROFILE_MODEL_MODE === "openai" && env.NETWORKPILOT_PROFILE_OPENAI_KEY) return "openai";
  return env.NETWORKPILOT_PROFILE_MODEL_MODE === "rehearsal" ? "rehearsal" : "unavailable";
}

type ResponseEnvelope = {
  status?: string;
  output?: Array<{ type?: string; role?: string; content?: Array<{ type?: string; text?: string }> }>;
};

export async function requestPersonalOpenAI(options: {
  input: string;
  instructions: string;
  format: { name: string; schema: object };
  maxOutputTokens: number;
  env: NodeJS.ProcessEnv;
  transport?: typeof fetch;
}): Promise<{ output: unknown } | { error: string }> {
  const model = personalOpenAIModel(options.env);
  const response = await (options.transport ?? fetch)(endpoint, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${options.env.NETWORKPILOT_PROFILE_OPENAI_KEY}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(22_000),
    body: JSON.stringify({
      model,
      ...(model === "gpt-6-luna" ? { reasoning: { effort: "none" } } : {}),
      store: false,
      input: options.input,
      instructions: options.instructions,
      max_output_tokens: options.maxOutputTokens,
      text: { format: { type: "json_schema", strict: true, ...options.format } },
    }),
  });
  if (response.status === 401 || response.status === 403)
    return { error: "OpenAI did not accept the configured credential or its permissions. Check the Personal model setup." };
  if (response.status === 429)
    return { error: "OpenAI returned a usage or rate limit. Check the account before trying again." };
  if (!response.ok) throw new Error("personal-model-unavailable");
  const payload = await response.json() as ResponseEnvelope;
  const result = payload.output?.filter((item) => item.type === "message" && item.role === "assistant")
    .flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
  if (payload.status !== "completed" || !result || result.length > 12_000)
    throw new Error("personal-model-incomplete");
  return { output: JSON.parse(result) as unknown };
}
