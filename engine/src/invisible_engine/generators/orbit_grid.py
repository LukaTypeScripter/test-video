"""Orbit grid: rings of objects that drift apart and snap back into line.

Ring r (0-based) turns r + 1 times per loop, like a pendulum wave. Every ring's lead object passes
the top together once per loop, at the sync moment, 80 % of the way through, and partly lines up
at simple fractions in between. Each lead strikes a note as it passes the top.

The loop is shaped as tension, payoff and release:
- tension: in the run-up to the sync the leads glow brighter, the strikes swell louder, a riser
  builds and the camera pushes in, faster and faster;
- payoff: on the sync frame every lead strikes at once with the key's chord, the scene flashes and
  a shockwave ring goes out;
- release: the camera eases back out and the glow settles, and the loop carries on into its start.

The video opens mid-drift, so viewers see the build before the payoff; the seam is an ordinary
step of motion.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.generators.base import GeneratorOutput, Timing

CHANNELS = ["x", "y", "z", "scale", "glow"]
SCENE_CHANNELS = ["zoom", "flash", "wave"]
PULSE_FRAMES = 6.0
SYNC_AT = 0.8  # share of the loop at which every lead lines up
TENSION = 0.22  # share of the loop the build-up takes
RELEASE = 0.12  # share of the loop the settle takes
ZOOM = 0.06  # extra magnification at the sync; the outer ring stays clear of the frame edges
FLASH_S = 0.3  # time constant of the flash
WAVE_S = 0.9  # time the shockwave takes to cross the frame


def sync_frame(duration: int) -> int:
    return round(SYNC_AT * duration) % duration


def _arc(frame: NDArray[np.float64], duration: int, fps: int) -> dict[str, NDArray[np.float64]]:
    """Tension, release, flash and wave for each frame, from its distance to the sync."""
    since = np.mod(frame - sync_frame(duration), duration)  # frames since the last sync
    until = duration - since  # frames until the next one (a full loop on the sync frame)
    tension = np.clip(1.0 - until / (TENSION * duration), 0.0, 1.0) ** 2
    release = np.clip(1.0 - since / (RELEASE * duration), 0.0, 1.0) ** 3
    flash_frames = FLASH_S * fps
    flash = np.where(since < 8 * flash_frames, np.exp(-since / flash_frames), 0.0)
    wave_frames = WAVE_S * fps
    wave = np.where(since < wave_frames, since / wave_frames, 0.0)
    return {"tension": tension, "release": release, "flash": flash, "wave": wave}


def _state(
    frame: NDArray[np.float64],
    rings: int,
    per_ring: int,
    max_radius: float,
    duration: int,
    fps: int,
) -> NDArray[np.float64]:
    """Positions, sizes and glow at the given (maybe fractional) frames: [frames, objects, 5]."""
    ring = np.repeat(np.arange(rings), per_ring)  # [objects]
    index = np.tile(np.arange(per_ring), rings)  # [objects]
    turns = ring + 1.0
    radius = max_radius * (ring + 1.0) / rings

    # Turns completed since the sync, [frames, objects]; every lead is at the top when it is whole.
    progress = (frame[:, None] - sync_frame(duration)) * turns[None, :] / duration
    angle = np.pi / 2 + 2 * np.pi * index[None, :] / per_ring - 2 * np.pi * progress

    # Frames since this ring's lead last passed the top.
    period = duration / turns[None, :]
    age = (progress - np.floor(progress)) * period
    pulse = np.exp(-age / PULSE_FRAMES)
    is_lead = (index == 0)[None, :]
    arc = _arc(frame, duration, fps)
    build = arc["tension"][:, None]
    flash = arc["flash"][:, None]

    out = np.empty((frame.size, ring.size, len(CHANNELS)), dtype=np.float64)
    out[..., 0] = radius[None, :] * np.cos(angle)
    out[..., 1] = radius[None, :] * np.sin(angle)
    out[..., 2] = 0.0
    out[..., 3] = np.where(is_lead, 1.0 + 0.8 * pulse, 1.0 + 0.25 * flash)
    out[..., 4] = np.where(
        is_lead, 0.55 + 0.5 * build + 1.6 * pulse, 0.18 + 0.12 * build + 1.2 * flash
    )
    return out


def _scene(frame: NDArray[np.float64], duration: int, fps: int) -> NDArray[np.float64]:
    arc = _arc(frame, duration, fps)
    out = np.empty((frame.size, 1, len(SCENE_CHANNELS)), dtype=np.float64)
    out[:, 0, 0] = 1.0 + ZOOM * np.maximum(arc["tension"], arc["release"])
    out[:, 0, 1] = arc["flash"]
    out[:, 0, 2] = arc["wave"]
    return out


def _events(rings: int, duration: int, fps: int) -> list[Event]:
    sync = sync_frame(duration)
    events: list[Event] = []
    for ring in range(rings):
        turns = ring + 1
        value = ring / (rings - 1) if rings > 1 else 0.5
        pan = (value * 2.0 - 1.0) * 0.35
        for j in range(turns):
            frame = (sync + j * duration / turns) % duration
            build = float(_arc(np.array([frame]), duration, fps)["tension"][0])
            gain = 0.45 + 0.25 * build  # strikes swell louder into the sync
            events.append(Event(frame=frame, kind="tick", value=value, gain=gain, pan=pan))
    events.append(Event(frame=float(sync), kind="chime", value=0.0, gain=0.75, pan=0.0))
    if duration >= 3 * SWELL_SECONDS * fps:  # only where the riser fits comfortably
        events.append(Event(frame=float(sync), kind="swell", value=0.0, gain=0.4, pan=0.0))
    return sorted(events, key=lambda e: (e.frame, e.kind, e.value))


def generate(rings: int, per_ring: int, max_radius: float, timing: Timing) -> GeneratorOutput:
    duration = timing.duration_frames
    fps = timing.fps
    frames = np.arange(duration, dtype=np.float64)
    motion = _state(frames, rings, per_ring, max_radius, duration, fps)
    scene = _scene(frames, duration, fps)

    # Loop closure: the frame after the last one must equal frame 0.
    end = np.array([float(duration)])
    wrap = _state(end, rings, per_ring, max_radius, duration, fps)
    closure = float(np.max(np.abs(wrap[0] - motion[0])))
    closure = max(closure, float(np.max(np.abs(_scene(end, duration, fps)[0] - scene[0]))))

    warnings: list[str] = []
    if not timing.loop:
        warnings.append("orbit-grid is designed to loop; loop=false only trims the tails")
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        scene=scene.astype(np.float32),
        scene_channels=list(SCENE_CHANNELS),
        events=_events(rings, duration, fps),
        loop_closure_error=closure,
        warnings=warnings,
    )
