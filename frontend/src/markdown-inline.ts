export type MarkdownRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
};

type Delimiter = {
  text: string;
  mark: "bold" | "italic" | "code";
};

const delimiters: Delimiter[] = [
  { text: "**", mark: "bold" },
  { text: "__", mark: "bold" },
  { text: "*", mark: "italic" },
  { text: "_", mark: "italic" },
  { text: "`", mark: "code" },
];

function findClosingDelimiter(
  value: string,
  delimiter: Delimiter,
  start: number,
): number {
  let closingIndex = value.indexOf(delimiter.text, start);

  while (closingIndex !== -1) {
    const contentIsEmpty = closingIndex === start;
    const isSingleAsteriskOrUnderscore = delimiter.text.length === 1;
    const touchesAnotherDelimiter =
      isSingleAsteriskOrUnderscore &&
      (value[closingIndex - 1] === delimiter.text ||
        value[closingIndex + 1] === delimiter.text);

    if (!contentIsEmpty && !touchesAnotherDelimiter) return closingIndex;
    closingIndex = value.indexOf(delimiter.text, closingIndex + delimiter.text.length);
  }

  return -1;
}

export function parseMarkdownRuns(value: string): MarkdownRun[] {
  const runs: MarkdownRun[] = [];
  let plainTextStart = 0;
  let index = 0;

  while (index < value.length) {
    const delimiter = delimiters.find((candidate) =>
      value.startsWith(candidate.text, index),
    );
    if (!delimiter) {
      index += 1;
      continue;
    }

    const closingIndex = findClosingDelimiter(
      value,
      delimiter,
      index + delimiter.text.length,
    );
    if (closingIndex === -1) {
      index += delimiter.text.length;
      continue;
    }

    if (index > plainTextStart) {
      runs.push({ text: value.slice(plainTextStart, index) });
    }

    const textStart = index + delimiter.text.length;
    const text = value.slice(textStart, closingIndex);
    runs.push({ text, [delimiter.mark]: true });
    index = closingIndex + delimiter.text.length;
    plainTextStart = index;
  }

  if (plainTextStart < value.length) {
    runs.push({ text: value.slice(plainTextStart) });
  }

  return runs.length > 0 ? runs : [{ text: value }];
}
