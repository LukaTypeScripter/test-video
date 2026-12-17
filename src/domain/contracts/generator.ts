import { z } from "zod";
import { Dimension, FileName, Fps, Id, PositiveInt, SchemaVersion, Sha256 } from "./common.ts";

// ---------------------------------------------------------------------------
// Generator parameters: one schema per generator, joined in a discriminated union.
// ---------------------------------------------------------------------------

export const OrbitGridParams = z
  .strictObject({
    type: z.literal("orbit-grid"),
    rings: z.int().min(1).max(64),
    perRing: z.int().min(1).max(2000),
    maxRadius: z.number().positive().max(10),
  })
  .meta({
    id: "OrbitGridParams",
    description:
      "Rings of objects whose turns per loop form a harmonic series, so every ring's lead object " +
      "lines up once per loop: the payoff after a build-up.",
  });

export const SortingMachineParams = z
  .strictObject({
    type: z.literal("sorting-machine"),
    algorithm: z.enum(["bitonic"]).describe("The sorting network. Bitonic compares many pairs at once, stage by stage."),
    count: z.literal([16, 32, 64, 128]).describe("How many chips; a power of two, as the bitonic network needs."),
  })
  .meta({
    id: "SortingMachineParams",
    description:
      "Shuffled chips that sort themselves through a sorting network, stage after faster stage, " +
      "until a scanline sweeps the sorted stack and the chips scatter back to the opening shuffle.",
  });

export const EscapeRingsParams = z
  .strictObject({
    type: z.literal("escape-rings"),
    rings: z.int().min(3).max(10).describe("How many spinning rings the ball has to break out of."),
  })
  .meta({
    id: "EscapeRingsParams",
    description:
      "A ball bounces inside spinning rings, each with a gap, playing a melody note on every bounce; " +
      "it slips out ring by ring, the last escape lands the chord, and the rings draw themselves back in.",
  });

/** The 50 US states by USPS code, alphabetical by code. */
export const US_STATE_CODES = [
  "AK", "AL", "AR", "AZ", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "IA", "ID", "IL", "IN", "KS", "KY",
  "LA", "MA", "MD", "ME", "MI", "MN", "MO", "MS", "MT", "NC", "ND", "NE", "NH", "NJ", "NM", "NV", "NY",
  "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VA", "VT", "WA", "WI", "WV", "WY",
] as const;

export const UsState = z.enum(US_STATE_CODES).meta({ id: "UsState", description: "A US state by its USPS code." });

export const StatesRaceParams = z
  .strictObject({
    type: z.literal("states-race"),
    states: z.array(UsState).min(2).max(50).describe("The racing states, each at most once, in roster order."),
    legs: z.int().min(1).max(12).describe("Elimination legs; the last one leaves a single winner."),
  })
  .meta({
    id: "StatesRaceParams",
    description:
      "An elimination marble race between US states: every leg drops the marbles through a new course of " +
      "pegs, ramps and spinners, the first ones across the line advance and the rest are knocked out.",
  });

export const GlassCountParams = z
  .strictObject({
    type: z.literal("glass-count"),
    states: z
      .array(UsState)
      .min(20)
      .max(50)
      .describe("The marbles in the order they drop, each state at most once. More than the glass will take."),
  })
  .meta({
    id: "GlassCountParams",
    description:
      "State marbles drop one at a time into a jar with a glass floor, under the question: how many marbles until " +
      "the glass breaks? Every landing cracks it where it hits, harder as the pile above grows; a counter and the " +
      "glass's strength are on screen. It shatters, the pile falls through, the count is revealed, and the glass " +
      "mends for the loop.",
  });

export const CAR_TYPES = ["hatchback", "sedan", "sports", "pickup", "suv", "minivan"] as const;

export const CarType = z.enum(CAR_TYPES).meta({ id: "CarType", description: "A kind of car, drawn without any maker's badge." });

export const CarSurvivalParams = z
  .strictObject({
    type: z.literal("car-survival"),
    cars: z.array(CarType).min(2).max(4).describe("The cars, each kind at most once, in bay order."),
  })
  .meta({
    id: "CarSurvivalParams",
    description:
      "Which car survives? Two to four soft-body cars stand in their own test bays while the same steel balls rain " +
      "on each, heavier in stages. Dents stay, windows burst, roofs fold; a car is out when its roof is crushed to " +
      "the line, and the last one standing wins. The run rewinds to new cars for the loop.",
  });

