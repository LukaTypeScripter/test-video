"""Glass count: how many marbles until the glass breaks?

State marbles drop one at a time from a dropper sliding over a jar whose floor is a pane of glass.
Every hard hit cracks the pane where it lands: a marble landing on the glass hits it directly, one
landing on the pile hits it through the marbles below, and the more marbles already lie on it, the
harder every hit bears on the glass. A counter of the marbles that have landed and the glass's
strength stay on screen under the question, so viewers guess a number and stay to check it.

The loop is shaped for Shorts:
- hook: the question, the counter at 0 and the first marble falling within half a second;
- build: drops come faster, the pile grows, cracks spread where marbles hit, the strength falls;
- payoff: the marble that breaks it falls in slow motion, the pane shatters and the pile pours
  through; the count is revealed with the marble that did it;
- release: the glass mends and the counter returns to 0, so the loop closes on its first frame.

The count comes from the physics: which marbles land where, and how hard, decides how much of the
glass each landing takes. The glass's strength is then set from the run so that it gives way on
one landing inside the time the Short has for it, the landing in that time that took the largest
share of what was left. The drop pace and the dropper's sweep are seeded, so the number differs
from one Short to the next. The same seed always gives the same count.

Physics runs at a fixed step in world units, y down, origin at the frame's top left. Marbles are
discs; the jar's sides and the pane are capsules. Slow motion is a mapping from video time to
simulation time, so the physics itself never changes speed.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.contracts import GlassCountLayout, RaceEntrant, RaceSegment
from invisible_engine.generators.base import GeneratorOutput, Timing
from invisible_engine.generators.states_race import STATE_NAMES, state_colors

FloatArray = NDArray[np.float64]

CHANNELS = ["x", "y", "roll", "scale", "state", "glow"]
SCENE_CHANNELS = [
    "count",  # marbles landed
    "strength",  # 1 for whole glass, 0 when it breaks
    "title",  # the question
    "reveal",  # the answer card
    "flash",
    "shake",
    "zoom",
    "slow",  # 0 to 1: how slow the motion is
    "pane",  # 1 while the pane is whole; 0 once broken, back to 1 as it mends
    "spout",  # the dropper's x, in world units
]

# Marble states, as the scene draws them.
WAITING = 0.0  # not dropped yet, or gone
IN_PLAY = 1.0
BREAKER = 2.0  # the marble that broke the glass

GRAVITY = 14.0
SUBSTEPS = 8  # physics steps per frame
ITERATIONS = 6  # contact passes per step: a pile needs several to stand
MAX_SPEED = 14.0
RESTITUTION_WALL = 0.25
RESTITUTION_GLASS = 0.2
RESTITUTION_BALL = 0.15
FRICTION = 0.01  # share of the sliding speed lost per step in contact
REST_SPEED = 0.5  # a marble in contact and slower than this is settling
REST_DAMP = 0.15  # share of a settling marble's speed lost per step
BALL_R = 0.36  # big enough that every flag reads at a glance
WALL_R = 0.08
PANE_R = 0.24  # half the pane's thickness
HIT_SPEED = 1.0  # the slowest impact that sounds
CRACK_SPEED = 1.4  # the slowest impact that cracks the glass
V_REF = 8.0  # an impact this fast takes one unit of the glass's strength, before load
LOAD = 0.05  # each marble already on the glass makes a hit bear this much harder
THROUGH_PILE = 0.55  # the share of a landing on the pile that reaches the glass
CRACK_GAP_S = 0.12  # one crack per marble in this long
SWEEP = 0.34  # how far the dropper sweeps either side, as a share of the jar's inside
SWEEP_PERIOD = (3.2, 4.6)  # seconds per sweep, seeded
CARRY = 0.45  # share of the dropper's speed a marble keeps as it is let go

POP_S = 0.25  # a marble appears at the dropper this long before it is let go
FIRST_DROP_S = 0.35
FIRST_GAP = (1.3, 2.1)  # seconds between the first drops, seeded
SHRINK = (0.96, 0.985)  # each gap is this much of the one before, seeded
SHORTEST_GAP = (0.8, 1.6)  # seeded
AFTER_BREAK_S = 8.5  # video seconds the Short keeps after the break: the pour, the answer, the mend
BREAK_SPREAD_S = 3.0  # how early before that the glass may give, so the count is the physics' own
SHORTEST_BUILD_S = 10.0  # the least time marbles drop before the glass may break
SLOW = 0.28  # slow motion's speed
SLOW_BEFORE_S = 0.5  # simulation seconds of full slow motion before the breaking landing
SLOW_AFTER_S = 0.4
SLOW_RAMP_S = 0.2
POUR_S = 2.6  # simulation seconds after the break the pile has to pour out
REVEAL_DELAY_S = (
    1.2  # the soonest the answer shows after the break; it waits for the pile to pour out
)
REVEAL_HOLD_S = 4.0  # the least time the answer stays up before the glass mends
REVEAL_IN_S = 0.35
REVEAL_OUT_S = 0.3
MEND_S = 1.3  # the glass mends and the counter returns to 0
SPOUT_HOME_S = 1.2  # the dropper glides back to the middle after the break
GLOW_TAU_S = 0.3
FLASH_TAU_S = 0.12
SHAKE_TAU_S = 0.45


# ---------------------------------------------------------------------------
# The jar
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Jar:
    width: float
    height: float
    left: float  # the side walls' centre lines
    right: float
    top: float  # the walls' top
    pane_y: float  # the pane's centre line
    spout_y: float

    @property
    def middle(self) -> float:
        return (self.left + self.right) / 2

    @property
    def inside(self) -> float:
        return self.right - self.left - 2 * WALL_R


def jar_for(width_px: int, height_px: int) -> Jar:
    if height_px >= width_px:  # portrait: clear of the Shorts buttons and caption
        w = 9.0
        h = w * height_px / width_px
        return Jar(w, h, 0.07 * w, 0.83 * w, 0.35 * h, 0.715 * h, 0.29 * h)
    w = 16.0
    h = w * height_px / width_px
    return Jar(w, h, 0.31 * w, 0.69 * w, 0.26 * h, 0.84 * h, 0.17 * h)


def walls(jar: Jar) -> FloatArray:
    """The jar's sides as capsules: (ax, ay, bx, by, radius)."""
    return np.array(
        [
            (jar.left, jar.top, jar.left, jar.pane_y, WALL_R),
            (jar.right, jar.top, jar.right, jar.pane_y, WALL_R),
        ]
    )


