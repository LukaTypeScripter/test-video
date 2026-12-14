import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { QaReport } from "../src/domain/qa.ts";
import type { ShortFile } from "../src/domain/short.ts";
import {
  approvedRender,
  tagsLength,
  UploadMetadata,
  machineMentions,
  uploadProblems,
  videoIdFrom,
  videoResource,
} from "../src/domain/upload.ts";
import { setThumbnail, UPLOAD_URL, uploadVideo } from "../scripts/lib/youtube/api.ts";
import { accessToken, type Fetch, TOKEN_URL } from "../scripts/lib/youtube/oauth.ts";

const RENDER = "output/final-v001.mp4";

function short(overrides: Partial<ShortFile> = {}): ShortFile {
  return {
    schemaVersion: "1.0",
    id: "S0003",
    slug: "escape-8",
    workingTitle: "Can the ball escape 8 rings?",
    generator: { type: "escape-rings", rings: 8 },
    seed: 11,
    fps: 30,
    durationInFrames: 600,
    width: 1080,
    height: 1920,
    variationNote: "",
    status: "approved",
    approvals: [{ gate: "final", renderFile: RENDER, approvedBy: "creator", at: "2026-12-08T10:00:00Z", note: "Creator said upload it" }],
    performance: [],
    createdAt: "2026-12-08T09:00:00Z",
    updatedAt: "2026-12-08T09:00:00Z",
    ...overrides,
  };
}

function qa(overrides: Partial<QaReport> = {}): QaReport {
  return {
    schemaVersion: "1.0",
    item: "shorts/S0003-escape-8",
    render: RENDER,
    createdAt: "2026-12-08T09:09:07Z",
    verdict: "pass",
    summary: { pass: 21, warn: 0, fail: 0 },
    file: {
      container: "mov,mp4",
      videoCodec: "h264",
      width: 1080,
      height: 1920,
      fps: 30,
      frames: 600,
      durationSeconds: 20,
      audioCodec: "aac",
      audioSampleRate: 48000,
      audioChannels: 2,
      audioDurationSeconds: 20.011,
      sizeBytes: 1000,
    } as QaReport["file"],
    tools: {},
    checks: [],
    overrides: [],
    ...overrides,
  };
}

const META = UploadMetadata.parse({
  title: "Can the ball escape 8 rings? 🔊",
  description: "A ball bounces inside 8 spinning rings.",
  tags: ["ball escape", "physics simulation"],
  categoryId: "28",
  madeForKids: false,
});

describe("upload metadata", () => {
  it("counts tags the way YouTube does", () => {
    expect(tagsLength(["a b", "cd"])).toBe(3 + 2 + 2 + 1); // quotes around the spaced tag, one comma
    expect(tagsLength([])).toBe(0);
  });

  it("rejects what YouTube would reject", () => {
    expect(UploadMetadata.safeParse({ ...META, title: "x".repeat(101) }).success).toBe(false);
    expect(UploadMetadata.safeParse({ ...META, title: "a <b>" }).success).toBe(false);
    expect(UploadMetadata.safeParse({ ...META, description: "é".repeat(2501) }).success).toBe(false); // 5002 bytes
    expect(UploadMetadata.safeParse({ ...META, tags: ["x".repeat(501)] }).success).toBe(false);
    expect(UploadMetadata.safeParse({ ...META, cover: { frame: 270, headline: "CAN IT ESCAPE?", headlineTop: 0.2 } }).success).toBe(true);
  });

  it("always uploads as Private, and only once the creator has decided made-for-kids", () => {
    expect(videoResource(META).status.privacyStatus).toBe("private");
    expect(videoResource(META).status.selfDeclaredMadeForKids).toBe(false);
    expect(() => videoResource({ ...META, madeForKids: undefined })).toThrow(/creator's decision/);
  });

  it("finds the video id in any kind of YouTube link", () => {
    expect(videoIdFrom("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(videoIdFrom("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")).toBe("dQw4w9WgXcQ");
    expect(videoIdFrom("https://youtube.com/shorts/dQw4w9WgXcQ?si=AbCdEfGhIjKlMnOp")).toBe("dQw4w9WgXcQ");
    expect(videoIdFrom("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(videoIdFrom("https://studio.youtube.com/video/dQw4w9WgXcQ/edit")).toBe("dQw4w9WgXcQ");
    expect(videoIdFrom("https://youtube.com/")).toBeNull();
  });
});

describe("upload gates", () => {
  const ok = { short: short(), metadata: META, qa: qa(), renderSize: 1000 };

  it("lets an approved, QA-passed, unchanged render through", () => {
    expect(approvedRender(short())).toBe(RENDER);
    expect(uploadProblems(ok)).toEqual([]);
  });

  it("refuses without the creator's approval", () => {
    expect(uploadProblems({ ...ok, short: short({ approvals: [] }) }).join()).toMatch(/not approved/);
  });

  it("refuses a missing, failed, unchecked or changed render", () => {
    expect(uploadProblems({ ...ok, renderSize: null }).join()).toMatch(/missing/);
    expect(uploadProblems({ ...ok, qa: null }).join()).toMatch(/No QA report/);
    expect(uploadProblems({ ...ok, qa: qa({ verdict: "fail" }) }).join()).toMatch(/failed QA/);
    expect(uploadProblems({ ...ok, qa: qa({ render: "output/final-v002.mp4" }) }).join()).toMatch(/not the approved/);
    expect(uploadProblems({ ...ok, renderSize: 999 }).join()).toMatch(/changed after QA/);
  });

  it("refuses a title or description that says the video is made by code or AI", () => {
    const line = "Original physics simulation, animation and sound, generated from code.";
    expect(machineMentions({ title: META.title, description: `Race!\n\n${line}` })).toEqual(["generated from code"]);
    expect(machineMentions({ title: "AI-generated marble race", description: "" })).toEqual(["AI-generated"]);
    expect(machineMentions({ title: "Which state wins?", description: "Comment your pick!" })).toEqual([]);
    const said = { ...ok, metadata: { ...META, description: line } };
    expect(uploadProblems(said).join()).toMatch(/made by code or AI/);
  });

  it("refuses until made-for-kids is set, and never uploads twice", () => {
    expect(uploadProblems({ ...ok, metadata: { ...META, madeForKids: undefined } }).join()).toMatch(/madeForKids/);
    const uploaded = short({
      youtube: {
        videoId: "dQw4w9WgXcQ",
        uploadedBy: "api",
        uploadedAt: "2026-12-08T11:00:00Z",
        renderFile: RENDER,
        sha256: "a".repeat(64),
        title: "t",
        thumbnail: null,
      },
    });
    expect(uploadProblems({ ...ok, short: uploaded }).join()).toMatch(/Already uploaded/);
  });
});

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyLength: number;
}

/** A stand-in for YouTube: answers each request from a script and records what it was sent. */
function fakeFetch(answers: ((call: Call) => Response)[]): { fetch: Fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const body = init?.body;
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)),
      bodyLength: body instanceof Uint8Array ? body.byteLength : typeof body === "string" ? body.length : 0,
    };
    calls.push(call);
    const answer = answers.shift();
    if (!answer) throw new Error(`unexpected request ${call.method} ${call.url}`);
    return answer(call);
  }) as Fetch;
  return { fetch: fetchImpl, calls };
}