export const GeneratorSpec = z
  .discriminatedUnion("type", [OrbitGridParams, SortingMachineParams, EscapeRingsParams, StatesRaceParams, GlassCountParams, CarSurvivalParams])
  .meta({ id: "GeneratorSpec", description: "Which generator to run, with its parameters." });

export const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

export const MusicalKey = z
  .strictObject({
    tonic: z.enum(NOTE_NAMES),
    scale: z.enum(["major-pentatonic", "minor-pentatonic"]),
  })
  .meta({ id: "MusicalKey", description: "The key every pitched sound of a Short is in." });

export const SoundMaterial = z
  .enum(["glass", "wood", "metal"])
  .meta({ id: "SoundMaterial", description: "What the struck objects sound like they are made of." });

/** The creative sound choices of one Short. */
export const SoundDesign = z
  .strictObject({
    key: MusicalKey,
    material: SoundMaterial,
    reverb: z.number().min(0).max(1).describe("Level of the synthesized room; 0 is dry."),
  })
  .meta({ id: "SoundDesign" });

export const AudioSettings = z
  .strictObject({
    sampleRate: z.int().min(8000).max(192000),
    loudnessLufs: z.number().min(-30).max(-6).describe("Integrated loudness target, ITU-R BS.1770."),
    truePeakDbtp: z.number().min(-12).max(0).describe("Ceiling for peaks, including peaks between samples."),
    design: SoundDesign,
  })
  .meta({ id: "AudioSettings" });

/** Written by TypeScript, read by Python. */
export const GeneratorJob = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    generator: GeneratorSpec,
    seed: z.int().min(0).max(4294967295),
    fps: Fps,
    durationInFrames: PositiveInt.max(216000),
    width: Dimension,
    height: Dimension,
    loop: z.boolean(),
    audio: AudioSettings,
    outputDir: z.string().min(1).describe("Absolute folder the engine writes its files into."),
  })
  .meta({ id: "GeneratorJob", description: "A request to run one generator." });

// ---------------------------------------------------------------------------
// Generator output, written by Python and read by TypeScript and the composition.
// ---------------------------------------------------------------------------

export const MotionManifest = z
  .strictObject({
    file: FileName,
    dtype: z.literal("float32"),
    byteOrder: z.literal("little"),
    frames: PositiveInt,
    objects: PositiveInt,
    channels: z.array(z.string().min(1)).min(1),
  })
  .meta({
    id: "MotionManifest",
    description: "Baked per-frame data, laid out as [frames][objects][channels].",
  });

export const SoundEventKind = z
  .enum(["click", "tick", "chime", "swell", "pop", "shatter"])
  .meta({
    id: "SoundEventKind",
    description:
      "What happened. tick: an object passed a point. chime: everything lined up. " +
      "swell: tension that resolves on this frame. click: a plain contact. " +
      "pop: a bumper kicking an object away, pitched by value. shatter: glass breaking.",
  });

export const SoundEvent = z
  .strictObject({
    frame: z.number().min(0).describe("When it happens; fractional frames place sounds to the sample."),
    kind: SoundEventKind,
    value: z.number().min(0).max(1).describe("Maps to pitch."),
    gain: z.number().min(0).max(1),
    pan: z.number().min(-1).max(1),
  })
  .meta({ id: "SoundEvent" });

export const EventsFile = z
  .strictObject({
    schemaVersion: SchemaVersion,
    events: z.array(SoundEvent),
  })
  .meta({ id: "EventsFile" });

export const AudioInfo = z
  .strictObject({
    file: FileName,
    sampleRate: z.int().min(8000).max(192000),
    channels: z.int().min(1).max(2),
    samples: PositiveInt,
    peakDbfs: z.number().min(-120).max(0).describe("Highest sample."),
    integratedLufs: z.number().nullable().describe("Measured loudness; null for silence."),
    truePeakDbtp: z.number().nullable().describe("Measured peak between samples; null for silence."),
    limiterReductionDb: z.number().min(0).describe("The deepest the limiter cut to hold the ceiling."),
  })
  .meta({ id: "AudioInfo" });