def pane(jar: Jar) -> tuple[float, float, float, float, float]:
    return (jar.left, jar.pane_y, jar.right, jar.pane_y, PANE_R)


@dataclass(frozen=True)
class Dropper:
    """When each marble is let go, and where the dropper is at any time."""

    times: tuple[float, ...]  # simulation seconds each marble is let go
    middle: float
    reach: float  # how far it sweeps either side
    period: float

    def x(self, t: float) -> float:
        return self.middle + self.reach * math.sin(2 * math.pi * t / self.period)

    def vx(self, t: float) -> float:
        return self.reach * 2 * math.pi / self.period * math.cos(2 * math.pi * t / self.period)


def dropper(rng: np.random.Generator, jar: Jar, count: int, until: float) -> Dropper:
    """A seeded pace, slowed if needed so the marbles last until `until`."""
    first = float(rng.uniform(*FIRST_GAP))
    shrink = float(rng.uniform(*SHRINK))
    shortest = float(rng.uniform(*SHORTEST_GAP))
    period = float(rng.uniform(*SWEEP_PERIOD))
    stretch = 1.0
    while True:
        times: list[float] = []
        t, gap = FIRST_DROP_S, first * stretch
        while len(times) < count and t < until:
            times.append(t)
            t += gap
            gap = max(shortest * stretch, gap * shrink)
        if t >= until or stretch > 4.0:
            return Dropper(tuple(times), jar.middle, SWEEP * jar.inside, period)
        stretch *= 1.08


# ---------------------------------------------------------------------------
# Physics
# ---------------------------------------------------------------------------


def _closest(p: FloatArray, a: FloatArray, b: FloatArray) -> FloatArray:
    """The point of each segment a-b closest to each point p: (n, m, 2)."""
    ab = b - a
    denom = np.maximum((ab * ab).sum(-1), 1e-12)
    t = np.clip(((p[:, None, :] - a[None]) * ab[None]).sum(-1) / denom, 0.0, 1.0)
    return a[None] + t[..., None] * ab[None]


