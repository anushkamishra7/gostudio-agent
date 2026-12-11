import type { StreamEvent } from "./types";

// Reads a Server-Sent Events response body and yields each parsed event.
export async function* readEvents(res: Response): AsyncGenerator<StreamEvent> {
  if (!res.body) throw new Error("The server sent no stream.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const line = chunk.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        yield JSON.parse(line.slice(5).trim()) as StreamEvent;
      } catch {
        // Ignore a malformed frame rather than killing the whole stream.
      }
    }
  }
}