export const GeneratorResult = z
  .strictObject({
    schemaVersion: SchemaVersion,
    jobId: Id,
    engineVersion: z.string().min(1),
    configHash: Sha256,
    generator: GeneratorSpec,
    fps: Fps,
    durationInFrames: PositiveInt,
    width: Dimension,
    height: Dimension,
    loop: z.boolean(),
    motion: MotionManifest,
    /** Whole-frame values such as camera zoom, laid out with one object. */
    scene: MotionManifest,
    eventsFile: FileName,
    eventCount: z.int().min(0),
    audio: AudioInfo,
    loopClosureError: z.number().min(0),
    warnings: z.array(z.string()),
    layoutFile: FileName.nullable()
      .optional()
      .describe("Static data some generators write besides the motion, such as a race course: JSON."),
  })
  .meta({ id: "GeneratorResult", description: "What a generator produced." });

// ---------------------------------------------------------------------------
// The states race's layout: courses, roster and results, written by Python next to the motion.
// World units, y down, origin at the frame's top left.
// ---------------------------------------------------------------------------

const HexColor = z.string().regex(/^#[0-9A-F]{6}$/);

export const RaceSegment = z
  .strictObject({ ax: z.number(), ay: z.number(), bx: z.number(), by: z.number(), radius: z.number().positive() })
  .meta({ id: "RaceSegment", description: "A wall, ramp or gate: a capsule from (ax, ay) to (bx, by)." });

export const RacePeg = z
  .strictObject({ x: z.number(), y: z.number(), radius: z.number().positive() })
  .meta({ id: "RacePeg" });

export const RaceSpinner = z
  .strictObject({
    x: z.number(),
    y: z.number(),
    half: z.number().positive().describe("Half the bar's length."),
    radius: z.number().positive(),
    phase: z.number(),
    omega: z.number().describe("Radians per second; the angle is phase + omega × the leg clock."),
  })
  .meta({ id: "RaceSpinner", description: "A bar turning about its middle (x, y)." });

export const RaceGlass = z
  .strictObject({
    ax: z.number(),
    ay: z.number(),
    bx: z.number(),
    by: z.number(),
    radius: z.number().positive(),
    hp: z.int().min(1).describe("Hard hits it takes before it shatters."),
  })
  .meta({ id: "RaceGlass", description: "A glass bar, as a capsule: it cracks on hard hits and shatters." });

export const RaceDoor = z
  .strictObject({
    ax: z.number().describe("The hinge."),
    ay: z.number(),
    bx: z.number().describe("The free end."),
    by: z.number(),
    radius: z.number().positive(),
    period: z.number().positive().describe("Seconds from one opening to the next."),
    open: z.number().positive().describe("Seconds it stays open each time."),
    phase: z.number().describe("It is open while (leg clock + phase) modulo period is under open."),
  })
  .meta({ id: "RaceDoor", description: "A trapdoor in a ramp: it swings open on a timer and marbles on it drop through." });

export const RaceEntrant = z
  .strictObject({ code: UsState, name: z.string().min(1), color: HexColor, dark: HexColor })
  .meta({ id: "RaceEntrant" });

export const RaceLeg = z
  .strictObject({
    index: z.int().min(0),
    startFrame: z.int().min(0).describe("The course appears and the leg's marbles drop into the gate."),
    gateFrame: z.int().min(0).describe("The gate opens; the leg clock is 0 here."),
    endFrame: z.int().min(0).describe("The last place that advances is taken; the rest are knocked out."),
    nextFrame: z.int().min(0).describe("The next leg, or the winner's moment, starts."),
    advance: z.int().min(1),
    entrants: z.array(z.int()).describe("Who races this leg, as indexes into entrants."),
    order: z.array(z.int()).describe("Who advanced, in the order they crossed the line."),
    eliminated: z.array(z.int()).describe("Who was knocked out, the closest to the line first."),
    timeUp: z.boolean().describe("The leg ran out of time and how far each marble got decided the rest."),
    finishY: z.number(),
    gate: z.array(RaceSegment),
    segments: z.array(RaceSegment),
    pegs: z.array(RacePeg),
    spinners: z.array(RaceSpinner),
    pegHitFrames: z.array(z.int()).describe("When a marble struck a peg; pairs with pegHitPegs."),
    pegHitPegs: z.array(z.int()),
    bumpers: z.array(RacePeg).describe("Round bumpers that kick marbles away."),
    bumperHitFrames: z.array(z.int()).describe("When a bumper kicked; pairs with bumperHitBumpers."),
    bumperHitBumpers: z.array(z.int()),
    glass: z.array(RaceGlass),
    glassHitFrames: z.array(z.int()).describe("When a glass bar cracked; pairs with glassHitBlocks."),
    glassHitBlocks: z.array(z.int()),
    glassBreakFrames: z.array(z.int()).describe("Per glass bar, the frame it shatters, or -1 if it holds."),
    doors: z.array(RaceDoor),
    doorDropFrames: z.array(z.int()).describe("When a marble dropped through a trapdoor; pairs with doorDropDoors."),
    doorDropDoors: z.array(z.int()),
    sparkFrames: z.array(z.int()).describe("Hard impacts, for sparks; pairs with sparkX, sparkY, sparkPower."),
    sparkX: z.array(z.number()),
    sparkY: z.array(z.number()),
    sparkPower: z.array(z.number()).describe("0 to 1: how hard the impact was."),
    leaderFrames: z.array(z.int()).describe("When a new marble took the lead; pairs with leaderEntrants."),
    leaderEntrants: z.array(z.int()).describe("The new leader, as an index into entrants."),
  })
  .meta({ id: "RaceLeg" });

export const StatesRaceLayout = z
  .strictObject({
    schemaVersion: SchemaVersion,
    worldWidth: z.number().positive(),
    worldHeight: z.number().positive(),
    viewTop: z.number().describe("The band of the frame the course shows in, in world units; the camera scrolls the course through it."),
    viewBottom: z.number(),
    ballRadius: z.number().positive(),
    entrants: z.array(RaceEntrant).min(2),
    legs: z.array(RaceLeg).min(1),
    winner: z.int().min(0),
    standings: z.array(z.int()).describe("Final places, the winner first."),
    winFrame: z.int().min(0).describe("The winner crosses the last line."),
    resetFrame: z.int().min(0).describe("The race starts resetting to the opening grid, so the loop closes."),
  })
  .meta({ id: "StatesRaceLayout", description: "Courses, roster and results of one states race." });

// ---------------------------------------------------------------------------
// The glass count's layout: the jar, the pane and what happened, written by Python next to the motion.
// World units, y down, origin at the frame's top left.
// ---------------------------------------------------------------------------

export const GlassCountLayout = z
  .strictObject({
    schemaVersion: SchemaVersion,
    worldWidth: z.number().positive(),
    worldHeight: z.number().positive(),
    ballRadius: z.number().positive(),
    entrants: z.array(RaceEntrant).min(1).describe("The marbles, in the order they drop."),
    walls: z.array(RaceSegment).describe("The jar's sides."),
    pane: RaceSegment.describe("The glass floor."),
    spoutX: z.number(),
    spoutY: z.number(),
    dropFrames: z.array(z.int()).describe("Per marble, the frame it is let go at the spout, or -1 if it never drops."),
    landFrames: z.array(z.int()).describe("Per marble, the frame it lands on the glass or the pile, or -1 if it never does."),
    impactFrames: z.array(z.int()).describe("When a hit cracked the glass; pairs with impactX and impactPower."),
    impactX: z.array(z.number()),
    impactPower: z.array(z.number()).describe("0 to 1: the share of the glass's strength the hit took."),
    breakFrame: z.int().min(0).describe("The glass shatters."),
    breakCount: z.int().min(1).describe("How many marbles had landed when it broke, the one that broke it included."),
    breaker: z.int().min(0).describe("The marble that broke it, as an index into entrants."),
    slowFrom: z.int().min(0).describe("Slow motion starts, as the breaking marble falls."),
    slowTo: z.int().min(0).describe("Back to full speed."),
    revealFrame: z.int().min(0).describe("The answer is shown."),
    mendFrame: z.int().min(0).describe("The glass starts to mend, so the loop closes."),
  })
  .meta({ id: "GlassCountLayout", description: "The jar, the pane and how the glass count played out." });

// ---------------------------------------------------------------------------
// Car survival's layout: the bays, each car's points and how the run played out, written by Python
// next to the motion. Point and ball indexes are motion object indexes. World units, y down.
// ---------------------------------------------------------------------------

export const CarBox = z
  .strictObject({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() })
  .meta({ id: "CarBox", description: "A bay's frame." });

export const CarWheel = z
  .strictObject({
    node: z.int().min(0).describe("The motion object at the wheel's centre; its scale channel is the tyre's size."),
    radius: z.number().positive(),
  })
  .meta({ id: "CarWheel" });

export const CarBay = z
  .strictObject({
    car: CarType,
    name: z.string().min(1),
    color: HexColor,
    dark: HexColor,
    cell: CarBox,
    floorY: z.number(),
    railY: z.number(),
    nodeStart: z.int().min(0),
    nodeCount: z.int().min(1),
    outline: z.array(z.int()).describe("The car's skin, in order around it."),
    belt: z.array(z.int()).describe("The beltline under the windows, front to back."),
    bPillar: z.array(z.int()).describe("The middle pillar, bottom to top."),
    windows: z.array(z.array(z.int())).describe("The front and rear windows, each a ring of points."),
    wheels: z.array(CarWheel),
    frontLight: z.array(z.int()).describe("Points whose middle is the headlight."),
    rearLight: z.array(z.int()),
    doors: z.array(z.array(z.int())).describe("Door shut lines, each bottom to top."),
    slotStart: z.int().min(0).describe("The bay's first ball object; slots are reused as balls sink away."),
    slotCount: z.int().min(1),
    outFrame: z.int().describe("The car is knocked out, or -1 for the survivor."),
    outCount: z.int().min(0).describe("Balls dropped on it when it went out; for the survivor, when the last rival went out."),
    windowBreakFrames: z.array(z.int()).describe("Per window, the frame it bursts, or -1 if it holds."),
  })
  .meta({ id: "CarBay", description: "One test bay and its car." });

export const CarSurvivalLayout = z
  .strictObject({
    schemaVersion: SchemaVersion,
    worldWidth: z.number().positive(),
    worldHeight: z.number().positive(),
    baseBallRadius: z.number().positive().describe("A ball's radius at scale 1."),
    bays: z.array(CarBay).min(2).max(4),
    crushLine: z.number().min(0).max(1).describe("A car is out when its cabin is crushed to this share of its height."),
    winner: z.int().min(0),
    order: z.array(z.int()).describe("Bays in the order they went out, the survivor last."),
    dropFrames: z.array(z.int()).describe("Every ball's release, the same moment in every bay."),
    stageFrames: z.array(z.int()).describe("When each stage of heavier balls starts."),
    stageNames: z.array(z.string()),
    slowFrom: z.array(z.int()).describe("Slow motion around each knockout starts; pairs with slowTo."),
    slowTo: z.array(z.int()),
    revealFrame: z.int().min(0).describe("The survivor card shows."),
    rebuildFrame: z.int().min(0).describe("The run starts rewinding to new cars, so the loop closes."),
  })
  .meta({ id: "CarSurvivalLayout", description: "The bays, the cars and how car survival played out." });

export type GeneratorSpec = z.infer<typeof GeneratorSpec>;
export type CarSurvivalLayout = z.infer<typeof CarSurvivalLayout>;
export type CarBay = z.infer<typeof CarBay>;
export type CarType = z.infer<typeof CarType>;
export type GeneratorJob = z.infer<typeof GeneratorJob>;
export type GeneratorResult = z.infer<typeof GeneratorResult>;
export type MotionManifest = z.infer<typeof MotionManifest>;
export type SoundEvent = z.infer<typeof SoundEvent>;
export type SoundDesign = z.infer<typeof SoundDesign>;
export type MusicalKey = z.infer<typeof MusicalKey>;
export type StatesRaceLayout = z.infer<typeof StatesRaceLayout>;
export type RaceLeg = z.infer<typeof RaceLeg>;
export type RaceGlass = z.infer<typeof RaceGlass>;
export type RaceDoor = z.infer<typeof RaceDoor>;
export type RaceEntrant = z.infer<typeof RaceEntrant>;
export type GlassCountLayout = z.infer<typeof GlassCountLayout>;
