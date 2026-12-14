"""States race: an elimination marble race between US states.

Every state is a marble wearing its flag. The race runs in legs. A leg drops the remaining marbles
from a gate through a new course and a funnel; the first ones across the finish line advance and
the rest are knocked out. The last leg leaves one winner.

Courses are built to keep marbles interacting, which is what holds viewers: bumpers that kick
marbles away, glass that cracks under hits and shatters (a glass floor holds the pack until it
gives way), trapdoors in the ramps that swing open on a timer and drop whoever is on them to
the ramp below, windmills that scoop, bottlenecks where the pack jostles and overtakes, pegs, ramps
and knobs. The race keeps live positions: the leader wears a crown, a new leader is called out,
and the places that would be knocked out are marked. A course is taller than the frame; the camera
follows the front of the race and the fight for the last place that advances down it.

The loop is shaped for Shorts:
- hook: the opening frame shows every marble waiting at the gate under the question "which state
  wins?", so viewers pick one before the gate opens;
- legs: each one is a short race with its own course, its own count of places that advance, and
  a knockout as soon as the last place is taken;
- payoff: the winner crosses the line with the key's chord, then takes the stage;
- release: the marbles drop back into the opening grid, so the loop closes on its first frame.

Physics runs at a fixed step in world units, y down, origin at the frame's top left with the camera
at the top of the course. Marbles are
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
    RaceDoor,
    RaceEntrant,
    RaceGlass,
    RaceLeg,
    RacePeg,
    RaceSegment,
    RaceSpinner,
    StatesRaceLayout,
)
from invisible_engine.generators.base import GeneratorOutput, Timing

FloatArray = NDArray[np.float64]

CHANNELS = ["x", "y", "roll", "scale", "state", "glow", "place", "rank"]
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
    "cam",  # how far down the course the camera is, in world units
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
GRAVITY = 11.0  # a little floaty, so viewers can follow their marble
SUBSTEPS = 8  # physics steps per frame
ITERATIONS = 2  # contact passes per step
MAX_SPEED = 10.0
RESTITUTION = {
    "wall": 0.25,
    "peg": 0.45,
    "spinner": 0.5,
    "ball": 0.5,
    "bumper": 0.6,
    "glass": 0.3,
}
FRICTION = 0.002  # share of the sliding speed lost per step in contact
HIT_SPEED = 1.2  # the slowest impact that sounds
SPARK_SPEED = 2.5  # the slowest impact that throws sparks
WALL_R = 0.06
PEG_R = 0.075
BUMP_R = 0.07  # a knob on a ramp
SPIN_R = 0.07
BUMPER_SCALE = 0.85  # a bumper's radius, as a share of the marble's
MIN_BUMPER_R = 0.16
KICK_SPEED = 4.5  # a bumper throws a marble hit on its side off at least this fast
GLASS_R = 0.08
GLASS_HP = 2  # hard hits a small glass bar takes
BREAK_SPEED = 0.9  # the slowest hit that cracks glass
GLASS_HOLD_S = 1.4  # a glass floor gives way this long after the first marble lands, if not before
DOOR_LENGTH = 3.8  # a trapdoor's length, in marble radii: wide enough to drop through
DOOR_PERIOD = (1.5, 2.0)  # seconds from one opening to the next
DOOR_OPEN = (0.65, 0.9)  # seconds it stays open
DOOR_SOUND_GAP_S = 0.12  # one drop sound per trapdoor in this long, when the pack falls together
MAX_BALL_R = 0.33  # big enough that every flag reads at a glance
MIN_BALL_R = 0.13
COURSE_LENGTH = 1.55  # the course's height, in views: the camera follows the race down it
CAM_TAU_S = 0.3  # how quickly the camera catches up

# Live positions
LEAD_HOLD_S = 0.3  # a marble leads this long before the crown moves to it
LEAD_FIRST_S = 1.2  # no lead change is called before this far into a race
LEAD_GAP_S = 1.2  # between called lead changes
RANK_SMOOTH = 9  # frames of progress averaged, so close places do not flicker

# The shape of the loop, in seconds. What is left goes to the races: racing should fill most
# of a Short, so the waits between legs are short.
INTRO_S = 0.5  # the grid before the first gate opens: the race starts almost at once
TITLE_S = 2.0  # the question stays over the start of the race this long
ENTER_S = 0.8  # a new course draws in and the marbles drop into its gate
SWAP_OUT_S = 0.2  # the old course fading out
SWAP_IN_S = 0.3  # the new course drawing in
POP_S = 0.3  # a marble appearing
OUT_S = 0.5  # the knocked-out marbles bursting
RESULTS_S = 0.45  # between the knockout and the next course
RESULTS_HOLD_S = 0.55  # the results card stays this long over the next course
WIN_S = 2.5  # the shortest winner's moment
RESET_S = 1.0  # back to the opening grid
FADE_S = 0.45  # a marble across the line falling away
GLOW_TAU_S = 0.1
TENSION_S = 3.0
ZOOM = 0.05
CANDIDATES = 12  # courses and starting orders tried per leg
FILL = (0.85, 0.97)  # the share of a leg's time its race should take
MIN_RACE_S = 4.0  # the shortest time a leg's race may have
MAX_RESULTS_EXTRA_S = 0.4  # spare time between legs; the rest goes to the winner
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
    """The world and where the course sits in it.

    The course is taller than the frame: the camera follows the race down it. World y is the
    frame's y when the camera is at the top (cam 0); the view is the band of the frame the
    course shows in, between the HUD above and the Shorts caption below."""

    width: float
    height: float
    left: float
    right: float
    top: float  # the gate box's ceiling
    finish: float  # the finish line, in world y
    view_top: float  # the course's band on the frame
    view_bottom: float

    @property
    def max_cam(self) -> float:
        """The camera's lowest position: the finish line at the bottom of the view."""
        return max(self.finish - self.view_bottom, 0.0)