const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });

describe("resumable upload", () => {
  const bytes = new Uint8Array(1000);
  const body = videoResource(META);

  it("starts a session, sends the file and returns the video id", async () => {
    const { fetch, calls } = fakeFetch([
      () => new Response(null, { status: 200, headers: { Location: "https://upload.example/session" } }),
      () => json(200, { id: "dQw4w9WgXcQ" }),
    ]);
    expect(await uploadVideo({ token: "t", bytes, body, fetchImpl: fetch })).toBe("dQw4w9WgXcQ");
    expect(calls[0]?.url).toBe(UPLOAD_URL);
    expect(calls[0]?.headers["X-Upload-Content-Length"]).toBe("1000");
    expect(calls[1]).toMatchObject({ url: "https://upload.example/session", method: "PUT", bodyLength: 1000 });
  });

  it("resumes from the last byte YouTube received after a server error", async () => {
    const { fetch, calls } = fakeFetch([
      () => new Response(null, { status: 200, headers: { Location: "https://upload.example/session" } }),
      () => new Response(null, { status: 503 }),
      () => new Response(null, { status: 308, headers: { Range: "bytes=0-399" } }),
      () => json(201, { id: "dQw4w9WgXcQ" }),
    ]);
    const id = await uploadVideo({ token: "t", bytes, body, fetchImpl: fetch, wait: async () => {} });
    expect(id).toBe("dQw4w9WgXcQ");
    expect(calls[2]?.headers["Content-Range"]).toBe("bytes */1000");
    expect(calls[3]?.headers["Content-Range"]).toBe("bytes 400-999/1000");
    expect(calls[3]?.bodyLength).toBe(600);
  });

  it("stops at once when YouTube refuses the file", async () => {
    const { fetch } = fakeFetch([
      () => new Response(null, { status: 200, headers: { Location: "https://upload.example/session" } }),
      () => json(403, { error: { message: "Quota exceeded", errors: [{ reason: "quotaExceeded" }] } }),
    ]);
    await expect(uploadVideo({ token: "t", bytes, body, fetchImpl: fetch })).rejects.toThrow(/403.*Quota exceeded/);
  });

  it("reports a refused thumbnail instead of failing", async () => {
    const { fetch } = fakeFetch([() => json(403, { error: { message: "The user is not allowed to set custom thumbnails" } })]);
    const result = await setThumbnail("t", "dQw4w9WgXcQ", new Uint8Array(10), "image/jpeg", fetch);
    expect(result).toEqual({ ok: false, reason: "403: The user is not allowed to set custom thumbnails" });
  });
});

describe("sign-in tokens", () => {
  function secrets(expiresAt: number) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yt-"));
    const files = { client: path.join(dir, "client.json"), token: path.join(dir, "token.json") };
    fs.writeFileSync(files.client, JSON.stringify({ installed: { client_id: "id", client_secret: "secret" } }));
    fs.writeFileSync(files.token, JSON.stringify({ refreshToken: "r", accessToken: "old", expiresAt, scope: "s" }));
    return files;
  }

  it("uses the stored token while it is fresh", async () => {
    const { fetch, calls } = fakeFetch([]);
    expect(await accessToken(secrets(10_000_000), fetch, () => 1_000_000)).toBe("old");
    expect(calls).toHaveLength(0);
  });

  it("refreshes an expired token and keeps the refresh token", async () => {
    const files = secrets(1_000);
    const { fetch, calls } = fakeFetch([() => json(200, { access_token: "new", expires_in: 3600 })]);
    expect(await accessToken(files, fetch, () => 1_000_000)).toBe("new");
    expect(calls[0]?.url).toBe(TOKEN_URL);
    const saved = JSON.parse(fs.readFileSync(files.token, "utf8"));
    expect(saved).toMatchObject({ accessToken: "new", refreshToken: "r", expiresAt: 1_000_000 + 3_600_000 });
  });

  it("says to sign in again when Google revokes the refresh token", async () => {
    const { fetch } = fakeFetch([() => json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." })]);
    await expect(accessToken(secrets(1_000), fetch, () => 1_000_000)).rejects.toThrow(/invalid_grant.*npm run youtube -- auth/);
  });
});
