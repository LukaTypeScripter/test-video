"""Car survival: which car survives the steel-ball storm?

Two to four cars stand in their own test bays, side on. The same steel balls drop on every car,
from the same sweeping dropper, at the same moments, so the only difference is the car. The balls
get heavier in stages. Every car is a soft body: a frame of point masses and springs that bend
and stay bent, so dents last, windows burst when their frames buckle, and a roof folds under the
pile on it. A car is out when its roof is crushed down to the line set for that Short: its tyres
burst, its bay goes dark and the counter records how many balls it took. The last car standing
wins. Viewers pick a car at the start and stay to see whether it lasts.

The loop is shaped for Shorts:
- hook: the question, every car whole, the first balls falling within half a second;
- build: drops come faster and heavier, dents spread, windows go, health bars fall;
- payoffs: each knockout in slow motion, the last one leaving the survivor;
- release: the whole run rewinds to new cars and an empty counter, so the loop closes on its
  first frame.

The knockouts come from the physics. Each bay runs once with balls falling the whole time; the
crush line is then chosen from those runs so the knockouts fall inside the Short, spaced apart,
and the bays run again with each knocked-out car's drops stopped at its knockout. The car's build
varies a little with the seed, so the winner differs from one Short to the next. The same seed
always gives the same run.

Physics is position-based: every step predicts where the points go, then pulls springs back
toward their lengths and pushes balls, points and floors apart, a few passes per step. World
units, y down, origin at the frame's top left. Slow motion and the rewind are mappings from video
time to simulation time, so the physics itself never changes speed.
"""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.contracts import CarBay, CarBox, CarSurvivalLayout, CarWheel
from invisible_engine.generators.base import GeneratorOutput, Timing

FloatArray = NDArray[np.float64]
IntArray = NDArray[np.int64]
BoolArray = NDArray[np.bool_]

CHANNELS = ["x", "y", "roll", "scale", "state", "glow"]
# One scene object per bay. The first ten channels are the same in every bay.
SCENE_CHANNELS = [
    "count",  # balls dropped on each car so far
    "title",  # the question
    "reveal",  # the survivor card
    "flash",
    "shake",
    "zoom",
    "slow",  # 0 to 1: how slow the motion is
    "rebuild",  # 0 to 1: the rewind label
    "stage",  # 0, 1, 2 ...: how heavy the balls are
    "spout",  # the dropper's offset from the middle of its bay, in world units
    "health",  # 1 for a new car, 0 at the crush line
    "out",  # 1 once the car is knocked out
    "win",  # 1 once the car has won
    "glass0",  # 1 while the front window is whole
    "glass1",  # 1 while the rear window is whole
]

HIDDEN = 0.0
SHOWN = 1.0

GRAVITY = 14.0
NODE_GRAVITY = 0.4 * GRAVITY  # a car's own weight, light so it never sags under it
SUBSTEPS = 5  # physics steps per frame
ITERATIONS = 8  # constraint passes per step
CONTACT_PASSES = (0, 3, 5, 7)  # the passes that also push balls out of the car
MAX_SPEED = 14.0
EDGE_R = 0.035  # half the thickness of a car's skin
FRICTION = 0.08  # share of a touching ball's speed lost per step
NODE_DAMP = 0.02  # share of a car point's speed lost per step: steel, not jelly
YIELD = 0.04  # strain past which a spring bends for good
FRAME_YIELD = 0.06
SHORTEST_SPRING = 0.25  # no spring is crushed below this share of its length
MIN_CABIN = 0.025  # a roof never folds through the beltline: the least gap, as a share of length
STIFF = {"frame": 1.0, "chain": 1.0, "axle": 1.0, "bend": 0.6}
BALL_MASS = 2.2  # a stage-one ball, against 1 for a frame point
FRAME_MASS = 1.0
CABIN_MASS = 1.5
WHEEL_MASS = 3.0
IMPACT_SPEED = 2.0  # the slowest hit on a car that sounds
IMPACT_GAP_S = 0.12
DISSOLVE_S = 0.25  # a ball resting on the floor sinks through the grate this long
SETTLE_S = 2.6  # a ball at rest anywhere dissolves after this long: piles never bury a car
SETTLE_SPEED = 0.6  # slower than this, a touching ball is at rest
WINDOW_BREAK = 0.8  # a window bursts once its frame has lost this share of its area...
WINDOW_HOLD = 20  # ...for this many steps in a row
TYRE_POP_S = 0.15  # after a knockout, the tyres burst...
TYRE_SAG_S = 0.25  # ...and go flat over this long
FLAT_TYRE = 0.72  # a flat tyre's radius, as a share of a full one

# Drops: the same for every bay.
FIRST_DROP_S = 0.3
POP_S = 0.2  # a ball appears at the dropper this long before it is let go
FIRST_GAP = (0.5, 0.62)  # seconds between the first drops, seeded
SHRINK = (0.984, 0.992)  # each gap is this much of the one before, seeded
SHORTEST_GAP = (0.26, 0.32)
SWEEP = 0.36  # the dropper sweeps this share of a car's length either side of the middle
SWEEP_PERIOD = (2.6, 3.6)
CARRY = 0.4
# Stages: (simulation second it starts, ball radius as a share of the first stage's, name)
STAGES = (
    (0.0, 1.0, "STEEL BALLS"),
    (12.0, 1.3, "HEAVIER BALLS"),
    (22.0, 1.65, "HEAVIER BALLS"),
    (32.0, 2.2, "MEGA BALLS"),
)

# The Short's shape.
FIRST_OUT_S = 13.0  # the soonest a car may be knocked out, in simulation seconds
OUT_GAP_S = 4.0  # the least time between knockouts
SURVIVOR_MARGIN_S = 1.5  # the survivor must still stand this long after the last knockout
SLOW = 0.3
SLOW_BEFORE_S = 0.4
SLOW_AFTER_S = 0.5
SLOW_RAMP_S = 0.2
REVEAL_DELAY_S = 1.4  # video seconds from the last knockout to the survivor card
REVEAL_HOLD_S = 4.0
REVEAL_IN_S = 0.35
REVEAL_OUT_S = 0.3
REBUILD_S = 3.0  # the shortest rewind to new cars
GLOW_TAU_S = 0.25
FLASH_TAU_S = 0.12
SHAKE_TAU_S = 0.4
THRESHOLDS = np.round(np.arange(0.42, 0.801, 0.005), 3)  # crush lines to try
ATTEMPTS = 8  # builds to try before giving up
LATE_S = 12.0  # the last knockout should fall in the last this-many seconds it may...
LATE_ATTEMPTS = 5  # ...and builds are retried this often to get one that does


# ---------------------------------------------------------------------------
# The cars
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class CarShape:
    """A side view in shares of the car's length: x from the front, heights above the ground."""

    name: str
    color: str
    dark: str
    clearance: float
    belt: float
    roof: float
    hood: float  # the front's top
    tail: float  # the rear's top
    a0: float  # the windscreen's foot
    a1: float  # the roof's front
    c1: float  # the roof's back
    c0: float  # the rear pillar's foot
    wheels: tuple[float, float]
    wheel_r: float
    stiffness: float  # how hard the roof is to fold, before the seed's variation


