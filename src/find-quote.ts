/** Where a quote closes, at or after `from`. Skips what comes after a `\`. */
export function findQuote(text: string, quote: string, from: number) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text.startsWith(quote, i)) {
      return i;
    }
  }
  return -1;
}
