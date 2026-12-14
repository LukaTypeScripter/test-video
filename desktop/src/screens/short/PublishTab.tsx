import { CircleCheck, ExternalLink, ImageIcon, Save, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { QaBadge } from "../../components/Badge.tsx";
import { Field } from "../../components/Field.tsx";
import { LogView } from "../../components/LogView.tsx";
import { useApp, useSubmit } from "../../lib/app.ts";
import { formatDateTime, formatTimecode } from "../../lib/format.ts";
import { api, errorText, fileUrl, type TaskInfo } from "../../lib/ipc.ts";
import { APPROVAL_WORDS_MIN, approvalNote, CATEGORIES, checkUploadForm, draftOf, formFrom, type UploadForm } from "../../lib/publish.ts";
import { publishProblems, type ShortView } from "../../lib/shorts.ts";
import { useTaskLog, useTasks } from "../../lib/store.ts";
import { approvedRender } from "@engine/domain/upload.ts";

function Counter({ value, limit, unit = "" }: { value: number; limit: number; unit?: string }) {
  return (
    <span className={value > limit ? "counter is-over" : value > limit * 0.9 ? "counter is-near" : "counter"}>
      {value}/{limit}
      {unit}
    </span>
  );
}

function FieldError({ text }: { text: string | undefined }) {
  return text ? <span className="field-error">{text}</span> : null;
}

/** upload.json as a form, saved only when the engine's contract accepts it. */
function UploadDetails({ view, onSaved }: { view: ShortView; onSaved: () => void }) {
  const { notify } = useApp();
  const short = view.short;
  const frames = short?.durationInFrames ?? 1;
  const initial = useMemo(() => formFrom(view.uploadRaw, short?.workingTitle ?? "", frames), [view.uploadRaw, short?.workingTitle, frames]);
  const [form, setForm] = useState<UploadForm>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(initial), [initial]);

  const check = checkUploadForm(form, frames);
  const dirty = JSON.stringify(draftOf(form)) !== JSON.stringify(draftOf(initial)) || view.uploadRaw === null;
  const locked = Boolean(short?.youtube);
  const set = <K extends keyof UploadForm>(key: K, value: UploadForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    if (!check.metadata) return;
    setSaving(true);
    try {
      await api.writeUpload(view.folder, check.metadata);
      notify("info", "upload.json saved");
      onSaved();
    } catch (error) {
      notify("error", errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel publish-form">
      <div className="panel-head">
        <h2>Upload details</h2>
        <span className="muted small mono">upload.json</span>
      </div>
      {locked && <p className="muted small">This Short is on YouTube; change its title and description in YouTube Studio.</p>}
      <fieldset disabled={locked} className="fields">
        <Field label="Title" aside={<Counter value={check.counts.title} limit={check.limits.title} />} error={check.errors.title}>
          {(control) => <input {...control} className="input" value={form.title} onChange={(e) => set("title", e.target.value)} />}
        </Field>
        <Field
          label="Description"
          aside={<Counter value={check.counts.descriptionBytes} limit={check.limits.descriptionBytes} unit=" bytes" />}
          error={check.errors.description}
        >
          {(control) => <textarea {...control} className="input" rows={6} value={form.description} onChange={(e) => set("description", e.target.value)} />}
        </Field>
        {check.mentions.length > 0 && (
          <div className="callout callout-warning">Says the video was made by code or AI: “{check.mentions.join("”, “")}”. The channel never says that; reword it.</div>
        )}
        <Field label="Tags, separated by commas" aside={<Counter value={check.counts.tags} limit={check.limits.tags} />} error={check.errors.tags}>
          {(control) => <input {...control} className="input" value={form.tags} onChange={(e) => set("tags", e.target.value)} />}
        </Field>
        <div className="field-pair">
          <label className="field">
            <span className="field-label">Category</span>
            <select className="select" value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
              {!CATEGORIES.some((c) => c.id === form.categoryId) && <option value={form.categoryId}>Category {form.categoryId}</option>}
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="field" role="radiogroup" aria-labelledby="kids-label">
            <span className="field-label" id="kids-label">
              Made for kids
            </span>
            <div className="radio-row">
              {(["no", "yes"] as const).map((v) => (
                <label key={v} className={form.madeForKids === v ? "radio is-on" : "radio"}>
                  <input type="radio" name="kids" checked={form.madeForKids === v} onChange={() => set("madeForKids", v)} />
                  {v === "no" ? "No" : "Yes"}
                </label>
              ))}
            </div>
            {form.madeForKids === "" && <span className="field-hint">Your legal decision (COPPA). Uploads wait until it is set.</span>}
          </div>
        </div>

        <label className="check">
          <input type="checkbox" checked={form.coverOn} onChange={(e) => set("coverOn", e.target.checked)} />
          Cover: a frame with a headline, set as the thumbnail
        </label>
        {form.coverOn && (
          <div className="field-pair field-pair-3">
            <Field label="Headline" aside={<Counter value={form.coverHeadline.trim().length} limit={24} />}>
              {(control) => <input {...control} className="input" value={form.coverHeadline} onChange={(e) => set("coverHeadline", e.target.value)} />}
            </Field>
            <Field label="Frame" hint={short ? <span className="mono">{formatTimecode(form.coverFrame, short.fps)}</span> : undefined}>
              {(control) => (
                <input
                  {...control}
                  className="input mono"
                  type="number"
                  min={0}
                  max={frames - 1}
                  value={form.coverFrame}
                  onChange={(e) => set("coverFrame", Math.round(Number(e.target.value)))}
                />
              )}
            </Field>
            <Field label="Headline height" hint={`${Math.round(form.coverTop * 100)}% from the top`}>
              {(control) => (
                <input {...control} className="range" type="range" min={0.05} max={0.8} step={0.01} value={form.coverTop} onChange={(e) => set("coverTop", Number(e.target.value))} />
              )}
            </Field>
          </div>
        )}
        <FieldError text={check.errors.cover} />
      </fieldset>
      {!locked && (
        <div className="button-row">
          <button type="button" className="btn btn-primary btn-sm" disabled={!check.metadata || !dirty || saving} onClick={() => void save()}>
            <Save size={15} /> {saving ? "Saving…" : "Save upload.json"}
          </button>
          {dirty && view.uploadRaw !== null && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(initial)}>
              Discard changes
            </button>
          )}
          {view.uploadProblem && !dirty && <span className="field-error">{view.uploadProblem}</span>}
        </div>
      )}
    </section>
  );
}

