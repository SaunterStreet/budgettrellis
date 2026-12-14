/** QA-only projection. The stored paragraph is never rewritten. Questions
 * about a reader's records assert neither a population count nor a frequency. */
export function populationAssertionCopy(sentence: string): string {
  return sentence.replace(
    /\bhow\s+many\s+(?=people|households|families|shoppers|users|readers\b)/gi,
    'count question: ',
  );
}
export function frequencyAssertionCopy(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => {
      if (
        !/\b(?:check|look|inspect|review)\b[^.!?]{0,130}\b(?:your own|your|past)\b[^.!?]{0,80}\b(?:records?|notes?|receipts?|entries|history)\b/i.test(
          sentence,
        )
      )
        return sentence;
      return sentence.replace(
        /\b(?:categories|items|purchases|expenses|records|places)\s+you\s+(?:usually|typically|commonly)\s+(?:spend on|pay for|buy|keep|use|record)\b/gi,
        (match) => match.replace(/\b(?:usually|typically|commonly)\s+/i, ''),
      );
    })
    .join(' ');
}

/** New-contract QA projection for literal questions/conditional observations
 * about the reader’s own records. Nearby general frequency claims stay visible. */
export function readerFrequencyQuestionCopy(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => {
      let copy = sentence.replace(/\bhow\s+often\b/gi, 'frequency');
      copy = copy.replace(
        /\bhow\s+[a-z]+\s+(?:each|your)\s+(?:entry|purchase|expense)\s+tends to be\b/gi,
        (match) => match.replace(/tends to be/i, 'is recorded'),
      );
      if (/^You (?:might|may|could) notice\b/i.test(sentence))
        copy = copy.replace(
          /\b(?:category|item|purchase|entry) you (?:once )?(?:used|kept|recorded) often\b/gi,
          (match) => match.replace(/often/i, 'previously'),
        );
      if (
        /\bif you have\b[^.!?]{0,75}\breceipts\b[^.!?]{0,80}\b(?:check|look at|inspect)\b/i.test(
          sentence,
        )
      )
        copy = copy.replace(
          /\bplaces where they tend to collect\b/gi,
          'places where your records may be found',
        );
      return copy;
    })
    .join(' ');
}
