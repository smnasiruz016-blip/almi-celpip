// RR-475 · THE word rule, in one place. The live counter under a Writing box, the Writing rater (writing.ts) and the Speaking rater and
// delivery metrics (speaking.ts, delivery.ts) all count with these two functions, so the number a learner sees while writing is the
// number the server uses.
//
// The rule: a word is a run of non-space characters that contains at least one letter or digit. So "well-being" and "3" are words,
// and a lone dash, bullet or emoji is not.

/** one letter or digit in any script (built at runtime: the `u` flag's \p{…} escapes need ES2018, tsconfig targets ES2017) */
const HAS_LETTER_OR_DIGIT = new RegExp("[\\p{L}\\p{N}]", "u");

export const WORD_RULE = "A word is anything between spaces that contains a letter or a digit.";

/** the words of `text`, by the rule above */
export function wordsOf(text: string): string[] {
  return (text ?? "").split(/\s+/).filter((t) => t.length > 0 && HAS_LETTER_OR_DIGIT.test(t));
}

/** how many words `text` has, by the rule above */
export function countWords(text: string): number {
  return wordsOf(text).length;
}
