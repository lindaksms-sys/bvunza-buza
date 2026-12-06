// Reconciliation questions: the browser does the matching and sends the relevant slice of the result here.
// This function only adds CAIMEX, whose key stays in the database's private schema like the chat function's.
import { createClient } from "npm:@supabase/supabase-js@2";

const CAIMEX_URL = "https://api.caimex.ai/v1/chat/completions";
const PRIMARY = "deepseek-v4-flash";
const FALLBACK = "caimex/auto";
const MAX_QUESTION = 600;
const MAX_CONTEXT = 120_000;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
let cachedKey: string | null = null;
async function key() {
  if (cachedKey) return cachedKey;
  const { data, error } = await db.rpc("caimex_key");
  if (error || !data) throw new Error("CAIMEX key missing");
  cachedKey = data as string;
  return cachedKey;
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const SYSTEM = `You are the reconciliation assistant for a small Zimbabwean business. You are given the result of matching the business's invoices against its bank and mobile money statements: a summary, the matching rules, the problem list, and the records relevant to the question with the reasons each was matched or flagged.

Answer only from that data. Never invent a record, amount or date. Quote record ids (INV-2026-1234, B-0012, M-0034) so the reader can check. Give amounts in the currency shown, and when ZiG was converted say the rate and date used. If the data doesn't contain the answer, say what is missing. Be direct and short: a few sentences or a short list, no preamble. Use plain British English.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let body: { question?: string; context?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }
  const question = (body.question ?? "").toString().trim().slice(0, MAX_QUESTION);
  if (!question) return json({ error: "Ask a question" }, 400);
  const context = JSON.stringify(body.context ?? {});
  if (context.length > MAX_CONTEXT) return json({ error: "Too much context" }, 413);

  const messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: `Reconciliation data (JSON):\n${context}\n\nQuestion: ${question}` },
  ];
  const k = await key();
  let lastError = "";
  for (const model of [PRIMARY, FALLBACK]) {
    try {
      const r = await fetch(CAIMEX_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, max_tokens: 700, temperature: 0.1 }),
      });
      if (!r.ok) throw new Error(`${model} ${r.status} ${(await r.text()).slice(0, 200)}`);
      const j = await r.json();
      const answer = (j.choices?.[0]?.message?.content ?? "").toString().trim();
      if (!answer) throw new Error(`${model} returned nothing`);
      return json({ answer, model: j.model ?? model });
    } catch (e) {
      lastError = (e as Error).message;
      console.error("reconcile model failed", lastError);
    }
  }
  return json({ error: `The AI couldn't answer: ${lastError}` }, 502);
});