/** The creator's approval of the newest final: the gate before any upload. */
function Approval({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const [words, setWords] = useState("");
  const short = view.short;
  const final = view.latestFinal;
  if (!short) return null;
  const approved = approvedRender(short);
  const approval = short.approvals.filter((a) => a.gate === "final").at(-1);
  const approving = working.some((t) => t.kind === "approve");
  const note = approvalNote(words || "…", new Date());

  let body: React.ReactNode;
  if (!final) {
    body = <p className="muted small">Render a final and run QA on it; then you can approve it here.</p>;
  } else if (approved === final.rel && approval) {
    body = (
      <div className="approved">
        <CircleCheck size={18} className="mark-pass" aria-hidden="true" />
        <div>
          <p>
            <span className="mono">{final.name}</span> approved {formatDateTime(Date.parse(approval.at))}
          </p>
          <p className="muted small">{approval.note}</p>
        </div>
      </div>
    );
  } else if (!final.qa) {
    body = <p className="muted small">Run QA on {final.name} first: only a checked render can be approved.</p>;
  } else if (final.qa.verdict === "fail") {
    body = <p className="danger-text small">{final.name} failed QA and cannot be approved.</p>;
  } else {
    body = (
      <>
        {approved && (
          <p className="muted small">
            Your earlier approval was for <span className="mono">{approved.split("/").at(-1)}</span>; {final.name} is newer.
          </p>
        )}
        <p className="small">
          Watch <span className="mono">{final.name}</span> to the end and through the loop in Review. Approve only what you would put on the channel.
        </p>
        <Field
          label="In your words"
          hint={
            <>
              Recorded as: <span className="mono">{note}</span>
            </>
          }
        >
          {(control) => <input {...control} className="input" value={words} placeholder="Looks right, upload it" onChange={(e) => setWords(e.target.value)} maxLength={200} />}
        </Field>
        <div className="button-row">
          <QaBadge qa={final.qa} />
          <span className="spacer" />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={words.trim().length < APPROVAL_WORDS_MIN || approving}
            onClick={() => {
              void submit({ kind: "approve", folder: view.folder, render: final.rel, note: approvalNote(words, new Date()) }).then((task) => task && setWords(""));
            }}
          >
            <CircleCheck size={15} /> {approving ? "Approving…" : `Approve ${final.name}`}
          </button>
        </div>
      </>
    );
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Approval</h2>
      </div>
      {body}
    </section>
  );
}

function LastRun({ tasks, kind, folder }: { tasks: TaskInfo[]; kind: TaskInfo["kind"]; folder: string }) {
  const task = tasks.find((t) => t.kind === kind && t.folder === folder) ?? null;
  const log = useTaskLog(task?.id ?? null);
  if (!task) return null;
  return <LogView lines={log} empty={task.status === "queued" ? "Waiting in the queue…" : "Running…"} className="log-short" />;
}

/** The uploader's gates, then the upload itself: always Private, and only after a second, explicit yes. */
function Gate({ view, working }: { view: ShortView; working: TaskInfo[] }) {
  const submit = useSubmit();
  const tasks = useTasks();
  const [confirming, setConfirming] = useState(false);
  const short = view.short;
  const problems = publishProblems(view);
  const uploading = working.some((t) => t.kind === "youtube-upload");
  const covering = working.some((t) => t.kind === "youtube-cover");
  const approved = short ? approvedRender(short) : null;

  if (short?.youtube) {
    const yt = short.youtube;
    return (
      <section className="panel">
        <div className="panel-head">
          <h2>On YouTube</h2>
          <span className="badge badge-success">Private upload</span>
        </div>
        <dl className="facts">
          <div>
            <dt>Video</dt>
            <dd className="mono">{yt.videoId}</dd>
          </div>
          <div>
            <dt>Uploaded</dt>
            <dd>{formatDateTime(Date.parse(yt.uploadedAt))}</dd>
          </div>
          <div>
            <dt>File</dt>
            <dd className="mono">{yt.renderFile}</dd>
          </div>
          <div>
            <dt>Thumbnail</dt>
            <dd>{yt.thumbnail === "set" ? "Cover set" : yt.thumbnail === "refused" ? "Refused by YouTube: pick one in Studio" : "YouTube's pick"}</dd>
          </div>
        </dl>
        <p className="muted small">Make it public, schedule it, and answer comments in YouTube Studio.</p>
        <div className="button-row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void api.openYoutube(yt.videoId, true)}>
            <ExternalLink size={15} /> Open in Studio
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void api.openYoutube(yt.videoId, false)}>
            Watch the Short
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      {view.upload?.cover && (
        <section className="panel">
          <div className="panel-head">
            <h2>Cover</h2>
            <button type="button" className="btn btn-sm" disabled={covering} onClick={() => void submit({ kind: "youtube-cover", folder: view.folder })}>
              <ImageIcon size={15} /> {view.cover ? "Render again" : "Render cover"}
            </button>
          </div>
          {view.cover ? (
            <img className="cover" src={fileUrl(view.cover)} alt={`Cover: ${view.upload.cover.headline}`} />
          ) : (
            <p className="muted small">Not rendered yet. The cover is frame {view.upload.cover.frame} with “{view.upload.cover.headline}” over it.</p>
          )}
          <LastRun tasks={tasks} kind="youtube-cover" folder={view.folder} />
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Upload</h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void submit({ kind: "youtube-check", folder: view.folder })} title="Run the uploader's own check, as npm run youtube -- check">
            <ShieldCheck size={15} /> Run the uploader's check
          </button>
        </div>
        {problems.length > 0 ? (
          <>
            <p className="small">Not ready to upload:</p>
            <ul className="problems">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="ready">
            <CircleCheck size={16} aria-hidden="true" /> Ready: <span className="mono">{approved}</span> goes up as a Private video.
          </p>
        )}
        <LastRun tasks={tasks} kind="youtube-check" folder={view.folder} />

        {!confirming ? (
          <div className="button-row">
            <button type="button" className="btn btn-sm" disabled={problems.length > 0 || uploading} onClick={() => setConfirming(true)}>
              <Upload size={15} /> {uploading ? "Uploading…" : "Upload as Private…"}
            </button>
          </div>
        ) : (
          <div className="confirm" role="group" aria-label="Confirm the upload">
            <p>
              Upload <span className="mono">{approved}</span> to the channel as a <strong>Private</strong> video titled “{view.upload?.title}”. Nobody sees it until you
              make it public in YouTube Studio.
            </p>
            <div className="button-row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirming(false)} autoFocus>
                Not now
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={uploading}
                onClick={() => {
                  setConfirming(false);
                  void submit({ kind: "youtube-upload", folder: view.folder });
                }}
              >
                <Upload size={15} /> Upload as Private
              </button>
            </div>
          </div>
        )}
        <LastRun tasks={tasks} kind="youtube-upload" folder={view.folder} />
      </section>
    </>
  );
}

export function PublishTab({ view, working, onSaved }: { view: ShortView; working: TaskInfo[]; onSaved: () => void }) {
  if (!view.short) return <p className="muted">short.json has to be fixed before this Short can be published.</p>;
  return (
    <div className="publish">
      <UploadDetails view={view} onSaved={onSaved} />
      <div className="publish-side">
        <Approval view={view} working={working} />
        <Gate view={view} working={working} />
      </div>
    </div>
  );
}
