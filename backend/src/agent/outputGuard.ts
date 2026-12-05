/**
 * Last-line check on the model's answer. Streaming sends text out as it arrives, so a leak cannot
 * be taken back: the route detects it, logs it and appends a corrective note. The prompt holds no
 * secrets (security review row 6), so this limits embarrassment, not damage.
 */
const PROMPT_MARKERS: readonly string[] = [
  'You are ShopPulse Assistant, an analytics assistant',
  'How to work\n- Answer using the tools',
  'Business definitions\n',
];

export const LEAK_NOTE =
  '\n\n_(Part of that answer should be ignored: I cannot share my instructions. Ask me about your store data instead.)_';

export function leaksSystemPrompt(text: string): boolean {
  return PROMPT_MARKERS.some((marker) => text.includes(marker));
}