def _contact(
    p: FloatArray, v: FloatArray, live: NDArray[np.bool_], r: float, caps: FloatArray, e: float
) -> tuple[NDArray[np.int64], NDArray[np.int64], FloatArray]:
    """Pushes each marble out of its deepest capsule and bounces it: (marbles, capsules, speeds)."""
    empty = np.zeros(0, dtype=np.int64)
    if len(caps) == 0 or not live.any():
        return empty, empty, np.zeros(0)
    q = _closest(p, caps[:, 0:2], caps[:, 2:4])
    d = p[:, None, :] - q
    dist = np.sqrt((d * d).sum(-1))
    depth = np.where(live[:, None], r + caps[None, :, 4] - dist, -1.0)
    part = np.argmax(depth, axis=1)
    rows = np.arange(len(p))
    deepest = depth[rows, part]
    hit = deepest > 0.0
    if not hit.any():
        return empty, empty, np.zeros(0)
    balls = rows[hit]
    parts = part[hit]
    length = dist[balls, parts]
    n = np.where(
        length[:, None] > 1e-9, d[balls, parts] / np.maximum(length, 1e-9)[:, None], [0.0, -1.0]
    )
    p[balls] += n * deepest[hit][:, None]
    vn = (v[balls] * n).sum(-1)
    approach = vn < 0.0
    tangent = v[balls] - vn[:, None] * n
    v[balls] += np.where(approach[:, None], -(1.0 + e) * vn[:, None] * n, 0.0) - FRICTION * tangent
    return balls, parts, np.where(approach, -vn, 0.0)


def _collide(
    p: FloatArray, v: FloatArray, live: NDArray[np.bool_], r: float
) -> tuple[NDArray[np.int64], NDArray[np.int64], FloatArray]:
    """Separates and bounces touching marbles: (first of each pair, second, approach speeds)."""
    idx = np.nonzero(live)[0]
    empty = np.zeros(0, dtype=np.int64)
    if len(idx) < 2:
        return empty, empty, np.zeros(0)
    pp = p[idx]
    d = pp[None, :, :] - pp[:, None, :]
    dist = np.sqrt((d * d).sum(-1))
    overlap = 2.0 * r - dist
    i, j = np.nonzero(np.triu(overlap > 0.0, k=1))
    if len(i) == 0:
        return empty, empty, np.zeros(0)
    length = dist[i, j]
    n = np.where(length[:, None] > 1e-9, d[i, j] / np.maximum(length, 1e-9)[:, None], [1.0, 0.0])
    push = (overlap[i, j] / 2.0)[:, None] * n
    np.add.at(p, idx[i], -push)
    np.add.at(p, idx[j], push)
    vn = ((v[idx[j]] - v[idx[i]]) * n).sum(-1)
    impulse = np.where(vn < 0.0, -(1.0 + RESTITUTION_BALL) * vn / 2.0, 0.0)[:, None] * n
    np.add.at(v, idx[i], -impulse)
    np.add.at(v, idx[j], impulse)
    return idx[i], idx[j], np.where(vn < 0.0, -vn, 0.0)


@dataclass
class Impact:
    time: float
    ball: int
    x: float
    damage: float  # in units of V_REF impacts, load included


@dataclass
class Landing:
    time: float
    ball: int
    before: float  # damage the glass had taken just before this landing's hit
    damage: float  # what this landing's hit took


@dataclass
class Sound:
    time: float
    kind: str  # "glass", "pile", "wall" or "ball"
    x: float
    speed: float


@dataclass
class Run:
    dt: float
    xs: FloatArray  # (samples, n) at every physics step, from time 0
    ys: FloatArray
    rolls: FloatArray
    land: FloatArray  # (n,) simulation time each marble landed, nan if it did not
    gone: FloatArray  # (n,) when it left the frame under the broken glass, nan if it did not
    landings: list[Landing]
    impacts: list[Impact]
    sounds: list[Sound]
    break_time: float  # nan while the glass holds

    def at(self, t: float) -> tuple[FloatArray, FloatArray, FloatArray]:
        """Every marble's x, y and roll at simulation time t."""
        k = min(max(t / self.dt, 0.0), len(self.xs) - 1.0)
        i = min(int(k), len(self.xs) - 2)
        u = k - i
        return (
            self.xs[i] + u * (self.xs[i + 1] - self.xs[i]),
            self.ys[i] + u * (self.ys[i + 1] - self.ys[i]),
            self.rolls[i] + u * (self.rolls[i + 1] - self.rolls[i]),
        )


