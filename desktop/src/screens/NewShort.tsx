import { Dices, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Field } from "../components/Field.tsx";
import { useApp, useShorts, useSubmit } from "../lib/app.ts";
import { flagUrl } from "../lib/ipc.ts";
import {
  CAR_NAMES,
  CARS,
  checkForm,
  defaultForm,
  FPS_CHOICES,
  GENERATOR_DESCRIPTIONS,
  GENERATOR_TYPES,
  type GeneratorType,
  MATERIALS,
  makeShortFlags,
  type NewShortForm,
  SCALES,
  slugify,
  SORT_COUNTS,
  TONICS,
} from "../lib/newShort.ts";
import { GENERATOR_NAMES } from "../lib/shorts.ts";
import { ALL_STATES, inRosterOrder, REGIONS, STATE_NAMES } from "../lib/states.ts";
import { defaultSound } from "@engine/domain/short.ts";

const randomSeed = () => Math.floor(Math.random() * 100_000);

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
  error,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  error?: string | undefined;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <input {...control} className="input mono" type="number" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.valueAsNumber)} />
      )}
    </Field>
  );
}

function StatesPicker({
  form,
  set,
  flagsDir,
  counted = "racing",
}: {
  form: NewShortForm;
  set: (patch: Partial<NewShortForm>) => void;
  flagsDir: string | null;
  counted?: string;
}) {
  const chosen = new Set(form.states);
  const toggle = (code: string) => set({ states: inRosterOrder(chosen.has(code) ? form.states.filter((s) => s !== code) : [...form.states, code]) });
  return (
    <div className="field">
      <div className="field-label">
        States <span className="counter">{form.states.length} {counted}</span>
      </div>
      <div className="chip-row">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ states: [...ALL_STATES] })} disabled={form.states.length === ALL_STATES.length}>
          All 50
        </button>
        {REGIONS.map((region) => (
          <button key={region.name} type="button" className="btn btn-sm btn-ghost" onClick={() => set({ states: inRosterOrder(region.states) })}>
            {region.name}
          </button>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ states: [] })} disabled={form.states.length === 0}>
          Clear
        </button>
      </div>
      <div className="state-grid" role="group" aria-label="Chosen states">
        {ALL_STATES.map((code) => (
          <label key={code} className={chosen.has(code) ? "state is-on" : "state"} title={STATE_NAMES[code]}>
            <input type="checkbox" checked={chosen.has(code)} onChange={() => toggle(code)} />
            {flagsDir && <img src={flagUrl(flagsDir, code)} alt="" loading="lazy" />}
            <span className="mono">{code}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function NewShort() {
  const { navigate, engine } = useApp();
  const submit = useSubmit();
  const shorts = useShorts();
  const folders = useMemo(() => (shorts.data ?? []).map((s) => s.folder), [shorts.data]);
  const taken = useMemo(() => new Set((shorts.data ?? []).flatMap((s) => (s.short ? [s.short.id] : [s.folder.slice(0, 5)]))), [shorts.data]);
  const [draft, setDraft] = useState<NewShortForm>(() => defaultForm([], randomSeed()));
  const [idTouched, setIdTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);

  // The proposed id follows the library until the creator types their own.
  const form: NewShortForm = idTouched ? draft : { ...draft, id: defaultForm(folders, draft.seed).id };
  const set = (patch: Partial<NewShortForm>) => setDraft((f) => ({ ...f, ...patch }));
  const check = checkForm(form, taken);
  const shownErrors = tried ? check.errors : {};
  const frames = Math.round(form.seconds * form.fps);

  const create = async () => {
    setTried(true);
    if (!check.spec || Object.keys(check.errors).length > 0) return;
    setSending(true);
    const task = await submit({ kind: "make-short", flags: makeShortFlags(form, check.spec) });
    setSending(false);
    if (task?.folder) navigate({ name: "short", folder: task.folder, tab: "review" });
  };

  // The glass count is a full-minute number guess with every state; car survival is a full minute of
  // metal. The others keep the creator's choices.
  const selectGenerator = (generator: GeneratorType) => {
    if (generator === "glass-count" && draft.states.length < 20) set({ generator, states: [...ALL_STATES], seconds: 60 });
    else if (generator === "car-survival") set({ generator, seconds: 60, customSound: true, sound: { ...form.sound, material: "metal" } });
    else set({ generator });
  };

  return (
    <div className="screen screen-form">
      <header className="screen-head">
        <div>
          <h1>New Short</h1>
          <p className="screen-sub">The engine writes the motion and the sound; you review the render before anything leaves this machine.</p>
        </div>
      </header>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
        noValidate
      >
        <section className="form-section">
          <h2>Generator</h2>
          <div className="gen-grid" role="radiogroup" aria-label="Generator">
            {GENERATOR_TYPES.map((type) => (
              <label key={type} className={form.generator === type ? "gen is-on" : "gen"}>
                <input type="radio" name="generator" checked={form.generator === type} onChange={() => selectGenerator(type)} />
                <span className="gen-name">{GENERATOR_NAMES[type]}</span>
                <span className="gen-desc">{GENERATOR_DESCRIPTIONS[type]}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="form-section">
          <h2>{GENERATOR_NAMES[form.generator]}</h2>
          {form.generator === "states-race" && (
            <>
              <StatesPicker form={form} set={set} flagsDir={engine?.flagsDir ?? null} />
              <div className="field-pair">
                <NumberField label="Legs" value={form.legs} min={1} max={12} onChange={(legs) => set({ legs })} hint="Each leg is a new course; the last leaves one winner." />
              </div>
            </>
          )}
          {form.generator === "glass-count" && (
            <>
              <StatesPicker form={form} set={set} flagsDir={engine?.flagsDir ?? null} counted="marbles" />
              <p className="field-hint">20 to 50 states. They drop in an order shuffled by the seed; the glass breaks when the physics says so.</p>
            </>
          )}
          {form.generator === "car-survival" && (
            <div className="field">
              <span className="field-label">Cars, in bay order</span>
              <div className="segmented" role="group" aria-label="Cars">
                {CARS.map((car) => {
                  const on = form.cars.includes(car);
                  const full = !on && form.cars.length >= 4;
                  return (
                    <button
                      key={car}
                      type="button"
                      className={on ? "is-on" : ""}
                      aria-pressed={on}
                      disabled={full}
                      onClick={() => set({ cars: on ? form.cars.filter((c) => c !== car) : [...form.cars, car] })}
                    >
                      {CAR_NAMES[car]}
                    </button>
                  );
                })}
              </div>
              <span className="field-hint">Two to four cars. The same balls fall on each; the seed decides how each car is built, so the winner varies.</span>
            </div>
          )}
          {form.generator === "escape-rings" && (
            <div className="field-pair">
              <NumberField label="Rings" value={form.escapeRings} min={3} max={10} onChange={(escapeRings) => set({ escapeRings })} hint="3 to 10 rings to escape." />
            </div>
          )}
          {form.generator === "sorting-machine" && (
            <div className="field">
              <span className="field-label">Chips to sort</span>
              <div className="segmented">
                {SORT_COUNTS.map((n) => (
                  <button key={n} type="button" className={form.sortCount === n ? "is-on" : ""} aria-pressed={form.sortCount === n} onClick={() => set({ sortCount: n })}>
                    {n}
                  </button>
                ))}
              </div>
              <span className="field-hint">Bitonic sort: the count is a power of two.</span>
            </div>
          )}
          {form.generator === "orbit-grid" && (
            <div className="field-pair field-pair-3">
              <NumberField label="Rings" value={form.orbitRings} min={1} max={64} onChange={(orbitRings) => set({ orbitRings })} />
              <NumberField label="Per ring" value={form.orbitPerRing} min={1} max={2000} onChange={(orbitPerRing) => set({ orbitPerRing })} />
              <NumberField label="Radius" value={form.orbitRadius} min={0.1} max={10} step={0.1} onChange={(orbitRadius) => set({ orbitRadius })} />
            </div>
          )}
          {shownErrors.params && <p className="field-error">{shownErrors.params}</p>}
        </section>

        <section className="form-section">
          <h2>Timing and sound</h2>
          <div className="field-pair field-pair-3">
            <NumberField
              label="Seconds"
              value={form.seconds}
              min={1}
              max={180}
              step={0.5}
              onChange={(seconds) => set({ seconds })}
              error={shownErrors.seconds}
              hint={check.warnings.seconds ?? `${frames} frames`}
            />
            <label className="field">
              <span className="field-label">Frame rate</span>
              <select className="select" value={form.fps} onChange={(e) => set({ fps: Number(e.target.value) })}>
                {FPS_CHOICES.map((fps) => (
                  <option key={fps} value={fps}>
                    {fps} fps
                  </option>
                ))}
              </select>
            </label>
            <Field label="Seed" hint="Same seed, same Short." error={shownErrors.seed}>
              {(control) => (
                <span className="input-with-button">
                  <input {...control} className="input mono" type="number" min={0} value={Number.isFinite(form.seed) ? form.seed : ""} onChange={(e) => set({ seed: e.target.valueAsNumber })} />
                  <button type="button" className="icon-btn" aria-label="New random seed" title="New random seed" onClick={() => set({ seed: randomSeed() })}>
                    <Dices size={16} />
                  </button>
                </span>
              )}
            </Field>
          </div>

          <label className="check">
            <input
              type="checkbox"
              checked={form.customSound}
              onChange={(e) => set({ customSound: e.target.checked, sound: e.target.checked ? form.sound : defaultSound(form.seed || 0) })}
            />
            Choose the sound
          </label>
          {!form.customSound && (
            <p className="field-hint">
              The seed picks it: {check.sound.key.tonic} {check.sound.key.scale.replace("-", " ")}, {check.sound.material}, reverb {check.sound.reverb}.
            </p>
          )}
          {form.customSound && (
            <div className="field-pair field-pair-4">
              <label className="field">
                <span className="field-label">Key</span>
                <select className="select" value={form.sound.key.tonic} onChange={(e) => set({ sound: { ...form.sound, key: { ...form.sound.key, tonic: e.target.value as typeof form.sound.key.tonic } } })}>
                  {TONICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Scale</span>
                <select className="select" value={form.sound.key.scale} onChange={(e) => set({ sound: { ...form.sound, key: { ...form.sound.key, scale: e.target.value as (typeof SCALES)[number] } } })}>
                  {SCALES.map((s) => (
                    <option key={s} value={s}>
                      {s.replace("-", " ")}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Material</span>
                <select className="select" value={form.sound.material} onChange={(e) => set({ sound: { ...form.sound, material: e.target.value as (typeof MATERIALS)[number] } })}>
                  {MATERIALS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <Field label="Reverb" aside={<span className="counter">{form.sound.reverb.toFixed(2)}</span>}>
                {(control) => (
                  <input {...control} className="range" type="range" min={0} max={1} step={0.05} value={form.sound.reverb} onChange={(e) => set({ sound: { ...form.sound, reverb: Number(e.target.value) } })} />
                )}
              </Field>
            </div>
          )}
          {shownErrors.sound && <p className="field-error">{shownErrors.sound}</p>}
        </section>

        <section className="form-section">
          <h2>Name and note</h2>
          <div className="field-pair field-pair-id">
            <Field label="Id" hint={idTouched ? "Yours" : "Next free id"} error={shownErrors.id}>
              {(control) => (
                <input
                  {...control}
                  className="input mono"
                  value={form.id}
                  onChange={(e) => {
                    setIdTouched(true);
                    set({ id: e.target.value.toUpperCase() });
                  }}
                />
              )}
            </Field>
            <Field label="Working title" error={shownErrors.title}>
              {(control) => (
                <input
                  {...control}
                  className="input"
                  value={form.title}
                  placeholder="Which Western state wins?"
                  onChange={(e) => set({ title: e.target.value, ...(form.slugTouched ? {} : { slug: slugify(e.target.value) }) })}
                />
              )}
            </Field>
            <Field label="Folder name" hint={form.slugTouched ? undefined : "Follows the title"} error={shownErrors.slug}>
              {(control) => (
                <span className="input-prefix">
                  <span className="mono muted" aria-hidden="true">
                    {form.id}-
                  </span>
                  <input {...control} className="input mono" value={form.slug} onChange={(e) => set({ slug: e.target.value, slugTouched: true })} />
                </span>
              )}
            </Field>
          </div>
          <Field
            label="Variation note"
            aside={<span className="counter">{form.note.trim().length}</span>}
            hint="QA checks for it; it keeps the channel from repeating itself."
            error={shownErrors.note}
          >
            {(control) => (
              <textarea
                {...control}
                className="input"
                rows={2}
                value={form.note}
                placeholder="How this one differs from earlier Shorts: concept, generator, treatment"
                onChange={(e) => set({ note: e.target.value })}
              />
            )}
          </Field>
        </section>

        <div className="form-foot">
          <p className="muted small">
            Creates <span className="mono">shorts/{form.id}-{form.slug || "…"}</span> and runs the generator. Nothing renders until you ask.
          </p>
          <button type="submit" className="btn btn-primary" disabled={sending}>
            <Sparkles size={16} /> {sending ? "Starting…" : "Create and generate"}
          </button>
        </div>
      </form>
    </div>
  );
}
