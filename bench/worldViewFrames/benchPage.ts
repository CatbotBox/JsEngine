import {mkdtempSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {ISOLATION_HEADERS} from "../../src/hosts/desktop";
import {PAGE_RESULT_PATH} from "./pageUrl";
import type {ReceiverMessage} from "./protocol";

const BUNDLE_ENTRIES = ["page.ts", "receiver.worker.ts", "sender.worker.ts"].map(file => join(import.meta.dir, file));
const ELECTRON_MAIN_ENTRY = join(import.meta.dir, "electronMain.ts");
const ANY_FREE_PORT = 0;
const LOOPBACK = "127.0.0.1";
const NOT_FOUND = 404;
const NO_CONTENT = 204;
const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>world view frames</title>
<body style="margin:0;background:#111"><canvas style="width:100%;height:auto;display:block"></canvas>
<script type="module" src="page.js"></script></body>`;

export interface BenchPage {
    readonly url: string;
    readonly electronMain: string;
    readonly messages: AsyncIterable<ReceiverMessage>;
    stop(): void;
}

async function bundle(entrypoints: string[], outdir: string, target: "browser" | "node"): Promise<void> {
    const result = await Bun.build({entrypoints, outdir, target, format: target === "node" ? "cjs" : "esm", external: ["electron"], naming: "[name].js"});
    if (!result.success) throw new Error(`bundling the bench failed:\n${result.logs.map(String).join("\n")}`);
}

export async function startBenchPage(): Promise<BenchPage> {
    const outdir = mkdtempSync(join(tmpdir(), "world-view-frames-"));
    await bundle(BUNDLE_ENTRIES, outdir, "browser");
    await bundle([ELECTRON_MAIN_ENTRY], outdir, "node");
    const queue: ReceiverMessage[] = [];
    let wake: (() => void) | undefined;
    const server = Bun.serve({
        hostname: LOOPBACK, port: ANY_FREE_PORT,
        fetch: async request => {
            const {pathname} = new URL(request.url);
            if (pathname === PAGE_RESULT_PATH) {
                queue.push(await request.json() as ReceiverMessage);
                wake?.();
                return new Response(null, {status: NO_CONTENT});
            }
            if (pathname === "/") return new Response(PAGE_HTML, {headers: {...ISOLATION_HEADERS, "content-type": "text/html"}});
            const file = Bun.file(join(outdir, pathname.slice(1)));
            return await file.exists() ? new Response(file, {headers: {...ISOLATION_HEADERS, "content-type": "text/javascript"}}) : new Response(null, {status: NOT_FOUND});
        },
    });
    async function* messages(): AsyncIterable<ReceiverMessage> {
        while (true) {
            while (queue.length > 0) yield queue.shift()!;
            await new Promise<void>(resolve => wake = resolve);
        }
    }
    return {url: `http://${LOOPBACK}:${server.port}/`, electronMain: join(outdir, "electronMain.js"), messages: messages(), stop: () => void server.stop(true)};
}
