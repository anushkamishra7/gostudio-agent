// Decides when the agent should ask questions before generating, and what to tell it.

export const ASK_FIRST_INSTRUCTION =
  "(Before generating anything, ask me 2 or 3 short clarifying questions with options, such as style, setting and shape. Do not generate until I answer.)";

const DETAIL_WORDS =
  /\b(photo|photoreal|photograph|illustration|watercolor|3d|cinematic|render|style|square|portrait|landscape|vertical|wide|16:9|9:16|1:1|4:3|3:4)\b/i;

/**
 * A short prompt with no style or shape in it is too thin to guess at, and every wrong
 * guess costs credit. Anything with an attachment already has something to work from.
 */
export function needsBrief(text: string, hasAttachments: boolean): boolean {
  if (hasAttachments) return false;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return false;
  return words < 10 && !DETAIL_WORDS.test(text);
}