SHAPES: dict[str, CarShape] = {
    "hatchback": CarShape(
        "HATCHBACK",
        "#2BD47D",
        "#11683B",
        0.06,
        0.2,
        0.335,
        0.15,
        0.215,
        0.3,
        0.46,
        0.8,
        0.95,
        (0.17, 0.81),
        0.075,
        0.95,
    ),
    "sedan": CarShape(
        "SEDAN",
        "#DDE6F2",
        "#6E7C93",
        0.055,
        0.19,
        0.3,
        0.15,
        0.19,
        0.3,
        0.44,
        0.65,
        0.79,
        (0.17, 0.8),
        0.07,
        1.0,
    ),
    "sports": CarShape(
        "SPORTS CAR",
        "#FFD166",
        "#94650A",
        0.045,
        0.15,
        0.25,
        0.11,
        0.16,
        0.37,
        0.53,
        0.67,
        0.85,
        (0.17, 0.8),
        0.075,
        1.0,
    ),
    "pickup": CarShape(
        "PICKUP",
        "#FF5A5A",
        "#8F1F24",
        0.08,
        0.23,
        0.37,
        0.2,
        0.23,
        0.3,
        0.37,  # a crew cab: a roof long enough to take its share of the balls
        0.6,
        0.63,
        (0.16, 0.79),
        0.085,
        0.8,
    ),
    "suv": CarShape(
        "SUV",
        "#FF8A3D",
        "#8F4310",
        0.08,
        0.24,
        0.39,
        0.2,
        0.245,
        0.27,
        0.39,
        0.89,
        0.96,
        (0.17, 0.8),
        0.085,
        1.1,
    ),
    "minivan": CarShape(
        "MINIVAN",
        "#4D8DFF",
        "#1C3C8C",
        0.06,
        0.21,
        0.4,
        0.17,
        0.22,
        0.18,
        0.33,
        0.92,
        0.98,
        (0.15, 0.82),
        0.072,
        0.85,
    ),
}


@dataclass
class Car:
    """A car's points and springs, in world units, as built: new and at rest."""

    pos: FloatArray  # (n, 2)
    inv_mass: FloatArray  # (n,)
    springs: IntArray  # (m, 2)
    rest: FloatArray  # (m,)
    stiff: FloatArray  # (m,) share of the error each pass corrects
    yield_at: FloatArray  # (m,) strain past which it bends for good; inf never
    outline: list[int]  # the skin, in order around the car
    belt: list[int]  # the beltline under the windows, front to back
    roof: list[int]  # the roof, front to back
    cabin: list[int]  # pillar and roof points: kept above the beltline
    b_pillar: list[int]  # bottom to top
    windows: list[list[int]]  # front, rear
    wheels: list[int]
    wheel_r: float
    front_light: list[int]
    rear_light: list[int]
    doors: list[list[int]]
    length: float

    @property
    def edges(self) -> IntArray:
        ring = np.array(self.outline, dtype=np.int64)
        return np.stack([ring, np.roll(ring, -1)], axis=1)


def _sample(
    a: tuple[float, float], b: tuple[float, float], spacing: float
) -> list[tuple[float, float]]:
    """Points strictly between a and b, about `spacing` apart."""
    length = math.dist(a, b)
    k = max(1, round(length / spacing))
    return [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(1, k)]


def build_car(
    shape: CarShape, length: float, front_x: float, floor_y: float, stiffness: float
) -> Car:
    """A car facing left, its front at front_x, standing on floor_y."""
    cols = max(12, round(1.0 / 0.06) + 1)
    spacing = length / (cols - 1)
    xs = [c / (cols - 1) for c in range(cols)]
    col_a0 = max(round(shape.a0 * (cols - 1)), 1)  # the pillars stand inside the ends
    col_c0 = min(round(shape.c0 * (cols - 1)), cols - 2)
    col_b = min(max(round((shape.a1 + shape.c1) / 2 * (cols - 1)), col_a0 + 2), col_c0 - 2)
    xa0, xc0 = xs[col_a0], xs[col_c0]

    def top_height(x: float) -> float:
        return float(
            np.interp(x, [0.0, xa0, xc0, 1.0], [shape.hood, shape.belt, shape.belt, shape.tail])
        )

    points: list[tuple[float, float]] = []  # (share of length from the front, height share)
    masses: list[float] = []

    def add(x: float, h: float, mass: float) -> int:
        points.append((x, h))
        masses.append(mass)
        return len(points) - 1

    bottom = [add(x, shape.clearance, FRAME_MASS) for x in xs]
    mid = [add(x, (shape.clearance + top_height(x)) / 2, FRAME_MASS) for x in xs]
    top = [add(x, top_height(x), FRAME_MASS) for x in xs]

    share = spacing / length
    a_foot, roof_front = (xa0, shape.belt), (shape.a1, shape.roof)
    roof_back, c_foot = (shape.c1, shape.roof), (xc0, shape.belt)
    a_mid = [add(x, h, CABIN_MASS) for x, h in _sample(a_foot, roof_front, share)]
    r_front = add(*roof_front, CABIN_MASS)
    r_mid = [add(x, h, CABIN_MASS) for x, h in _sample(roof_front, roof_back, share)]
    r_back = add(*roof_back, CABIN_MASS)
    c_mid = [add(x, h, CABIN_MASS) for x, h in _sample(roof_back, c_foot, share)]
    roof = [r_front, *r_mid, r_back]
    chain = [top[col_a0], *a_mid, *roof, *c_mid, top[col_c0]]

    xb = xs[col_b]
    b_top = min(roof, key=lambda i: abs(points[i][0] - xb))
    b_mid = [add(x, h, CABIN_MASS) for x, h in _sample((xb, shape.belt), points[b_top], share)]
    b_pillar = [top[col_b], *b_mid, b_top]

    wheel_nodes = [add(wx, shape.wheel_r, WHEEL_MASS) for wx in shape.wheels]

    springs: list[tuple[int, int]] = []
    kinds: list[str] = []

    def link(i: int, j: int, kind: str) -> None:
        if i != j:
            springs.append((i, j))
            kinds.append(kind)

    for row in (bottom, mid, top):
        for c in range(cols - 1):
            link(row[c], row[c + 1], "frame")
        for c in range(cols - 2):
            link(row[c], row[c + 2], "frame")
    for c in range(cols):
        link(bottom[c], mid[c], "frame")
        link(mid[c], top[c], "frame")
    for c in range(cols - 1):
        link(bottom[c], mid[c + 1], "frame")
        link(mid[c], bottom[c + 1], "frame")
        link(mid[c], top[c + 1], "frame")
        link(top[c], mid[c + 1], "frame")
    for line in (chain, b_pillar):
        for k in range(len(line) - 1):
            link(line[k], line[k + 1], "chain")
        for k in range(len(line) - 2):
            link(line[k], line[k + 2], "bend")
        for k in range(len(line) - 3):
            link(line[k], line[k + 3], "bend")
    # gussets where the pillars meet the beltline and the roof
    for foot, col in ((chain[1], col_a0), (chain[-2], col_c0), (b_pillar[1], col_b)):
        for c in (col - 1, col + 1):
            if 0 <= c < cols:
                link(foot, top[c], "bend")
        link(foot, mid[col], "bend")
    k = roof.index(b_top)
    for j in (k - 1, k + 1):
        if 0 <= j < len(roof):
            link(b_pillar[-2], roof[j], "bend")
    for w, wx in zip(wheel_nodes, shape.wheels, strict=True):
        for c in range(cols):
            if abs(xs[c] - wx) <= 1.6 * share:
                link(w, bottom[c], "axle")
                link(w, mid[c], "axle")

    pos = np.array([(front_x + x * length, floor_y - h * length) for x, h in points])
    pairs = np.array(springs, dtype=np.int64)
    rest = np.linalg.norm(pos[pairs[:, 1]] - pos[pairs[:, 0]], axis=1)
    stiff = np.array([STIFF[k] * (stiffness if k == "bend" else 1.0) for k in kinds])
    stiff = np.clip(stiff, 0.0, 1.0)
    yield_at = np.array(
        [
            YIELD if k in ("bend", "chain") else FRAME_YIELD if k == "frame" else math.inf
            for k in kinds
        ]
    )

    front_window = [top[col_a0], *a_mid, *roof[: roof.index(b_top) + 1], *reversed(b_mid)]
    front_window += [top[c] for c in range(col_b, col_a0, -1)]
    rear_window = [*roof[roof.index(b_top) :], *c_mid, top[col_c0]]
    rear_window += [top[c] for c in range(col_c0 - 1, col_b, -1)]
    rear_window += [top[col_b], *b_mid]
    outline = [*bottom, mid[-1], top[-1]]
    outline += [top[c] for c in range(cols - 2, col_c0, -1)]
    outline += [top[col_c0], *reversed(c_mid), *reversed(roof), *reversed(a_mid), top[col_a0]]
    outline += [top[c] for c in range(col_a0 - 1, -1, -1)]
    outline += [mid[0]]
    return Car(
        pos=pos,
        inv_mass=1.0 / np.array(masses),
        springs=pairs,
        rest=rest,
        stiff=stiff,
        yield_at=yield_at,
        outline=outline,
        belt=[top[c] for c in range(col_a0, col_c0 + 1)],
        roof=roof,
        cabin=[*a_mid, *roof, *c_mid, *b_mid],
        b_pillar=b_pillar,
        windows=[front_window, rear_window],
        wheels=wheel_nodes,
        wheel_r=shape.wheel_r * length,
        front_light=[top[0], mid[0]],
        rear_light=[top[-1], mid[-1]],
        doors=[[bottom[c], mid[c], top[c]] for c in sorted({col_a0, col_b, col_c0})],
        length=length,
    )


