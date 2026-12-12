import { useState } from "react";
import { useSnackbar } from "notistack";

interface PreviewWorkout {
  date: string;
  title: string;
  exercisesCount: number;
  setsCount: number;
}

interface PreviewResponse {
  dryRun: true;
  totalWorkouts: number;
  totalExercises: number;
  totalSets: number;
  workouts: PreviewWorkout[];
}

interface WorkoutImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export default function WorkoutImportModal({
  open,
  onClose,
  onImported,
}: WorkoutImportModalProps) {
  const { enqueueSnackbar } = useSnackbar();
  const [markdown, setMarkdown] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const runPreview = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/workouts/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: text, dryRun: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        enqueueSnackbar(json.error || "Failed to parse markdown", { variant: "error" });
        setPreview(null);
      } else {
        setPreview(json as PreviewResponse);
      }
    } catch {
      enqueueSnackbar("Network error while previewing", { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setMarkdown(text);
    await runPreview(text);
  };

  const handleCommit = async () => {
    if (!markdown.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/workouts/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown, dryRun: false, overwrite: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        enqueueSnackbar(json.error || "Import failed", { variant: "error" });
      } else {
        enqueueSnackbar(
          `Imported ${json.total} workouts (${json.created} new, ${json.updated} updated)`,
          { variant: "success" },
        );
        setMarkdown("");
        setPreview(null);
        onImported();
        onClose();
      }
    } catch {
      enqueueSnackbar("Network error during import", { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import Workouts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3"
    >
      <div className="panel w-full max-w-xl p-4 space-y-3 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider">Import Workouts</h2>
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              onClose();
            }}
            className="btn btn-ghost px-2 py-1"
          >
            Close
          </button>
        </div>

        <p className="text-xs text-ink-dim">
          Paste Obsidian markdown with dated headings (e.g. <code className="num">## 2026-09-08 Push Day</code>) or upload a <code className="num">.md</code> file.
        </p>

        <div>
          <label className="btn btn-ghost inline-block cursor-pointer">
            Choose .md / .txt file
            <input type="file" accept=".md,.txt,text/markdown,text/plain" onChange={handleFile} className="sr-only" />
          </label>
        </div>

        <textarea
          value={markdown}
          onChange={(e) => {
            setMarkdown(e.target.value);
            setPreview(null);
          }}
          rows={8}
          placeholder={`## 2026-09-08 Push Day\nBench Press\n- 80kg x 8\n- 80kg x 8`}
          className="field num w-full text-xs"
        />

        {preview && (
          <div className="panel bg-panel-2 p-3 space-y-2">
            <div className="text-xs font-semibold">
              Preview: {preview.totalWorkouts} workouts · {preview.totalExercises} exercises · {preview.totalSets} sets
            </div>
            <ul className="max-h-36 overflow-y-auto space-y-1 text-2xs text-ink-dim num">
              {preview.workouts.slice(0, 20).map((w, idx) => (
                <li key={`${w.date}-${idx}`}>
                  {w.date} · {w.title} ({w.exercisesCount} ex, {w.setsCount} sets)
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-line-soft">
          <button
            type="button"
            disabled={busy || !markdown.trim()}
            onClick={() => runPreview(markdown)}
            className="btn btn-ghost"
          >
            Preview
          </button>
          <button
            type="button"
            disabled={busy || !markdown.trim()}
            onClick={handleCommit}
            className="btn btn-primary"
          >
            {busy ? "Importing…" : "Import & Overwrite"}
          </button>
        </div>
      </div>
    </div>
  );
}
