// Run: npm run smoke -- "your prompt"
// WARNING: a generation prompt can incur fal charges.
import { createFalClient } from "@fal-ai/client";

const hasKey =
  !!process.env.FAL_KEY || (!!process.env.FAL_KEY_ID && !!process.env.FAL_KEY_SECRET);
if (!hasKey) {
  console.error(
    "No credentials. Set FAL_KEY=<id>:<secret>, or FAL_KEY_ID and FAL_KEY_SECRET, in .env.local.",
  );
  process.exit(1);
}

const agent = createFalClient().agent;
const input = process.argv[2] ?? "Generate a simple product photo of a blue ceramic mug.";

for await (const r of agent.stream({ input })) {
  console.log(
    `[${r.status}] phase=${r.fal?.phase} text=${JSON.stringify(r.output_text)?.slice(0, 120)} ` +
      `artifacts=${r.artifacts?.length ?? 0} pending=${r.pending_inputs?.length ?? 0}`,
  );
  if (r.error) console.log("error:", r.error);
  if (r.artifacts?.length) console.log(JSON.stringify(r.artifacts, null, 2));
}
