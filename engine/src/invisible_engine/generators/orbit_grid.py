"""Orbit grid: the foundation smoke generator.

Ring r (0-based) turns r + 1 times per loop, like a pendulum wave. Every ring's lead object
starts at the top, so all leads line up at frame 0, partly line up at simple fractions of the
loop, and line up again exactly where the loop restarts. Each lead ticks when it passes the top,
and a chime marks the full alignment.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import Event
from invisible_engine.generators.base import GeneratorOutput, Timing

CHANNELS = ["x", "y", "z", "scale", "glow"]
PULSE_FRAMES = 6.0


def _state(
    frame: NDArray[np.float64], rings: int, per_ring: int, max_radius: float, duration: int
) -> NDArray[np.float64]:
    """Positions and pulses for the given (possibly fractional) frames: [frames, objects, 5]."""
    ring = np.repeat(np.arange(rings), per_ring)  # [objects]
    index = np.tile(np.arange(per_ring), rings)  # [objects]
    turns = ring + 1.0
    radius = max_radius * (ring + 1.0) / rings

    progress = frame[:, None] * turns[None, :] / duration  # turns completed, [frames, objects]
    angle = np.pi / 2 + 2 * np.pi * index[None, :] / per_ring - 2 * np.pi * progress

    # Frames since this ring's lead last passed the top.
    period = duration / turns[None, :]
    age = (progress - np.floor(progress)) * period
    pulse = np.exp(-age / PULSE_FRAMES)
    is_lead = (index == 0)[None, :]

    out = np.empty((frame.size, ring.size, len(CHANNELS)), dtype=np.float64)
    out[..., 0] = radius[None, :] * np.cos(angle)
    out[..., 1] = radius[None, :] * np.sin(angle)
    out[..., 2] = 0.0
    out[..., 3] = np.where(is_lead, 1.0 + 0.8 * pulse, 1.0)
    out[..., 4] = np.where(is_lead, 0.55 + 1.6 * pulse, 0.18)
    return out


def generate(rings: int, per_ring: int, max_radius: float, timing: Timing) -> GeneratorOutput:
    duration = timing.duration_frames
    frames = np.arange(duration, dtype=np.float64)
    motion = _state(frames, rings, per_ring, max_radius, duration)

    # Loop closure: the frame after the last one must equal frame 0.
    wrap = _state(np.array([float(duration)]), rings, per_ring, max_radius, duration)
    closure = float(np.max(np.abs(wrap[0, :, :2] - motion[0, :, :2])))

    events: list[Event] = []
    for ring in range(rings):
        turns = ring + 1
        value = ring / (rings - 1) if rings > 1 else 0.5
        pan = (value * 2.0 - 1.0) * 0.35
        for j in range(turns):
            frame = round(j * duration / turns) % duration
            events.append(Event(frame=frame, kind="tick", value=value, gain=0.55, pan=pan))
    events.append(Event(frame=0, kind="chime", value=0.0, gain=0.9, pan=0.0))

    warnings: list[str] = []
    if not timing.loop:
        warnings.append("orbit-grid is designed to loop; loop=false only trims the tails")
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        events=sorted(events, key=lambda e: (e.frame, e.kind, e.value)),
        loop_closure_error=closure,
        warnings=warnings,
    )
