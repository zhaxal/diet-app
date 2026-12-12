import { useEffect, useMemo, useRef, useState } from "react";
import type { WeightUnit } from "@/lib/units";
import { highlightWorkoutNote, type NoteTokenType } from "@/lib/workout-highlight";

interface WorkoutNoteEditorProps {
  value: string;
  onChange: (next: string) => void;
  weightUnit: WeightUnit;
  placeholder?: string;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const TOKEN_CLASS: Record<NoteTokenType, string> = {
  heading: "syn-heading",
  exercise: "syn-exercise",
  weight: "syn-weight",
  unit: "syn-unit",
  reps: "syn-reps",
  marker: "syn-marker",
  rpe: "syn-rpe",
  tag: "syn-tag",
  comment: "syn-comment",
  note: "syn-note",
  text: "syn-text",
};

function syncScrollPosition(
  ta: HTMLTextAreaElement | null,
  pre: HTMLPreElement | null,
  setPad: React.Dispatch<React.SetStateAction<number>>,
) {
  if (!ta || !pre) return;
  pre.scrollTop = ta.scrollTop;
  pre.scrollLeft = ta.scrollLeft;
  const gutter = Math.max(0, ta.offsetWidth - ta.clientWidth);
  setPad((prev) => (prev === gutter ? prev : gutter));
}

export default function WorkoutNoteEditor({
  value,
  onChange,
  weightUnit,
  placeholder,
  textareaRef: externalRef,
}: WorkoutNoteEditorProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const preRef = useRef<HTMLPreElement>(null);
  const [scrollbarPad, setScrollbarPad] = useState(0);

  const lines = useMemo(
    () => highlightWorkoutNote(value, weightUnit),
    [value, weightUnit],
  );

  useEffect(() => {
    const ta = textareaRef.current;
    const pre = preRef.current;
    syncScrollPosition(ta, pre, setScrollbarPad);
    if (!ta || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => syncScrollPosition(ta, pre, setScrollbarPad));
    ro.observe(ta);
    return () => ro.disconnect();
  }, [textareaRef, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey) return;
    const ta = e.currentTarget;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    if (start !== end) return;

    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const currentLine = value.slice(lineStart, start);
    const bulletMatch = /^(\s*[-*•]\s+)/.exec(currentLine);
    if (!bulletMatch) return;

    const rest = currentLine.slice(bulletMatch[1].length).trim();
    if (!rest) {
      e.preventDefault();
      const next = value.slice(0, lineStart) + value.slice(start);
      onChange(next);
      requestAnimationFrame(() => {
        ta.setSelectionRange(lineStart, lineStart);
      });
      return;
    }

    e.preventDefault();
    const insertion = `\n${bulletMatch[1]}`;
    const next = value.slice(0, start) + insertion + value.slice(end);
    onChange(next);
    const nextPos = start + insertion.length;
    requestAnimationFrame(() => {
      ta.setSelectionRange(nextPos, nextPos);
    });
  };

  return (
    <div className="note-editor relative">
      <pre
        ref={preRef}
        aria-hidden="true"
        className="note-editor__highlight"
        style={scrollbarPad > 0 ? { paddingRight: `calc(0.75rem + ${scrollbarPad}px)` } : undefined}
      >
        {lines.map((tokens, i) => (
          <span key={i}>
            {tokens.map((t, j) => (
              <span key={j} className={TOKEN_CLASS[t.type]}>
                {t.text}
              </span>
            ))}
            {i < lines.length - 1 ? "\n" : ""}
          </span>
        ))}
        {value.endsWith("\n") ? " " : ""}
      </pre>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={() => syncScrollPosition(textareaRef.current, preRef.current, setScrollbarPad)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={14}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="note-editor__input w-full resize-y min-h-[280px]"
      />
    </div>
  );
}