def cabin_ratio(car: Car, pos: FloatArray) -> float:
    """How tall the cabin stands, as a share of its height when new."""

    def height(p: FloatArray) -> float:
        belt = p[car.belt]
        order = np.argsort(belt[:, 0])
        roof = p[car.roof]
        under = np.interp(roof[:, 0], belt[order, 0], belt[order, 1])
        return float(np.mean(under - roof[:, 1]))

    return height(pos) / height(car.pos)


def window_area(pos: FloatArray, ring: list[int]) -> float:
    p = pos[ring]
    x, y = p[:, 0], p[:, 1]
    return 0.5 * abs(float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))))


# ---------------------------------------------------------------------------
# The bays and the drops
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Box:
    left: float
    top: float
    right: float
    bottom: float

    @property
    def middle(self) -> float:
        return (self.left + self.right) / 2


@dataclass(frozen=True)
class World:
    width: float
    height: float
    cells: tuple[Box, ...]
    base_r: float  # a stage-one ball's radius

    def car_length(self) -> float:
        return 0.8 * min(c.right - c.left for c in self.cells)

    def floor(self, cell: Box) -> float:
        return cell.bottom - 0.3

    def rail(self, cell: Box) -> float:
        return cell.top + 0.62


def world_for(width_px: int, height_px: int, n: int) -> World:
    if height_px >= width_px:  # portrait: clear of the Shorts buttons and caption
        w = 9.0
        h = w * height_px / width_px
        left, right, top, bottom = 0.3, 7.7, 0.24 * h, 0.8 * h
        gap = 0.22
        cw = (right - left - gap) / 2
        rows = 1 if n <= 2 else 2
        ch = min((bottom - top - gap * (rows - 1)) / rows, 4.3)
        y0 = top + (bottom - top - (ch * rows + gap * (rows - 1))) / 2
        cells = []
        for i in range(n):
            row, col = divmod(i, 2)
            in_row = min(2, n - 2 * row)
            x0 = left + (right - left - (cw * in_row + gap * (in_row - 1))) / 2 + col * (cw + gap)
            y = y0 + row * (ch + gap)
            cells.append(Box(x0, y, x0 + cw, y + ch))
        return World(w, h, tuple(cells), 0.12)
    w = 16.0
    h = w * height_px / width_px
    gap = 0.3
    cw = min((w - 1.0 - gap * (n - 1)) / n, 4.2)
    ch = 0.62 * h
    x0 = (w - (cw * n + gap * (n - 1))) / 2
    top = 0.3 * h
    cells = [Box(x0 + i * (cw + gap), top, x0 + i * (cw + gap) + cw, top + ch) for i in range(n)]
    return World(w, h, tuple(cells), 0.12 * cw / 3.59)


@dataclass(frozen=True)
class Drops:
    """When each ball is let go, how big it is, and where the dropper is at any time."""

    times: tuple[float, ...]
    radii: tuple[float, ...]
    stages: tuple[int, ...]
    reach: float
    period: float

    def x(self, t: float) -> float:
        """The dropper's offset from its bay's middle."""
        return self.reach * math.sin(2 * math.pi * t / self.period)

    def vx(self, t: float) -> float:
        return self.reach * 2 * math.pi / self.period * math.cos(2 * math.pi * t / self.period)


def stage_at(t: float) -> int:
    return max(i for i, (start, _, _) in enumerate(STAGES) if t >= start)


def drops_for(rng: np.random.Generator, world: World, until: float) -> Drops:
    first = float(rng.uniform(*FIRST_GAP))
    shrink = float(rng.uniform(*SHRINK))
    shortest = float(rng.uniform(*SHORTEST_GAP))
    period = float(rng.uniform(*SWEEP_PERIOD))
    times: list[float] = []
    radii: list[float] = []
    stages: list[int] = []
    t, gap = FIRST_DROP_S, first
    while t < until:
        stage = stage_at(t)
        size = STAGES[stage][1]
        times.append(t)
        radii.append(world.base_r * size)
        stages.append(stage)
        t += max(shortest, gap) * math.sqrt(size)  # big balls come a little slower
        gap *= shrink
    return Drops(tuple(times), tuple(radii), tuple(stages), SWEEP * world.car_length(), period)


