import { useEffect, useState } from "react";
import { useSnackbar } from "notistack";

const STORAGE_KEY = "diet_rest_timer_state";
const PRESETS = [60, 90, 120, 180];

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.38);
    });
  } catch {
    // Audio unavailable
  }
}

function targetAfter(seconds: number): number {
  return Date.now() + seconds * 1000;
}

export default function RestTimer() {
  const { enqueueSnackbar } = useSnackbar();
  const [target, setTarget] = useState<number | null>(null);
  const [total, setTotal] = useState<number>(90);
  const [remaining, setRemaining] = useState<number>(0);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { target?: number; total?: number };
        if (parsed.target && parsed.target > Date.now()) {
          setTarget(parsed.target);
          setTotal(parsed.total || 90);
        } else {
          sessionStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!target) {
      setRemaining(0);
      return;
    }

    const tick = () => {
      const left = Math.ceil((target - Date.now()) / 1000);
      if (left <= 0) {
        setTarget(null);
        setRemaining(0);
        try {
          sessionStorage.removeItem(STORAGE_KEY);
        } catch {}
        playChime();
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate([150, 80, 150]);
        }
        enqueueSnackbar("Rest timer complete!", { variant: "info" });
        return;
      }
      setRemaining(left);
    };

    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [target, enqueueSnackbar]);

  const handleStart = (seconds: number) => {
    const nextTarget = targetAfter(seconds);
    setTarget(nextTarget);
    setTotal(seconds);
    setRemaining(seconds);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ target: nextTarget, total: seconds }));
    } catch {}
  };

  const addTime = (seconds: number) => {
    if (!target) return;
    const nextTarget = target + seconds * 1000;
    const nextTotal = total + seconds;
    setTarget(nextTarget);
    setTotal(nextTotal);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ target: nextTarget, total: nextTotal }));
    } catch {}
  };

  const dismiss = () => {
    setTarget(null);
    setRemaining(0);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  if (target && remaining > 0) {
    const pct = Math.max(0, Math.min(1, remaining / Math.max(1, total)));
    return (
      <div className="panel bg-panel-2 p-2.5 mt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-2xs uppercase tracking-wider text-ink-faint">Rest</span>
            <span className="num text-base font-bold text-accent">{fmt(remaining)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => addTime(30)}
              className="btn btn-ghost text-2xs px-2 py-1"
            >
              +30s
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="btn btn-ghost text-2xs px-2 py-1"
              aria-label="Stop rest timer"
            >
              ✕
            </button>
          </div>
        </div>
        <div className="mt-2 h-1.5 w-full rounded-sm overflow-hidden" style={{ background: "var(--line-soft)" }}>
          <div
            className="h-full origin-left transition-transform duration-200"
            style={{ transform: `scaleX(${pct})`, background: "var(--accent)" }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-line-soft">
      <span className="text-2xs uppercase tracking-wider text-ink-faint mr-1">Rest timer</span>
      {PRESETS.map((sec) => (
        <button
          key={sec}
          type="button"
          onClick={() => handleStart(sec)}
          className="btn btn-ghost num text-2xs px-2 py-1"
        >
          {fmt(sec)}
        </button>
      ))}
    </div>
  );
}