def box_for(width_px: int, height_px: int) -> Box:
    if height_px >= width_px:  # portrait: HUD above, clear of the Shorts buttons and caption
        w = 9.0
        h = w * height_px / width_px
        top, bottom = 0.13 * h, 0.77 * h
        finish = top + COURSE_LENGTH * (bottom - top)
        return Box(w, h, 0.04 * w, 0.83 * w, top, finish, top, bottom)
    w = 16.0
    h = w * height_px / width_px
    top, bottom = 0.12 * h, 0.95 * h  # roster panel on the right
    return Box(w, h, 0.03 * w, 0.72 * w, top, top + COURSE_LENGTH * (bottom - top), top, bottom)


def ball_radius(count: int, box: Box) -> float:
    return float(np.clip(MAX_BALL_R * math.sqrt(8.0 / count), MIN_BALL_R, MAX_BALL_R))


@dataclass
class Course:
    caps: list[tuple[float, float, float, float, float]] = field(default_factory=list)
    pegs: list[tuple[float, float, float]] = field(default_factory=list)
    spinners: list[tuple[float, float, float, float, float, float]] = field(default_factory=list)
    bumpers: list[tuple[float, float, float]] = field(default_factory=list)
    glass: list[tuple[float, float, float, float, float, int]] = field(default_factory=list)
    floors: set[int] = field(default_factory=set)  # glass that gives way under a waiting pack
    # trapdoors: hinge, free end, radius, period, open time, phase
    doors: list[tuple[float, float, float, float, float, float, float, float]] = field(
        default_factory=list
    )
    gate: list[tuple[float, float, float, float, float]] = field(default_factory=list)
    gate_y: float = 0.0
    finish: float = 0.0
    spawn: FloatArray = field(default_factory=lambda: np.zeros((0, 2)))


def door_open(door: tuple[float, ...], clock: float) -> bool:
    """A trapdoor is open while (leg clock + phase) modulo its period is under its open time."""
    return (clock + door[7]) % door[5] < door[6]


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
    doors: bool = False,
) -> None:
    """Ramps zigzagging down, each open at its low end; with bumps, knobs make marbles hop.

    With doors, every ramp has a trapdoor partway down: a marble on it when it opens drops to what
    lies below and skips the rest of the ramp, so places change suddenly."""
    gap = 3.4 * r + 2 * WALL_R  # the opening at each ramp's low end
    span = box.right - box.left - gap
    clear = (3.0 if bumps else 2.8) * r + 2 * WALL_R  # between a ramp's low end and the next one
    steepest = math.radians(10 if bumps else 8)
    low, high = span * math.tan(steepest), span * math.tan(math.radians(16))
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
        if doors:  # the ramp in two, with the trapdoor between
            u0 = rng.uniform(0.3, 0.5)
            u1 = u0 + DOOR_LENGTH * r / math.hypot(b[0] - a[0], b[1] - a[1])
            hinge = (a[0] + (b[0] - a[0]) * u0, a[1] + (b[1] - a[1]) * u0)
            tip = (a[0] + (b[0] - a[0]) * u1, a[1] + (b[1] - a[1]) * u1)
            c.caps.append((a[0], a[1], hinge[0], hinge[1], WALL_R))
            c.caps.append((tip[0], tip[1], b[0], b[1], WALL_R))
            period = rng.uniform(*DOOR_PERIOD)
            opened = rng.uniform(*DOOR_OPEN)
            phase = rng.uniform(0.0, period)
            c.doors.append((hinge[0], hinge[1], tip[0], tip[1], WALL_R, period, opened, phase))
        else:
            c.caps.append((a[0], a[1], b[0], b[1], WALL_R))
        if bumps:  # knobs on the ramp's surface, away from both ends
            for u in rng.uniform(0.25, 0.8, size=2):
                bx = a[0] + (b[0] - a[0]) * u
                by = a[1] + (b[1] - a[1]) * u - WALL_R
                c.pegs.append((float(bx), float(by), BUMP_R))
        y += drop + clear
        direction = -direction


def _spinners(
    c: Course,
    rng: np.random.Generator,
    box: Box,
    y0: float,
    y1: float,
    r: float,
    cross: bool = False,
) -> None:
    """Bars turning about their middles; crossed, they are windmills that scoop marbles.

    Marbles come down the course along its walls, off the ramps' open ends, so windmills stand by
    the walls: their arms pass closer to a wall than a marble is wide, and none slips by untouched.
    A bumper between them kicks back what falls through the middle."""
    width = box.right - box.left
    count = 2 if width > 22 * r else 1
    lane = width / count
    clearance = (1.5 if cross else 2.6) * r
    sweep = min(lane / 2 - clearance - WALL_R, (y1 - y0) / 2 - 0.2)
    if sweep < (2.2 if cross else 2.8) * r:
        return
    sign = 1.0 if rng.random() < 0.5 else -1.0
    y = (y0 + y1) / 2
    by_wall = WALL_R + clearance + sweep  # from a wall to a windmill's hub
    for k in range(count):
        if cross and count == 2:
            x = box.left + by_wall if k == 0 else box.right - by_wall
        else:
            x = box.left + lane * (k + 0.5)
        omega = sign * (-1) ** k * rng.uniform(1.8, 3.2) * (0.75 if cross else 1.0)
        phase = rng.uniform(0, math.pi)
        c.spinners.append((x, y, sweep - SPIN_R, SPIN_R, phase, omega))
        if cross:
            c.spinners.append((x, y, sweep - SPIN_R, SPIN_R, phase + math.pi / 2, omega))
    if count == 2 and cross:  # a bumper between the windmills
        radius = max(BUMPER_SCALE * r, MIN_BUMPER_R)
        if width - 2 * (by_wall + sweep) > 2 * radius + 4.4 * r:
            c.bumpers.append((box.left + width / 2, y, radius))
    elif count == 2:  # a peg between them splits the stream
        c.pegs.append((box.left + width / 2, y, PEG_R * 1.6))


