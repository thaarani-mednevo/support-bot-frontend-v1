// Shows a reply with **bold**, "- " bullets and clickable URLs
const URL_RE = /(https?:\/\/[^\s)]+[^\s).,])/g;

function links(text, ui, key) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 ? (
      <a key={`${key}-${i}`} href={part} target="_blank" rel="noopener noreferrer">
        {part === ui.portal_url ? ui.portal_title : part}
      </a>
    ) : (
      part
    )
  );
}

function inline(text, ui, key) {
  return text.split(/(\*\*[^*]+(?:\*\*|$))/).map((part, i) =>
    part.startsWith("**") ? (
      <strong key={`${key}-${i}`}>{links(part.replace(/^\*\*|\*\*$/g, ""), ui, `${key}-${i}`)}</strong>
    ) : (
      links(part, ui, `${key}-${i}`)
    )
  );
}

export default function LinkText({ text, ui }) {
  // while the reply is being typed, a half-written "**" at the very end is hidden
  if ((text.match(/\*\*/g) || []).length % 2) text = text.replace(/\*\*$/, "");
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const bullet = line.match(/^\s*[-•]\s+(.*)$/);
    if (bullet) {
      return (
        <div className="li" key={i}>
          <span>•</span>
          <span>{inline(bullet[1], ui, i)}</span>
        </div>
      );
    }
    const more = i < lines.length - 1 && !/^\s*[-•]\s+/.test(lines[i + 1]);
    return (
      <span key={i}>
        {inline(line, ui, i)}
        {more ? "\n" : ""}
      </span>
    );
  });
}