"""Sorting machine: shuffled chips that sort themselves through a bitonic sorting network.

The chips are stacked from top to bottom, each as long as its value. A bitonic network sorts them
in stages, and every stage compares fixed pairs of slots all at once. A stage ripples from the top
of the stack to the bottom: each compared pair flashes, and a pair in the wrong order lifts past
each other and lands in the other's slot, striking a note pitched by the pair's value. The more
ordered the stack gets, the more each stage's ripple of notes becomes a rising run.

The loop is shaped as tension, payoff and release:
- tension: the stages come faster and faster, the chips glow brighter, a riser builds and the
  camera pushes in;
- payoff: on the last landing the stack is sorted into a pyramid; a scanline sweeps down it
  playing a rising run, and the key's chord lands with a flash;
- release: the camera eases back, the chips scatter back to the opening shuffle with a riffle of
  clicks, and the loop starts over on the shuffle it opened with.

Units: slots are 1 apart, slot 0 at the top; chip k has value k / (count - 1) and ends in slot k.
Times are in seconds; frames only sample them.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from invisible_engine.audio.mixer import SWELL_SECONDS, Event
from invisible_engine.audio.scale import PENTATONIC_MAJOR
from invisible_engine.generators.base import GeneratorOutput, Timing

FloatArray = NDArray[np.float64]

CHANNELS = ["x", "y", "z", "length", "pop", "glow"]
# counter: swaps landed so far, spinning back to 0 as the chips scatter; solved: 1 while sorted.
SCENE_CHANNELS = ["zoom", "yaw", "flash", "scanY", "scanAlpha", "counter", "solved"]

# The shape of the loop, in seconds. What is left of the duration goes to the sort.
# The first stage starts on frame 0: viewers decide in the first half-second, so the video opens
# in motion and the shuffle rests at the end of the loop instead.
START_S = 0.0  # the shuffle at rest before the first stage
SWEEP_GAP_S = 0.15  # sorted, before the scanline sets off
SWEEP_S = 1.6  # the scanline's trip down the stack
HOLD_S = 1.4  # after the chord, before the scatter
SCATTER_S = 1.3  # first chip leaving to last chip landing
SCATTER_TRAVEL_S = 0.7  # one chip's flight in the scatter
REST_S = 0.65  # the shuffle at rest before the loop ends
MIN_STAGE_S = 0.3  # the shortest average stage that still reads
TAIL_S = START_S + SWEEP_GAP_S + SWEEP_S + HOLD_S + SCATTER_S + REST_S

ACCEL = 0.5  # the last stage's length as a share of the first's
SPREAD = 0.42  # share of a stage the top-to-bottom ripple takes
TRAVEL = 0.45  # share of a stage one swap's flight takes, at most TRAVEL_MAX_S
TRAVEL_MAX_S = 0.45
TENSION = 0.3  # share of the sort the build-up takes
ZOOM = 0.07  # extra magnification at the height of the build
FLASH_S = 0.35  # time constant of the chord's flash
SCAN_FADE_S = 0.12  # the scanline fades in and out over this long
SOLVED_FADE_S = 0.15  # the "sorted" state fades in and out over this long

LENGTH_SHARE = 0.62  # the longest chip as a share of the stack's height
SHORTEST = 0.12  # the shortest chip as a share of the longest
LIFT = 1.3  # how far swapping chips move toward and away from the camera; chips are under 1 deep
SCATTER_LIFT = 2.2
SCATTER_SWING = 0.12  # sideways swing in the scatter, as a share of the longest chip

# The mixer maps event values onto three octaves of a five-note scale. Sweep notes sit on that grid
# so the run climbs one note at a time.
SWEEP_NOTES = 3 * len(PENTATONIC_MAJOR)
PAN_WIDTH = 0.45


@dataclass(frozen=True)
class Move:
    start: float
    end: float
    origin: int  # slot
    target: int  # slot
    lift: float  # toward the camera at the middle of the flight; negative is away
    swing: float  # sideways at the middle of the flight


@dataclass(frozen=True)
class Pulse:
    """A flash of light and a pop in size that decay after `time`. chip -1 means every chip."""

    chip: int
    time: float
    glow: float
    glow_tau: float
    pop: float = 0.0
    pop_tau: float = 0.1


@dataclass(frozen=True)
class Timeline:
    duration: float
    stage_starts: tuple[float, ...]
    stage_lengths: tuple[float, ...]
    tension_start: float
    sorted_at: float
    sweep_start: float
    chord_at: float
    scatter_start: float


@dataclass
class Plan:
    count: int
    timeline: Timeline
    shuffle: NDArray[np.int64]  # shuffle[slot] is the chip in that slot at the start
    lengths: FloatArray  # per chip
    moves: list[list[Move]]  # per chip, in time order
    pulses: list[Pulse] = field(default_factory=list)
    events: list[Event] = field(default_factory=list)
    swaps: int = 0
    swap_landings: list[float] = field(default_factory=list)
    scatter_landings: list[float] = field(default_factory=list)


def bitonic_stages(count: int) -> list[list[tuple[int, int, bool]]]:
    """A bitonic sorting network, stage by stage: (upper slot, lower slot, ascending).

    An ascending comparator leaves the smaller chip in the upper slot. The last merge is
    ascending throughout, so the network sorts slot 0 smallest.
    """
    if count < 2 or count & (count - 1):
        raise ValueError(f"a bitonic network needs a power of two of at least 2, got {count}")
    stages: list[list[tuple[int, int, bool]]] = []
    size = 2
    while size <= count:
        stride = size // 2
        while stride >= 1:
            stages.append(
                [(i, i ^ stride, (i & size) == 0) for i in range(count) if (i ^ stride) > i]
            )
            stride //= 2
        size *= 2
    return stages


def timeline(count: int, duration: float) -> Timeline:
    stages = len(bitonic_stages(count))
    sort_span = duration - TAIL_S
    if sort_span < stages * MIN_STAGE_S:
        raise ValueError(
            f"{count} chips need at least {TAIL_S + stages * MIN_STAGE_S:.1f} s for "
            f"{stages} stages; this Short is {duration:.1f} s"
        )
    ratio = ACCEL ** (1.0 / (stages - 1))
    weights = ratio ** np.arange(stages, dtype=np.float64)
    lengths = sort_span * weights / weights.sum()
    starts = START_S + np.concatenate([[0.0], np.cumsum(lengths)[:-1]])
    sorted_at = START_S + sort_span
    sweep_start = sorted_at + SWEEP_GAP_S
    chord_at = sweep_start + SWEEP_S
    return Timeline(
        duration=duration,
        stage_starts=tuple(float(s) for s in starts),
        stage_lengths=tuple(float(s) for s in lengths),
        tension_start=sorted_at - TENSION * sort_span,
        sorted_at=sorted_at,
        sweep_start=sweep_start,
        chord_at=chord_at,
        scatter_start=chord_at + HOLD_S,
    )


def _arc(t: FloatArray, tl: Timeline) -> tuple[FloatArray, FloatArray]:
    """Build-up (0 to 1 over the last stages, held through the sweep), and release after the chord.

    Returns (build, release).
    """
    rise = np.clip((t - tl.tension_start) / (tl.sorted_at - tl.tension_start), 0.0, 1.0) ** 2
    build = np.where(t <= tl.chord_at, rise, 0.0)
    release = np.where(t > tl.chord_at, np.clip(1.0 - (t - tl.chord_at) / HOLD_S, 0.0, 1.0), 0.0)
    return build, release**3


def _build_at(time: float, tl: Timeline) -> float:
    return float(_arc(np.array([time]), tl)[0][0])


def _pan(value: float) -> float:
    return (2.0 * value - 1.0) * PAN_WIDTH


def plan(count: int, timing: Timing) -> Plan:
    """Runs the network on the seed's shuffle and lays out every move, flash and sound in time."""
    fps = timing.fps
    duration = timing.duration_frames / fps
    tl = timeline(count, duration)
    rng = np.random.default_rng(timing.seed)
    shuffle = rng.permutation(count).astype(np.int64)
    longest = LENGTH_SHARE * count
    lengths = longest * (SHORTEST + (1.0 - SHORTEST) * np.arange(count) / (count - 1))
    p = Plan(count, tl, shuffle, lengths, [[] for _ in range(count)])
    last = count - 1

    chip_at = shuffle.copy()
    for stage, comparators in enumerate(bitonic_stages(count)):
        start, length = tl.stage_starts[stage], tl.stage_lengths[stage]
        travel = min(TRAVEL * length, TRAVEL_MAX_S)
        for upper, lower, ascending in comparators:
            when = start + SPREAD * length * upper / last
            a, b = int(chip_at[upper]), int(chip_at[lower])
            value = (a + b) / (2 * last)
            if (a > b) != ascending:  # already in order: a quiet check
                p.events.append(Event(when * fps, "click", value, 0.07, _pan(value)))
                p.pulses += [Pulse(a, when, 0.22, 0.2), Pulse(b, when, 0.22, 0.2)]
                continue
            landed = when + travel
            p.moves[a].append(Move(when, landed, upper, lower, LIFT, 0.0))
            p.moves[b].append(Move(when, landed, lower, upper, -LIFT, 0.0))
            chip_at[upper], chip_at[lower] = b, a
            p.swaps += 1
            p.swap_landings.append(landed)
            # A crescendo: strikes start soft and swell into the payoff, which stays the loudest.
            gain = 0.14 + 0.2 * _build_at(landed, tl)
            p.events.append(Event(landed * fps, "tick", value, gain, _pan(value)))
            for chip in (a, b):
                p.pulses += [Pulse(chip, when, 0.35, 0.2), Pulse(chip, landed, 0.9, 0.18, 0.25)]
    if not np.array_equal(chip_at, np.arange(count)):
        raise RuntimeError("the sorting network left the chips unsorted")

    # Payoff: the scanline lights each chip and plays a rising run, then the chord lands.
    def passes(slot: int) -> float:
        return tl.sweep_start + SWEEP_S * (slot + 0.5) / count

    note = -1
    for slot in range(count):
        value = slot / last
        p.pulses.append(Pulse(slot, passes(slot), 1.3, 0.5, 0.2, 0.2))
        p.events.append(Event(passes(slot) * fps, "click", value, 0.07, _pan(value)))
        step = round(value * (SWEEP_NOTES - 1))
        if step != note:
            note = step
            pitch = step / (SWEEP_NOTES - 1)
            p.events.append(Event(passes(slot) * fps, "tick", pitch, 0.5, _pan(pitch)))
    p.events.append(Event(tl.chord_at * fps, "chime", 0.0, 1.0, 0.0))
    p.pulses.append(Pulse(-1, tl.chord_at, 0.8, 0.6, 0.18, 0.25))
    if tl.chord_at - SWELL_SECONDS >= START_S:  # the riser ends on the chord
        p.events.append(Event(tl.chord_at * fps, "swell", 0.0, 0.45, 0.0))

    # Release: each chip flies back to its opening slot; the landings riffle like a shuffled deck.
    window = SCATTER_S - SCATTER_TRAVEL_S
    home = np.argsort(shuffle)  # home[chip] is the chip's opening slot
    for rank, chip in enumerate(rng.permutation(count)):
        leave = tl.scatter_start + window * rank / last
        land = leave + SCATTER_TRAVEL_S
        side = 1.0 if rng.random() < 0.5 else -1.0
        lift = side * SCATTER_LIFT * float(rng.uniform(0.5, 1.0))
        swing = SCATTER_SWING * longest * float(rng.uniform(-1.0, 1.0))
        p.moves[int(chip)].append(Move(leave, land, int(chip), int(home[chip]), lift, swing))
        p.pulses.append(Pulse(int(chip), land, 0.45, 0.15, 0.2))
        p.scatter_landings.append(land)
        pan = float(rng.uniform(-0.6, 0.6))
        p.events.append(Event(land * fps, "click", int(chip) / last, 0.16, pan))
    return p