def _bumpers(c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float) -> None:
    """Rows of round bumpers that kick marbles away, with room for a marble around each.

    Marbles come down the course along its walls, so a ledge off each wall first turns them into
    the field."""
    width = box.right - box.left
    reach = 0.2 * width
    drop = reach * math.tan(math.radians(30))
    if y1 - y0 > drop + 2 * max(BUMPER_SCALE * r, MIN_BUMPER_R) + 2.6 * r:
        c.caps.append((box.left, y0, box.left + reach, y0 + drop, WALL_R))
        c.caps.append((box.right, y0, box.right - reach, y0 + drop, WALL_R))
        y0 += drop + 2.4 * r
    radius = max(BUMPER_SCALE * r, MIN_BUMPER_R)
    passage = 2.5 * r
    dy = 2 * radius + 2.2 * r
    edge = WALL_R + passage + radius  # from a wall to the nearest bumper's centre
    span = box.right - box.left - 2 * edge
    cols = max(2, int(span // (2 * radius + passage)) + 1)
    dx = span / (cols - 1)  # the outer ones on their edges, the rest spread evenly
    rows = max(1, int((y1 - y0) // dy))
    top = y0 + (y1 - y0 - (rows - 1) * dy) / 2
    middle = (box.left + box.right) / 2
    placed = 0
    for row in range(rows):
        n = cols if row % 2 == 0 else cols - 1
        start = middle - (n - 1) * dx / 2
        for k in range(n):
            if placed < 9:
                c.bumpers.append((start + k * dx, top + row * dy, radius))
                placed += 1


def _glass(
    c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float, count: int
) -> None:
    """A glass floor across the course that holds the pack until it shatters, and two small glass
    bars above it that crack under hits."""
    width = box.right - box.left
    floor_y = y0 + 0.72 * (y1 - y0)
    c.floors.add(len(c.glass))
    c.glass.append((box.left, floor_y, box.right, floor_y, GLASS_R, max(GLASS_HP + 1, count + 1)))
    upper, lower = y0 + 0.5 * r, floor_y - 2.8 * r - GLASS_R
    if lower - upper < 0.3:
        return
    # small bars out from each wall, sloping down to the middle, where marbles come down the walls
    reach = 0.34 * width
    for side, wall in ((-1, box.left), (1, box.right)):
        y = rng.uniform(upper, lower)
        drop = reach * math.tan(math.radians(rng.uniform(15, 25)))
        c.glass.append((wall, y, wall - side * reach, min(y + drop, lower), GLASS_R, GLASS_HP))


def _neck(c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float) -> None:
    """Walls closing in to a gap a little wider than one marble: the pack queues and jostles."""
    gap = 3.0 * r
    middle = (box.left + box.right) / 2 + rng.uniform(-0.12, 0.12) * (box.right - box.left)
    c.caps.append((box.left, y0, middle - gap / 2 - WALL_R, y1, WALL_R))
    c.caps.append((box.right, y0, middle + gap / 2 + WALL_R, y1, WALL_R))


def _funnel(c: Course, rng: np.random.Generator, box: Box, y0: float, y1: float, r: float) -> None:
    exit_width = 5.2 * r
    middle = (box.left + box.right) / 2 + rng.uniform(-0.15, 0.15) * (box.right - box.left)
    c.caps.append((box.left, y0, middle - exit_width / 2, y1, WALL_R))
    c.caps.append((box.right, y0, middle + exit_width / 2, y1, WALL_R))


# Every course has something that reacts (bumpers, glass, windmills, trapdoors) and something
# that packs the marbles together (a bottleneck or a glass floor), so they keep hitting each
# other; ramps and knobs set the pace.
VARIANTS: list[list[tuple[str, float]]] = [
    [("bumpers", 0.22), ("neck", 0.1), ("doors2", 0.3), ("glass", 0.2), ("bumpy1", 0.18)],
    [("pegs", 0.18), ("glass", 0.22), ("zigzag2", 0.28), ("windmills", 0.17), ("neck", 0.15)],
    [("windmills", 0.2), ("neck", 0.1), ("bumpy2", 0.3), ("bumpers", 0.2), ("zigzag1", 0.2)],
    [("doors2", 0.3), ("glass", 0.25), ("bumpers", 0.25), ("neck", 0.2)],
    [("glass", 0.22), ("pegs", 0.18), ("neck", 0.1), ("bumpers", 0.22), ("doors2", 0.28)],
    [("bumpy2", 0.3), ("windmills", 0.2), ("glass", 0.25), ("zigzag1", 0.25)],
    [("bumpers", 0.2), ("doors2", 0.3), ("windmills", 0.2), ("neck", 0.1), ("pegs", 0.2)],
    [("neck", 0.1), ("bumpy2", 0.3), ("glass", 0.25), ("bumpers", 0.2), ("zigzag1", 0.15)],
    [("doors3", 0.42), ("bumpers", 0.22), ("glass", 0.22), ("neck", 0.14)],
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
        elif name == "windmills":
            _spinners(c, rng, box, y, y1 - gap, r, cross=True)
        elif name == "bumpers":
            _bumpers(c, rng, box, y, y1 - gap, r)
        elif name == "glass":
            _glass(c, rng, box, y, y1 - gap, r, count)
        elif name == "neck":
            _neck(c, rng, box, y, y1 - gap, r)
        else:
            _zigzag(
                c,
                rng,
                box,
                y,
                y1 - gap,
                r,
                int(name[-1]),
                bumps=name.startswith("bumpy"),
                doors=name.startswith("doors"),
            )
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
    kind: str  # "wall", "peg", "spinner", "ball", "bumper", "glass" or "door" (dropped through)
    index: int  # the peg's, bumper's, glass bar's or trapdoor's index
    speed: float
    x: float  # where the surfaces touched
    y: float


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
    breaks: dict[int, float]  # glass bar -> leg clock time it shattered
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
) -> tuple[NDArray[np.int64], NDArray[np.int64], FloatArray, FloatArray]:
    """Pushes each marble out of its deepest contact and bounces it.

    Returns the marbles in contact, the parts they touch, how fast each approached, and the
    contact normals, pointing from the part to the marble."""
    empty = np.zeros(0, dtype=np.int64)
    if len(a) == 0 or not live.any():
        return empty, empty, np.zeros(0), np.zeros((0, 2))
    q = _closest(p, a, b)
    d = p[:, None, :] - q
    dist = np.sqrt((d * d).sum(-1))
    depth = np.where(live[:, None], r + rad[None, :] - dist, -1.0)
    part = np.argmax(depth, axis=1)
    rows = np.arange(len(p))
    deepest = depth[rows, part]
    hit = deepest > 0.0
    if not hit.any():
        return empty, empty, np.zeros(0), np.zeros((0, 2))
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
    return balls, parts, np.where(approach, -vn, 0.0), n


def _collide_balls(
    p: FloatArray, v: FloatArray, live: NDArray[np.bool_], r: float
) -> tuple[NDArray[np.int64], FloatArray, FloatArray]:
    """Separates and bounces touching marbles: (one marble of each pair, speeds, contact points)."""
    idx = np.nonzero(live)[0]
    if len(idx) < 2:
        return np.zeros(0, dtype=np.int64), np.zeros(0), np.zeros((0, 2))
    pp = p[idx]
    d = pp[None, :, :] - pp[:, None, :]
    dist = np.sqrt((d * d).sum(-1))
    overlap = 2.0 * r - dist
    i, j = np.nonzero(np.triu(overlap > 0.0, k=1))
    if len(i) == 0:
        return np.zeros(0, dtype=np.int64), np.zeros(0), np.zeros((0, 2))
    length = dist[i, j]
    n = np.where(length[:, None] > 1e-9, d[i, j] / np.maximum(length, 1e-9)[:, None], [1.0, 0.0])
    push = (overlap[i, j] / 2.0)[:, None] * n
    np.add.at(p, idx[i], -push)
    np.add.at(p, idx[j], push)
    vn = ((v[idx[j]] - v[idx[i]]) * n).sum(-1)
    impulse = np.where(vn < 0.0, -(1.0 + RESTITUTION["ball"]) * vn / 2.0, 0.0)[:, None] * n
    np.add.at(v, idx[i], -impulse)
    np.add.at(v, idx[j], impulse)
    return idx[i], np.where(vn < 0.0, -vn, 0.0), p[idx[i]] + n * r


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
    bumpers = np.array(course.bumpers, dtype=np.float64).reshape(-1, 3)
    bump_e = np.full(len(bumpers), RESTITUTION["bumper"])
    glass = np.array([g[:5] for g in course.glass], dtype=np.float64).reshape(-1, 5)
    hp = np.array([g[5] for g in course.glass], dtype=np.int64)
    glass_e = np.full(len(glass), RESTITUTION["glass"])
    intact = np.ones(len(glass), dtype=bool)
    landed = np.full(len(glass), np.inf)  # when a marble first touched each glass floor
    cracked: dict[tuple[int, int], float] = {}  # (marble, glass) -> its last crack
    breaks: dict[int, float] = {}
    doors = np.array(course.doors, dtype=np.float64).reshape(-1, 8)
    door_e = np.full(len(doors), RESTITUTION["wall"])
    dropped: set[tuple[int, int]] = set()  # (marble, trapdoor) it fell through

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

    def record(
        clock: float, ball: int, kind: str, index: int, speed: float, at: FloatArray
    ) -> None:
        hits.append(Hit(clock, ball, kind, index, speed, float(at[0]), float(at[1])))

    for step in range(steps):
        clock = (step + 1) * dt
        before = p.copy()
        shut = (
            np.nonzero((clock + doors[:, 7]) % doors[:, 5] >= doors[:, 6])[0]
            if len(doors)
            else np.zeros(0, dtype=np.int64)
        )
        v[racing, 1] += GRAVITY * dt
        speed = np.hypot(v[:, 0], v[:, 1])
        v *= np.minimum(1.0, MAX_SPEED / np.maximum(speed, 1e-9))[:, None]
        p[racing] += v[racing] * dt
        roll[racing] += v[racing, 0] * dt / r
        if len(spinners):
            sa, sb = _spinner_parts(spinners, clock)
        for it in range(ITERATIONS):
            first = it == 0
            balls, parts, hit_speed, normal = _contact(
                p, v, racing, r, statics_a, statics_b, statics_r, statics_e, None
            )
            for ball, part, s, nrm in zip(balls, parts, hit_speed, normal, strict=True):
                if first and s > HIT_SPEED:
                    is_peg = part >= len(caps)
                    index = int(part - len(caps)) if is_peg else int(part)
                    record(
                        clock, int(ball), "peg" if is_peg else "wall", index, s, p[ball] - nrm * r
                    )
            if len(shut):  # a shut trapdoor is part of its ramp
                balls, _, hit_speed, normal = _contact(
                    p,
                    v,
                    racing,
                    r,
                    doors[shut, 0:2],
                    doors[shut, 2:4],
                    doors[shut, 4],
                    door_e[shut],
                    None,
                )
                for ball, s, nrm in zip(balls, hit_speed, normal, strict=True):
                    if first and s > HIT_SPEED:
                        record(clock, int(ball), "wall", 0, s, p[ball] - nrm * r)
            if len(bumpers):  # a bumper bounces a marble and kicks it away
                balls, parts, hit_speed, normal = _contact(
                    p, v, racing, r, bumpers[:, 0:2], bumpers[:, 0:2], bumpers[:, 2], bump_e, None
                )
                if len(balls):  # sideways like pinball: one landing on top only hops off
                    outward = (v[balls] * normal).sum(-1)
                    kick = KICK_SPEED * (0.3 + 0.7 * np.abs(normal[:, 0]))
                    v[balls] += np.maximum(kick - outward, 0.0)[:, None] * normal
                    if first:
                        for ball, part, nrm in zip(balls, parts, normal, strict=True):
                            record(
                                clock, int(ball), "bumper", int(part), KICK_SPEED, p[ball] - nrm * r
                            )
            if intact.any():  # glass cracks under hard hits; a floor also gives way under a pack
                live_glass = np.nonzero(intact)[0]
                balls, parts, hit_speed, normal = _contact(
                    p,
                    v,
                    racing,
                    r,
                    glass[live_glass, 0:2],
                    glass[live_glass, 2:4],
                    glass[live_glass, 4],
                    glass_e[live_glass],
                    None,
                )
                for ball, part, s, nrm in zip(balls, parts, hit_speed, normal, strict=True):
                    g = int(live_glass[part])
                    landed[g] = min(landed[g], clock)
                    key = (int(ball), g)
                    if first and s > BREAK_SPEED and clock - cracked.get(key, -1.0) > 0.08:
                        cracked[key] = clock
                        hp[g] -= 1
                        record(clock, int(ball), "glass", g, s, p[ball] - nrm * r)
            if len(spinners):
                q = _closest(p, sa, sb)
                rel = q - spinners[None, :, 0:2]
                surface = spinners[None, :, 5:6] * np.stack([-rel[..., 1], rel[..., 0]], axis=-1)
                balls, _, hit_speed, normal = _contact(
                    p, v, racing, r, sa, sb, spin_r, spin_e, surface
                )
                for ball, s, nrm in zip(balls, hit_speed, normal, strict=True):
                    if first and s > HIT_SPEED:
                        record(clock, int(ball), "spinner", 0, s, p[ball] - nrm * r)
            pair, hit_speed, at = _collide_balls(p, v, racing, r)
            for ball, s, point in zip(pair, hit_speed, at, strict=True):
                if first and s > HIT_SPEED * 1.5:
                    record(clock, int(ball), "ball", 0, s, point)
        for d in sorted(set(range(len(doors))) - {int(i) for i in shut}):
            # an open trapdoor: whoever crosses its line going down has dropped through
            hx, hy, tx, ty = doors[d, :4]
            k = (ty - hy) / (tx - hx)
            live = np.nonzero(racing)[0]
            above = before[live, 1] < hy + k * (before[live, 0] - hx)
            below = p[live, 1] >= hy + k * (p[live, 0] - hx)
            over = (p[live, 0] >= min(hx, tx)) & (p[live, 0] <= max(hx, tx))
            for ball in (int(b) for b in live[above & below & over]):
                if (ball, d) not in dropped:
                    dropped.add((ball, d))
                    record(clock, ball, "door", d, float(np.hypot(v[ball, 0], v[ball, 1])), p[ball])
        for bar in (int(i) for i in np.nonzero(intact)[0]):
            if hp[bar] <= 0 or (bar in course.floors and clock - landed[bar] >= GLASS_HOLD_S):
                intact[bar] = False
                breaks[bar] = clock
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
        breaks=breaks,
        end_pos=end_pos,
        end_roll=roll.copy(),
    )


def ranks(run: LegRun, fps: int) -> tuple[NDArray[np.int64], list[tuple[float, int]]]:
    """Live places per frame (1 leads), and the called lead changes as (leg clock, marble).

    Marbles across the line keep their places; the rest are placed by how far down the course they
    are, averaged over a few frames so near ties do not flicker. Every ramp slopes down the way
    marbles roll, so further down is further along. The crown moves only to a marble that has led
    for a moment, and a change is called only after the start and not too soon after the last."""
    frames, n = run.ys.shape
    kernel = np.ones(RANK_SMOOTH) / RANK_SMOOTH
    pad = RANK_SMOOTH // 2
    padded = np.pad(run.ys, ((pad, pad), (0, 0)), mode="edge")
    depth = np.stack([np.convolve(padded[:, j], kernel, mode="valid") for j in range(n)], axis=1)
    out = np.zeros((frames, n), dtype=np.int64)
    calls: list[tuple[float, int]] = []
    crowned = -1
    candidate, since = -1, 0.0
    for f in range(frames):
        clock = f / fps
        done = [j for j in run.order if run.finish[j] <= clock]
        rest = sorted((j for j in range(n) if j not in done), key=lambda j: -depth[f, j])
        places = done + rest
        leader = places[0]
        if crowned < 0 or done:  # the first leader, or whoever crossed the line first
            crowned, candidate = leader, -1
        elif leader == crowned:
            candidate = -1
        else:
            if leader != candidate:
                candidate, since = leader, clock
            if clock - since >= LEAD_HOLD_S:
                if clock >= LEAD_FIRST_S and (not calls or clock - calls[-1][0] >= LEAD_GAP_S):
                    calls.append((clock, leader))
                crowned, candidate = leader, -1
        if places[0] != crowned:  # the crown holds while a challenger flickers past
            places.remove(crowned)
            places.insert(0, crowned)
        for place, j in enumerate(places):
            out[f, j] = place + 1
    calls = [(t, j) for t, j in calls if t < run.end - 0.3]
    return out, calls


def _score(run: LegRun, course: Course, budget: float, leads: int) -> float:
    """Lower is better: a race that fills most of its time, then a close finish, lead changes
    and plenty of action."""
    if run.time_up:
        return 1000.0 + run.end
    low, high = FILL[0] * budget, FILL[1] * budget
    fit = max(low - run.end, run.end - high, 0.0) / budget * 10.0
    if run.eliminated:
        best_out = run.end_pos[run.eliminated[0], 1]
        closeness = (course.finish - best_out) / (course.finish - course.gate_y)
    else:
        closeness = 0.0
    action = sum(1 for h in run.hits if h.kind in ("bumper", "glass") or h.speed > SPARK_SPEED)
    drops = sum(1 for h in run.hits if h.kind == "door")
    lively = (
        0.12 * min(leads, 3)
        + 0.15 * min(action / max(run.end, 1.0) / 4.0, 1.0)
        + 0.12 * min(drops, 3)
    )
    return float(fit + 0.6 * max(closeness, 0.0) - lively)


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
    places: NDArray[np.int64]  # (frames, n) live places on the leg clock's frames
    leads: list[tuple[float, int]]  # called lead changes: (leg clock, marble)
    cams: FloatArray  # (frames,) the camera on the leg clock's frames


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


@dataclass(frozen=True)
class Raced:
    """A leg as raced, before it is laid on the timeline."""

    entrants: list[int]
    advance: int
    variant: int
    course: Course
    run: LegRun
    places: NDArray[np.int64]
    leads: list[tuple[float, int]]


def camera(run: LegRun, places: NDArray[np.int64], box: Box, advance: int, fps: int) -> FloatArray:
    """The camera down the course on each frame: it eases after the fight for the last place that
    advances, but never lets the front of the race slip out of view, so every crossing is filmed
    at the line."""
    frames = len(run.ys)
    middle = (box.view_top + box.view_bottom) / 2
    ease = 1.0 - math.exp(-1.0 / (fps * CAM_TAU_S))
    cams = np.zeros(frames)
    cam = 0.0
    for f in range(frames):
        clock = f / fps
        racing = [
            int(j)
            for j in np.argsort(places[f])
            if not (run.finish[j] <= clock)  # nan (not crossed) compares false
        ]
        if racing:
            front = float(run.ys[f, racing[0]])
            done = len(places[f]) - len(racing)
            bubble_at = min(max(advance - done, 0), len(racing) - 1)
            bubble = float(run.ys[f, racing[bubble_at]])
        else:
            front = bubble = box.finish
        floor = front - box.view_bottom + 0.6  # the lowest the front may sit on the frame
        target = min(max((front + bubble) / 2 - middle, floor, 0.0), box.max_cam)
        cam += (target - cam) * ease
        cam = min(max(cam, floor), box.max_cam)  # easing never lets the front slip out of view
        cams[f] = cam
    return cams


def _race_legs(
    codes: list[str], counts: list[int], timing: Timing, box: Box, r: float, budget: float
) -> list[Raced]:
    """Every leg's race: a few seeded courses and starting orders, keeping the best."""
    order = [int(v) for v in np.random.default_rng([timing.seed, 7]).permutation(len(VARIANTS))]
    raced: list[Raced] = []
    entrants = list(range(len(codes)))
    previous = -1
    for k, advance in enumerate(counts):
        tried = [v for v in order if v != previous]
        best: tuple[float, Raced] | None = None
        for candidate in range(CANDIDATES):
            variant = tried[(k + candidate) % len(tried)]
            rng = np.random.default_rng([timing.seed, k, candidate])
            course = build_course(rng, box, r, len(entrants), variant)
            run = simulate(course, r, advance, budget, timing.fps)
            places, leads = ranks(run, timing.fps)
            score = _score(run, course, budget, len(leads))
            if best is None or score < best[0]:
                best = (score, Raced(entrants, advance, variant, course, run, places, leads))
        assert best is not None
        raced.append(best[1])
        entrants = [entrants[j] for j in best[1].run.order]
        previous = best[1].variant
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
    # the final's loser bursts during the winner's moment: only earlier legs pause for OUT_S
    fixed = INTRO_S + (legs - 1) * (ENTER_S + OUT_S + RESULTS_S) + WIN_S + RESET_S
    budget = (duration - fixed) / legs
    if budget < MIN_RACE_S:
        raise ValueError(
            f"{duration:.1f} s is too short for {legs} legs: "
            f"need at least {fixed + MIN_RACE_S * legs:.1f} s"
        )
    box = box_for(width, height)
    r = ball_radius(len(codes), box)
    raced = _race_legs(codes, counts, timing, box, r, budget)

    # What the races leave goes to the waits between legs (up to a cap) and then the winner.
    slack = duration - fixed - sum(leg.run.end for leg in raced)
    extra = min(slack * 0.5 / (legs - 1), MAX_RESULTS_EXTRA_S) if legs > 1 else 0.0

    laid: list[Leg] = []
    start = 0.0
    for k, rc in enumerate(raced):
        gate = round((INTRO_S if k == 0 else start + ENTER_S) * fps) / fps
        end = gate + rc.run.end
        last = k == legs - 1
        nxt = end if last else end + OUT_S + RESULTS_S + extra
        laid.append(
            Leg(
                rc.entrants,
                rc.advance,
                rc.variant,
                rc.course,
                rc.run,
                start,
                gate,
                end,
                nxt,
                rc.places,
                rc.leads,
                camera(rc.run, rc.places, box, rc.advance, fps),
            )
        )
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
            if hit.time <= leg.run.end and hit.kind != "door":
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
                elif hit.kind == "bumper":
                    add(t, "pop", _value(5 + round(6 * u)), 0.32, pan_of(hit.x))
                elif hit.kind == "glass":
                    add(t, "tick", _value(11 + round(3 * u)), 0.22 + 0.2 * loud, pan_of(hit.x))
                elif hit.kind == "spinner":
                    add(t, "click", 0.75, 0.2 + 0.25 * loud, pan_of(hit.x))
                elif hit.kind == "ball":
                    add(t, "click", 0.5, 0.1 + 0.15 * loud, pan_of(hit.x))
                else:
                    add(t, "click", 0.3, 0.08 + 0.14 * loud, pan_of(hit.x))
        for g, when in leg.run.breaks.items():  # glass shattering
            bar = leg.course.glass[g]
            x = (bar[0] + bar[2]) / 2
            floor = g in leg.course.floors
            add(
                leg.gate + when,
                "shatter",
                0.85 if floor else 0.6,
                0.5 if floor else 0.32,
                pan_of(x),
            )
        door_sounded: dict[int, float] = {}
        for hit in leg.run.hits:  # a marble dropping through a trapdoor: a low thump and the latch
            if hit.kind != "door" or hit.time > leg.run.end:
                continue
            if hit.time - door_sounded.get(hit.index, -1.0) < DOOR_SOUND_GAP_S:
                continue
            door_sounded[hit.index] = hit.time
            add(leg.gate + hit.time, "pop", _value(1), 0.36, pan_of(hit.x))
            add(leg.gate + hit.time, "click", 0.6, 0.22, pan_of(hit.x))
        for when, _ in leg.leads:  # a new leader: a quick rising pair
            add(leg.gate + when, "tick", _value(9), 0.3)
            add(leg.gate + when + 0.07, "tick", _value(12), 0.3)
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
    float, float, float, float, float, float, float, float
]  # x, y, roll, scale, state, glow, place, rank
HIDDEN: Ball = (0.0, 0.0, 0.0, 0.0, GONE, 0.0, 0.0, 0.0)


def _stage(p: Plan) -> tuple[float, float]:
    """Where the winner stands on the frame (not the course): add the camera for world y."""
    return STAGE[0] * p.box.width, STAGE[1] * p.box.height


def _cam(p: Plan, k: int, t: float) -> float:
    """The camera for leg k at time t: at the top until the gate opens, then following the race,
    then held where the race ended."""
    leg = p.legs[k]
    if t < leg.gate:
        return 0.0
    return float(leg.cams[min(round((t - leg.gate) * p.fps), len(leg.cams) - 1)])


def _reset(p: Plan, e: int, t: float) -> Ball:
    """Everyone drops back into the opening grid; the winner shrinks back into its place."""
    first = p.legs[0]
    j0 = first.entrants.index(e)
    gx, gy = float(first.course.spawn[j0, 0]), float(first.course.spawn[j0, 1])
    u = t - p.reset_start
    if e == p.winner:
        k = _ease((u - SWAP_OUT_S) / (RESET_S - SWAP_OUT_S - 0.05))
        sx, sy = _stage(p)
        if u < SWAP_OUT_S:  # the last course is still shown, under its camera
            sy += _cam(p, len(p.legs) - 1, t)
        spin = 0.6 * (p.reset_start - p.win_start - WIN_FALL_S)
        return (
            sx + (gx - sx) * k,
            sy + (gy - sy) * k,
            spin * (1.0 - k),
            WIN_SCALE + (1.0 - WIN_SCALE) * k,
            RACING,
            0.0,
            0.0,
            0.0,
        )
    gap = stagger(len(p.codes), RESET_ROOM)
    pop = _back((u - SWAP_OUT_S - SWAP_IN_S - gap * j0) / POP_S)
    return gx, gy, 0.0, pop, RACING, 0.0, 0.0, 0.0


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
        return x0, y0, roll0, fade, ADVANCED, 1.0, place, place
    vx, vy = float(run.finish_v[j, 0]), float(run.finish_v[j, 1])
    x = x0 + vx * age
    y = y0 + vy * age + 0.5 * GRAVITY * age * age
    roll = roll0 + vx * age / p.r
    lit = max(glow, 1.0 - age / 0.3)
    if k == len(p.legs) - 1 and place == 1 and age >= WIN_FALL_S:  # the winner on the stage
        u = age - WIN_FALL_S
        sx, sy = _stage(p)
        sy += _cam(p, k, leg.gate + clock)
        stage = WIN_SCALE * _back(u / 0.5)
        return sx, sy, 0.6 * u, stage, ADVANCED, max(0.0, 1.0 - u), place, place
    return x, y, roll, fade, ADVANCED, lit, place, place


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
            return sx, sy, 0.0, 1.0, RACING, 0.0, 0.0, 0.0
        gap = stagger(len(leg.entrants), ENTER_ROOM)
        pop = _back((t - leg.start - SWAP_OUT_S - SWAP_IN_S - gap * j) / POP_S)
        return sx, sy, 0.0, pop, RACING, 0.0, 0.0, 0.0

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
        return x, y, float(run.end_roll[j]), scale, OUT, 1.0, 0.0, 0.0
    frame = min(round(clock * p.fps), len(run.xs) - 1)
    return (
        float(run.xs[frame, j]),
        float(run.ys[frame, j]),
        float(run.rolls[frame, j]),
        1.0,
        RACING,
        glow,
        0.0,
        float(leg.places[frame, j]),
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
            v["cam"] = _cam(p, len(p.legs) - 1, t)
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
    v["cam"] = _cam(p, shown, t)
    v["clock"] = t - drawn.gate
    v["gate"] = 1.0 - _ease((t - drawn.gate) / 0.15) if shown == k else 0.0
    clock = t - drawn.gate
    v["qualified"] = float(sum(1 for j in drawn.run.order if drawn.run.finish[j] <= clock))
    v["title"] = 1.0 - _ease((t - TITLE_S) / 0.4) if k == 0 else 0.0
    if not last and t >= leg.end:
        v["results"] = _ease((t - leg.end - 0.25) / 0.25)
    elif k > 0 and t < leg.start + RESULTS_HOLD_S + 0.2:  # held over the next course a moment
        v["results"] = 1.0 - _ease((t - leg.start - RESULTS_HOLD_S) / 0.2)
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
    floors = [
        lg.gate + when
        for lg in p.legs
        for g, when in lg.run.breaks.items()
        if g in lg.course.floors
    ]
    v["flash"] = max(
        0.4 * _pulse(t, ends, 0.12), _pulse(t, [p.win_start], 0.2), 0.3 * _pulse(t, floors, 0.1)
    )
    v["shake"] = max(
        0.5 * _pulse(t, ends, 0.1), _pulse(t, [p.win_start], 0.15), 0.6 * _pulse(t, floors, 0.12)
    )
    return [v[c] for c in SCENE_CHANNELS]


def _glows(p: Plan) -> dict[tuple[int, int], list[float]]:
    """Hit times per (leg, marble), for the glow channel."""
    times: dict[tuple[int, int], list[float]] = {}
    for k, leg in enumerate(p.legs):
        for hit in leg.run.hits:
            if hit.kind in ("peg", "spinner", "bumper", "door") and hit.time <= leg.run.end:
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


def _sparks(p: Plan, leg: Leg) -> list[tuple[int, float, float, float]]:
    """Hard impacts as (frame, x, y, power), the strongest few per frame."""
    per_frame: dict[int, list[tuple[float, Hit]]] = {}
    for hit in leg.run.hits:
        if hit.time > leg.run.end:
            continue
        if hit.kind == "door":
            power = 0.9
        elif hit.kind in ("bumper", "glass"):
            power = 0.8
        elif hit.speed >= SPARK_SPEED:
            power = min(hit.speed / 8.0, 1.0)
        else:
            continue
        per_frame.setdefault(round((leg.gate + hit.time) * p.fps), []).append((power, hit))
    out = []
    for frame, items in sorted(per_frame.items()):
        items.sort(key=lambda ph: -ph[0])
        out += [(frame, h.x, h.y, power) for power, h in items[:4]]
    return out


def layout(p: Plan, schema_version: str) -> StatesRaceLayout:
    fps = p.fps
    entrants = []
    for code in p.codes:
        body, dark = state_colors(code)
        entrants.append(RaceEntrant(code=code, name=STATE_NAMES[code], color=body, dark=dark))
    legs = []
    for k, leg in enumerate(p.legs):
        c = leg.course

        def hits_of(
            kind: str, run: LegRun = leg.run, gate: float = leg.gate
        ) -> list[tuple[int, int]]:
            return [
                (round((gate + h.time) * fps), h.index)
                for h in run.hits
                if h.kind == kind and h.time <= run.end
            ]

        peg_hits = hits_of("peg")
        bumper_hits = hits_of("bumper")
        glass_hits = hits_of("glass")
        door_drops = hits_of("door")
        sparks = _sparks(p, leg)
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
                bumpers=[RacePeg(x=x, y=y, radius=rad) for x, y, rad in c.bumpers],
                bumper_hit_frames=[f for f, _ in bumper_hits],
                bumper_hit_bumpers=[i for _, i in bumper_hits],
                glass=[
                    RaceGlass(ax=ax, ay=ay, bx=bx, by=by, radius=rad, hp=hp)
                    for ax, ay, bx, by, rad, hp in c.glass
                ],
                glass_hit_frames=[f for f, _ in glass_hits],
                glass_hit_blocks=[i for _, i in glass_hits],
                glass_break_frames=[
                    round((leg.gate + leg.run.breaks[g]) * fps) if g in leg.run.breaks else -1
                    for g in range(len(c.glass))
                ],
                doors=[
                    RaceDoor(ax=ax, ay=ay, bx=bx, by=by, radius=rad, period=pe, open=op, phase=ph)
                    for ax, ay, bx, by, rad, pe, op, ph in c.doors
                ],
                door_drop_frames=[f for f, _ in door_drops],
                door_drop_doors=[i for _, i in door_drops],
                spark_frames=[f for f, *_ in sparks],
                spark_x=[x for _, x, _, _ in sparks],
                spark_y=[y for _, _, y, _ in sparks],
                spark_power=[pw for *_, pw in sparks],
                leader_frames=[round((leg.gate + when) * fps) for when, _ in leg.leads],
                leader_entrants=[leg.entrants[j] for _, j in leg.leads],
            )
        )
    return StatesRaceLayout(
        schema_version=schema_version,
        world_width=p.box.width,
        world_height=p.box.height,
        view_top=p.box.view_top,
        view_bottom=p.box.view_bottom,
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
