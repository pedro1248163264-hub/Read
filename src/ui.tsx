import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X, FileText } from "lucide-react";
import type { Doc } from "./content";

export function IconButton({
  icon: Icon,
  label,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`icon-btn ${className}`}
      {...props}
    >
      <Icon size={18} strokeWidth={1.65} />
    </button>
  );
}
export function Brand() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path
        d="M8.3 21V10.7c3.1-.7 5.7 0 7.7 2.1 2-2.1 4.6-2.8 7.7-2.1V21c-3.1-.7-5.7 0-7.7 2.1-2-2.1-4.6-2.8-7.7-2.1Z"
        stroke="#f7f5ec"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path d="M16 13v10" stroke="#f7f5ec" strokeWidth="1.25" />
    </svg>
  );
}
const coverMotifs: Record<string, ReactNode> = {
  money: (
    <>
      <path d="M3 49C33 49 30 8 88 8M3 54C40 54 40 17 88 17M3 44C24 44 25 2 88 2M3 57C49 57 50 27 88 27" />
      <circle cx="71" cy="34" r="16" />
    </>
  ),
  deep: (
    <>
      <path d="M5 9h83M5 16h76M5 23h66M5 30h54M5 37h41M5 44h26M5 51h11" />
      <circle cx="68" cy="39" r="13" />
    </>
  ),
  thinking: (
    <>
      <circle cx="30" cy="29" r="23" />
      <circle cx="59" cy="29" r="23" />
      <path d="M5 29h78M45 5v48" />
    </>
  ),
  design: (
    <>
      <rect x="18" y="6" width="50" height="45" rx="2" />
      <path d="M30 51V17h22v34m-22-34 22-9m-7 27h4" />
    </>
  ),
  stoic: (
    <>
      <path d="M27 48h39m-35-4h31m-29-5h27M35 37V17m8 20V17m8 20V17m7 20V17M28 15h39L47 4Z" />
      <path d="M9 52h73" />
    </>
  ),
};
export function Cover({ doc, tiny = false }: { doc: Doc; tiny?: boolean }) {
  return (
    <div className={`cover cover-${doc.cover} ${tiny ? "cover-tiny" : ""}`} aria-hidden="true">
      <div className="cover-inset">
        <span className="cover-kicker">
          {doc.cover === "money"
            ? "TIMELESS LESSONS"
            : doc.cover === "paper"
              ? doc.format
              : "MARGEM EDITIONS"}
        </span>
        <strong>{doc.title}</strong>
        <div className="cover-art">
          {doc.cover === "paper" ? (
            <FileText size={28} strokeWidth={1} />
          ) : (
            <svg viewBox="0 0 92 58" fill="none" stroke="currentColor" strokeWidth="1.1">
              {coverMotifs[doc.cover]}
            </svg>
          )}
        </div>
        <span className="cover-author">{doc.author}</span>
      </div>
    </div>
  );
}
export function Progress({ value }: { value: number }) {
  return (
    <span
      className="progress"
      role="progressbar"
      aria-label="Reading progress"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: `${value}%` }} />
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
  className = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    if (!dialog.current?.contains(previous)) dialog.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${className}`}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const items = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "button:not(:disabled),input:not([hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]",
            ),
          ).filter((el) => el.getClientRects().length);
          if (!items.length) return;
          const first = items[0],
            last = items[items.length - 1];
          if (
            e.shiftKey &&
            (document.activeElement === first || document.activeElement === e.currentTarget)
          ) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <header>
          <h2>{title}</h2>
          <IconButton icon={X} label="Close dialog" onClick={close} />
        </header>
        {children}
      </section>
    </div>
  );
}
export function FormattedNote({ text }: { text: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*\n]+\*\*|_[^_\n]+_|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g).map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      if (part.startsWith("_") && part.endsWith("_") && part.length > 2)
        return <em key={i}>{part.slice(1, -1)}</em>;
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      return link ? (
        <a key={i} href={link[2]} target="_blank" rel="noreferrer">
          {link[1]}
        </a>
      ) : (
        part
      );
    });
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const list = line.startsWith("- ");
    const last = blocks.at(-1);
    if (last?.list === list) last.lines.push(list ? line.slice(2) : line);
    else blocks.push({ list, lines: [list ? line.slice(2) : line] });
  }
  return (
    <div className="note-body">
      {blocks.map((block, i) =>
        block.list ? (
          <ul key={i}>
            {block.lines.map((line, j) => (
              <li key={j}>{inline(line)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{inline(block.lines.join("\n"))}</p>
        ),
      )}
    </div>
  );
}
export function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty">
      <FileText size={26} strokeWidth={1.25} />
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}