def simulate(
    jar: Jar, r: float, drop: Dropper, n: int, until: float, fps: int, break_on: int | None
) -> Run:
    """Drops the marbles until `until`. With break_on = k, the glass gives way on the k-th landing
    (counting from 1); without it, it never breaks."""
    dt = 1.0 / (fps * SUBSTEPS)
    steps = math.ceil(until / dt)
    sides = walls(jar)
    glass = np.array([pane(jar)])
    park = np.array([jar.middle, jar.spout_y])
    p = np.tile(park, (n, 1)).astype(np.float64)
    v = np.zeros((n, 2))
    roll = np.zeros(n)
    live = np.zeros(n, dtype=bool)
    landed = np.zeros(n, dtype=bool)
    land = np.full(n, np.nan)
    gone = np.full(n, np.nan)
    last_crack = np.full(n, -1.0)
    landings: list[Landing] = []
    impacts: list[Impact] = []
    sounds: list[Sound] = []
    damage = 0.0
    intact = True
    break_time = math.nan
    released = 0
    xs, ys, rolls = [p[:, 0].copy()], [p[:, 1].copy()], [roll.copy()]

    def hit(clock: float, ball: int, speed: float, through_pile: bool) -> float:
        """The damage one hit does, which grows with the marbles already on the glass."""
        if speed < CRACK_SPEED or clock - last_crack[ball] < CRACK_GAP_S:
            return 0.0
        last_crack[ball] = clock
        share = THROUGH_PILE if through_pile else 1.0
        return share * (speed / V_REF) ** 2 * (1.0 + LOAD * int(landed.sum()))

    def touch_down(clock: float, ball: int, speed: float, through_pile: bool) -> None:
        nonlocal damage, intact, break_time
        before = damage
        took = hit(clock, ball, speed, through_pile)
        landed[ball] = True
        land[ball] = clock
        landings.append(Landing(clock, ball, before, took))
        if took > 0.0:
            damage += took
            impacts.append(Impact(clock, ball, float(p[ball, 0]), took))
        if intact and break_on is not None and len(landings) == break_on:
            intact = False
            break_time = clock

    for step in range(steps):
        clock = (step + 1) * dt
        while intact and released < min(n, len(drop.times)) and drop.times[released] <= clock:
            ball = released
            p[ball] = (drop.x(drop.times[ball]), jar.spout_y)
            v[ball] = (CARRY * drop.vx(drop.times[ball]), 0.0)
            live[ball] = True
            released += 1
        v[live, 1] += GRAVITY * dt
        speed = np.hypot(v[:, 0], v[:, 1])
        v *= np.minimum(1.0, MAX_SPEED / np.maximum(speed, 1e-9))[:, None]
        p[live] += v[live] * dt
        roll[live] += v[live, 0] * dt / r
        touching = np.zeros(n, dtype=bool)
        for it in range(ITERATIONS):
            first = it == 0
            balls, _, hit_speed = _contact(p, v, live, r, sides, RESTITUTION_WALL)
            touching[balls] = True
            if first:
                for ball, s in zip(balls, hit_speed, strict=True):
                    if s > HIT_SPEED:
                        sounds.append(Sound(clock, "wall", float(p[ball, 0]), float(s)))
            if intact:
                balls, _, hit_speed = _contact(p, v, live, r, glass, RESTITUTION_GLASS)
                touching[balls] = True
                for ball, s in zip((int(b) for b in balls), hit_speed, strict=True):
                    if not first:
                        continue
                    if s > HIT_SPEED:
                        sounds.append(Sound(clock, "glass", float(p[ball, 0]), float(s)))
                    if not landed[ball]:
                        touch_down(clock, ball, float(s), through_pile=False)
                    else:  # a bounce on the glass
                        took = hit(clock, ball, float(s), through_pile=False)
                        if took > 0.0:
                            damage += took
                            impacts.append(Impact(clock, ball, float(p[ball, 0]), took))
            a, b, hit_speed = _collide(p, v, live, r)
            touching[a] = True
            touching[b] = True
            if first:
                for i, j, s in zip(
                    (int(x) for x in a), (int(x) for x in b), hit_speed, strict=True
                ):
                    if s > HIT_SPEED * 1.5:
                        sounds.append(Sound(clock, "ball", float(p[i, 0]), float(s)))
                    if not intact or landed[i] == landed[j]:
                        continue
                    newcomer = j if landed[i] else i
                    if s > HIT_SPEED:
                        sounds.append(Sound(clock, "pile", float(p[newcomer, 0]), float(s)))
                    touch_down(clock, newcomer, float(s), through_pile=True)
        if intact:  # a resting pile stays still; once the glass is gone nothing holds it back
            settling = touching & live & (np.hypot(v[:, 0], v[:, 1]) < REST_SPEED)
            v[settling] *= 1.0 - REST_DAMP
        fell = live & (p[:, 1] > jar.height + 2 * r)
        out = np.nonzero(fell)[0]
        live[out] = False
        gone[out] = clock
        p[out] = park
        v[out] = 0.0
        xs.append(p[:, 0].copy())
        ys.append(p[:, 1].copy())
        rolls.append(roll.copy())
        if not intact and not live.any() and clock > break_time:
            break
    return Run(
        dt=dt,
        xs=np.array(xs),
        ys=np.array(ys),
        rolls=np.array(rolls),
        land=land,
        gone=gone,
        landings=landings,
        impacts=impacts,
        sounds=sounds,
        break_time=break_time,
    )


