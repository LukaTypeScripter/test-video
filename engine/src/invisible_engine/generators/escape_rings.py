"""Escape rings: a ball bounces inside spinning rings, each with a gap, and breaks out one by one.

The ball falls under gravity inside the innermost ring and bounces off it; each bounce plays the
next note of a short melody in the Short's key, so the bounces turn into a tune that climbs as
the ball works outward. The rings spin at different speeds, and when the ball slips through a
gap that ring shatters and the next one takes over. Every bounce speeds the ball up a little.

The loop is shaped as tension, payoff and release:
- tension: bounces come faster and louder, a riser builds and the camera pushes in toward the
  last ring;
- payoff: the ball breaks out of the last ring with the key's chord and a flash;
- release: the ball flies off and fades, the rings draw themselves back in from the inside out
  as a rising run, and the ball reappears at its start, so the loop closes seamlessly.

Physics runs at a fixed step, so the same seed always gives the same Short. The seed picks a
starting throw from a batch of candidates: the one whose escapes fill the time best, with the
first escape early (the hook) and the last one just before the release.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.generators.base import GeneratorOutput, Timing

CHANNELS = ["x", "y", "radius", "angle", "gap", "draw", "shatter", "glow"]
SCENE_CHANNELS = ["zoom", "flash", "bounces", "escapes", "escaped"]

# World: the frame is 10 units wide, y points up, the rings' centre is the origin.
BALL_RADIUS = 0.23
INNER_RADIUS = 1.25
OUTER_RADIUS = 4.3
GAP = math.radians(42.0)  # the gap in each ring, as an angle
GRAVITY = 28.0  # units per second squared
SPEED_GAIN = 1.015  # each bounce multiplies the ball's speed by this
MAX_SPEED = 24.0
START_SPEED = (8.0, 12.0)  # the range a candidate's opening throw is drawn from
SUBSTEPS = 16  # physics steps per frame

# Time after the last escape, in seconds.
HOLD_S = 1.5  # the ball flies off, the shards settle
FADE_S = 0.45  # the ball fades out, at the end of the hold
DRAW_EACH_S = 0.32  # one ring drawing itself back in
DRAW_STAGGER_S = 0.14  # between one ring starting to draw and the next
APPEAR_S = 0.4  # the ball fading back in at its start, at the end of the loop
FIRST_ESCAPE_S = (0.6, 2.4)  # the first escape lands inside this window: the hook
MIN_GAP_S = 0.45  # escapes closer than this would blur together
LAST_ESCAPE_SLACK_S = 1.2  # how much earlier than the latest possible the last escape may be

# Candidates searched for a throw that fits; a batch at a time, all with the same arithmetic.
BATCH = 512
MAX_BATCHES = 8

FLASH_S = 0.35
GLOW_TAU_S = 0.12
ZOOM = 0.06
TENSION_S = 3.0  # the build before the last escape
MOTIF = 8  # notes in the melody's phrase
SCALE_STEPS = 15  # 3 octaves of a 5-note scale, as the mixer maps values


@dataclass(frozen=True)
class Rings:
    radii: NDArray[np.float64]  # (n,)
    omega: NDArray[np.float64]  # (n,) radians per second, a whole number of turns per loop


@dataclass(frozen=True)
class Bounce:
    time: float
    ring: int
    x: float


@dataclass(frozen=True)
class Run:
    """One simulated throw, sampled at every physics step."""

    dt: float
    x: NDArray[np.float64]
    y: NDArray[np.float64]
    bounces: list[Bounce]
    escapes: list[float]  # when the ball's centre crossed each ring, in order


def tail_seconds(rings: int) -> float:
    """Time the loop needs after the last escape: the hold, the redraw and the ball's return."""
    return HOLD_S + DRAW_STAGGER_S * (rings - 1) + DRAW_EACH_S + APPEAR_S


def make_rings(count: int, duration: float, rng: np.random.Generator) -> Rings:
    radii = np.linspace(INNER_RADIUS, OUTER_RADIUS, count)
    turns = rng.integers(
        3, 8, size=count
    )  # turns per loop, so every ring is back in place at the end
    direction = np.where(np.arange(count) % 2 == 0, 1.0, -1.0)
    return Rings(radii, direction * 2.0 * np.pi * turns / duration)


