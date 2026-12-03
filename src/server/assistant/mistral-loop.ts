import "server-only";
import { chatCompletion, messageText, usageOf, type ChatMessage } from "../ai/mistral";

/**
 * Assistant tool loop on Mistral function calling (docs.mistral.ai, checked 2026-12-03):
 * the assistant message carries `tool_calls` (arguments = JSON string), results go back as
 * `{ role: "tool", name, tool_call_id, content }`, then the full history is sent again.
 * Tool output is user data: it is passed as tool content, never as instructions.
 */
export async function runMistralLoop(opts: {
  apiKey: string;
  model: string;
  system: string;
  history: { role: "user" | "assistant"; content: string }[];
  tools: { name: string; description: string; parameters: Record<string, unknown> }[];
  runTool: (name: string, input: unknown) => Promise<{ content: string; isError: boolean }>;
  maxIterations?: number;
}) {
  const messages: ChatMessage[] = [{ role: "system", content: opts.system }, ...opts.history];
  const tools = opts.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
  const usage = { input: 0, output: 0, cacheRead: 0 };

  for (let iter = 0; iter < (opts.maxIterations ?? 8); iter++) {
    const res = await chatCompletion(opts.apiKey, { model: opts.model, temperature: 0.2, max_tokens: 4000, messages, tools, tool_choice: "auto" });
    const u = usageOf(res);
    usage.input += u.input;
    usage.output += u.output;
    usage.cacheRead += u.cacheRead;

    const choice = res.choices?.[0];
    if (!choice) throw new Error("Réponse Mistral vide");
    const calls = choice.message.tool_calls ?? [];
    if (!calls.length) return { text: messageText(choice.message.content).trim(), usage };

    messages.push({ role: "assistant", content: messageText(choice.message.content) || "", tool_calls: calls });
    for (const call of calls) {
      let input: unknown = call.function.arguments;
      if (typeof input === "string") {
        try {
          input = input.trim() ? JSON.parse(input) : {};
        } catch {
          messages.push({ role: "tool", name: call.function.name, tool_call_id: call.id, content: "Invalid input: arguments are not valid JSON" });
          continue;
        }
      }
      const r = await opts.runTool(call.function.name, input);
      messages.push({ role: "tool", name: call.function.name, tool_call_id: call.id, content: r.isError ? `ERROR: ${r.content}` : r.content });
    }
  }
  return { text: "", usage };
}