# ---------------------------------------------------------------------------
# Choosing the breaking landing, and slow motion
# ---------------------------------------------------------------------------


def _smooth(u: float) -> float:
    u = min(max(u, 0.0), 1.0)
    return u * u * (3.0 - 2.0 * u)


def speed_at(s: float, t_break: float) -> float:
    """How fast the simulation runs at simulation time s: 1, or SLOW around the break."""
    start, end = t_break - SLOW_BEFORE_S, t_break + SLOW_AFTER_S
    if s < start:
        u = _smooth((s - (start - SLOW_RAMP_S)) / SLOW_RAMP_S)
    elif s <= end:
        u = 1.0
    else:
        u = 1.0 - _smooth((s - end) / SLOW_RAMP_S)
    return 1.0 - (1.0 - SLOW) * u


def slow_extra(t_break: float, dt: float) -> float:
    """Video seconds slow motion adds before the breaking landing."""
    grid = np.arange(t_break - SLOW_BEFORE_S - SLOW_RAMP_S, t_break, dt)
    return float(sum(dt / speed_at(float(s), t_break) - dt for s in grid))


def choose_landing(landings: list[Landing], start: float, end: float) -> int:
    """The breaking landing, counting from 1: inside [start, end], the one that took the largest
    share of what the glass had left."""
    best, best_share = 0, -1.0
    for k, landing in enumerate(landings, start=1):
        if not start <= landing.time <= end or landing.damage <= 0.0:
            continue
        share = landing.damage / (landing.before + landing.damage)
        if share > best_share:
            best, best_share = k, share
    if best == 0:
        raise RuntimeError(
            f"no marble landed hard enough between {start:.1f} s and {end:.1f} s to break the glass"
        )
    return best


# ---------------------------------------------------------------------------
# The plan: everything the frames, sound and layout need
# ---------------------------------------------------------------------------


@dataclass
class Plan:
    codes: list[str]
    jar: Jar
    r: float
    fps: int
    duration: float  # video seconds
    drop: Dropper
    run: Run
    strength: float  # the glass's strength, in damage units
    breaker: int
    count: int
    sim_grid: FloatArray = field(default_factory=lambda: np.zeros(0))  # simulation time grid
    video_grid: FloatArray = field(default_factory=lambda: np.zeros(0))  # video time at each
    land_video: FloatArray = field(default_factory=lambda: np.zeros(0))  # per marble, inf if never
    gone_video: FloatArray = field(default_factory=lambda: np.zeros(0))

    @property
    def break_sim(self) -> float:
        return self.run.break_time

    def sim(self, t: float) -> float:
        """Simulation time at video time t."""
        return float(np.interp(t, self.video_grid, self.sim_grid))

    def video(self, s: float) -> float:
        """Video time at simulation time s."""
        return float(np.interp(s, self.sim_grid, self.video_grid))

    @property
    def break_video(self) -> float:
        return self.video(self.break_sim)

    @property
    def slow_from(self) -> float:
        return self.video(self.break_sim - SLOW_BEFORE_S - SLOW_RAMP_S)

    @property
    def slow_to(self) -> float:
        return self.video(self.break_sim + SLOW_AFTER_S + SLOW_RAMP_S)

    @property
    def reveal(self) -> float:
        """When the answer shows: once most of the pile has poured out under the glass."""
        gone = self.gone_video[np.isfinite(self.gone_video)]
        cleared = float(np.quantile(gone, 0.85)) if len(gone) else self.break_video
        soonest = self.break_video + REVEAL_DELAY_S
        return min(max(soonest, cleared), self.mend - REVEAL_HOLD_S)

    @property
    def mend(self) -> float:
        return self.duration - MEND_S