def _wrap(angle: NDArray[np.float64]) -> NDArray[np.float64]:
    return np.mod(angle + np.pi, 2.0 * np.pi) - np.pi


def simulate(
    rings: Rings,
    phases: NDArray[np.float64],  # (batch, n) each ring's gap direction at t = 0
    start: NDArray[np.float64],  # (batch, 4) x, y, vx, vy
    seconds: float,
    fps: int,
    record: bool = False,
) -> tuple[NDArray[np.float64], Run | None]:
    """Steps every candidate together; returns each one's escape times (nan if not reached).

    With `record`, the batch must hold one candidate, and its path and bounces come back too.
    Elementwise arithmetic is the same whatever the batch size, so a recorded rerun of a
    candidate retraces it exactly.
    """
    batch, count = phases.shape
    dt = 1.0 / (fps * SUBSTEPS)
    steps = math.ceil(seconds / dt)
    x, y, vx, vy = (start[:, i].copy() for i in range(4))
    ring = np.zeros(batch, dtype=np.int64)
    passing = np.zeros(batch, dtype=bool)
    escapes = np.full((batch, count), np.nan)
    rows = np.arange(batch)
    half_gap = GAP / 2.0
    xs = np.empty(steps + 1) if record else None
    ys = np.empty(steps + 1) if record else None
    bounces: list[Bounce] = []
    if xs is not None and ys is not None:
        xs[0], ys[0] = x[0], y[0]

    for step in range(steps):
        t = step * dt
        vy = vy - GRAVITY * dt
        nx = x + vx * dt
        ny = y + vy * dt
        inside = ring < count
        k = np.minimum(ring, count - 1)
        radius = rings.radii[k]
        dist = np.hypot(nx, ny)
        contact = inside & (dist + BALL_RADIUS > radius)
        gap_at = phases[rows, k] + rings.omega[k] * (t + dt)
        fits = half_gap - np.arcsin(BALL_RADIUS / radius)
        in_gap = np.abs(_wrap(np.arctan2(ny, nx) - gap_at)) < fits
        passing = passing | (contact & in_gap)
        hit = contact & ~passing
        if hit.any():
            # Back up to where the ball touched the ring, reflect, and spend the rest of the step.
            px, py = x[hit], y[hit]
            dx, dy = nx[hit] - px, ny[hit] - py
            reach = radius[hit] - BALL_RADIUS
            a = dx * dx + dy * dy
            b = 2.0 * (px * dx + py * dy)
            c = px * px + py * py - reach * reach
            s = np.clip((-b + np.sqrt(np.maximum(b * b - 4.0 * a * c, 0.0))) / (2.0 * a), 0.0, 1.0)
            cx, cy = px + s * dx, py + s * dy
            norm = np.hypot(cx, cy)
            ux, uy = cx / norm, cy / norm
            hvx, hvy = vx[hit], vy[hit]
            dot = hvx * ux + hvy * uy
            hvx, hvy = hvx - 2.0 * dot * ux, hvy - 2.0 * dot * uy
            speed = np.hypot(hvx, hvy)
            scale = np.minimum(SPEED_GAIN, MAX_SPEED / np.maximum(speed, 1e-9))
            hvx, hvy = hvx * scale, hvy * scale
            vx[hit], vy[hit] = hvx, hvy
            nx[hit] = cx + hvx * (1.0 - s) * dt
            ny[hit] = cy + hvy * (1.0 - s) * dt
            if record:
                bounces.append(Bounce(t + float(s[0]) * dt, int(k[0]), float(cx[0])))
        x, y = nx, ny
        dist = np.hypot(x, y)
        out = passing & (dist > radius) & inside
        if out.any():
            escapes[rows[out], k[out]] = t + dt
            ring = ring + out
            passing = passing & ~out
        back = passing & (dist + BALL_RADIUS < radius)  # slipped back inside without leaving
        passing = passing & ~back
        if xs is not None and ys is not None:
            xs[step + 1], ys[step + 1] = x[0], y[0]
        if not record and (ring >= count).all():
            break

    if not record or xs is None or ys is None:
        return escapes, None
    found = [float(e) for e in escapes[0] if np.isfinite(e)]
    return escapes, Run(dt, xs, ys, bounces, found)


