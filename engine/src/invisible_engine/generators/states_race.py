"""States race: an elimination marble race between US states.

Every state is a marble with its two-letter code. The race runs in legs. A leg drops the remaining
marbles from a gate through a new course of pegs, ramps, spinners and a funnel; the first ones
across the finish line advance and the rest are knocked out. The last leg leaves one winner.

The loop is shaped for Shorts:
- hook: the opening frame shows every marble waiting at the gate under the question "which state
  wins?", so viewers pick one before the gate opens;
- legs: each one is a short race with its own course, its own count of places that advance, and
  a knockout as soon as the last place is taken;
- payoff: the winner crosses the line with the key's chord, then takes the stage;
- release: the marbles drop back into the opening grid, so the loop closes on its first frame.

Physics runs at a fixed step in world units, y down, origin at the frame's top left. Marbles are
discs; walls, ramps and the gate are capsules; pegs are discs; spinners are capsules turning about
their middle. Each leg tries a few seeded courses and starting orders and keeps the one whose race
fits its time best, with the closest finish. The same seed always gives the same race.
"""

from __future__ import annotations

import colorsys
import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.contracts import (
    RaceEntrant,
    RaceLeg,
    RacePeg,
    RaceSegment,
    RaceSpinner,
    StatesRaceLayout,
)
from invisible_engine.generators.base import GeneratorOutput, Timing

FloatArray = NDArray[np.float64]

CHANNELS = ["x", "y", "roll", "scale", "state", "glow", "place"]
SCENE_CHANNELS = [
    "leg",  # which course is drawn
    "build",  # 0 to 1: how much of the course is drawn in
    "gate",  # 1 closed, 0 open
    "clock",  # seconds since the drawn leg's gate opened; spinners turn by it
    "qualified",  # marbles across the line in the drawn leg
    "title",  # the opening question
    "results",  # the leg's results banner
    "banner",  # the winner's banner
    "zoom",
    "flash",
    "shake",
]

# Marble states, as the scene draws them.
RACING = 0.0  # waiting at the gate or racing
ADVANCED = 1.0  # across the line this leg
OUT = 2.0  # knocked out this leg
GONE = 3.0  # not in this leg

STATE_NAMES: dict[str, str] = {
    "AK": "Alaska", "AL": "Alabama", "AR": "Arkansas", "AZ": "Arizona", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "IA": "Iowa", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana",
    "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "MA": "Massachusetts", "MD": "Maryland",
    "ME": "Maine", "MI": "Michigan", "MN": "Minnesota", "MO": "Missouri", "MS": "Mississippi",
    "MT": "Montana", "NC": "North Carolina", "ND": "North Dakota", "NE": "Nebraska",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NV": "Nevada",
    "NY": "New York", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania",
    "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee",
    "TX": "Texas", "UT": "Utah", "VA": "Virginia", "VT": "Vermont", "WA": "Washington",
    "WI": "Wisconsin", "WV": "West Virginia", "WY": "Wyoming",
}  # fmt: skip
CODES = sorted(STATE_NAMES)

# Physics, in world units (the frame is 9 wide in portrait, 16 in landscape) and seconds.
GRAVITY = 14.0
SUBSTEPS = 8  # physics steps per frame
ITERATIONS = 2  # contact passes per step
MAX_SPEED = 11.0
RESTITUTION = {"wall": 0.25, "peg": 0.45, "spinner": 0.5, "ball": 0.5}
FRICTION = 0.002  # share of the sliding speed lost per step in contact
HIT_SPEED = 1.2  # the slowest impact that sounds
WALL_R = 0.06
PEG_R = 0.075
BUMP_R = 0.07  # a knob on a ramp
SPIN_R = 0.07
MAX_BALL_R = 0.28
MIN_BALL_R = 0.13

# The shape of the loop, in seconds. What is left goes to the races.
INTRO_S = 2.0  # the question over the grid, before the first gate opens
ENTER_S = 1.3  # a new course draws in and the marbles drop into its gate
SWAP_OUT_S = 0.25  # the old course fading out
SWAP_IN_S = 0.35  # the new course drawing in
POP_S = 0.3  # a marble appearing
OUT_S = 0.6  # the knocked-out marbles bursting
RESULTS_S = 0.7  # the shortest results banner
WIN_S = 2.6  # the shortest winner's moment
RESET_S = 1.1  # back to the opening grid
FADE_S = 0.45  # a marble across the line falling away
GLOW_TAU_S = 0.1
TENSION_S = 3.0
ZOOM = 0.05
CANDIDATES = 6  # courses and starting orders tried per leg
FILL = (0.75, 0.95)  # the share of a leg's time its race should take
MIN_RACE_S = 4.0  # the shortest time a leg's race may have
MAX_RESULTS_EXTRA_S = 1.0  # spare time a results banner may take; the rest goes to the winner
WIN_FALL_S = 0.6  # the winner falls away under the line before taking the stage
STAGE = (0.5, 0.42)  # where the winner stands, as shares of the frame
WIN_SCALE = 3.2


def state_colors(code: str) -> tuple[str, str]:
    """A fixed colour per state, so a state looks the same in every race: (body, rim)."""
    index = CODES.index(code)
    hue = (0.03 + index * 0.381966) % 1.0
    body = colorsys.hls_to_rgb(hue, 0.56, 0.78)
    dark = colorsys.hls_to_rgb(hue, 0.30, 0.70)

    def hexed(rgb: tuple[float, float, float]) -> str:
        return "#" + "".join(f"{round(c * 255):02X}" for c in rgb)

    return hexed(body), hexed(dark)


