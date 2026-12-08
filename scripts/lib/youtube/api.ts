// The few YouTube calls the manager needs: who the channel is, upload a video, set its thumbnail,
// read back status and numbers. All through Google's free official APIs.
import { z } from "zod";
import type { Fetch } from "./oauth.ts";

const API = "https://www.googleapis.com/youtube/v3";
export const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
const THUMBNAIL_URL = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
const ANALYTICS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";

async function reason(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const data = JSON.parse(text) as { error?: { message?: string; errors?: { reason?: string }[] } };
    const why = data.error?.errors?.[0]?.reason;
    return [data.error?.message, why].filter(Boolean).join(" ") || `HTTP ${response.status}`;
  } catch {
    return text.slice(0, 300) || `HTTP ${response.status}`;
  }
}

async function getJson(url: string, token: string, fetchImpl: Fetch): Promise<unknown> {
  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`YouTube API ${response.status}: ${await reason(response)}`);
  return response.json();
}

const ChannelList = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({ title: z.string() }),
        statistics: z.object({ subscriberCount: z.string().optional(), videoCount: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

export interface Channel {
  id: string;
  title: string;
  subscribers: number | null;
  videos: number | null;
}

export async function myChannel(token: string, fetchImpl: Fetch = fetch): Promise<Channel> {
  const data = ChannelList.parse(await getJson(`${API}/channels?part=snippet,statistics&mine=true`, token, fetchImpl));
  const channel = data.items?.[0];
  if (!channel) throw new Error("This Google account has no YouTube channel");
  const count = (value: string | undefined) => (value === undefined ? null : Number(value));
  return {
    id: channel.id,
    title: channel.snippet.title,
    subscribers: count(channel.statistics?.subscriberCount),
    videos: count(channel.statistics?.videoCount),
  };
}

class FatalUpload extends Error {}

export interface UploadOptions {
  token: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** The video resource: snippet and status. */
  body: unknown;
  fetchImpl?: Fetch;
  retries?: number;
  wait?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

const UploadedVideo = z.object({ id: z.string().min(1) });

/**
 * A resumable upload: YouTube hands back an upload address, the file goes to it, and after a
 * dropped connection or a server error the upload resumes from the last byte YouTube received.
 */
export async function uploadVideo({
  token,
  bytes,
  body,
  fetchImpl = fetch,
  retries = 5,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = () => {},
}: UploadOptions): Promise<string> {
  const size = bytes.byteLength;
  const start = await fetchImpl(UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(size),
      "X-Upload-Content-Type": "video/mp4",
    },
    body: JSON.stringify(body),
  });
  if (!start.ok) throw new Error(`YouTube refused the upload (${start.status}): ${await reason(start)}`);
  const location = start.headers.get("location");
  if (!location) throw new Error("YouTube did not return an upload address");

  let offset = 0;
  for (let attempt = 0; ; attempt++) {
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "video/mp4" };
      if (offset > 0) headers["Content-Range"] = `bytes ${offset}-${size - 1}/${size}`;
      const response = await fetchImpl(location, { method: "PUT", headers, body: bytes.subarray(offset) });
      if (response.status === 200 || response.status === 201) return UploadedVideo.parse(await response.json()).id;
      if (response.status < 500 && response.status !== 308) {
        throw new FatalUpload(`YouTube refused the file (${response.status}): ${await reason(response)}`);
      }
      log(`upload interrupted (HTTP ${response.status})`);
    } catch (error) {
      if (error instanceof FatalUpload) throw error;
      log(`upload interrupted (${(error as Error).message})`);
    }
    if (attempt >= retries) throw new Error(`The upload did not finish after ${retries + 1} tries`);
    await wait(Math.min(2 ** attempt * 1000, 30_000));
    const probe = await fetchImpl(location, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Range": `bytes */${size}` },
    });
    if (probe.status === 200 || probe.status === 201) return UploadedVideo.parse(await probe.json()).id;
    if (probe.status !== 308) throw new Error(`The upload could not resume (${probe.status}): start it again`);
    const range = /bytes=0-(\d+)/.exec(probe.headers.get("range") ?? "");
    offset = range?.[1] === undefined ? 0 : Number(range[1]) + 1;
    log(`resuming at byte ${offset} of ${size}`);
  }
}

/** Sets a video's custom thumbnail (JPEG or PNG, at most 2 MB). The channel must be phone-verified. */
export async function setThumbnail(
  token: string,
  videoId: string,
  image: Uint8Array<ArrayBuffer>,
  mime: "image/jpeg" | "image/png",
  fetchImpl: Fetch = fetch,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const response = await fetchImpl(`${THUMBNAIL_URL}?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": mime },
    body: image,
  });
  return response.ok ? { ok: true } : { ok: false, reason: `${response.status}: ${await reason(response)}` };
}

const VideoList = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        snippet: z.object({ title: z.string(), publishedAt: z.string() }),
        status: z.object({ privacyStatus: z.string() }),
        statistics: z.object({ viewCount: z.string().optional(), likeCount: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

export interface VideoState {
  id: string;
  title: string;
  publishedAt: string;
  privacy: string;
  views: number | null;
  likes: number | null;
}

export async function videoStates(token: string, ids: readonly string[], fetchImpl: Fetch = fetch): Promise<VideoState[]> {
  if (ids.length === 0) return [];
  const url = `${API}/videos?part=snippet,status,statistics&id=${ids.map(encodeURIComponent).join(",")}`;
  const data = VideoList.parse(await getJson(url, token, fetchImpl));
  const count = (value: string | undefined) => (value === undefined ? null : Number(value));
  return (data.items ?? []).map((item) => ({
    id: item.id,
    title: item.snippet.title,
    publishedAt: item.snippet.publishedAt,
    privacy: item.status.privacyStatus,
    views: count(item.statistics?.viewCount),
    likes: count(item.statistics?.likeCount),
  }));
}

export interface VideoAnalytics {
  videoId: string;
  views: number;
  averageViewDurationSeconds: number;
  averagePercentageViewed: number;
  likes: number;
  subscribersGained: number;
}

const ANALYTICS_METRICS = ["views", "averageViewDuration", "averageViewPercentage", "likes", "subscribersGained"] as const;
const AnalyticsReport = z.object({ rows: z.array(z.array(z.union([z.string(), z.number()]))).optional() });

/** Per-video numbers from YouTube Analytics between two dates (YYYY-MM-DD). YouTube reports them a day or two late. */
export async function videoAnalytics(
  token: string,
  ids: readonly string[],
  startDate: string,
  endDate: string,
  fetchImpl: Fetch = fetch,
): Promise<VideoAnalytics[]> {
  if (ids.length === 0) return [];
  const query = new URLSearchParams({
    ids: "channel==MINE",
    startDate,
    endDate,
    metrics: ANALYTICS_METRICS.join(","),
    dimensions: "video",
    filters: `video==${ids.join(",")}`,
  });
  const data = AnalyticsReport.parse(await getJson(`${ANALYTICS_URL}?${query}`, token, fetchImpl));
  return (data.rows ?? []).map((row) => {
    const [videoId, views, duration, percent, likes, subscribers] = row;
    return {
      videoId: String(videoId),
      views: Number(views),
      averageViewDurationSeconds: Number(duration),
      averagePercentageViewed: Number(percent),
      likes: Number(likes),
      subscribersGained: Number(subscribers),
    };
  });
}
