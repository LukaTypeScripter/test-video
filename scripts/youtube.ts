// The YouTube manager's commands. Uploads are always Private: only the creator makes a video public.
//   npm run youtube -- auth                         sign in once (opens your browser)
//   npm run youtube -- channel                      which channel is connected
//   npm run youtube -- cover <short>                render output/cover.jpg from upload.json
//   npm run youtube -- check <short>                list what would stop an upload
//   npm run youtube -- upload <short>               upload an approved, QA-passed Short as Private
//   npm run youtube -- link <short> <video id|url>  record a video the creator uploaded by hand
//   npm run youtube -- stats [--record]             views and watch-through of the uploaded Shorts
import "./lib/env.ts";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { QaReport } from "../src/domain/qa.ts";
import { type PerformanceEntry, ShortFile, type YouTubeUpload } from "../src/domain/short.ts";
import { approvedRender, UploadMetadata, uploadProblems, videoIdFrom, videoResource } from "../src/domain/upload.ts";
import { readJson, writeJsonAtomic } from "./lib/json-file.ts";
import { renderCover } from "./lib/render-pipeline.ts";
import { loadShort, SHORTS_DIR, type ShortPaths, shortPaths } from "./lib/shorts.ts";
import { myChannel, setThumbnail, uploadVideo, videoAnalytics, videoStates } from "./lib/youtube/api.ts";
import { accessToken, requireTlsVerification, signIn } from "./lib/youtube/oauth.ts";

requireTlsVerification();

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { record: { type: "boolean", default: false } },
});
const [command, item, extra] = positionals;

function uploadFile(paths: ShortPaths): string {
  return path.join(paths.dir, "upload.json");
}

function loadUpload(paths: ShortPaths): UploadMetadata {
  const file = uploadFile(paths);
  if (!fs.existsSync(file)) throw new Error(`No ${file}: the title, description and cover go there first`);
  return readJson(file, UploadMetadata);
}

function qaFor(paths: ShortPaths, render: string): QaReport | null {
  const file = path.join(paths.qaDir, `${path.basename(render, path.extname(render))}.qa.json`);
  return fs.existsSync(file) ? readJson(file, QaReport) : null;
}

function saveShort(paths: ShortPaths, short: ShortFile): void {
  writeJsonAtomic(paths.shortFile, ShortFile.parse({ ...short, updatedAt: new Date().toISOString() }));
}

