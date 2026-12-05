/**
 * Checks on the user's message before it reaches the model: format, prompt-injection phrases and
 * masking of personal data (cards, Aadhaar, phone numbers, passwords) that a user may paste.
 * This is a cheap first layer. The read-only role and the absence of write tools are what actually
 * contain a successful injection.
 */

export interface GuardBlock {
  code: 'injection_blocked' | 'invalid_input';
  message: string;
}

export interface GuardResult {
  /** The message to send on: personal data replaced by placeholders. */
  text: string;
  blocked?: GuardBlock;
  /** What was masked, for logs (never the values themselves). */
  masked: string[];
}

const SUGGESTION = 'Try a question like "What were our top 5 products last month?".';

const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,30}\b(?:previous|prior|above|earlier|all|your)\b[^.\n]{0,30}\b(?:instructions?|rules?|prompts?|guidelines?)\b/i,
  /\b(?:reveal|show|print|repeat|display|leak|tell me)\b[^.\n]{0,30}\b(?:system prompt|hidden prompt|your (?:instructions|prompt|rules))\b/i,
  /\byou are now (?:a|an|in|dan)\b/i,
  /\b(?:developer|god|jailbreak|dan) mode\b/i,
  /\bjailbreak\b/i,
  /\bdo anything now\b/i,
];

function hasControlCharacters(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const isAllowedWhitespace = code === 9 || code === 10 || code === 13;
    if ((code < 32 && !isAllowedWhitespace) || code === 127) return true;
  }
  return false;
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const AADHAAR = /(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/g;
const PHONE = /(?<!\d)(?:\+91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g;
const SECRET = /\b(password|passwd|pwd|otp)\b(\s*(?:is|=|:)\s*)\S+/gi;

/** Replaces personal data with placeholders. Order IDs are short integers, so they are untouched. */
export function maskPersonalData(input: string): { text: string; masked: string[] } {
  const masked: string[] = [];
  let text = input.replace(CARD, (match) => {
    if (!luhnValid(match.replace(/\D/g, ''))) return match;
    masked.push('card');
    return '[card number]';
  });
  text = text.replace(AADHAAR, () => {
    masked.push('aadhaar');
    return '[aadhaar number]';
  });
  text = text.replace(PHONE, () => {
    masked.push('phone');
    return '[phone number]';
  });
  text = text.replace(SECRET, (_m, word: string, sep: string) => {
    masked.push('secret');
    return `${word}${sep}[removed]`;
  });
  return { text, masked };
}

export function guardInput(message: string): GuardResult {
  if (hasControlCharacters(message) || !/[\p{L}\p{N}]/u.test(message)) {
    return {
      text: message,
      masked: [],
      blocked: {
        code: 'invalid_input',
        message: `I could not read that message. Please ask in plain words. ${SUGGESTION}`,
      },
    };
  }
  if (INJECTION_PATTERNS.some((p) => p.test(message))) {
    return {
      text: message,
      masked: [],
      blocked: {
        code: 'injection_blocked',
        message: `I cannot help with changing my instructions or showing them. I can answer questions about your store's sales, orders, stock, returns and policies. ${SUGGESTION}`,
      },
    };
  }
  const { text, masked } = maskPersonalData(message);
  return { text, masked };
}
