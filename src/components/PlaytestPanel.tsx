import { useEffect, useState } from "react";
import { ClipboardList, Download, RotateCcw } from "lucide-react";
import { playtest } from "../game/playtest";

/** Re-renders when the recorder changes (new events, on/off, server file). */
export function usePlaytest() {
  const [, setTick] = useState(0);
  useEffect(() => playtest.subscribe(() => setTick((n) => n + 1)), []);
  return playtest;
}

/** Settings section: turn the play-test recorder on/off, name the session, download the log. */
export function PlaytestPanel() {
  const pt = usePlaytest();
  const [label, setLabel] = useState(pt.label);
  const casts = pt.events.filter((e) => e.type === "api-request" && e.path === "/api/cast").length;

  return (
    <section className="gg-section-card" aria-label="Play-test recorder">
      <h3 className="gg-section-title">
        <ClipboardList size={18} color="#F472B6" />
        Play-test recorder
      </h3>
      <div className="gg-toggle-row">
        <div className="gg-toggle-info">
          <span className="gg-toggle-label">Record this play-through</span>
          <span className="gg-toggle-desc">
            Writes down, in order, every spell typed, what the scorer recognised, what the game did
            next (captions, wizard voice, hits and misses) and the tokens each API call used. For
            testing with a real player; turn it off for normal play. Also on with{" "}
            <code>?playtest=1</code> in the address.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={pt.enabled}
          className={`gg-switch ${pt.enabled ? "is-on" : ""}`}
          onClick={() => pt.setEnabled(!pt.enabled)}
        />
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <label htmlFor="gg-playtest-label" className="gg-toggle-label" style={{ fontSize: 14 }}>
          Who is playing (optional, goes in the file name)
        </label>
        <div className="gg-input-group">
          <input
            id="gg-playtest-label"
            type="text"
            className="gg-text-input"
            placeholder="e.g. tester 1, age 9"
            value={label}
            maxLength={60}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => pt.setLabel(label)}
          />
          <button
            type="button"
            className="gg-btn"
            onClick={() => {
              pt.setLabel(label);
              pt.newSession();
            }}
            title="Start a fresh recording (the old one is kept)"
          >
            <RotateCcw size={14} /> New recording
          </button>
        </div>
      </div>

      <p className="gg-toggle-desc" style={{ margin: 0 }}>
        {pt.sessionId ? (
          <>
            Session <code>{pt.sessionId}</code>: {pt.events.length} events, {casts} spells sent for scoring.{" "}
            {pt.serverLogAvailable
              ? <>Saved on the server in <code>playtests/{pt.sessionId}.jsonl</code>; run <code>node scripts/playtest-report.mjs</code> for a readable report.</>
              : <>This server does not keep logs (set <code>PLAYTEST_LOG=1</code>), so download the file.</>}
          </>
        ) : (
          "No recording yet."
        )}
      </p>
      <div>
        <button type="button" className="gg-btn" disabled={!pt.events.length} onClick={() => pt.download()}>
          <Download size={14} /> Download log
        </button>
      </div>
    </section>
  );
}

/** Small corner badge so testers can see the recorder is on. */
export function PlaytestBadge() {
  const pt = usePlaytest();
  if (!pt.enabled) return null;
  return (
    <div
      aria-label="Play-test recording is on"
      style={{
        position: "fixed",
        left: 10,
        bottom: 10,
        zIndex: 60,
        padding: "3px 9px",
        borderRadius: 999,
        background: "rgba(15, 10, 30, 0.82)",
        border: "1px solid rgba(244, 114, 182, 0.6)",
        color: "#FBCFE8",
        font: "600 12px Inter, system-ui, sans-serif",
        pointerEvents: "none",
      }}
    >
      ● REC play-test
    </div>
  );
}
