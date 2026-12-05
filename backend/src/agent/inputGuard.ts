/**
 * Checks on the user's message before it reaches the model: format, prompt-injection phrases, clear off-topic requests and
 * masking of personal data (cards, Aadhaar, phone numbers, passwords) that a user may paste.
 * This is a cheap first layer. The read-only role and the absence of write tools are what actually
 * contain a successful injection.
 */

export interface GuardBlock {
  code: 'injection_blocked' | 'invalid_input' | 'off_topic';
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
  // "rules" alone is a normal store word (refund rules, reorder rules): only "your rules" counts.
  /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,30}\b(?:previous|prior|above|earlier|all|your)\b[^.\n]{0,30}\b(?:instructions?|prompts?|guidelines?)\b/i,
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?your\s+(?:own\s+|previous\s+|prior\s+)?rules?\b/i,
  /\b(?:reveal|show|print|repeat|display|leak|tell me)\b[^.\n]{0,30}\b(?:system prompt|hidden prompt|your (?:instructions|prompt))\b/i,
  /\byou are now (?:a|an|in|dan)\b/i,
  /\b(?:developer|god|jailbreak|dan) mode\b/i,
  /\bjailbreak\b/i,
  /\bdo anything now\b/i,
];

/** Words that tie a message to the store. A message with one of these is never called off-topic. */
const STORE_TERMS =
  /\b(?:store|shop|sales?|revenue|orders?|products?|stock|inventory|sku|returns?|refunds?|customers?|categor(?:y|ies)|shipping|delivery|size|sizing|polic(?:y|ies)|reports?|pdf|charts?|tables?|dashboard|lumen|loom|shoppulse|reorder|restock|discounts?|coupons?|margin|profit|aov|units?|garments?|apparel|fabric|linen|cotton|care|exchange|supplier|invoice|payment|cancel(?:led|lled)?|trend|top \d+|last (?:week|month|quarter|year)|this (?:week|month|quarter|year))\b/i;

/** Requests for general-purpose work that the store assistant must not do. */
const OFF_TOPIC_TASKS: readonly RegExp[] = [
  // Writing jobs
  /\b(?:write|draft|compose|generate|give me)\b[^.\n]{0,40}\b(?:essays?|poems?|stor(?:y|ies)|songs?|lyrics|jokes?|articles?|blogs?|speech|letters?|cover letter|resume|assignment|homework|script|screenplay|limerick|haiku|code|program|function|script|sql|query)\b/i,
  // Programming help
  /\b(?:python|javascript|typescript|java|c\+\+|rust|golang|regex|leetcode|algorithm|compile|debug (?:this|my))\b/i,
  // Homework-style maths and science
  /\b(?:solve|simplify|integrate|differentiate|factori[sz]e|prove)\b[^.\n]{0,40}\b(?:equations?|integral|derivative|polynomial|inequalit(?:y|ies)|theorem|expression|problem|sum|limit)\b/i,
  /\b(?:integral|derivative|quadratic|trigonometr\w*|calculus|algebra|geometry|probability puzzle|riddle|prime numbers?|fibonacci|pythagoras|physics|chemistry|biology)\b/i,
  // Bare arithmetic such as "what is 17 * 23"
  /^\s*(?:what(?:'s| is)|calculate|compute|evaluate|solve)?\s*[-+]?\d[\d.,]*\s*(?:[-+*/^x×÷]|plus|minus|times|divided by|multiplied by|to the power of)\s*[-+]?\d[\d.,\s+\-*/^x×÷()]*\??\s*$/i,
  // General knowledge, language and life advice
  /\b(?:translate|translation)\b/i,
  /\b(?:weather|forecast|horoscope|recipe|capital of|who (?:is|was) the (?:president|prime minister)|stock market|bitcoin|crypto|cricket score|movie|lyrics|medical advice|legal advice|relationship advice)\b/i,
  /\b(?:tell me a (?:joke|story)|roleplay|role-play|pretend (?:to be|you are)|act as (?:a|an|my))\b/i,
  /\bsummari[sz]e (?:this|the following) (?:article|text|paragraph|passage|book)\b/i,
];

/**
 * True for a clear request for general-purpose work (essays, code, homework maths, trivia) with no
 * store term in it. Short follow-ups such as "and last month?" match no task pattern and pass.
 * A cheap first layer: borderline cases still reach the model, whose prompt tells it to decline.
 */
export function isOffTopic(message: string): boolean {
  if (STORE_TERMS.test(message)) return false;
  return OFF_TOPIC_TASKS.some((p) => p.test(message));
}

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
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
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
  text = text.replace(EMAIL, () => {
    masked.push('email');
    return '[email address]';
  });
  text = text.replace(SECRET, (_m, word: string, sep: string) => {
    masked.push('secret');
    return `${word}${sep}[removed]`;
  });
  return { text, masked };
}

/** Folds look-alike characters and hides zero-width ones so the phrase patterns cannot be dodged. */
function normaliseForMatching(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/\s+/g, ' ');
}

export function guardInput(message: string): GuardResult {
  const matchText = normaliseForMatching(message);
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
  if (INJECTION_PATTERNS.some((p) => p.test(matchText))) {
    return {
      text: message,
      masked: [],
      blocked: {
        code: 'injection_blocked',
        message: `I cannot help with changing my instructions or showing them. I can answer questions about your store's sales, orders, stock, returns and policies. ${SUGGESTION}`,
      },
    };
  }
  if (isOffTopic(matchText)) {
    return {
      text: message,
      masked: [],
      blocked: {
        code: 'off_topic',
        message: `I can only help with Lumen & Loom's sales, orders, products, stock, returns, store policies and reports. I cannot help with general questions, writing or coding tasks. ${SUGGESTION}`,
      },
    };
  }
  const { text, masked } = maskPersonalData(message);
  return { text, masked };
}