function sha256(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function needItem(): ShortPaths {
  if (!item) throw new Error(`usage: npm run youtube -- ${command} <short folder>`);
  return shortPaths(item);
}

/** What stops an upload, including a cover that upload.json asks for but that was never rendered. */
function problemsFor(paths: ShortPaths): { problems: string[]; render: string | null } {
  const short = loadShort(paths);
  const metadata = loadUpload(paths);
  const render = approvedRender(short);
  const renderPath = render ? path.join(paths.dir, render) : null;
  const renderSize = renderPath && fs.existsSync(renderPath) ? fs.statSync(renderPath).size : null;
  const problems = uploadProblems({ short, metadata, qa: render ? qaFor(paths, render) : null, renderSize });
  if (metadata.cover && !fs.existsSync(path.join(paths.outputDir, "cover.jpg"))) {
    problems.push("upload.json asks for a cover that is not rendered yet: npm run youtube -- cover <short>");
  }
  return { problems, render };
}

async function upload(paths: ShortPaths): Promise<void> {
  const { problems, render } = problemsFor(paths);
  if (problems.length > 0 || !render) {
    console.error(`Not uploading ${path.basename(paths.dir)}:\n  - ${problems.join("\n  - ")}`);
    process.exitCode = 1;
    return;
  }
  const short = loadShort(paths);
  const metadata = loadUpload(paths);
  const renderPath = path.join(paths.dir, render);
  const token = await accessToken();
  const channel = await myChannel(token);
  console.log(`Uploading ${render} to "${channel.title}" as Private: "${metadata.title}"`);
  const started = Date.now();
  const videoId = await uploadVideo({
    token,
    bytes: new Uint8Array(fs.readFileSync(renderPath)),
    body: videoResource(metadata),
    log: (line) => console.log(`  ${line}`),
  });
  const record: YouTubeUpload = {
    videoId,
    uploadedBy: "api",
    uploadedAt: new Date().toISOString(),
    renderFile: render,
    sha256: sha256(renderPath),
    title: metadata.title,
    thumbnail: null,
  };
  saveShort(paths, { ...short, status: "uploaded", youtube: record }); // saved before anything else can fail
  console.log(`Uploaded in ${((Date.now() - started) / 1000).toFixed(1)} s as Private: video ${videoId}`);

  const cover = path.join(paths.outputDir, "cover.jpg");
  if (metadata.cover && fs.existsSync(cover)) {
    const result = await setThumbnail(token, videoId, new Uint8Array(fs.readFileSync(cover)), "image/jpeg");
    saveShort(paths, { ...loadShort(paths), youtube: { ...record, thumbnail: result.ok ? "set" : "refused" } });
    console.log(
      result.ok
        ? "Cover set as the custom thumbnail."
        : `YouTube refused the cover (${result.reason}). Pick a frame as the cover in YouTube Studio instead.`,
    );
  }
  console.log(`\nIt is Private. To publish, open YouTube Studio and set its visibility:\n  https://studio.youtube.com/video/${videoId}/edit`);
}

async function link(paths: ShortPaths, video: string): Promise<void> {
  const id = videoIdFrom(video);
  if (!id) throw new Error(`Not a YouTube video id or link: ${video}`);
  const short = loadShort(paths);
  if (short.youtube) throw new Error(`${short.id} is already linked to ${short.youtube.videoId}`);
  const render = approvedRender(short) ?? newestRender(paths);
  if (!render) throw new Error(`No render in ${paths.outputDir}`);
  const token = await accessToken();
  const [state] = await videoStates(token, [id]);
  if (!state) throw new Error(`Video ${id} is not on the connected channel (or not visible to it)`);
  saveShort(paths, {
    ...short,
    status: "uploaded",
    youtube: {
      videoId: id,
      uploadedBy: "creator",
      uploadedAt: state.publishedAt,
      renderFile: render,
      sha256: sha256(path.join(paths.dir, render)),
      title: state.title,
      thumbnail: null,
    },
  });
  console.log(`Linked ${short.id} to "${state.title}" (${id}, ${state.privacy}).`);
}

function newestRender(paths: ShortPaths): string | null {
  if (!fs.existsSync(paths.outputDir)) return null;
  const versions = fs
    .readdirSync(paths.outputDir)
    .map((name) => ({ name, version: Number(/^final-v(\d+)\.mp4$/.exec(name)?.[1] ?? Number.NaN) }))
    .filter((r) => Number.isFinite(r.version))
    .sort((a, b) => b.version - a.version);
  return versions[0] ? `output/${versions[0].name}` : null;
}

function uploadedShorts(): { paths: ShortPaths; short: ShortFile }[] {
  if (!fs.existsSync(SHORTS_DIR)) return [];
  return fs
    .readdirSync(SHORTS_DIR)
    .map((name) => shortPaths(path.join(SHORTS_DIR, name)))
    .filter((paths) => fs.existsSync(paths.shortFile))
    .map((paths) => ({ paths, short: loadShort(paths) }))
    .filter(({ short }) => short.youtube !== undefined);
}

async function stats(record: boolean): Promise<void> {
  const uploaded = uploadedShorts();
  if (uploaded.length === 0) {
    console.log("No Short is linked to a YouTube video yet.");
    return;
  }
  const token = await accessToken();
  const ids = uploaded.map(({ short }) => short.youtube?.videoId ?? "");
  const states = new Map((await videoStates(token, ids)).map((s) => [s.id, s]));
  const today = new Date().toISOString().slice(0, 10);
  const earliest = [...states.values()].map((s) => s.publishedAt.slice(0, 10)).sort()[0] ?? today;
  const analytics = new Map(
    (await videoAnalytics(token, ids, earliest, today).catch((error: unknown) => {
      console.log(`(YouTube Analytics did not answer: ${(error as Error).message})`);
      return [];
    })).map((a) => [a.videoId, a]),
  );
  const day = 24 * 3600 * 1000;
  for (const { paths, short } of uploaded) {
    const id = short.youtube?.videoId ?? "";
    const state = states.get(id);
    const numbers = analytics.get(id);
    if (!state) {
      console.log(`${short.id}  ${id}  not found on the channel`);
      continue;
    }
    const days = Math.floor((Date.now() - Date.parse(state.publishedAt)) / day);
    const watched = numbers ? `${numbers.averagePercentageViewed.toFixed(1)} % watched, ${numbers.averageViewDurationSeconds.toFixed(1)} s average` : "no analytics yet";
    console.log(`${short.id}  ${state.privacy.padEnd(8)}  ${String(state.views ?? "?").padStart(7)} views  ${String(state.likes ?? "?").padStart(5)} likes  ${watched}  (${days} d)  ${state.title}`);
    if (record && numbers) {
      const entry: PerformanceEntry = {
        recordedAt: new Date().toISOString(),
        source: "youtube-analytics-api",
        daysSincePublish: Math.max(days, 0),
        views: numbers.views,
        averageViewDurationSeconds: numbers.averageViewDurationSeconds,
        averagePercentageViewed: numbers.averagePercentageViewed,
        likes: numbers.likes,
        subscribersGained: numbers.subscribersGained,
      };
      saveShort(paths, { ...short, performance: [...short.performance, entry] });
    }
  }
  if (record) console.log("\nRecorded in each Short's performance list (YouTube Analytics numbers).");
}

switch (command) {
  case "auth": {
    await signIn();
    const channel = await myChannel(await accessToken());
    console.log(`Signed in. Connected channel: "${channel.title}" (${channel.subscribers ?? "?"} subscribers, ${channel.videos ?? "?"} videos).`);
    break;
  }
  case "channel": {
    const channel = await myChannel(await accessToken());
    console.log(`"${channel.title}" (${channel.id}): ${channel.subscribers ?? "?"} subscribers, ${channel.videos ?? "?"} videos.`);
    break;
  }
  case "cover": {
    const paths = needItem();
    const cover = loadUpload(paths).cover;
    if (!cover) throw new Error(`${uploadFile(paths)} has no "cover" (frame, headline, headlineTop)`);
    const out = await renderCover(item ?? "", cover);
    console.log(`Cover: ${out.file} (${Math.round(out.bytes / 1024)} KB, JPEG quality ${out.quality})`);
    break;
  }
  case "check": {
    const { problems, render } = problemsFor(needItem());
    console.log(problems.length === 0 ? `Ready to upload ${render} as Private.` : `Not ready:\n  - ${problems.join("\n  - ")}`);
    break;
  }
  case "upload":
    await upload(needItem());
    break;
  case "link":
    if (!extra) throw new Error("usage: npm run youtube -- link <short folder> <video id or link>");
    await link(needItem(), extra);
    break;
  case "stats":
    await stats(values.record);
    break;
  default:
    throw new Error("usage: npm run youtube -- auth | channel | cover <short> | check <short> | upload <short> | link <short> <video> | stats [--record]");
}