def plan(codes: list[str], timing: Timing, width: int, height: int) -> Plan:
    if len(set(codes)) != len(codes):
        raise ValueError("each state drops at most once")
    duration = timing.duration_frames / timing.fps
    jar = jar_for(width, height)
    r = BALL_R * jar.width / 9.0 if height >= width else BALL_R * 0.9
    dt = 1.0 / (timing.fps * SUBSTEPS)
    extra = slow_extra(duration, dt)  # the same for any break time
    end = duration - AFTER_BREAK_S - extra
    start = end - BREAK_SPREAD_S
    if start < SHORTEST_BUILD_S:
        raise ValueError(f"a {duration:g} s Short is too short for the glass count")
    rng = np.random.default_rng(timing.seed)
    drop = dropper(rng, jar, len(codes), end + 1.5)
    trial = simulate(jar, r, drop, len(codes), end + 1.0, timing.fps, break_on=None)
    k = choose_landing(trial.landings, start, end)
    chosen = trial.landings[k - 1]
    strength = chosen.before + 0.5 * chosen.damage
    run = simulate(jar, r, drop, len(codes), end + POUR_S + 1.0, timing.fps, break_on=k)
    if math.isnan(run.break_time) or abs(run.break_time - chosen.time) > 1e-9:
        raise RuntimeError(
            "the glass did not break on the chosen landing; the run is not repeatable"
        )
    p = Plan(codes, jar, r, timing.fps, duration, drop, run, strength, chosen.ball, k)
    grid = np.arange(0.0, duration + 1.0, dt)
    rate = np.array([speed_at(float(s), run.break_time) for s in grid])
    p.sim_grid = grid
    p.video_grid = np.concatenate([[0.0], np.cumsum(dt / rate[:-1])])

    def videos(times: FloatArray) -> FloatArray:
        return np.array([p.video(float(x)) if math.isfinite(x) else math.inf for x in times])

    p.land_video = videos(np.where(run.land <= run.break_time, run.land, np.nan))
    p.gone_video = videos(run.gone)
    return p


# ---------------------------------------------------------------------------
# Frames
# ---------------------------------------------------------------------------


def _damage_at(p: Plan, s: float) -> float:
    return sum(i.damage for i in p.run.impacts if i.time <= s)


def _pulse(t: float, times: list[float], tau: float) -> float:
    return max((math.exp(-(t - x) / tau) for x in times if 0.0 <= t - x < 8 * tau), default=0.0)


def _back(u: float) -> float:
    """Ease out with a small overshoot: a marble popping into place."""
    u = min(max(u, 0.0), 1.0)
    c = 1.7
    return 1.0 + (c + 1.0) * (u - 1.0) ** 3 + c * (u - 1.0) ** 2


def _spout(p: Plan, t: float) -> float:
    s = p.sim(t)
    if t <= p.break_video:
        return p.drop.x(s)
    home = _smooth((t - p.break_video) / SPOUT_HOME_S)
    return p.drop.middle + (p.drop.x(s) - p.drop.middle) * (1.0 - home)