def _slot_y(slot: float, count: int) -> float:
    return (count - 1) / 2.0 - slot


def _ease(u: FloatArray) -> FloatArray:
    """Cubic ease in and out: the chip sets off gently and settles into its slot."""
    return np.where(u < 0.5, 4.0 * u**3, 1.0 - (2.0 - 2.0 * u) ** 3 / 2.0)


def _positions(t: FloatArray, p: Plan) -> tuple[FloatArray, FloatArray, FloatArray]:
    n = p.count
    home = np.argsort(p.shuffle)
    x = np.zeros((t.size, n))
    y = np.empty((t.size, n))
    z = np.zeros((t.size, n))
    for chip in range(n):
        column = np.full(t.size, _slot_y(float(home[chip]), n))
        for move in p.moves[chip]:
            u = np.clip((t - move.start) / (move.end - move.start), 0.0, 1.0)
            y0, y1 = _slot_y(move.origin, n), _slot_y(move.target, n)
            column = np.where(t >= move.start, y0 + (y1 - y0) * _ease(u), column)
            bump = np.sin(np.pi * u)
            z[:, chip] += move.lift * bump
            x[:, chip] += move.swing * bump
        y[:, chip] = column
    return x, y, z


def _pulses(t: FloatArray, p: Plan) -> tuple[FloatArray, FloatArray]:
    """Sums every pulse per chip. Ages wrap around the loop, so a late flash fades into frame 0."""
    chips = np.array([q.chip for q in p.pulses])
    times = np.array([q.time for q in p.pulses])
    glow_amp = np.array([q.glow for q in p.pulses])
    glow_tau = np.array([q.glow_tau for q in p.pulses])
    pop_amp = np.array([q.pop for q in p.pulses])
    pop_tau = np.array([q.pop_tau for q in p.pulses])
    owner = np.zeros((len(p.pulses), p.count))
    owner[chips >= 0, chips[chips >= 0]] = 1.0
    owner[chips < 0, :] = 1.0
    glow = np.empty((t.size, p.count))
    pop = np.empty((t.size, p.count))
    for begin in range(0, t.size, 256):  # in blocks, to bound memory on long Shorts
        block = t[begin : begin + 256]
        age = np.mod(block[:, None] - times[None, :], p.timeline.duration)
        glow[begin : begin + 256] = (glow_amp * np.exp(-age / glow_tau)) @ owner
        pop[begin : begin + 256] = (pop_amp * np.exp(-age / pop_tau)) @ owner
    return glow, pop


