import {existsSync, readFileSync, statSync} from "fs";
import {extname, join} from "path";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const START_PAGE = "index.html";
const HTTP_NOT_FOUND = 404;
const CONTENT_TYPES: Readonly<Record<string, string>> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".ico": "image/x-icon",
};
const UNKNOWN_CONTENT = "application/octet-stream";

export class PlainWebHost {
    public readonly missing: string[] = [];
    public readonly address: string;
    private readonly server: ReturnType<typeof Bun.serve>;

    public constructor(folder: string, headers: Readonly<Record<string, string>> = {}) {
        this.server = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: request => {
            const path = decodeURIComponent(new URL(request.url).pathname), asked = join(folder, path), file = path.endsWith("/") ? join(asked, START_PAGE) : asked;
            if (!existsSync(file) || !statSync(file).isFile()) {
                this.missing.push(path);
                return new Response("not found", {status: HTTP_NOT_FOUND});
            }
            return new Response(readFileSync(file), {headers: {...headers, "Content-Type": CONTENT_TYPES[extname(file)] ?? UNKNOWN_CONTENT}});
        }});
        this.address = `http://${LOOPBACK}:${this.server.port}`;
    }

    public stop(): void {
        void this.server.stop(true);
    }
}