# ---------------------------------------------------------------------------
# Physics: one bay at a time
# ---------------------------------------------------------------------------


@dataclass
class Impact:
    time: float
    x: float
    y: float
    energy: float  # mass times the square of the approach speed, in stage-one units


@dataclass
class BayRun:
    dt: float
    nodes: NDArray[np.float32]  # (samples, points, 2), every step from time 0
    balls: NDArray[np.float32]  # (samples, slots, 2)
    radius: NDArray[np.float32]  # (samples, slots): 0 for an empty slot
    sink: NDArray[np.float32]  # (samples, slots): 0 to 1 as it sinks into the floor
    roll: NDArray[np.float32]  # (samples, slots)
    wheel: NDArray[np.float32]  # (samples,): the tyres' radius, as a share of a full one
    ratio: FloatArray  # (samples,): cabin height, as a share of new
    slot_of: list[int]  # per drop, its slot, or -1 if it was never let go
    impacts: list[Impact]
    window_break: list[float]  # per window, when it burst, or nan
    slots: int  # how many slots were ever used

    def index(self, t: float) -> tuple[int, float]:
        k = min(max(t / self.dt, 0.0), len(self.ratio) - 1.0)
        i = min(int(k), len(self.ratio) - 2)
        return i, k - i

    def at(
        self, t: float
    ) -> tuple[FloatArray, FloatArray, FloatArray, FloatArray, FloatArray, float]:
        """Points, balls, radii, sink and roll at simulation time t, and the tyres' size."""
        i, u = self.index(t)

        def lerp(a: NDArray[np.float32]) -> FloatArray:
            low: FloatArray = a[i].astype(np.float64)
            high: FloatArray = a[i + 1].astype(np.float64)
            return low + u * (high - low)

        # an empty or newly filled slot jumps rather than sliding between two balls
        r0, r1 = self.radius[i], self.radius[i + 1]
        same = (r0 > 0) & (r1 > 0) & (np.abs(r0 - r1) < 1e-6)
        balls = np.where(
            same[:, None], lerp(self.balls), self.balls[i + (u >= 0.5)].astype(np.float64)
        )
        radius = np.where(same, r0, self.radius[i + (u >= 0.5)]).astype(np.float64)
        return (
            lerp(self.nodes),
            balls,
            radius,
            lerp(self.sink),
            lerp(self.roll),
            float(self.wheel[i] + u * (self.wheel[i + 1] - self.wheel[i])),
        )

    def crossing(self, line: float) -> float:
        """The first simulation time the cabin is crushed below `line`, or inf."""
        below = np.nonzero(self.ratio < line)[0]
        return float(below[0] * self.dt) if len(below) else math.inf


MAX_SLOTS = 96


def _closest_t(p: FloatArray, a: FloatArray, b: FloatArray) -> tuple[FloatArray, FloatArray]:
    """For each point p and segment a-b: the closest point (n, m, 2) and where along it (n, m)."""
    ab = b - a
    denom = np.maximum((ab * ab).sum(-1), 1e-12)
    t = np.clip(((p[:, None, :] - a[None]) * ab[None]).sum(-1) / denom, 0.0, 1.0)
    return a[None] + t[..., None] * ab[None], t