def _scene(p: Plan, t: float, damage: float) -> list[float]:
    broken = t >= p.break_video
    mending = _smooth((t - p.mend) / (0.7 * MEND_S))
    count = p.count if broken else int((p.land_video <= t).sum())
    if t >= p.mend + 0.3 * MEND_S:
        count = 0
    strength = 0.0 if broken else min(max(1.0 - damage / p.strength, 0.0), 1.0)
    if broken:
        strength = mending
    reveal = _smooth((t - p.reveal) / REVEAL_IN_S) * (
        1.0 - _smooth((t - (p.mend - REVEAL_OUT_S)) / REVEAL_OUT_S)
    )
    s = p.sim(t)
    speed = speed_at(s, p.break_sim)
    slow = (1.0 - speed) / (1.0 - SLOW)
    big = [p.video(i.time) for i in p.run.impacts if i.damage / p.strength > 0.06]
    flash = max(_pulse(t, [p.break_video], FLASH_TAU_S), 0.3 * _pulse(t, big, 0.08))
    shake = max(_pulse(t, [p.break_video], SHAKE_TAU_S), 0.25 * _pulse(t, big, 0.1))
    zoom = 1.0 + 0.035 * (1.0 - strength) * (0.0 if broken else 1.0) + 0.05 * slow
    pane_left = 0.0 if broken else 1.0
    if broken:
        pane_left = mending
    return [
        float(count),
        strength,
        1.0 - 0.55 * reveal,
        reveal,
        flash,
        shake,
        zoom,
        slow,
        pane_left,
        _spout(p, t),
    ]


def _ball(
    p: Plan, e: int, t: float, xs: FloatArray, ys: FloatArray, rolls: FloatArray
) -> list[float]:
    jar = p.jar
    hidden = [jar.middle, jar.spout_y, 0.0, 0.0, WAITING, 0.0]
    if e >= len(p.drop.times):
        return hidden
    let_go = p.video(p.drop.times[e])
    if math.isfinite(p.break_sim) and p.drop.times[e] > p.break_sim:
        return hidden  # never dropped: the glass broke first
    if t < let_go - POP_S:
        return hidden
    if t < let_go:
        grow = _back((t - (let_go - POP_S)) / POP_S)
        return [_spout(p, t), jar.spout_y, 0.0, grow, IN_PLAY, 0.0]
    if t >= p.gone_video[e]:
        return hidden
    if t >= p.mend:
        return hidden
    glow = (
        _pulse(t, [float(p.land_video[e])], GLOW_TAU_S) if math.isfinite(p.land_video[e]) else 0.0
    )
    state = IN_PLAY
    if e == p.breaker:
        state = BREAKER
        if t >= p.slow_from:
            glow = max(glow, 0.8)
    return [float(xs[e]), float(ys[e]), float(rolls[e]), 1.0, state, glow]


def frames(p: Plan, times: list[float]) -> tuple[FloatArray, FloatArray]:
    n = len(p.codes)
    motion = np.zeros((len(times), n, len(CHANNELS)))
    scene = np.zeros((len(times), 1, len(SCENE_CHANNELS)))
    impact_times = np.array([i.time for i in p.run.impacts])
    impact_damage = np.cumsum([i.damage for i in p.run.impacts]) if p.run.impacts else np.zeros(0)
    for f, t in enumerate(times):
        s = p.sim(t)
        xs, ys, rolls = p.run.at(s)
        k = int(np.searchsorted(impact_times, s, side="right"))
        damage = float(impact_damage[k - 1]) if k > 0 else 0.0
        for e in range(n):
            motion[f, e] = _ball(p, e, t, xs, ys, rolls)
        scene[f, 0] = _scene(p, t, damage)
    return motion, scene


def closure(p: Plan) -> float:
    """How far the loop's end is from its first frame."""
    motion, scene = frames(p, [0.0, p.duration])
    return float(max(np.abs(motion[1] - motion[0]).max(), np.abs(scene[1] - scene[0]).max()))


# ---------------------------------------------------------------------------
# Sound
# ---------------------------------------------------------------------------


def _value(step: int) -> float:
    return min(max(step, 0), 14) / 14.0


