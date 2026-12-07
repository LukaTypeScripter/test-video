// A small read-only HTTP server for generated media, used by renders and Remotion Studio.
// It serves files under the allowed folders with byte-range support (audio and video seeking) and CORS.
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

const MIME: Readonly<Record<string, string>> = {
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
};

/** Top-level repository folders the renderer and Studio may read generated media from. */
export const SERVED_FOLDERS = ["shorts", "episodes", "library", "bench"] as const;

export interface FileServer {
  readonly baseUrl: string;
  /** URL for an absolute file path under the server root. */
  urlFor(absolutePath: string): string;
  close(): Promise<void>;
}

/**
 * Serves files below `root`, limited to the top-level folders in `allowedTopFolders`.
 * Port 0 picks a free port.
 */
export function startFileServer(root: string, allowedTopFolders: readonly string[], port = 0): Promise<FileServer> {
  const rootResolved = path.resolve(root);
  const allowed = allowedTopFolders.map((folder) => path.join(rootResolved, folder) + path.sep);

  const server = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "Range");
    response.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405).end();
      return;
    }

    const urlPath = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const filePath = path.resolve(rootResolved, `.${urlPath}`);
    if (!allowed.some((prefix) => filePath.startsWith(prefix))) {
      response.writeHead(403).end();
      return;
    }
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      response.writeHead(404).end();
      return;
    }
    if (!stat.isFile()) {
      response.writeHead(404).end();
      return;
    }

    const type = MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    if (range) {
      const [, from, to] = range;
      if (from) start = Number(from);
      if (to) end = Math.min(Number(to), stat.size - 1);
      if (!from && to) {
        start = Math.max(stat.size - Number(to), 0);
        end = stat.size - 1;
      }
      if (start > end || start >= stat.size) {
        response.writeHead(416, { "Content-Range": `bytes */${stat.size}` }).end();
        return;
      }
      status = 206;
      response.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    }
    response.writeHead(status, {
      "Content-Type": type,
      "Content-Length": end - start + 1,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(response);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${address.port}`;
      resolve({
        baseUrl,
        urlFor(absolutePath: string): string {
          const relative = path.relative(rootResolved, path.resolve(absolutePath));
          if (relative.startsWith("..")) throw new Error(`${absolutePath} is outside ${rootResolved}`);
          return `${baseUrl}/${relative.split(path.sep).map(encodeURIComponent).join("/")}`;
        },
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}