def _state(t: FloatArray, p: Plan) -> FloatArray:
    """Every chip's channels at the given times: [times, chips, channels]."""
    x, y, z = _positions(t, p)
    glow, pop = _pulses(t, p)
    build, release = _arc(t, p.timeline)
    out = np.empty((t.size, p.count, len(CHANNELS)))
    out[..., 0] = x
    out[..., 1] = y
    out[..., 2] = z
    out[..., 3] = p.lengths[None, :]
    out[..., 4] = 1.0 + pop
    out[..., 5] = 0.12 + 0.3 * np.maximum(build, release)[:, None] + glow
    return out


def _scene(t: FloatArray, p: Plan) -> FloatArray:
    tl = p.timeline
    build, release = _arc(t, tl)
    since_chord = np.mod(t - tl.chord_at, tl.duration)
    u = (t - tl.sweep_start) / SWEEP_S
    sweeping = (u >= 0.0) & (u <= 1.0)
    out = np.empty((t.size, 1, len(SCENE_CHANNELS)))
    out[:, 0, 0] = 1.0 + ZOOM * np.maximum(build, release)
    out[:, 0, 1] = np.sin(2.0 * np.pi * t / tl.duration)
    out[:, 0, 2] = np.where(since_chord < 8 * FLASH_S, np.exp(-since_chord / FLASH_S), 0.0)
    out[:, 0, 3] = np.where(sweeping, p.count / 2.0 - p.count * np.clip(u, 0.0, 1.0), 0.0)
    fade = np.clip(np.minimum(u, 1.0 - u) * SWEEP_S / SCAN_FADE_S, 0.0, 1.0)
    out[:, 0, 4] = np.where(sweeping, fade, 0.0)
    landed = np.searchsorted(np.sort(p.swap_landings), t, side="right")
    home = np.searchsorted(np.sort(p.scatter_landings), t, side="right")
    out[:, 0, 5] = landed - p.swaps * home / p.count
    solved_in = np.clip((t - tl.sorted_at) / SOLVED_FADE_S, 0.0, 1.0)
    solved_out = np.clip((tl.scatter_start - t) / SOLVED_FADE_S, 0.0, 1.0)
    out[:, 0, 6] = solved_in * solved_out
    return out


def generate(algorithm: str, count: int, timing: Timing) -> GeneratorOutput:
    if algorithm != "bitonic":
        raise ValueError(f"no sorting network called {algorithm!r}")
    p = plan(count, timing)
    t = np.arange(timing.duration_frames, dtype=np.float64) / timing.fps
    motion = _state(t, p)
    scene = _scene(t, p)

    # Loop closure: the moment after the last frame must equal frame 0.
    end = np.array([p.timeline.duration])
    closure = float(np.max(np.abs(_state(end, p)[0] - motion[0])))
    closure = max(closure, float(np.max(np.abs(_scene(end, p)[0] - scene[0]))))

    warnings: list[str] = []
    if not timing.loop:
        warnings.append("sorting-machine is designed to loop; loop=false only trims the tails")
    return GeneratorOutput(
        motion=motion.astype(np.float32),
        channels=list(CHANNELS),
        scene=scene.astype(np.float32),
        scene_channels=list(SCENE_CHANNELS),
        events=sorted(p.events, key=lambda e: (e.frame, e.kind, e.value)),
        loop_closure_error=closure,
        warnings=warnings,
    )
