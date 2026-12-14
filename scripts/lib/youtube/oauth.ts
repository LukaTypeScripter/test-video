// Google sign-in for the YouTube tools: the loopback flow with PKCE that Google recommends for
// desktop programs. The creator signs in once in their own browser; this program never sees the
// password. It keeps a refresh token in .secrets/youtube/token.json (git-ignored, on drive E).
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { z } from "zod";
import { REPO_ROOT } from "../env.ts";
import { writeJsonAtomic } from "../json-file.ts";

export const SECRETS_DIR = path.join(REPO_ROOT, ".secrets", "youtube");

export interface SecretFiles {
  /** The OAuth client the creator downloads from Google Cloud ("Desktop app"). */
  client: string;
  /** Written here after sign-in. */
  token: string;
}

export const DEFAULT_SECRETS: SecretFiles = {
  client: path.join(SECRETS_DIR, "client_secret.json"),
  token: path.join(SECRETS_DIR, "token.json"),
};

/** Upload videos and set thumbnails, read the channel's videos, read its analytics. Nothing else. */
export const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
] as const;

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;

export type Fetch = typeof fetch;

const ClientFile = z.object({
  installed: z.object({ client_id: z.string().min(1), client_secret: z.string().min(1) }),
});

const TokenFile = z.strictObject({
  refreshToken: z.string().min(1),
  accessToken: z.string().min(1),
  expiresAt: z.number(),
  scope: z.string(),
});
type TokenFile = z.infer<typeof TokenFile>;

const TokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});

/**
 * This machine sets NODE_TLS_REJECT_UNAUTHORIZED=0 globally. Sign-in tokens must never travel over
 * unverified connections, so the YouTube tools switch certificate checks back on for themselves.
 */
export function requireTlsVerification(): void {
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
}

function loadClient(files: SecretFiles): z.infer<typeof ClientFile>["installed"] {
  if (!fs.existsSync(files.client)) {
    throw new Error(`No OAuth client at ${files.client}. Follow docs/YOUTUBE_SETUP.md to create one.`);
  }
  const parsed = ClientFile.safeParse(JSON.parse(fs.readFileSync(files.client, "utf8")));
  if (!parsed.success) {
    throw new Error(`${files.client} is not a "Desktop app" OAuth client file. Download it again as in docs/YOUTUBE_SETUP.md.`);
  }
  return parsed.data.installed;
}

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function requestToken(params: Record<string, string>, fetchImpl: Fetch): Promise<z.infer<typeof TokenResponse>> {
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const reason = [data.error, data.error_description].filter(Boolean).join(": ") || `HTTP ${response.status}`;
    throw new Error(`Google sign-in failed (${reason})`);
  }
  return TokenResponse.parse(data);
}

function saveToken(file: string, token: TokenFile): void {
  writeJsonAtomic(file, token);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Windows keeps its own file permissions; the folder is git-ignored either way.
  }
}

function openBrowser(url: string): void {
  if (process.platform !== "win32") return;
  const child = spawn("explorer.exe", [url], { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

/** Waits for Google to send the browser back to a local address with the sign-in code. */
function waitForCode(state: string, onListening: (redirectUri: string) => void): Promise<{ code: string; redirectUri: string }> {
  return new Promise((resolve, reject) => {
    let redirectUri = "";
    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      if (!code && !error) {
        response.writeHead(404).end(); // the browser asking for a favicon, say
        return;
      }
      const ok = Boolean(code) && !error && url.searchParams.get("state") === state;
      response.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
      response.end(
        ok
          ? "<h1>Signed in.</h1><p>You can close this tab and go back to Claude Code.</p>"
          : "<h1>Sign-in did not finish.</h1><p>Go back to Claude Code for details.</p>",
      );
      clearTimeout(timer);
      server.close();
      if (ok && code) resolve({ code, redirectUri });
      else reject(new Error(error ? `Google refused the sign-in: ${error}` : "The sign-in reply did not match this request"));
    });
    const timer = setTimeout(() => {
      server.close();
      reject(new Error("No sign-in within 10 minutes; run the command again"));
    }, SIGN_IN_TIMEOUT_MS);
    server.listen(0, "127.0.0.1", () => {
      redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      onListening(redirectUri);
    });
  });
}

/** Signs in once: opens Google's consent page, then stores a refresh token. */
export async function signIn(files: SecretFiles = DEFAULT_SECRETS, fetchImpl: Fetch = fetch): Promise<void> {
  const client = loadClient(files);
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));
  const { code, redirectUri } = await waitForCode(state, (redirect) => {
    const url = `${AUTH_URL}?${new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirect,
      response_type: "code",
      scope: SCOPES.join(" "),
      code_challenge: challenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      state,
    })}`;
    console.log(`Sign in with the Google account that owns your YouTube channel.\nYour browser should open; if not, open this link:\n\n${url}\n`);
    openBrowser(url);
  });
  const token = await requestToken(
    {
      code,
      client_id: client.client_id,
      client_secret: client.client_secret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    },
    fetchImpl,
  );
  if (!token.refresh_token) throw new Error("Google did not return a refresh token; run the sign-in again");
  saveToken(files.token, {
    refreshToken: token.refresh_token,
    accessToken: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000,
    scope: token.scope ?? SCOPES.join(" "),
  });
}

/** A valid access token, refreshed when the stored one has (nearly) expired. */
export async function accessToken(
  files: SecretFiles = DEFAULT_SECRETS,
  fetchImpl: Fetch = fetch,
  now: () => number = Date.now,
): Promise<string> {
  if (!fs.existsSync(files.token)) throw new Error("Not signed in to YouTube yet: run npm run youtube -- auth");
  const stored = TokenFile.parse(JSON.parse(fs.readFileSync(files.token, "utf8")));
  if (stored.expiresAt - 60_000 > now()) return stored.accessToken;
  const client = loadClient(files);
  const fresh = await requestToken(
    {
      client_id: client.client_id,
      client_secret: client.client_secret,
      refresh_token: stored.refreshToken,
      grant_type: "refresh_token",
    },
    fetchImpl,
  ).catch((error: unknown) => {
    throw new Error(`${(error as Error).message}. If it says invalid_grant, sign in again: npm run youtube -- auth`);
  });
  saveToken(files.token, {
    ...stored,
    accessToken: fresh.access_token,
    expiresAt: now() + fresh.expires_in * 1000,
    refreshToken: fresh.refresh_token ?? stored.refreshToken,
  });
  return fresh.access_token;
}