def advancing(count: int, legs: int) -> list[int]:
    """How many marbles advance from each leg: a steady geometric cut that ends on one winner."""
    if legs < 1 or count < legs + 1:
        raise ValueError(f"{count} states cannot run {legs} legs: need at least {legs + 1} states")
    out: list[int] = []
    left = count
    for k in range(1, legs + 1):
        ideal = round(count ** (1.0 - k / legs))
        # at least one knockout now, and room for one in every leg still to come
        keep = max(min(ideal, left - 1), legs - k + 1)
        out.append(keep)
        left = keep
    return out


# ---------------------------------------------------------------------------
# World and course
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Box:
    """The world and where the course sits in it."""

    width: float
    height: float
    left: float
    right: float
    top: float  # the gate box's ceiling
    finish: float  # the finish line


def box_for(width_px: int, height_px: int) -> Box:
    if height_px >= width_px:  # portrait: HUD above, clear of the Shorts buttons and caption
        w = 9.0
        h = w * height_px / width_px
        return Box(w, h, 0.04 * w, 0.83 * w, 0.13 * h, 0.77 * h)
    w = 16.0
    h = w * height_px / width_px
    return Box(w, h, 0.03 * w, 0.72 * w, 0.12 * h, 0.95 * h)  # roster panel on the right


def ball_radius(count: int, box: Box) -> float:
    return float(np.clip(MAX_BALL_R * math.sqrt(8.0 / count), MIN_BALL_R, MAX_BALL_R))


@dataclass
class Course:
    caps: list[tuple[float, float, float, float, float]] = field(default_factory=list)
    pegs: list[tuple[float, float, float]] = field(default_factory=list)
    spinners: list[tuple[float, float, float, float, float, float]] = field(default_factory=list)
    gate: list[tuple[float, float, float, float, float]] = field(default_factory=list)
    gate_y: float = 0.0
    finish: float = 0.0
    spawn: FloatArray = field(default_factory=lambda: np.zeros((0, 2)))