def simulate_bay(
    car: Car,
    cell: Box,
    floor_y: float,
    release_y: float,
    drops: Drops,
    until: float,
    fps: int,
    stop_at: float = math.inf,
    burst_at: float = math.inf,
) -> BayRun:
    """Drops balls on one car until `until`. Drops due after `stop_at` never come; the tyres burst
    at `burst_at`."""
    dt = 1.0 / (fps * SUBSTEPS)
    steps = math.ceil(until / dt)
    n = len(car.pos)
    x = car.pos.copy()
    v = np.zeros_like(x)
    inv = car.inv_mass
    ii, jj = car.springs[:, 0], car.springs[:, 1]
    rest = car.rest.copy()
    rest0 = car.rest.copy()
    counts = np.bincount(np.concatenate([ii, jj]), minlength=n).astype(np.float64)
    edges = car.edges
    ea, eb = edges[:, 0], edges[:, 1]
    wheels = np.array(car.wheels, dtype=np.int64)
    body = np.ones(n, dtype=bool)
    body[wheels] = False
    cabin = np.array(car.cabin, dtype=np.int64)
    belt = np.array(car.belt, dtype=np.int64)
    gap = MIN_CABIN * car.length
    weight = np.full(n, NODE_GRAVITY)
    weight[cabin] = 0.0  # the roof and pillars weigh next to nothing against the frame
    window_area0 = [window_area(car.pos, w) for w in car.windows]

    bp = np.zeros((MAX_SLOTS, 2))
    bv = np.zeros((MAX_SLOTS, 2))
    br = np.zeros(MAX_SLOTS)
    bm = np.ones(MAX_SLOTS)
    broll = np.zeros(MAX_SLOTS)
    floor_time = np.zeros(MAX_SLOTS)
    still_time = np.zeros(MAX_SLOTS)
    last_hit = np.full(MAX_SLOTS, -1.0)
    live = np.zeros(MAX_SLOTS, dtype=bool)
    slot_of = [-1] * len(drops.times)
    used = 0
    released = 0
    impacts: list[Impact] = []
    window_break = [math.nan] * len(car.windows)
    window_strain = [0] * len(car.windows)  # steps in a row a window frame has stayed bent

    out_nodes = np.zeros((steps + 1, n, 2), dtype=np.float32)
    out_balls = np.zeros((steps + 1, MAX_SLOTS, 2), dtype=np.float32)
    out_r = np.zeros((steps + 1, MAX_SLOTS), dtype=np.float32)
    out_sink = np.zeros((steps + 1, MAX_SLOTS), dtype=np.float32)
    out_roll = np.zeros((steps + 1, MAX_SLOTS), dtype=np.float32)
    out_wheel = np.ones(steps + 1, dtype=np.float32)
    ratio = np.ones(steps + 1)
    out_nodes[0] = x
    bp[:] = (cell.middle, release_y)
    out_balls[0] = bp

    def record(k: int, wheel: float) -> None:
        out_nodes[k] = x
        out_balls[k] = bp
        out_r[k] = np.where(live, br, 0.0)
        settling = (still_time - (SETTLE_S - DISSOLVE_S)) / DISSOLVE_S
        out_sink[k] = np.clip(np.maximum(floor_time / DISSOLVE_S, settling), 0.0, 1.0)
        out_roll[k] = broll
        out_wheel[k] = wheel
        ratio[k] = cabin_ratio(car, x)

    for step in range(steps):
        clock = (step + 1) * dt
        while released < len(drops.times) and drops.times[released] <= clock:
            if drops.times[released] <= stop_at:
                free = np.nonzero(~live)[0]
                if len(free) == 0:
                    raise RuntimeError("more balls in a bay than it has slots for")
                s = int(free[0])
                t0 = drops.times[released]
                bp[s] = (cell.middle + drops.x(t0), release_y)
                bv[s] = (CARRY * drops.vx(t0), 0.0)
                br[s] = drops.radii[released]
                bm[s] = BALL_MASS * (drops.radii[released] / drops.radii[0]) ** 2
                floor_time[s] = 0.0
                still_time[s] = 0.0
                last_hit[s] = -1.0
                live[s] = True
                slot_of[released] = s
                used = max(used, s + 1)
            released += 1

        wheel = 1.0
        if clock >= burst_at + TYRE_POP_S:
            u = min((clock - burst_at - TYRE_POP_S) / TYRE_SAG_S, 1.0)
            wheel = 1.0 - (1.0 - FLAT_TYRE) * (u * u * (3.0 - 2.0 * u))
        wr = car.wheel_r * wheel

        v_before = bv.copy()
        v[:, 1] += weight * dt
        bv[live, 1] += GRAVITY * dt
        for arr in (v, bv):
            speed = np.hypot(arr[:, 0], arr[:, 1])
            arr *= np.minimum(1.0, MAX_SPEED / np.maximum(speed, 1e-9))[:, None]
        x_prev = x.copy()
        bp_prev = bp.copy()
        x += v * dt
        bp[live] += bv[live] * dt
        idx = np.nonzero(live)[0]
        touching = np.zeros(MAX_SLOTS, dtype=bool)
        on_floor = np.zeros(MAX_SLOTS, dtype=bool)

        for it in range(ITERATIONS):
            # springs
            d = x[jj] - x[ii]
            length = np.maximum(np.sqrt((d * d).sum(-1)), 1e-9)
            nrm = d / length[:, None]
            w = inv[ii] + inv[jj]
            corr = (car.stiff * (length - rest) / w)[:, None] * nrm
            acc = np.zeros_like(x)
            np.add.at(acc, ii, inv[ii][:, None] * corr)
            np.add.at(acc, jj, -inv[jj][:, None] * corr)
            x += 1.5 * acc / np.maximum(counts, 1.0)[:, None]

            if it in CONTACT_PASSES and len(idx):
                p = bp[idx]
                r = br[idx]
                wb = 1.0 / bm[idx]
                # balls against the car's skin
                q, t = _closest_t(p, x[ea], x[eb])
                dd = p[:, None, :] - q
                dist = np.sqrt((dd * dd).sum(-1))
                depth = r[:, None] + EDGE_R - dist
                k = np.argmax(depth, axis=1)
                rows = np.arange(len(idx))
                deep = depth[rows, k]
                hit = deep > 0.0
                if hit.any():
                    hb = rows[hit]
                    he = k[hit]
                    ht = t[hb, he]
                    hd = np.maximum(dist[hb, he], 1e-9)
                    hn = dd[hb, he] / hd[:, None]
                    ia, ib = ea[he], eb[he]
                    denom = wb[hb] + inv[ia] * (1 - ht) ** 2 + inv[ib] * ht**2
                    s_ = deep[hit] / denom
                    if it == 0:
                        approach = -(v_before[idx[hb]] * hn).sum(-1)
                        for m, slot in enumerate(idx[hb]):
                            sp = float(approach[m])
                            if sp > IMPACT_SPEED and clock - last_hit[slot] > IMPACT_GAP_S:
                                last_hit[slot] = clock
                                impacts.append(
                                    Impact(
                                        clock,
                                        float(p[hb[m], 0]),
                                        float(p[hb[m], 1]),
                                        float(bm[slot] / BALL_MASS * sp * sp),
                                    )
                                )
                    bp[idx[hb]] += (wb[hb] * s_)[:, None] * hn
                    np.add.at(x, ia, -(inv[ia] * (1 - ht) * s_)[:, None] * hn)
                    np.add.at(x, ib, -(inv[ib] * ht * s_)[:, None] * hn)
                    touching[idx[hb]] = True
                    p = bp[idx]
                # balls against the wheels
                for wn in wheels:
                    dd = p - x[wn]
                    dist = np.sqrt((dd * dd).sum(-1))
                    depth = r + wr - dist
                    hitw = depth > 0.0
                    if hitw.any():
                        hn = dd[hitw] / np.maximum(dist[hitw], 1e-9)[:, None]
                        s_ = depth[hitw] / (wb[hitw] + inv[wn])
                        bp[idx[hitw]] += (wb[hitw] * s_)[:, None] * hn
                        x[wn] -= inv[wn] * (s_ @ hn)
                        touching[idx[hitw]] = True
                        p = bp[idx]
                # balls against each other
                if len(idx) > 1:
                    dd = p[None, :, :] - p[:, None, :]
                    dist = np.sqrt((dd * dd).sum(-1))
                    overlap = r[:, None] + r[None, :] - dist
                    a_, b_ = np.nonzero(np.triu(overlap > 0.0, k=1))
                    if len(a_):
                        hn = dd[a_, b_] / np.maximum(dist[a_, b_], 1e-9)[:, None]
                        s_ = overlap[a_, b_] / (wb[a_] + wb[b_])
                        np.add.at(bp, idx[a_], -(wb[a_] * s_)[:, None] * hn)
                        np.add.at(bp, idx[b_], (wb[b_] * s_)[:, None] * hn)
                        touching[idx[a_]] = True
                        touching[idx[b_]] = True
                # the bay's walls and floor
                bp[idx, 0] = np.clip(bp[idx, 0], cell.left + br[idx], cell.right - br[idx])
                low = bp[idx, 1] > floor_y - br[idx]
                bp[idx[low], 1] = floor_y - br[idx[low]]
                on_floor[idx[low]] = True
                touching[idx[low]] = True

            # the car on the floor: points and tyres hold where they touch
            ground = body & (x[:, 1] > floor_y - 0.005)
            x[ground, 1] = floor_y - 0.005
            x[ground, 0] = x_prev[ground, 0]
            tyre = x[wheels, 1] > floor_y - wr
            x[wheels[tyre], 1] = floor_y - wr
            x[wheels[tyre], 0] = x_prev[wheels[tyre], 0]
            # a roof never folds through the beltline
            bl = x[belt]
            order = np.argsort(bl[:, 0])
            under = np.interp(x[cabin, 0], bl[order, 0], bl[order, 1]) - gap
            sunk = x[cabin, 1] > under
            x[cabin[sunk], 1] = under[sunk]

        v = (x - x_prev) / dt * (1.0 - NODE_DAMP)
        bv[live] = (bp[live] - bp_prev[live]) / dt
        bv[touching & live] *= 1.0 - FRICTION
        broll[live] += bv[live, 0] * dt / np.maximum(br[live], 1e-9)

        # springs bent too far stay bent
        d = x[jj] - x[ii]
        length = np.sqrt((d * d).sum(-1))
        short = length < rest * (1.0 - car.yield_at)
        rest[short] = length[short] / (1.0 - car.yield_at[short])
        long = length > rest * (1.0 + car.yield_at)
        rest[long] = length[long] / (1.0 + car.yield_at[long])
        rest = np.maximum(rest, SHORTEST_SPRING * rest0)

        # balls resting on the grate sink through it
        floor_time[live & on_floor] += dt
        floor_time[live & ~on_floor] = np.maximum(floor_time[live & ~on_floor] - dt, 0.0)
        resting = live & touching & (np.hypot(bv[:, 0], bv[:, 1]) < SETTLE_SPEED)
        still_time[resting] += dt
        still_time[live & ~resting] = np.maximum(still_time[live & ~resting] - 2 * dt, 0.0)
        gone = live & ((floor_time >= DISSOLVE_S) | (still_time >= SETTLE_S))
        live[gone] = False
        bv[gone] = 0.0
        floor_time[gone] = 0.0
        still_time[gone] = 0.0

        for wi, ring in enumerate(car.windows):  # a bend that lasts, not one hit's shudder
            bent = window_area(x, ring) < WINDOW_BREAK * window_area0[wi]
            window_strain[wi] = window_strain[wi] + 1 if bent else 0
            if math.isnan(window_break[wi]) and window_strain[wi] >= WINDOW_HOLD:
                window_break[wi] = clock
        record(step + 1, wheel)

    return BayRun(
        dt=dt,
        nodes=out_nodes,
        balls=out_balls,
        radius=out_r,
        sink=out_sink,
        roll=out_roll,
        wheel=out_wheel,
        ratio=ratio,
        slot_of=slot_of,
        impacts=impacts,
        window_break=window_break,
        slots=max(used, 1),
    )


