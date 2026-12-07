import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TMP_DIR } from "../scripts/lib/env.ts";
import { type FileServer, startFileServer } from "../scripts/lib/file-server.ts";

let root: string;
let server: FileServer;

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(TMP_DIR, "file-server-"));
  fs.mkdirSync(path.join(root, "shorts", "S0001-a b"), { recursive: true });
  fs.writeFileSync(path.join(root, "shorts", "S0001-a b", "data.bin"), Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
  fs.writeFileSync(path.join(root, "secret.txt"), "not served");
  server = await startFileServer(root, ["shorts"]);
});

afterAll(async () => {
  await server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("file server", () => {
  it("serves a whole file with CORS and range support", async () => {
    const response = await fetch(server.urlFor(path.join(root, "shorts", "S0001-a b", "data.bin")));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("accept-ranges")).toBe("bytes");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("serves byte ranges", async () => {
    const url = server.urlFor(path.join(root, "shorts", "S0001-a b", "data.bin"));
    const middle = await fetch(url, { headers: { Range: "bytes=2-5" } });
    expect(middle.status).toBe(206);
    expect(middle.headers.get("content-range")).toBe("bytes 2-5/10");
    expect([...new Uint8Array(await middle.arrayBuffer())]).toEqual([2, 3, 4, 5]);

    const suffix = await fetch(url, { headers: { Range: "bytes=-3" } });
    expect([...new Uint8Array(await suffix.arrayBuffer())]).toEqual([7, 8, 9]);

    const beyond = await fetch(url, { headers: { Range: "bytes=20-30" } });
    expect(beyond.status).toBe(416);
  });

  it("refuses files outside the allowed folders", async () => {
    expect((await fetch(`${server.baseUrl}/secret.txt`)).status).toBe(403);
    expect((await fetch(`${server.baseUrl}/shorts/..%2Fsecret.txt`)).status).toBe(403);
    expect((await fetch(`${server.baseUrl}/shorts/missing.bin`)).status).toBe(404);
    expect(() => server.urlFor(path.join(root, "..", "elsewhere.txt"))).toThrow();
  });

  it("refuses writes", async () => {
    expect((await fetch(`${server.baseUrl}/shorts/x`, { method: "POST" })).status).toBe(405);
  });
});
