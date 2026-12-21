import {app, BrowserWindow, protocol} from "electron";
import {readFileSync, writeFileSync} from "fs";
import {extname, join, relative, sep} from "path";
import {HARNESS_DIRECTORY_FLAG, HARNESS_ORIGIN, HARNESS_SCHEME, PAGE_FILE, REPORT_FILE, REPORT_PATH, RESULT_PATH_PREFIX, resultFileOf} from "./harnessFiles";
import type {HarnessReport} from "./harnessFiles";

const RUN_TIMEOUT_MS = 300_000;
const POST = "POST";
const HTTP_NOT_FOUND = 404;
const HARNESS_WINDOW_SIDE_PX = 64;
const PARENT_DIRECTORY = "..";
const CONTENT_TYPES: Readonly<Record<string, string>> = {".html": "text/html", ".js": "text/javascript", ".json": "application/json"};
const BINARY_CONTENT_TYPE = "application/octet-stream";

const directory = process.argv.find(argument => argument.startsWith(HARNESS_DIRECTORY_FLAG))!.slice(HARNESS_DIRECTORY_FLAG.length);
let finished = false;

protocol.registerSchemesAsPrivileged([{scheme: HARNESS_SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true}}]);

function finish(report: HarnessReport): void {
    if (finished) return;
    finished = true;
    writeFileSync(join(directory, REPORT_FILE), JSON.stringify(report));
    app.quit();
}

function failWith(error: string): void {
    finish({rendered: 0, errors: [error]});
}

function servedFileOf(path: string): string | undefined {
    const file = join(directory, path), inside = relative(directory, file);
    return inside === "" || inside.startsWith(PARENT_DIRECTORY + sep) || inside === PARENT_DIRECTORY ? undefined : file;
}

async function received(path: string, request: Request): Promise<Response> {
    const body = new Uint8Array(await request.arrayBuffer());
    if (path === REPORT_PATH) {
        setImmediate(() => finish(JSON.parse(new TextDecoder().decode(body)) as HarnessReport));
        return new Response();
    }
    if (!path.startsWith(RESULT_PATH_PREFIX)) return new Response(null, {status: HTTP_NOT_FOUND});
    writeFileSync(join(directory, resultFileOf(Number(path.slice(RESULT_PATH_PREFIX.length)))), body);
    return new Response();
}

async function respond(request: Request): Promise<Response> {
    const path = decodeURIComponent(new URL(request.url).pathname).slice(1);
    if (request.method === POST) return await received(path, request);
    const file = servedFileOf(path);
    if (file === undefined) return new Response(null, {status: HTTP_NOT_FOUND});
    return new Response(readFileSync(file), {headers: {"content-type": CONTENT_TYPES[extname(file)] ?? BINARY_CONTENT_TYPE}});
}

void app.whenReady().then(async () => {
    protocol.handle(HARNESS_SCHEME, respond);
    setTimeout(() => failWith(`the harness page did not report within ${RUN_TIMEOUT_MS} ms`), RUN_TIMEOUT_MS);
    const window = new BrowserWindow({show: false, width: HARNESS_WINDOW_SIDE_PX, height: HARNESS_WINDOW_SIDE_PX});
    window.webContents.on("render-process-gone", (_event, details) => failWith(`the harness page's renderer went away (${details.reason})`));
    window.webContents.on("console-message", event => console.log(`page ${event.level}: ${event.message}`));
    await window.loadURL(`${HARNESS_ORIGIN}/${PAGE_FILE}`);
}).catch((error: unknown) => failWith(error instanceof Error ? error.message : String(error)));