def _candidates(
    rng: np.random.Generator, count: int
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    phases = rng.uniform(0.0, 2.0 * np.pi, size=(BATCH, count))
    angle = rng.uniform(0.0, 2.0 * np.pi, size=BATCH)
    speed = rng.uniform(*START_SPEED, size=BATCH)
    offset = rng.uniform(-0.3, 0.3, size=(BATCH, 2))
    start = np.column_stack(
        [offset[:, 0], offset[:, 1] + 0.2, speed * np.cos(angle), speed * np.sin(angle)]
    )
    return phases, start


def _score(escapes: NDArray[np.float64], latest: float) -> NDArray[np.float64]:
    """Lower is better; inf where a candidate breaks a rule."""
    filled = np.nan_to_num(escapes, nan=np.inf)  # an escape never reached counts as never
    first = filled[:, 0]
    last = filled[:, -1]
    with np.errstate(invalid="ignore"):  # inf - inf where a candidate never escaped
        spacing = np.diff(np.concatenate([np.zeros((len(filled), 1)), filled], axis=1), axis=1)
    ok = (
        np.isfinite(last)
        & (first >= FIRST_ESCAPE_S[0])
        & (first <= FIRST_ESCAPE_S[1])
        & (last <= latest)
        & (last >= latest - LAST_ESCAPE_SLACK_S)
        & (np.nan_to_num(spacing, nan=0.0, posinf=np.inf).min(axis=1) >= MIN_GAP_S)
    )
    # Even spacing after the hook: the rings fall at a steady beat rather than in clumps.
    later = np.where(ok[:, None], spacing[:, 1:], 1.0)
    evenness = later.std(axis=1) / later.mean(axis=1) if later.shape[1] else np.zeros(len(filled))
    score = (latest - last) + 3.0 * evenness
    return np.where(ok, score, np.inf)


def choose(count: int, timing: Timing) -> tuple[Rings, NDArray[np.float64], NDArray[np.float64]]:
    """Finds the throw that fits the loop best; the seed decides which candidates are tried."""
    duration = timing.duration_frames / timing.fps
    latest = duration - tail_seconds(count)
    if latest < FIRST_ESCAPE_S[1] + MIN_GAP_S * (count - 1):
        raise ValueError(
            f"{duration:.1f} s is too short for {count} rings: need at least "
            f"{FIRST_ESCAPE_S[1] + MIN_GAP_S * (count - 1) + tail_seconds(count):.1f} s"
        )
    rng = np.random.default_rng(timing.seed)
    rings = make_rings(count, duration, rng)
    for _ in range(MAX_BATCHES):
        phases, start = _candidates(rng, count)
        escapes, _ = simulate(rings, phases, start, latest, timing.fps)
        score = _score(escapes, latest)
        best = int(np.argmin(score))
        if np.isfinite(score[best]):
            return rings, phases[best : best + 1], start[best : best + 1]
    raise ValueError(
        f"No throw escapes {count} rings in time after {MAX_BATCHES * BATCH} tries; "
        "try another seed, fewer rings or a longer Short"
    )


SHATTER_S = 1.4  # how long a broken ring's shards fly before they are gone
RELEASE_S = 1.5  # the camera easing back out after the last escape
LABEL_FADE_S = 0.15
PAN_WIDTH = 0.45


def motif(rng: np.random.Generator) -> list[int]:
    """A short phrase of scale steps: it starts on the tonic and ends a step or two away from it,
    so each repeat leads back into the next. Kept low enough to climb an octave as rings break.
    """
    notes = [5]  # the tonic of the middle octave
    for _ in range(MOTIF - 2):
        step = int(rng.choice([-2, -1, 1, 1, 2]))
        notes.append(int(np.clip(notes[-1] + step, 2, 9)))
    notes.append(int(rng.choice([6, 8])))  # the second or the fifth, both lead home
    return notes


def _shift(ring: int, count: int) -> int:
    """The phrase climbs by up to an octave (5 scale steps) as the ball works outward."""
    return round(5 * ring / max(count - 1, 1))


def _value(step: int) -> float:
    return min(max(step, 0), SCALE_STEPS - 1) / (SCALE_STEPS - 1)


@dataclass(frozen=True)
class Plan:
    rings: Rings
    phases: NDArray[np.float64]  # (n,)
    start: NDArray[np.float64]  # (4,) x, y, vx, vy
    run: Run
    escapes: list[float]
    redraw: list[float]  # when each ring starts drawing itself back in
    appear: float  # when the ball starts fading back in
    events: list[Event]


def plan(count: int, timing: Timing) -> Plan:
    fps = timing.fps
    duration = timing.duration_frames / fps
    rings, phases, start = choose(count, timing)
    seconds = duration - tail_seconds(count) + HOLD_S
    _, run = simulate(rings, phases, start, seconds, fps, record=True)
    if run is None or len(run.escapes) != count:
        raise AssertionError("the recorded run must retrace the chosen candidate")
    escapes = run.escapes
    last = escapes[-1]
    redraw = [last + HOLD_S + i * DRAW_STAGGER_S for i in range(count)]
    appear = duration - APPEAR_S

    rng = np.random.default_rng([timing.seed, 1])  # the melody's own stream
    phrase = motif(rng)
    events: list[Event] = []
    for j, bounce in enumerate(run.bounces):
        if bounce.time >= last:
            break
        build = min(1.0, bounce.time / last) ** 1.5  # a crescendo into the last escape
        step = phrase[j % MOTIF] + _shift(bounce.ring, count)
        pan = PAN_WIDTH * bounce.x / OUTER_RADIUS
        events.append(Event(bounce.time * fps, "tick", _value(step), 0.2 + 0.3 * build, pan))
    for i, when in enumerate(escapes[:-1]):
        build = min(1.0, when / last) ** 1.5
        step = phrase[0] + 5 + _shift(i, count)  # the tonic, an octave up, climbing
        events.append(Event(when * fps, "click", 0.9, 0.3, 0.0))
        events.append(Event(when * fps, "tick", _value(step), 0.5 + 0.3 * build, 0.0))
    events.append(Event(last * fps, "chime", 0.0, 1.0, 0.0))
    events.append(Event(last * fps, "click", 1.0, 0.5, 0.0))
    if last >= SWELL_SECONDS:  # the riser ends on the last escape
        events.append(Event(last * fps, "swell", 0.0, 0.45, 0.0))
    for i, when in enumerate(redraw):  # each ring closing plays the next note of a rising run
        events.append(Event((when + DRAW_EACH_S) * fps, "tick", _value(5 + i), 0.25, 0.0))
    events.append(Event(appear * fps, "click", 0.3, 0.12, 0.0))
    events.sort(key=lambda e: e.frame)
    return Plan(rings, phases[0], start[0], run, escapes, redraw, appear, events)


def _ease(u: NDArray[np.float64]) -> NDArray[np.float64]:
    u = np.clip(u, 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def _pulses(
    t: NDArray[np.float64], times: list[float], amp: float, tau: float
) -> NDArray[np.float64]:
    """The strongest decaying pulse at each time, from pulses fired at `times`.

    Each decays exponentially and is eased to exactly 0 after 6 time constants, so a pulse near
    the end of the loop is gone by the seam.
    """
    out = np.zeros_like(t)
    for when in times:
        age = t - when
        live = (age >= 0.0) & (age < 6.0 * tau)
        shape = np.exp(-np.maximum(age, 0.0) / tau) * (1.0 - _ease(age / (6.0 * tau)))
        out = np.maximum(out, np.where(live, amp * shape, 0.0))
    return out


def _state(
    p: Plan, t: NDArray[np.float64], duration: float
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Every object's channels and the scene's values at times `t`."""
    count = len(p.escapes)
    last = p.escapes[-1]
    frames = len(t)
    motion = np.zeros((frames, count + 1, len(CHANNELS)))
    ch = {name: i for i, name in enumerate(CHANNELS)}

    # The ball: the recorded path, then gone, then back at its start for the next loop.
    gone = last + HOLD_S
    index = np.clip(np.round(t / p.run.dt).astype(np.int64), 0, len(p.run.x) - 1)
    flying = t < gone
    fade = 1.0 - _ease((t - (gone - FADE_S)) / FADE_S)
    back = _ease((t - p.appear) / APPEAR_S)
    motion[:, 0, ch["x"]] = np.where(flying, p.run.x[index], p.start[0])
    motion[:, 0, ch["y"]] = np.where(flying, p.run.y[index], p.start[1])
    motion[:, 0, ch["radius"]] = BALL_RADIUS * np.where(flying, fade, back)
    bounce_times = [b.time for b in p.run.bounces if b.time < last]
    motion[:, 0, ch["glow"]] = _pulses(t, bounce_times, 1.0, GLOW_TAU_S)
    motion[:, 0, ch["shatter"]] = -1.0

    for i in range(count):
        o = i + 1
        broke = p.escapes[i]
        redraw = p.redraw[i]
        motion[:, o, ch["radius"]] = p.rings.radii[i]
        angle = p.phases[i] + p.rings.omega[i] * t
        motion[:, o, ch["angle"]] = np.mod(angle, 2.0 * np.pi)
        motion[:, o, ch["gap"]] = GAP
        drawn = _ease((t - redraw) / DRAW_EACH_S)
        motion[:, o, ch["draw"]] = np.where(t < broke, 1.0, drawn)
        age = t - broke
        motion[:, o, ch["shatter"]] = np.where((age >= 0.0) & (age < SHATTER_S), age, -1.0)
        entered = 0.0 if i == 0 else p.escapes[i - 1]
        active = ((t >= entered) & (t < broke)).astype(np.float64)
        if i == 0:  # the first ring lights again as the ball comes back for the next loop
            active = np.maximum(active, back)
        hits = [b.time for b in p.run.bounces if b.ring == i and b.time < broke]
        motion[:, o, ch["glow"]] = 0.25 * active + _pulses(t, hits, 1.0, GLOW_TAU_S)

    # The scene: camera, flash and the counter.
    scene = np.zeros((frames, 1, len(SCENE_CHANNELS)))
    sc = {name: i for i, name in enumerate(SCENE_CHANNELS)}
    tension = np.clip(1.0 - (last - t) / TENSION_S, 0.0, 1.0) ** 2
    release = np.clip(1.0 - (t - last) / RELEASE_S, 0.0, 1.0) ** 3
    scene[:, 0, sc["zoom"]] = 1.0 + ZOOM * np.where(t < last, tension, release)
    flashes = np.maximum(
        _pulses(t, p.escapes[:-1], 0.35, FLASH_S / 2.0), _pulses(t, [last], 1.0, FLASH_S)
    )
    scene[:, 0, sc["flash"]] = flashes
    hit_times = np.array(bounce_times)
    landed = np.searchsorted(hit_times, t, side="right").astype(np.float64)
    spin = _ease((t - gone) / (p.appear - gone))  # the counter spins back to 0 as the rings redraw
    scene[:, 0, sc["bounces"]] = landed * (1.0 - spin)
    broken = np.searchsorted(np.array(p.escapes), t, side="right").astype(np.float64)
    redrawn = sum(_ease((t - r) / DRAW_EACH_S) for r in p.redraw)
    scene[:, 0, sc["escapes"]] = np.where(t < gone, broken, count - redrawn)
    shown = _ease((t - last) / LABEL_FADE_S) * (1.0 - _ease((t - gone) / LABEL_FADE_S))
    scene[:, 0, sc["escaped"]] = shown
    return motion, scene


def _closure(p: Plan, duration: float) -> float:
    """How far the state at the loop's end is from its start; angles compared on the circle."""
    ends = np.array([0.0, duration])
    motion, scene = _state(p, ends, duration)
    diff = np.abs(motion[1] - motion[0])
    angle = CHANNELS.index("angle")
    diff[:, angle] = np.abs(_wrap(motion[1, :, angle] - motion[0, :, angle]))
    return float(max(diff.max(), np.abs(scene[1] - scene[0]).max()))


def generate(count: int, timing: Timing) -> GeneratorOutput:
    fps = timing.fps
    duration = timing.duration_frames / fps
    p = plan(count, timing)
    t = np.arange(timing.duration_frames) / fps
    motion, scene = _state(p, t, duration)
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        scene=scene.astype(np.float32),
        scene_channels=list(SCENE_CHANNELS),
        events=p.events,
        loop_closure_error=_closure(p, duration),
    )