def _grid(count: int, box: Box, r: float) -> tuple[int, int]:
    per_row = max(1, int((box.right - box.left - 2 * WALL_R - 0.2) // (2.3 * r)))
    rows = math.ceil(count / per_row)
    return per_row, rows


def _pegs(c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float) -> None:
    dx = 4.6 * r + 2 * PEG_R
    dy = 3.0 * r + 2 * PEG_R
    rows = max(1, int((y1 - y0) // dy))
    width = box.right - box.left
    room = width - 2 * (2.4 * r + PEG_R + WALL_R)
    cols = max(1, int(room // dx) + 1)
    middle = (box.left + box.right) / 2 + rng.uniform(-0.25, 0.25) * dx
    top = y0 + (y1 - y0 - (rows - 1) * dy) / 2
    for row in range(rows):
        n = cols if row % 2 == 0 else cols - 1
        start = middle - (n - 1) * dx / 2
        for k in range(n):
            x = start + k * dx
            clear = WALL_R + PEG_R + 2.25 * r  # a marble fits between the peg and the wall
            if box.left + clear < x < box.right - clear:
                c.pegs.append((x, top + row * dy, PEG_R))


def _zigzag(
    c: Course,
    rng: np.random.Generator,
    box: Box,
    y0: float,
    y1: float,
    r: float,
    count: int,
    bumps: bool = False,
) -> None:
    """Ramps zigzagging down, each open at its low end; with bumps, knobs make marbles hop."""
    gap = 3.4 * r + 2 * WALL_R  # the opening at each ramp's low end
    span = box.right - box.left - gap
    clear = (3.0 if bumps else 2.8) * r + 2 * WALL_R  # between a ramp's low end and the next one
    low, high = span * math.tan(math.radians(5)), span * math.tan(math.radians(15))
    while count > 1 and count * low + (count - 1) * clear > y1 - y0:
        count -= 1  # fewer ramps rather than ramps that run into the next section
    drop = float(np.clip((y1 - y0 - (count - 1) * clear) / count, low, high))
    used = count * drop + (count - 1) * clear
    y = y0 + max(y1 - y0 - used, 0.0) / 2
    direction = 1 if rng.random() < 0.5 else -1
    for _ in range(count):
        if direction > 0:  # slopes down to the right, opening on the right
            a, b = (box.left, y), (box.right - gap, y + drop)
        else:
            a, b = (box.right, y), (box.left + gap, y + drop)
        c.caps.append((a[0], a[1], b[0], b[1], WALL_R))
        if bumps:  # knobs on the ramp's surface, away from both ends
            for u in rng.uniform(0.25, 0.8, size=2):
                bx = a[0] + (b[0] - a[0]) * u
                by = a[1] + (b[1] - a[1]) * u - WALL_R
                c.pegs.append((float(bx), float(by), BUMP_R))
        y += drop + clear
        direction = -direction


def _spinners(
    c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float
) -> None:
    width = box.right - box.left
    count = 2 if width > 22 * r else 1
    lane = width / count
    sweep = min(lane / 2 - 2.6 * r - WALL_R, (y1 - y0) / 2 - 0.2)
    if sweep < 2.8 * r:
        return
    sign = 1.0 if rng.random() < 0.5 else -1.0
    for k in range(count):
        x = box.left + lane * (k + 0.5)
        omega = sign * (-1) ** k * rng.uniform(1.8, 3.2)
        c.spinners.append(
            (x, (y0 + y1) / 2, sweep - SPIN_R, SPIN_R, rng.uniform(0, math.pi), omega)
        )
    if count == 2:  # a peg between them splits the stream
        c.pegs.append((box.left + width / 2, (y0 + y1) / 2, PEG_R * 1.6))


def _funnel(c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float) -> None:
    exit_width = 5.2 * r
    middle = (box.left + box.right) / 2 + rng.uniform(-0.15, 0.15) * (box.right - box.left)
    c.caps.append((box.left, y0, middle - exit_width / 2, y1, WALL_R))
    c.caps.append((box.right, y0, middle + exit_width / 2, y1, WALL_R))


# Every course has ramps, which set the pace; pegs, spinners and knobs make it lively.
VARIANTS: list[list[tuple[str, float]]] = [
    [("pegs", 0.45), ("zigzag2", 0.55)],
    [("spinners", 0.5), ("zigzag2", 0.5)],
    [("zigzag2", 0.55), ("pegs", 0.45)],
    [("zigzag3", 1.0)],
    [("bumpy2", 1.0)],
    [("spinners", 0.5), ("bumpy1", 0.5)],
    [("pegs", 0.35), ("bumpy2", 0.65)],
    [("bumpy3", 1.0)],
]


def section_gap(r: float) -> float:
    """Between one section and the next: a marble passes between their nearest parts."""
    return 2.6 * r + 2 * max(PEG_R, WALL_R, SPIN_R)


def build_course(rng: np.random.Generator, box: Box, r: float, count: int, variant: int) -> Course:
    c = Course(finish=box.finish)
    per_row, rows = _grid(count, box, r)
    gate_y = box.top + rows * 2.2 * r + 0.25
    c.gate_y = gate_y
    width = box.right - box.left
    funnel_h = max(1.3, 0.38 * width / 2)
    funnel_bottom = box.finish - 0.35
    funnel_top = funnel_bottom - funnel_h
    # walls, ceiling and gate
    c.caps.append((box.left, box.top, box.left, funnel_top, WALL_R))
    c.caps.append((box.right, box.top, box.right, funnel_top, WALL_R))
    c.caps.append((box.left, box.top, box.right, box.top, WALL_R))
    c.gate.append((box.left, gate_y, box.right, gate_y, WALL_R))
    # the sections between the gate and the funnel
    gap = section_gap(r)
    y = gate_y + gap
    room = funnel_top - y
    for name, share in VARIANTS[variant % len(VARIANTS)]:
        y1 = y + room * share
        if name == "pegs":
            _pegs(c, rng, box, y, y1 - gap, r)
        elif name == "spinners":
            _spinners(c, rng, box, y, y1 - gap, r)
        else:
            _zigzag(c, rng, box, y, y1 - gap, r, int(name[-1]), bumps=name.startswith("bumpy"))
        y = y1
    _funnel(c, rng, box, funnel_top, funnel_bottom, r)
    # the starting grid: a shuffled order, resting on the gate
    order = rng.permutation(count)
    spacing = (width - 2 * WALL_R) / per_row
    spawn = np.zeros((count, 2))
    for slot, who in enumerate(order):
        row, col = divmod(slot, per_row)
        in_row = min(per_row, count - row * per_row)
        x = (box.left + box.right) / 2 + (col - (in_row - 1) / 2) * spacing
        x += rng.uniform(-0.08, 0.08) * r
        y_rest = gate_y - WALL_R - r - 0.001 - row * 2.02 * r
        spawn[who] = (x, y_rest)
    c.spawn = spawn
    return c


# ---------------------------------------------------------------------------
# Physics
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Hit:
    time: float
    ball: int
    kind: str  # "wall", "peg", "spinner" or "ball"
    index: int  # the peg's index for pegs
    speed: float
    x: float


@dataclass
class LegRun:
    xs: FloatArray  # (frames, n), sampled at the leg clock's frame times
    ys: FloatArray
    rolls: FloatArray
    finish: FloatArray  # (n,) leg clock time each marble crossed the line, nan if it did not
    finish_v: FloatArray  # (n, 2) velocity as it crossed
    finish_pos: FloatArray  # (n, 2) where it crossed
    finish_roll: FloatArray  # (n,)
    order: list[int]  # advanced, in finishing order
    eliminated: list[int]  # knocked out, the closest to the line first
    end: float  # leg clock time of the knockout
    time_up: bool
    hits: list[Hit]
    end_pos: FloatArray  # (n, 2)
    end_roll: FloatArray  # (n,)


def _closest(p: FloatArray, a: FloatArray, b: FloatArray) -> FloatArray:
    """The point of each segment a-b closest to each point p: (n, m, 2)."""
    ab = b - a
    denom = np.maximum((ab * ab).sum(-1), 1e-12)
    t = np.clip(((p[:, None, :] - a[None]) * ab[None]).sum(-1) / denom, 0.0, 1.0)
    return a[None] + t[..., None] * ab[None]


def _contact(
    p: FloatArray,
    v: FloatArray,
    live: NDArray[np.bool_],
    r: float,
    a: FloatArray,
    b: FloatArray,
    rad: FloatArray,
    restitution: FloatArray,
    surface: FloatArray | None,
) -> tuple[NDArray[np.int64], NDArray[np.int64], FloatArray]:
    """Pushes each marble out of its deepest contact and bounces it: (balls, parts, speeds)."""
    empty = np.zeros(0, dtype=np.int64)
    if len(a) == 0 or not live.any():
        return empty, empty, np.zeros(0)
    q = _closest(p, a, b)
    d = p[:, None, :] - q
    dist = np.sqrt((d * d).sum(-1))
    depth = np.where(live[:, None], r + rad[None, :] - dist, -1.0)
    part = np.argmax(depth, axis=1)
    rows = np.arange(len(p))
    deepest = depth[rows, part]
    hit = deepest > 0.0
    if not hit.any():
        return empty, empty, np.zeros(0)
    balls = rows[hit]
    parts = part[hit]
    dd = d[balls, parts]
    length = dist[balls, parts]
    n = np.where(length[:, None] > 1e-9, dd / np.maximum(length, 1e-9)[:, None], [0.0, -1.0])
    p[balls] += n * deepest[hit][:, None]
    rel = v[balls] - (surface[balls, parts] if surface is not None else 0.0)
    vn = (rel * n).sum(-1)
    approach = vn < 0.0
    e = restitution[parts]
    tangent = rel - vn[:, None] * n
    dv = np.where(approach[:, None], -(1.0 + e[:, None]) * vn[:, None] * n, 0.0)
    v[balls] += dv - FRICTION * tangent
    return balls, parts, np.where(approach, -vn, 0.0)


def _collide_balls(
    p: FloatArray, v: FloatArray, live: NDArray[np.bool_], r: float
) -> tuple[NDArray[np.int64], FloatArray]:
    idx = np.nonzero(live)[0]
    if len(idx) < 2:
        return np.zeros(0, dtype=np.int64), np.zeros(0)
    pp = p[idx]
    d = pp[None, :, :] - pp[:, None, :]
    dist = np.sqrt((d * d).sum(-1))
    overlap = 2.0 * r - dist
    i, j = np.nonzero(np.triu(overlap > 0.0, k=1))
    if len(i) == 0:
        return np.zeros(0, dtype=np.int64), np.zeros(0)
    length = dist[i, j]
    n = np.where(length[:, None] > 1e-9, d[i, j] / np.maximum(length, 1e-9)[:, None], [1.0, 0.0])
    push = (overlap[i, j] / 2.0)[:, None] * n
    np.add.at(p, idx[i], -push)
    np.add.at(p, idx[j], push)
    vn = ((v[idx[j]] - v[idx[i]]) * n).sum(-1)
    impulse = np.where(vn < 0.0, -(1.0 + RESTITUTION["ball"]) * vn / 2.0, 0.0)[:, None] * n
    np.add.at(v, idx[i], -impulse)
    np.add.at(v, idx[j], impulse)
    return idx[i], np.where(vn < 0.0, -vn, 0.0)


def _spinner_parts(spinners: FloatArray, clock: float) -> tuple[FloatArray, FloatArray]:
    angle = spinners[:, 4] + spinners[:, 5] * clock
    u = np.stack([np.cos(angle), np.sin(angle)], axis=1) * spinners[:, 2:3]
    centre = spinners[:, 0:2]
    return centre - u, centre + u


def simulate(course: Course, r: float, advance: int, seconds: float, fps: int) -> LegRun:
    """Runs one leg from the gate opening until `advance` marbles cross the line, or time is up."""
    n = len(course.spawn)
    dt = 1.0 / (fps * SUBSTEPS)
    steps = math.ceil(seconds / dt)
    caps = np.array(course.caps, dtype=np.float64).reshape(-1, 5)
    pegs = np.array(course.pegs, dtype=np.float64).reshape(-1, 3)
    statics_a = np.concatenate([caps[:, 0:2], pegs[:, 0:2]])
    statics_b = np.concatenate([caps[:, 2:4], pegs[:, 0:2]])
    statics_r = np.concatenate([caps[:, 4], pegs[:, 2]])
    statics_e = np.concatenate(
        [np.full(len(caps), RESTITUTION["wall"]), np.full(len(pegs), RESTITUTION["peg"])]
    )
    spinners = np.array(course.spinners, dtype=np.float64).reshape(-1, 6)
    spin_r = spinners[:, 3] if len(spinners) else np.zeros(0)
    spin_e = np.full(len(spinners), RESTITUTION["spinner"])

    p = course.spawn.copy()
    v = np.zeros((n, 2))
    roll = np.zeros(n)
    racing = np.ones(n, dtype=bool)
    finish = np.full(n, np.nan)
    finish_v = np.zeros((n, 2))
    finish_pos = np.zeros((n, 2))
    finish_roll = np.zeros(n)
    order: list[int] = []
    hits: list[Hit] = []
    xs, ys, rolls = [p[:, 0].copy()], [p[:, 1].copy()], [roll.copy()]
    end = seconds
    time_up = True

    for step in range(steps):
        clock = (step + 1) * dt
        v[racing, 1] += GRAVITY * dt
        speed = np.hypot(v[:, 0], v[:, 1])
        v *= np.minimum(1.0, MAX_SPEED / np.maximum(speed, 1e-9))[:, None]
        p[racing] += v[racing] * dt
        roll[racing] += v[racing, 0] * dt / r
        if len(spinners):
            sa, sb = _spinner_parts(spinners, clock)
        for it in range(ITERATIONS):
            balls, parts, hit_speed = _contact(
                p, v, racing, r, statics_a, statics_b, statics_r, statics_e, None
            )
            if it == 0:
                for ball, part, s in zip(balls, parts, hit_speed, strict=True):
                    if s > HIT_SPEED:
                        is_peg = part >= len(caps)
                        hits.append(
                            Hit(
                                clock,
                                int(ball),
                                "peg" if is_peg else "wall",
                                int(part - len(caps)) if is_peg else int(part),
                                float(s),
                                float(p[ball, 0]),
                            )
                        )
            if len(spinners):
                q = _closest(p, sa, sb)
                rel = q - spinners[None, :, 0:2]
                surface = spinners[None, :, 5:6] * np.stack([-rel[..., 1], rel[..., 0]], axis=-1)
                balls, _, hit_speed = _contact(p, v, racing, r, sa, sb, spin_r, spin_e, surface)
                if it == 0:
                    for ball, s in zip(balls, hit_speed, strict=True):
                        if s > HIT_SPEED:
                            hits.append(
                                Hit(clock, int(ball), "spinner", 0, float(s), float(p[ball, 0]))
                            )
            pair, hit_speed = _collide_balls(p, v, racing, r)
            if it == 0:
                for ball, s in zip(pair, hit_speed, strict=True):
                    if s > HIT_SPEED * 1.5:
                        hits.append(Hit(clock, int(ball), "ball", 0, float(s), float(p[ball, 0])))
        crossed = racing & (p[:, 1] > course.finish)
        if crossed.any():
            for ball in sorted(np.nonzero(crossed)[0], key=lambda b: -p[b, 1]):
                if len(order) < advance:
                    order.append(int(ball))
                    finish[ball] = clock
                    finish_v[ball] = v[ball]
                    finish_pos[ball] = p[ball]
                    finish_roll[ball] = roll[ball]
                    racing[ball] = False
        if (step + 1) % SUBSTEPS == 0:
            xs.append(p[:, 0].copy())
            ys.append(p[:, 1].copy())
            rolls.append(roll.copy())
        if len(order) >= advance:
            end = clock
            time_up = False
            break

    end_pos = p.copy()
    left = [int(b) for b in np.nonzero(racing)[0]]
    left.sort(key=lambda b: -p[b, 1])  # the closest to the line first
    if time_up:  # how far each one got decides the remaining places
        while len(order) < advance and left:
            ball = left.pop(0)
            order.append(ball)
            finish[ball] = end
            finish_v[ball] = (0.0, 0.0)
            finish_pos[ball] = p[ball]
            finish_roll[ball] = roll[ball]
    return LegRun(
        xs=np.array(xs),
        ys=np.array(ys),
        rolls=np.array(rolls),
        finish=finish,
        finish_v=finish_v,
        finish_pos=finish_pos,
        finish_roll=finish_roll,
        order=order,
        eliminated=left,
        end=end,
        time_up=time_up,
        hits=hits,
        end_pos=end_pos,
        end_roll=roll.copy(),
    )


def _score(run: LegRun, course: Course, budget: float) -> float:
    """Lower is better: a race that fills most of its time, then the closest finish."""
    if run.time_up:
        return 1000.0 + run.end
    low, high = FILL[0] * budget, FILL[1] * budget
    fit = max(low - run.end, run.end - high, 0.0) / budget * 10.0
    if run.eliminated:
        best_out = run.end_pos[run.eliminated[0], 1]
        closeness = (course.finish - best_out) / (course.finish - course.gate_y)
    else:
        closeness = 0.0
    return float(fit + 0.6 * max(closeness, 0.0))


# ---------------------------------------------------------------------------
# Plan: legs, timeline and sound
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Leg:
    entrants: list[int]  # global entrant indexes, in the leg's local order
    advance: int
    variant: int
    course: Course
    run: LegRun
    start: float  # seconds: the course appears
    gate: float  # the gate opens, on a frame
    end: float  # the last place that advances is taken
    next: float  # the next leg, or the winner's moment, starts


@dataclass(frozen=True)
class Plan:
    fps: int
    codes: list[str]
    box: Box
    r: float
    legs: list[Leg]
    winner: int
    standings: list[int]
    win_start: float
    reset_start: float
    duration: float
    events: list[Event]


def _ease(u: float) -> float:
    u = min(max(u, 0.0), 1.0)
    return u * u * (3.0 - 2.0 * u)


def _back(u: float) -> float:
    """Ease out with a small overshoot, for things that pop into place; exactly 0 and 1 at ends."""
    u = min(max(u, 0.0), 1.0)
    c = 1.70158
    return 1.0 + (c + 1.0) * (u - 1.0) ** 3 + c * (u - 1.0) ** 2


def stagger(count: int, room: float) -> float:
    """Delay between marbles popping in one after another, so the last one is done in `room`."""
    return min(0.04, max(room - POP_S, 0.0) / max(count - 1, 1))


ENTER_ROOM = ENTER_S - SWAP_OUT_S - SWAP_IN_S - 0.05
RESET_ROOM = RESET_S - SWAP_OUT_S - SWAP_IN_S - 0.05


def _race_legs(
    codes: list[str], counts: list[int], timing: Timing, box: Box, r: float, budget: float
) -> list[tuple[list[int], int, int, Course, LegRun]]:
    """Every leg's race: a few seeded courses and starting orders, keeping the best fit."""
    order = [int(v) for v in np.random.default_rng([timing.seed, 7]).permutation(len(VARIANTS))]
    raced: list[tuple[list[int], int, int, Course, LegRun]] = []
    entrants = list(range(len(codes)))
    previous = -1
    for k, advance in enumerate(counts):
        tried = [v for v in order if v != previous]
        best: tuple[float, int, Course, LegRun] | None = None
        for candidate in range(CANDIDATES):
            variant = tried[(k + candidate) % len(tried)]
            rng = np.random.default_rng([timing.seed, k, candidate])
            course = build_course(rng, box, r, len(entrants), variant)
            run = simulate(course, r, advance, budget, timing.fps)
            score = _score(run, course, budget)
            if best is None or score < best[0]:
                best = (score, variant, course, run)
        assert best is not None
        _, variant, course, run = best
        raced.append((entrants, advance, variant, course, run))
        entrants = [entrants[j] for j in run.order]
        previous = variant
    return raced


def plan(codes: list[str], legs: int, timing: Timing, width: int, height: int) -> Plan:
    if len(set(codes)) != len(codes):
        raise ValueError("each state may race only once")
    unknown = [c for c in codes if c not in STATE_NAMES]
    if unknown:
        raise ValueError(f"unknown state codes: {unknown}")
    fps = timing.fps
    duration = timing.duration_frames / fps
    counts = advancing(len(codes), legs)
    fixed = INTRO_S + (legs - 1) * ENTER_S + legs * OUT_S + (legs - 1) * RESULTS_S + WIN_S + RESET_S
    budget = (duration - fixed) / legs
    if budget < MIN_RACE_S:
        raise ValueError(
            f"{duration:.1f} s is too short for {legs} legs: "
            f"need at least {fixed + MIN_RACE_S * legs:.1f} s"
        )
    box = box_for(width, height)
    r = ball_radius(len(codes), box)
    raced = _race_legs(codes, counts, timing, box, r, budget)

    # What the races leave goes to the results banners (up to a cap) and then the winner.
    slack = duration - fixed - sum(run.end for *_, run in raced)
    extra = min(slack * 0.5 / (legs - 1), MAX_RESULTS_EXTRA_S) if legs > 1 else 0.0

    laid: list[Leg] = []
    start = 0.0
    for k, (who, advance, variant, course, run) in enumerate(raced):
        gate = round((INTRO_S if k == 0 else start + ENTER_S) * fps) / fps
        end = gate + run.end
        last = k == legs - 1
        nxt = end if last else end + OUT_S + RESULTS_S + extra
        laid.append(Leg(who, advance, variant, course, run, start, gate, end, nxt))
        start = nxt
    final = laid[-1]
    winner = final.entrants[final.run.order[0]]
    reset_start = duration - RESET_S
    standings = [winner]
    for leg in reversed(laid):
        standings += [leg.entrants[j] for j in leg.run.eliminated]
    p = Plan(fps, codes, box, r, laid, winner, standings, final.end, reset_start, duration, [])
    return Plan(**{**p.__dict__, "events": _events(p)})


def _value(step: int) -> float:
    return min(max(step, 0), 14) / 14.0


def _events(p: Plan) -> list[Event]:
    events: list[Event] = []
    box = p.box

    def add(t: float, kind: str, value: float, gain: float, pan: float = 0.0) -> None:
        if 0.0 <= t < p.duration:
            events.append(
                Event(t * p.fps, kind, value, min(gain, 1.0), max(-1.0, min(1.0, pan)))  # type: ignore[arg-type]
            )

    def pan_of(x: float) -> float:
        return 0.6 * (2.0 * (x - box.left) / (box.right - box.left) - 1.0)

    for k, leg in enumerate(p.legs):
        if k > 0:  # the marbles drop into the new gate
            gap = stagger(len(leg.entrants), ENTER_ROOM)
            for j in range(len(leg.entrants)):
                add(leg.start + SWAP_OUT_S + SWAP_IN_S + gap * j, "tick", _value(4 + j % 5), 0.16)
        add(leg.gate, "click", 0.85, 0.45)
        add(leg.gate, "tick", _value(2), 0.3)
        # impacts: the loudest few per frame, each marble at most every 60 ms
        last_sound: dict[int, float] = {}
        per_frame: dict[int, list[tuple[float, Hit]]] = {}
        for hit in leg.run.hits:
            if hit.time <= leg.run.end:
                loud = min(hit.speed / 8.0, 1.0)
                per_frame.setdefault(round((leg.gate + hit.time) * p.fps), []).append((loud, hit))
        for frame_hits in per_frame.values():
            frame_hits.sort(key=lambda lh: -lh[0])
            for loud, hit in frame_hits[:3]:
                if hit.time - last_sound.get(hit.ball, -1.0) < 0.06:
                    continue
                last_sound[hit.ball] = hit.time
                t = leg.gate + hit.time
                u = (hit.x - box.left) / (box.right - box.left)
                if hit.kind == "peg":
                    add(t, "tick", _value(3 + round(8 * u)), 0.2 + 0.35 * loud, pan_of(hit.x))
                elif hit.kind == "spinner":
                    add(t, "click", 0.75, 0.2 + 0.25 * loud, pan_of(hit.x))
                elif hit.kind == "ball":
                    add(t, "click", 0.5, 0.1 + 0.15 * loud, pan_of(hit.x))
                else:
                    add(t, "click", 0.3, 0.08 + 0.14 * loud, pan_of(hit.x))
        last = k == len(p.legs) - 1
        for place, j in enumerate(leg.run.order):  # each place across the line climbs
            t = leg.gate + float(leg.run.finish[j])
            if last and place == 0:
                add(t, "chime", 0.0, 0.7)  # louder only flattens it under the limiter
                add(t, "click", 1.0, 0.35)
                if t - leg.gate >= SWELL_SECONDS:
                    add(t, "swell", 0.0, 0.45)
            else:
                add(t, "tick", _value(9 + min(place, 5)), 0.45)
                add(t, "click", 0.9, 0.2)
        gap = _out_gap(len(leg.run.eliminated))
        for i, _ in enumerate(leg.run.eliminated):  # the knockouts, a low burst each
            add(leg.end + gap * i, "tick", _value(i % 2), 0.24)  # quick ones stack: keep them low
            add(leg.end + gap * i, "click", 0.2, 0.2)
    gap = stagger(len(p.codes), RESET_ROOM)
    for i in range(len(p.codes)):  # back into the opening grid
        add(p.reset_start + SWAP_OUT_S + SWAP_IN_S + gap * i, "tick", _value(5 + i % 7), 0.15)
    events.sort(key=lambda e: e.frame)
    return events


def _out_gap(count: int) -> float:
    return min(0.07, 0.5 / max(count, 1))


# ---------------------------------------------------------------------------
# Frames
# ---------------------------------------------------------------------------


def _pulse(t: float, times: list[float], tau: float) -> float:
    out = 0.0
    for when in times:
        age = t - when
        if 0.0 <= age < 6.0 * tau:
            out = max(out, math.exp(-age / tau) * (1.0 - _ease(age / (6.0 * tau))))
    return out


def _leg_at(p: Plan, t: float) -> int:
    for k in range(len(p.legs) - 1, -1, -1):
        if t >= p.legs[k].start:
            return k
    return 0


Ball = tuple[
    float, float, float, float, float, float, float
]  # x, y, roll, scale, state, glow, place
HIDDEN: Ball = (0.0, 0.0, 0.0, 0.0, GONE, 0.0, 0.0)


def _stage(p: Plan) -> tuple[float, float]:
    return STAGE[0] * p.box.width, STAGE[1] * p.box.height


def _reset(p: Plan, e: int, t: float) -> Ball:
    """Everyone drops back into the opening grid; the winner shrinks back into its place."""
    first = p.legs[0]
    j0 = first.entrants.index(e)
    gx, gy = float(first.course.spawn[j0, 0]), float(first.course.spawn[j0, 1])
    u = t - p.reset_start
    if e == p.winner:
        k = _ease((u - SWAP_OUT_S) / (RESET_S - SWAP_OUT_S - 0.05))
        sx, sy = _stage(p)
        spin = 0.6 * (p.reset_start - p.win_start - WIN_FALL_S)
        return (
            sx + (gx - sx) * k,
            sy + (gy - sy) * k,
            spin * (1.0 - k),
            WIN_SCALE + (1.0 - WIN_SCALE) * k,
            RACING,
            0.0,
            0.0,
        )
    gap = stagger(len(p.codes), RESET_ROOM)
    pop = _back((u - SWAP_OUT_S - SWAP_IN_S - gap * j0) / POP_S)
    return gx, gy, 0.0, pop, RACING, 0.0, 0.0


def _crossed(p: Plan, k: int, j: int, clock: float, glow: float) -> Ball:
    """A marble that took a place: it falls away under the line, or the winner takes the stage."""
    leg = p.legs[k]
    run = leg.run
    place = run.order.index(j) + 1
    crossed = float(run.finish[j])
    age = clock - crossed
    x0, y0 = float(run.finish_pos[j, 0]), float(run.finish_pos[j, 1])
    roll0 = float(run.finish_roll[j])
    fade = 1.0 - _ease(age / FADE_S)
    if run.time_up and crossed >= run.end:  # advanced on progress: fades where it stopped
        return x0, y0, roll0, fade, ADVANCED, 1.0, place
    vx, vy = float(run.finish_v[j, 0]), float(run.finish_v[j, 1])
    x = x0 + vx * age
    y = y0 + vy * age + 0.5 * GRAVITY * age * age
    roll = roll0 + vx * age / p.r
    lit = max(glow, 1.0 - age / 0.3)
    if k == len(p.legs) - 1 and place == 1 and age >= WIN_FALL_S:  # the winner on the stage
        u = age - WIN_FALL_S
        sx, sy = _stage(p)
        return sx, sy, 0.6 * u, WIN_SCALE * _back(u / 0.5), ADVANCED, max(0.0, 1.0 - u), place
    return x, y, roll, fade, ADVANCED, lit, place


def _ball(p: Plan, glows: dict[tuple[int, int], list[float]], e: int, t: float) -> Ball:
    """x, y, roll, scale, state, glow and place of entrant `e` at time `t`."""
    if t >= p.reset_start:
        return _reset(p, e, t)
    k = _leg_at(p, t)
    leg = p.legs[k]
    if e not in leg.entrants:
        return HIDDEN
    j = leg.entrants.index(e)
    run = leg.run
    sx, sy = float(leg.course.spawn[j, 0]), float(leg.course.spawn[j, 1])
    if t < leg.gate:  # at the gate; after the first leg, popping in as the course draws
        if k == 0:
            return sx, sy, 0.0, 1.0, RACING, 0.0, 0.0
        gap = stagger(len(leg.entrants), ENTER_ROOM)
        pop = _back((t - leg.start - SWAP_OUT_S - SWAP_IN_S - gap * j) / POP_S)
        return sx, sy, 0.0, pop, RACING, 0.0, 0.0

    clock = t - leg.gate
    glow = _pulse(clock, glows.get((k, j), []), GLOW_TAU_S)
    if j in run.order and clock >= float(run.finish[j]):
        return _crossed(p, k, j, clock, glow)
    if j in run.eliminated and clock >= run.end:
        x, y = float(run.end_pos[j, 0]), float(run.end_pos[j, 1])
        gap = _out_gap(len(run.eliminated))
        u = (clock - run.end - gap * run.eliminated.index(j)) / OUT_S
        if u >= 1.0:
            return HIDDEN
        swell = 1.0 + 0.45 * _ease(u / 0.35)
        scale = swell if u < 0.35 else 1.45 * (1.0 - _ease((u - 0.35) / 0.65))
        return x, y, float(run.end_roll[j]), scale, OUT, 1.0, 0.0
    frame = min(round(clock * p.fps), len(run.xs) - 1)
    return (
        float(run.xs[frame, j]),
        float(run.ys[frame, j]),
        float(run.rolls[frame, j]),
        1.0,
        RACING,
        glow,
        0.0,
    )


def _scene(p: Plan, t: float) -> list[float]:
    v = dict.fromkeys(SCENE_CHANNELS, 0.0)
    v["zoom"] = 1.0
    if t >= p.reset_start:  # the last course fades, the first draws back in under the question
        u = t - p.reset_start
        if u < SWAP_OUT_S:
            v["leg"] = float(len(p.legs) - 1)
            v["build"] = 1.0 - _ease(u / SWAP_OUT_S)
            v["clock"] = t - p.legs[-1].gate
            v["qualified"] = float(p.legs[-1].advance)
        else:
            v["leg"] = 0.0
            v["build"] = _ease((u - SWAP_OUT_S) / SWAP_IN_S)
            v["gate"] = 1.0
            v["clock"] = (t - p.duration) - p.legs[0].gate  # matches the loop's first frame
            v["title"] = _ease((u - SWAP_OUT_S - SWAP_IN_S) / (RESET_S - SWAP_OUT_S - SWAP_IN_S))
        return [v[c] for c in SCENE_CHANNELS]

    k = _leg_at(p, t)
    leg = p.legs[k]
    last = k == len(p.legs) - 1
    if k > 0 and t < leg.start + SWAP_OUT_S:  # the previous course fading out
        shown = k - 1
        v["build"] = 1.0 - _ease((t - leg.start) / SWAP_OUT_S)
    else:
        shown = k
        v["build"] = 1.0 if k == 0 else _ease((t - leg.start - SWAP_OUT_S) / SWAP_IN_S)
    drawn = p.legs[shown]
    v["leg"] = float(shown)
    v["clock"] = t - drawn.gate
    v["gate"] = 1.0 - _ease((t - drawn.gate) / 0.15) if shown == k else 0.0
    clock = t - drawn.gate
    v["qualified"] = float(sum(1 for j in drawn.run.order if drawn.run.finish[j] <= clock))
    v["title"] = 1.0 - _ease((t - (INTRO_S - 0.4)) / 0.4) if k == 0 else 0.0
    if not last and t >= leg.end:
        v["results"] = _ease((t - leg.end - 0.3) / 0.25) * (
            1.0 - _ease((t - leg.next + 0.25) / 0.2)
        )
    if last and t >= p.win_start:
        v["banner"] = _ease((t - p.win_start - WIN_FALL_S - 0.1) / 0.35) * (
            1.0 - _ease((t - p.reset_start + 0.25) / 0.25)
        )
    # camera: a push-in through the last seconds of each race, released at the knockout
    if t < leg.end:
        push = min(max(1.0 - (leg.end - t) / TENSION_S, 0.0), 1.0) ** 2
        push *= min(max((t - leg.gate) / 0.5, 0.0), 1.0)  # never before the gate opens
    else:
        push = min(max(1.0 - (t - leg.end) / 1.2, 0.0), 1.0) ** 3
    v["zoom"] = 1.0 + ZOOM * push  # more would push the course under the roster or the buttons
    ends = [lg.end for lg in p.legs[:-1]]
    v["flash"] = max(0.4 * _pulse(t, ends, 0.12), _pulse(t, [p.win_start], 0.2))
    v["shake"] = max(0.5 * _pulse(t, ends, 0.1), _pulse(t, [p.win_start], 0.15))
    return [v[c] for c in SCENE_CHANNELS]


def _glows(p: Plan) -> dict[tuple[int, int], list[float]]:
    """Hit times per (leg, marble), for the glow channel."""
    times: dict[tuple[int, int], list[float]] = {}
    for k, leg in enumerate(p.legs):
        for hit in leg.run.hits:
            if hit.kind in ("peg", "spinner") and hit.time <= leg.run.end:
                times.setdefault((k, hit.ball), []).append(hit.time)
    return times


def frames(p: Plan, times: list[float]) -> tuple[FloatArray, FloatArray]:
    glows = _glows(p)
    motion = np.zeros((len(times), len(p.codes), len(CHANNELS)))
    scene = np.zeros((len(times), 1, len(SCENE_CHANNELS)))
    for f, t in enumerate(times):
        for e in range(len(p.codes)):
            motion[f, e] = _ball(p, glows, e, t)
        scene[f, 0] = _scene(p, t)
    return motion, scene


def closure(p: Plan) -> float:
    """How far the loop's end is from its first frame."""
    motion, scene = frames(p, [0.0, p.duration])
    return float(max(np.abs(motion[1] - motion[0]).max(), np.abs(scene[1] - scene[0]).max()))


def _segment(s: tuple[float, float, float, float, float]) -> RaceSegment:
    return RaceSegment(ax=s[0], ay=s[1], bx=s[2], by=s[3], radius=s[4])


def layout(p: Plan, schema_version: str) -> StatesRaceLayout:
    fps = p.fps
    entrants = []
    for code in p.codes:
        body, dark = state_colors(code)
        entrants.append(RaceEntrant(code=code, name=STATE_NAMES[code], color=body, dark=dark))
    legs = []
    for k, leg in enumerate(p.legs):
        c = leg.course
        peg_hits = [
            (round((leg.gate + h.time) * fps), h.index)
            for h in leg.run.hits
            if h.kind == "peg" and h.time <= leg.run.end
        ]
        legs.append(
            RaceLeg(
                index=k,
                start_frame=round(leg.start * fps),
                gate_frame=round(leg.gate * fps),
                end_frame=round(leg.end * fps),
                next_frame=round(leg.next * fps),
                advance=leg.advance,
                entrants=leg.entrants,
                order=[leg.entrants[j] for j in leg.run.order],
                eliminated=[leg.entrants[j] for j in leg.run.eliminated],
                time_up=leg.run.time_up,
                finish_y=c.finish,
                gate=[_segment(s) for s in c.gate],
                segments=[_segment(s) for s in c.caps],
                pegs=[RacePeg(x=x, y=y, radius=rad) for x, y, rad in c.pegs],
                spinners=[
                    RaceSpinner(x=x, y=y, half=h, radius=rad, phase=ph, omega=om)
                    for x, y, h, rad, ph, om in c.spinners
                ],
                peg_hit_frames=[f for f, _ in peg_hits],
                peg_hit_pegs=[i for _, i in peg_hits],
            )
        )
    return StatesRaceLayout(
        schema_version=schema_version,
        world_width=p.box.width,
        world_height=p.box.height,
        ball_radius=p.r,
        entrants=entrants,
        legs=legs,
        winner=p.winner,
        standings=p.standings,
        win_frame=round(p.win_start * fps),
        reset_frame=round(p.reset_start * fps),
    )


def generate(
    codes: list[str], legs: int, timing: Timing, width: int, height: int, schema_version: str
) -> GeneratorOutput:
    p = plan(codes, legs, timing, width, height)
    times = [f / timing.fps for f in range(timing.duration_frames)]
    motion, scene = frames(p, times)
    warnings = [f"leg {k + 1} ran out of time" for k, leg in enumerate(p.legs) if leg.run.time_up]
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        scene=scene.astype(np.float32),
        scene_channels=list(SCENE_CHANNELS),
        events=p.events,
        loop_closure_error=closure(p),
        warnings=warnings,
        layout=layout(p, schema_version),
    )
