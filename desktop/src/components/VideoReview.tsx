import { SHORTS_UI_ZONES } from "@engine/brand/safe-area.ts";
import { ChevronLeft, ChevronRight, Pause, Play, Repeat, ScanLine, Volume2, VolumeX } from "lucide-react";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { formatTimecode } from "../lib/format.ts";

export interface PlayerHandle {
  /** Pauses and shows a frame (0-based, as the engine numbers frames). */
  seek(frame: number): void;
}

interface Props {
  src: string | null;
  fps: number;
  frames: number;
  label: string;
  ref?: Ref<PlayerHandle>;
  onFrameChange?: (frame: number) => void;
}

const RATES = [0.25, 0.5, 1] as const;

/** Where the Shorts player draws its title and buttons: the action should stay clear of these. */
function SafeAreaOverlay() {
  return (
    <div className="safe-area" aria-hidden="true">
      {SHORTS_UI_ZONES.map((zone) => (
        <div
          key={zone.name}
          className="safe-zone"
          data-narrow={1 - zone.left - zone.right < 0.3 ? "" : undefined}
          style={{ left: `${zone.left * 100}%`, right: `${zone.right * 100}%`, top: `${zone.top * 100}%`, bottom: `${zone.bottom * 100}%` }}
        >
          <span>{zone.name}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The review player: the real render, looping like a Short does, with frame stepping, the editor's
 * timecode, the engine's frame numbers and the Shorts safe-area overlay. Keys, when focused: Space
 * plays, arrows step a frame (with Shift, a second), Home and End jump to the ends.
 */
export function VideoReview({ src, fps, frames, label, ref, onFrameChange }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const [loop, setLoop] = useState(true);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState<(typeof RATES)[number]>(1);
  const [safeArea, setSafeArea] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const last = Math.max(0, frames - 1);
  const toFrame = (time: number) => Math.min(last, Math.max(0, Math.floor(time * fps + 1e-6)));

  useEffect(() => {
    setError(null);
    setPlaying(false);
    setFrame(0);
  }, [src]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, src]);

  // Follow the picture frame by frame while it plays.
  useEffect(() => {
    const el = video.current;
    if (!el || !playing) return;
    let handle = 0;
    let stopped = false;
    const tick: VideoFrameRequestCallback = (_now, meta) => {
      if (stopped) return;
      setFrame(Math.min(last, Math.max(0, Math.floor(meta.mediaTime * fps + 1e-6))));
      handle = el.requestVideoFrameCallback(tick);
    };
    handle = el.requestVideoFrameCallback(tick);
    return () => {
      stopped = true;
      el.cancelVideoFrameCallback(handle);
    };
  }, [playing, fps, last]);

  useEffect(() => {
    onFrameChange?.(frame);
  }, [frame, onFrameChange]);

  const seek = (target: number) => {
    const el = video.current;
    if (!el) return;
    const f = Math.min(last, Math.max(0, Math.round(target)));
    el.currentTime = (f + 0.5) / fps;
    setFrame(f);
  };

  useImperativeHandle(ref, () => ({
    seek: (f: number) => {
      video.current?.pause();
      seek(f);
    },
  }));

  const toggle = () => {
    const el = video.current;
    if (!el || !src) return;
    if (el.paused) {
      if (!loop && frame >= last) seek(0);
      el.play().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    } else {
      el.pause();
    }
  };

  const step = (delta: number) => {
    video.current?.pause();
    seek(frame + delta);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const keys: Record<string, () => void> = {
      " ": toggle,
      ArrowLeft: () => step(e.shiftKey ? -fps : -1),
      ArrowRight: () => step(e.shiftKey ? fps : 1),
      Home: () => step(-frame),
      End: () => step(last - frame),
    };
    const action = keys[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };

  return (
    <div className="player" tabIndex={0} onKeyDown={onKeyDown} aria-label={`Review player: ${label}`}>
      <div className="player-stage">
        {src ? (
          <video
            key={src}
            ref={video}
            src={src}
            preload="auto"
            playsInline
            loop={loop}
            muted={muted}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onSeeked={(e) => setFrame(toFrame(e.currentTarget.currentTime))}
            onError={(e) => setError(e.currentTarget.error?.message || "The file could not be decoded")}
            onClick={toggle}
          />
        ) : (
          <div className="player-empty">
            <p>No render yet</p>
            <span>Render a preview to review the loop here.</span>
          </div>
        )}
        {safeArea && src && <SafeAreaOverlay />}
        {error && (
          <div className="player-error" role="alert">
            <p>This render could not be played.</p>
            <span>{error}</span>
          </div>
        )}
      </div>

      <input
        className="scrubber"
        type="range"
        min={0}
        max={last}
        step={1}
        value={frame}
        disabled={!src}
        aria-label="Frame"
        aria-valuetext={`${formatTimecode(frame, fps)}, frame ${frame}`}
        onChange={(e) => {
          video.current?.pause();
          seek(Number(e.target.value));
        }}
        style={{ "--fill": `${last === 0 ? 0 : (frame / last) * 100}%` } as React.CSSProperties}
      />

      <div className="player-bar">
        <button type="button" className="icon-btn" onClick={() => step(-1)} disabled={!src} aria-label="Previous frame" title="Previous frame (←)">
          <ChevronLeft size={18} />
        </button>
        <button type="button" className="icon-btn icon-btn-strong" onClick={toggle} disabled={!src} aria-label={playing ? "Pause" : "Play"} title="Play or pause (Space)">
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button type="button" className="icon-btn" onClick={() => step(1)} disabled={!src} aria-label="Next frame" title="Next frame (→)">
          <ChevronRight size={18} />
        </button>
        <span className="readout">
          <span className="timecode">{formatTimecode(frame, fps)}</span>
          <span className="frame-count">
            frame {frame} / {last}
          </span>
        </span>
      </div>
      <div className="player-bar">
        <button type="button" className={`toggle ${loop ? "is-on" : ""}`} aria-pressed={loop} onClick={() => setLoop(!loop)} title="Loop like a Short">
          <Repeat size={15} /> Loop
        </button>
        <button type="button" className={`toggle ${safeArea ? "is-on" : ""}`} aria-pressed={safeArea} onClick={() => setSafeArea(!safeArea)} title="Show where the Shorts player draws its title and buttons">
          <ScanLine size={15} /> Safe area
        </button>
        <span className="spacer" />
        <select className="rate" value={rate} onChange={(e) => setRate(Number(e.target.value) as (typeof RATES)[number])} aria-label="Playback speed">
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
      </div>
    </div>
  );
}