# ---------------------------------------------------------------------------
# Choosing the crush line, and slow motion
# ---------------------------------------------------------------------------


def _smooth(u: float) -> float:
    u = min(max(u, 0.0), 1.0)
    return u * u * (3.0 - 2.0 * u)


def speed_at(s: float, outs: list[float]) -> float:
    """How fast the simulation runs at simulation time s: 1, or SLOW around each knockout."""
    slowest = 0.0
    for t_out in outs:
        start, end = t_out - SLOW_BEFORE_S, t_out + SLOW_AFTER_S
        if s < start:
            u = _smooth((s - (start - SLOW_RAMP_S)) / SLOW_RAMP_S)
        elif s <= end:
            u = 1.0
        else:
            u = 1.0 - _smooth((s - end) / SLOW_RAMP_S)
        slowest = max(slowest, u)
    return 1.0 - (1.0 - SLOW) * slowest


def slow_extra(dt: float) -> float:
    """Video seconds one knockout's slow motion adds."""
    t_out = 10.0
    grid = np.arange(t_out - SLOW_BEFORE_S - SLOW_RAMP_S, t_out + SLOW_AFTER_S + SLOW_RAMP_S, dt)
    return float(sum(dt / speed_at(float(s), [t_out]) - dt for s in grid))


@dataclass(frozen=True)
class Choice:
    line: float
    outs: list[float]  # per bay, when it is knocked out; inf for the survivor
    winner: int


def choose_line(trials: list[BayRun], latest: float) -> Choice | None:
    """The crush line that spaces the knockouts best inside [FIRST_OUT_S, latest], with the survivor
    still standing a while after the last one. None if no line does."""
    best: Choice | None = None
    best_score = -math.inf
    for line in THRESHOLDS:
        times = [run.crossing(float(line)) for run in trials]
        order = sorted(range(len(trials)), key=lambda k: times[k])
        knocked = [times[k] for k in order[:-1]]
        survivor = order[-1]
        if not all(math.isfinite(t) for t in knocked) or knocked[0] < FIRST_OUT_S:
            continue
        gaps = [b - a for a, b in itertools.pairwise(knocked)]
        if any(g < OUT_GAP_S for g in gaps) or knocked[-1] > latest:
            continue
        if times[survivor] < knocked[-1] + SURVIVOR_MARGIN_S:
            continue
        score = min(gaps, default=OUT_GAP_S) + knocked[-1]  # spaced out, and the last one late
        if score > best_score:
            outs = [math.inf if k == survivor else times[k] for k in range(len(trials))]
            best, best_score = Choice(float(line), outs, survivor), score
    return best


# ---------------------------------------------------------------------------
# The plan: everything the frames, sound and layout need
# ---------------------------------------------------------------------------


@dataclass
class Plan:
    world: World
    kinds: list[str]
    fps: int
    duration: float  # video seconds
    drops: Drops
    cars: list[Car]
    runs: list[BayRun]
    line: float
    outs: list[float]
    winner: int
    sim_grid: FloatArray = field(default_factory=lambda: np.zeros(0))
    video_grid: FloatArray = field(default_factory=lambda: np.zeros(0))

    @property
    def knocked(self) -> list[float]:
        return sorted(t for t in self.outs if math.isfinite(t))

    @property
    def last_out(self) -> float:
        return self.knocked[-1]

    @property
    def order(self) -> list[int]:
        return sorted(range(len(self.outs)), key=lambda k: self.outs[k])

    @property
    def rebuild(self) -> float:
        """Video time the rewind starts: once the survivor card has been read. An early finish
        rewinds for longer instead of standing still."""
        read = self.video(self.last_out) + REVEAL_DELAY_S + REVEAL_HOLD_S
        return min(self.duration - REBUILD_S, read)

    @property
    def rebuild_sim(self) -> float:
        return self.forward(self.rebuild)

    def forward(self, t: float) -> float:
        return float(np.interp(t, self.video_grid, self.sim_grid))

    def sim(self, t: float) -> float:
        """Simulation time at video time t: forward, then rewinding to 0 at the end."""
        if t <= self.rebuild:
            return self.forward(t)
        u = (t - self.rebuild) / (self.duration - self.rebuild)
        return self.rebuild_sim * (1.0 - _smooth(u))

    def video(self, s: float) -> float:
        """Video time at simulation time s, on the way forward."""
        return float(np.interp(s, self.sim_grid, self.video_grid))

    @property
    def reveal(self) -> float:
        return min(self.video(self.last_out) + REVEAL_DELAY_S, self.rebuild - REVEAL_HOLD_S)

    def stop(self, k: int) -> float:
        """When bay k's drops stop."""
        return self.outs[k] if math.isfinite(self.outs[k]) else self.last_out

    def dropped(self, s: float, until: float) -> int:
        """Balls let go by simulation time s, counting none due after `until`."""
        return int(np.searchsorted(np.array(self.drops.times), min(s, until), side="right"))


def _timeline(duration: float, fps: int, outs: list[float]) -> tuple[FloatArray, FloatArray]:
    dt = 1.0 / (fps * SUBSTEPS)
    knocked = [t for t in outs if math.isfinite(t)]
    grid = np.arange(0.0, duration + 2.0, dt)
    rate = np.array([speed_at(float(s), knocked) for s in grid])
    return grid, np.concatenate([[0.0], np.cumsum(dt / rate[:-1])])