def _events(p: Plan) -> list[Event]:
    events: list[Event] = []
    jar = p.jar

    def add(t: float, kind: str, value: float, gain: float, x: float | None = None) -> None:
        pan = 0.0 if x is None else 0.6 * (2.0 * (x - jar.left) / (jar.right - jar.left) - 1.0)
        if 0.0 <= t < p.duration:
            events.append(
                Event(t * p.fps, kind, value, min(gain, 1.0), max(-1.0, min(1.0, pan)))  # type: ignore[arg-type]
            )

    for e, let_go in enumerate(p.drop.times):  # a soft pop as each marble appears
        if let_go > p.break_sim:
            break
        add(p.video(let_go) - POP_S, "pop", _value(2 + e % 3), 0.1, p.drop.x(let_go))
    for k, landing in enumerate(p.run.landings, start=1):  # each landing climbs: the count rising
        if landing.time > p.break_sim:
            break
        loud = min(landing.damage / max(p.strength, 1e-9) * 6.0, 1.0)
        xs, _, _ = p.run.at(landing.time)
        add(
            p.video(landing.time),
            "tick",
            _value(min(k // 3, 14)),
            0.3 + 0.3 * loud,
            float(xs[landing.ball]),
        )
    for impact in p.run.impacts:  # cracks
        if impact.time >= p.break_sim:
            continue
        power = impact.damage / p.strength
        if power > 0.01:
            add(p.video(impact.time), "shatter", 0.3, 0.08 + 1.5 * power, impact.x)
    last: dict[str, float] = {}
    for sound in p.run.sounds:  # the pile and the pour, a few at a time
        if sound.kind not in ("ball", "wall") or sound.time - last.get(sound.kind, -1.0) < 0.07:
            continue
        last[sound.kind] = sound.time
        loud = min(sound.speed / 8.0, 1.0)
        add(
            p.video(sound.time),
            "click",
            0.5 if sound.kind == "ball" else 0.3,
            0.06 + 0.14 * loud,
            sound.x,
        )
    if p.break_video >= SWELL_SECONDS:
        add(p.break_video, "swell", 0.0, 0.45)
    add(p.break_video, "shatter", 0.95, 0.55)
    add(p.break_video, "click", 1.0, 0.25)
    add(p.reveal, "chime", 0.0, 0.7)
    for i in range(6):  # the glass mending, rising
        add(p.mend + 0.12 * MEND_S * i, "tick", _value(6 + 2 * i), 0.18)
    events.sort(key=lambda e: e.frame)
    return events


# ---------------------------------------------------------------------------
# Layout and output
# ---------------------------------------------------------------------------


def _segment(s: tuple[float, float, float, float, float] | FloatArray) -> RaceSegment:
    return RaceSegment(
        ax=float(s[0]), ay=float(s[1]), bx=float(s[2]), by=float(s[3]), radius=float(s[4])
    )


def layout(p: Plan, schema_version: str) -> GlassCountLayout:
    def frame(t: float) -> int:
        """The first frame at or after t: the frame the scene first shows it on."""
        return max(0, math.ceil(t * p.fps - 1e-6))

    entrants = []
    for code in p.codes:
        body, dark = state_colors(code)
        entrants.append(RaceEntrant(code=code, name=STATE_NAMES[code], color=body, dark=dark))
    drop_frames = []
    land_frames = []
    for e in range(len(p.codes)):
        if e < len(p.drop.times) and p.drop.times[e] <= p.break_sim:
            drop_frames.append(frame(p.video(p.drop.times[e])))
        else:
            drop_frames.append(-1)
        landed = p.run.land[e]
        land_frames.append(
            frame(p.video(float(landed))) if math.isfinite(landed) and landed <= p.break_sim else -1
        )
    impacts = [i for i in p.run.impacts if i.time <= p.break_sim]
    return GlassCountLayout(
        schema_version=schema_version,
        world_width=p.jar.width,
        world_height=p.jar.height,
        ball_radius=p.r,
        entrants=entrants,
        walls=[_segment(w) for w in walls(p.jar)],
        pane=_segment(pane(p.jar)),
        spout_x=p.drop.middle,
        spout_y=p.jar.spout_y,
        drop_frames=drop_frames,
        land_frames=land_frames,
        impact_frames=[frame(p.video(i.time)) for i in impacts],
        impact_x=[round(i.x, 4) for i in impacts],
        impact_power=[round(min(i.damage / p.strength, 1.0), 4) for i in impacts],
        break_frame=frame(p.break_video),
        break_count=p.count,
        breaker=p.breaker,
        slow_from=frame(p.slow_from),
        slow_to=frame(p.slow_to),
        reveal_frame=frame(p.reveal),
        mend_frame=frame(p.mend),
    )


def generate(
    codes: list[str], timing: Timing, width: int, height: int, schema_version: str
) -> GeneratorOutput:
    p = plan(codes, timing, width, height)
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
