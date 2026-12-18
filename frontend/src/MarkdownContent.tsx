import type { ReactNode } from "react";

const inlinePattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`)/g;

function renderInline(text: string, prefix: string): ReactNode[] {
  return text.split(inlinePattern).map((part, index) => {
    const key = `${prefix}-${index}`;

    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("__") && part.endsWith("__")) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("_") && part.endsWith("_")) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }

    return part;
  });
}

export default function MarkdownContent({ value }: { value: string }) {
  const lines = value.split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: "ordered" | "unordered" | null = null;

  function finishList() {
    if (listItems.length === 0) return;

    const items = listItems.map((item, index) => (
      <li key={`item-${index}`}>{renderInline(item, `list-${index}`)}</li>
    ));
    blocks.push(
      listType === "ordered" ? (
        <ol key={`list-${blocks.length}`}>{items}</ol>
      ) : (
        <ul key={`list-${blocks.length}`}>{items}</ul>
      ),
    );
    listItems = [];
    listType = null;
  }

  lines.forEach((line) => {
    const listMatch = line.match(/^\s*(?:([-*])|(\d+\.))\s+(.+)$/);
    if (listMatch) {
      const nextListType = listMatch[2] ? "ordered" : "unordered";
      if (listType && listType !== nextListType) finishList();
      listType = nextListType;
      listItems.push(listMatch[3]);
      return;
    }

    finishList();
    if (!line.trim()) return;

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const text = renderInline(heading[2], `heading-${blocks.length}`);
      const key = `heading-${blocks.length}`;
      if (heading[1].length === 1) blocks.push(<h2 key={key}>{text}</h2>);
      else if (heading[1].length === 2) blocks.push(<h3 key={key}>{text}</h3>);
      else blocks.push(<h4 key={key}>{text}</h4>);
      return;
    }

    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote key={`quote-${blocks.length}`}>
          {renderInline(line.slice(2), `quote-${blocks.length}`)}
        </blockquote>,
      );
      return;
    }

    blocks.push(
      <p key={`paragraph-${blocks.length}`}>
        {renderInline(line, `paragraph-${blocks.length}`)}
      </p>,
    );
  });

  finishList();

  return <div className="rich-text-content">{blocks}</div>;
}