def plan(kinds: list[str], timing: Timing, width: int, height: int) -> Plan:
    if len(set(kinds)) != len(kinds):
        raise ValueError("each kind of car stands in one bay at most")
    if not 2 <= len(kinds) <= 4:
        raise ValueError("car survival needs two to four cars")
    duration = timing.duration_frames / timing.fps
    world = world_for(width, height, len(kinds))
    dt = 1.0 / (timing.fps * SUBSTEPS)
    latest = (
        duration
        - REBUILD_S
        - REVEAL_HOLD_S
        - REVEAL_DELAY_S
        - (len(kinds) - 1) * slow_extra(dt)
        - 0.2
    )
    if latest < FIRST_OUT_S + (len(kinds) - 2) * OUT_GAP_S:
        raise ValueError(f"a {duration:g} s Short is too short for {len(kinds)} cars")
    rng = np.random.default_rng(timing.seed)
    length = world.car_length()
    floors = [world.floor(c) for c in world.cells]
    release = [world.rail(c) + 0.3 for c in world.cells]
    fallback: Plan | None = None
    for attempt in range(ATTEMPTS):
        # a new drop pattern and new builds each try: some patterns crush every car early
        drops = drops_for(rng, world, duration + 2.0)
        builds = rng.uniform(0.85, 1.15, size=len(kinds))
        cars = [
            build_car(
                SHAPES[kind],
                length,
                cell.middle - length / 2,
                floors[k],
                SHAPES[kind].stiffness * float(builds[k]),
            )
            for k, (kind, cell) in enumerate(zip(kinds, world.cells, strict=True))
        ]
        horizon = latest + SURVIVOR_MARGIN_S + 0.5
        trials = [
            simulate_bay(car, cell, floors[k], release[k], drops, horizon, timing.fps)
            for k, (car, cell) in enumerate(zip(cars, world.cells, strict=True))
        ]
        choice = choose_line(trials, latest)
        if choice is None:
            continue
        p = Plan(
            world,
            kinds,
            timing.fps,
            duration,
            drops,
            cars,
            [],
            choice.line,
            choice.outs,
            choice.winner,
        )
        p.sim_grid, p.video_grid = _timeline(duration, timing.fps, choice.outs)
        until = p.rebuild_sim + 2 * dt
        runs = [
            simulate_bay(
                car,
                cell,
                floors[k],
                release[k],
                drops,
                until,
                timing.fps,
                stop_at=p.stop(k),
                burst_at=choice.outs[k],
            )
            for k, (car, cell) in enumerate(zip(cars, world.cells, strict=True))
        ]
        same = all(
            abs(runs[k].crossing(choice.line) - choice.outs[k]) < 1e-9
            for k in range(len(kinds))
            if k != choice.winner
        )
        if same and math.isinf(runs[choice.winner].crossing(choice.line)):
            p.runs = runs
            if p.last_out >= latest - LATE_S or attempt + 1 >= LATE_ATTEMPTS:
                return p if fallback is None or p.last_out >= fallback.last_out else fallback
            if fallback is None or p.last_out > fallback.last_out:
                fallback = p
    if fallback is not None:
        return fallback
    raise RuntimeError("no build of these cars gave knockouts that fit the Short; try another seed")


# ---------------------------------------------------------------------------
# Frames
# ---------------------------------------------------------------------------


def _pulse(t: float, times: list[float], tau: float) -> float:
    return max((math.exp(-(t - x) / tau) for x in times if 0.0 <= t - x < 8 * tau), default=0.0)


@dataclass(frozen=True)
class Slots:
    node_start: list[int]
    slot_start: list[int]
    total: int


def slots_for(p: Plan) -> Slots:
    nodes, slots = [], []
    at = 0
    for car, run in zip(p.cars, p.runs, strict=True):
        nodes.append(at)
        at += len(car.pos)
        slots.append(at)
        at += run.slots
    return Slots(nodes, slots, at)


def _cues(p: Plan) -> tuple[list[float], list[float]]:
    """Video times of the knockouts, and of the hits big enough to shake the frame."""
    knocks = [p.video(t) for t in p.knocked]
    big = [
        p.video(i.time)
        for run in p.runs
        for i in run.impacts
        if i.energy > 60.0 and i.time <= p.rebuild_sim
    ]
    return knocks, big


def _scene(p: Plan, t: float, s: float, knocks: list[float], big: list[float]) -> FloatArray:
    rows = np.zeros((len(p.kinds), len(SCENE_CHANNELS)))
    reveal = _smooth((t - p.reveal) / REVEAL_IN_S) * (
        1.0 - _smooth((t - (p.rebuild - REVEAL_OUT_S)) / REVEAL_OUT_S)
    )
    rewinding = t > p.rebuild
    speed = 1.0 if rewinding else speed_at(s, p.knocked)
    slow = (1.0 - speed) / (1.0 - SLOW)
    stages = [p.video(start) for start, _, _ in STAGES[1:] if start <= p.last_out]
    flash = max(_pulse(t, knocks, FLASH_TAU_S), 0.35 * _pulse(t, stages, 0.15))
    shake = max(_pulse(t, knocks, SHAKE_TAU_S), 0.2 * _pulse(t, big, 0.1))
    rebuild = _smooth((t - p.rebuild) / 0.3) * (1.0 - _smooth((t - (p.duration - 0.45)) / 0.4))
    v_last = p.video(p.last_out)
    if rewinding:
        home = _smooth((t - p.rebuild) / (p.duration - p.rebuild))
    else:
        home = 1.0 - _smooth((t - v_last) / 1.2)
    common = [
        float(p.dropped(s, p.last_out)),
        1.0 - 0.55 * reveal,
        reveal,
        flash,
        shake,
        1.0 + 0.045 * slow,
        slow,
        rebuild,
        float(stage_at(min(s, p.last_out))),
        p.drops.x(s) * home,
    ]
    for k, run in enumerate(p.runs):
        i, u = run.index(s)
        ratio = float(run.ratio[i] + u * (run.ratio[i + 1] - run.ratio[i]))
        health = min(max((ratio - p.line) / (1.0 - p.line), 0.0), 1.0)
        out = 1.0 if math.isfinite(p.outs[k]) and s >= p.outs[k] else 0.0
        win = 0.0
        if k == p.winner:
            win = _smooth((t - v_last - 0.2) / 0.4) * (1.0 - _smooth((t - p.rebuild) / 0.4))
        glass = [0.0 if math.isfinite(b) and s >= b else 1.0 for b in run.window_break]
        rows[k] = [*common, health, out, win, *glass]
    return rows


def frames(p: Plan, times: list[float]) -> tuple[FloatArray, FloatArray]:
    layout = slots_for(p)
    motion = np.zeros((len(times), layout.total, len(CHANNELS)))
    scene = np.zeros((len(times), len(p.kinds), len(SCENE_CHANNELS)))
    knocks, big = _cues(p)
    base = p.world.base_r
    for f, t in enumerate(times):
        s = p.sim(t)
        for k, (car, run) in enumerate(zip(p.cars, p.runs, strict=True)):
            nodes, balls, radius, sink, roll, wheel = run.at(s)
            a = layout.node_start[k]
            n = len(car.pos)
            motion[f, a : a + n, 0:2] = nodes
            motion[f, a : a + n, 3] = 1.0
            motion[f, a + np.array(car.wheels), 3] = wheel
            motion[f, a : a + n, 4] = SHOWN
            b = layout.slot_start[k]
            m = run.slots
            shown = radius[:m] > 0.0
            cell = p.world.cells[k]
            parked = np.array([cell.middle, p.world.rail(cell) + 0.3])
            motion[f, b : b + m, 0:2] = np.where(shown[:, None], balls[:m], parked)
            motion[f, b : b + m, 2] = np.where(shown, roll[:m], 0.0)
            motion[f, b : b + m, 3] = np.where(shown, radius[:m] / base * (1.0 - sink[:m]), 0.0)
            motion[f, b : b + m, 4] = np.where(shown, SHOWN, HIDDEN)
        scene[f] = _scene(p, t, s, knocks, big)
    return motion, scene


def closure(p: Plan) -> float:
    """How far the loop's end is from its first frame."""
    motion, scene = frames(p, [0.0, p.duration])
    return float(max(np.abs(motion[1] - motion[0]).max(), np.abs(scene[1] - scene[0]).max()))


# ---------------------------------------------------------------------------
# Sound
# ---------------------------------------------------------------------------


def _events(p: Plan) -> list[Event]:
    events: list[Event] = []
    width = p.world.width

    def add(t: float, kind: str, value: float, gain: float, x: float | None = None) -> None:
        pan = 0.0 if x is None else 0.7 * (2.0 * x / width - 1.0)
        if 0.0 <= t < p.duration:
            events.append(
                Event(t * p.fps, kind, value, min(gain, 1.0), max(-1.0, min(1.0, pan)))  # type: ignore[arg-type]
            )

    for e, t0 in enumerate(p.drops.times):  # a soft pop as each ball is let go
        if t0 > p.last_out:
            break
        add(p.video(t0), "pop", 0.2 + 0.2 * p.drops.stages[e], 0.06)
    for k, run in enumerate(p.runs):  # hits on the car, a few at a time
        cell = p.world.cells[k]
        last = -1.0
        for impact in run.impacts:
            if impact.time > p.rebuild_sim or impact.time - last < 0.05:
                continue
            last = impact.time
            loud = min(impact.energy / 120.0, 1.0)
            add(p.video(impact.time), "click", 0.35 + 0.15 * k, 0.05 + 0.3 * loud, cell.middle)
        for b in run.window_break:
            if math.isfinite(b) and b <= p.rebuild_sim:
                add(p.video(b), "shatter", 0.55, 0.35, cell.middle)
    for start, _, _ in STAGES[1:]:  # each stage of heavier balls
        if start <= p.last_out:
            add(p.video(start), "pop", 0.95, 0.3)
            add(p.video(start), "tick", 0.9, 0.25)
    for k, t_out in enumerate(p.outs):  # knockouts
        if not math.isfinite(t_out):
            continue
        cell = p.world.cells[k]
        when = p.video(t_out)
        if when >= SWELL_SECONDS:
            add(when, "swell", 0.0, 0.4)
        add(when, "shatter", 0.9, 0.45, cell.middle)
        add(when, "click", 1.0, 0.3, cell.middle)
        burst = p.video(t_out + TYRE_POP_S)
        add(burst, "pop", 0.05, 0.5, cell.middle - 0.3)
        add(burst + 0.06, "pop", 0.08, 0.45, cell.middle + 0.3)
    add(p.reveal, "chime", 0.0, 0.7)
    ticks = max(int((p.duration - p.rebuild - 0.4) / 0.32), 2)
    for i in range(ticks):  # the rewind, rising
        add(p.rebuild + 0.32 * i, "tick", 0.3 + 0.7 * i / (ticks - 1), 0.16)
    events.sort(key=lambda e: e.frame)
    return events


# ---------------------------------------------------------------------------
# Layout and output
# ---------------------------------------------------------------------------


def layout(p: Plan, schema_version: str) -> CarSurvivalLayout:
    def frame(t: float) -> int:
        """The first frame at or after t: the frame the scene first shows it on."""
        return max(0, math.ceil(t * p.fps - 1e-6))

    slots = slots_for(p)
    bays = []
    for k, (kind, car, run) in enumerate(zip(p.kinds, p.cars, p.runs, strict=True)):
        a = slots.node_start[k]
        shape = SHAPES[kind]
        cell = p.world.cells[k]
        t_out = p.outs[k]

        def at(nodes: list[int], base: int = a) -> list[int]:
            return [base + i for i in nodes]

        bays.append(
            CarBay(
                car=kind,
                name=shape.name,
                color=shape.color,
                dark=shape.dark,
                cell=CarBox(left=cell.left, top=cell.top, right=cell.right, bottom=cell.bottom),
                floor_y=p.world.floor(cell),
                rail_y=p.world.rail(cell),
                node_start=a,
                node_count=len(car.pos),
                outline=at(car.outline),
                belt=at(car.belt),
                b_pillar=at(car.b_pillar),
                windows=[at(w) for w in car.windows],
                wheels=[CarWheel(node=a + w, radius=car.wheel_r) for w in car.wheels],
                front_light=at(car.front_light),
                rear_light=at(car.rear_light),
                doors=[at(d) for d in car.doors],
                slot_start=slots.slot_start[k],
                slot_count=run.slots,
                out_frame=frame(p.video(t_out)) if math.isfinite(t_out) else -1,
                out_count=p.dropped(p.stop(k), p.stop(k)),
                window_break_frames=[
                    frame(p.video(b)) if math.isfinite(b) and b <= p.rebuild_sim else -1
                    for b in run.window_break
                ],
            )
        )
    knocked = p.knocked
    return CarSurvivalLayout(
        schema_version=schema_version,
        world_width=p.world.width,
        world_height=p.world.height,
        base_ball_radius=p.world.base_r,
        bays=bays,
        crush_line=p.line,
        winner=p.winner,
        order=p.order,
        drop_frames=[frame(p.video(t)) for t in p.drops.times if t <= p.last_out],
        stage_frames=[frame(p.video(start)) for start, _, _ in STAGES if start <= p.last_out],
        stage_names=[name for start, _, name in STAGES if start <= p.last_out],
        slow_from=[frame(p.video(t - SLOW_BEFORE_S - SLOW_RAMP_S)) for t in knocked],
        slow_to=[frame(p.video(t + SLOW_AFTER_S + SLOW_RAMP_S)) for t in knocked],
        reveal_frame=frame(p.reveal),
        rebuild_frame=frame(p.rebuild),
    )


def generate(
    kinds: list[str], timing: Timing, width: int, height: int, schema_version: str
) -> GeneratorOutput:
    p = plan(kinds, timing, width, height)
    times = [f / timing.fps for f in range(timing.duration_frames)]
    motion, scene = frames(p, times)
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        scene=scene.astype(np.float32),
        scene_channels=list(SCENE_CHANNELS),
        events=_events(p),
        loop_closure_error=closure(p),
        warnings=[],
        layout=layout(p, schema_version),
    )
