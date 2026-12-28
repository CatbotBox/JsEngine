import {mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {brotliDecompressSync, gunzipSync} from "zlib";
import {hasFeature} from "../../engine/platform";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import {OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT, versionedUrl} from "../../hosts/web/fileVersions";
import {fileVersionOf} from "../fileVersion";
import {ContentCoding} from "./acceptedEncodings";
import {productionSiteResponder, SiteFiles, VersionedCaching} from "./siteFiles";
import type {Compressors, SiteFilesOptions} from "./siteFiles";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const CLOSE_CONNECTIONS = true;
const HTTP_OK = 200;
const HTTP_PARTIAL = 206;
const HTTP_FOUND = 302;
const HTTP_NOT_MODIFIED = 304;
const HTTP_NOT_FOUND = 404;
const HTTP_RANGE_NOT_SATISFIABLE = 416;
const SIMULTANEOUS_REQUESTS = 10;
const LATER_SECONDS = 60;
const FOREVER = "public, max-age=31536000, immutable";
const SCRIPT_PATH = "/tanks/tanks.js";
const SONG_PATH = "/tanks/song.ogg";
const HOME_PAGE_PATH = "/index.html";
const APP_ICON_PATH = "/tanks/any-512.png";
const SCRIPT_TEXT = "drive(tank); aim(turret); fire(shell);\n".repeat(200);
const NEW_SCRIPT_TEXT = "drive(tank); aim(turret); reload(shell);\n".repeat(200);
const SONG_TEXT = "0123456789".repeat(100);
const PLAIN_OPTIONS: SiteFilesOptions = {headers: ISOLATION_HEADERS, versionedCaching: VersionedCaching.Forever};
const NO_SOCKETS = {message: (): void => {}};

type RequestHeaders = Readonly<Record<string, string>>;

let folder: string;
let served: Bun.Server;

function serve(options: SiteFilesOptions): void {
    const respond = productionSiteResponder(folder, options);
    served = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: respond, websocket: NO_SOCKETS});
}

function serveAgain(options: SiteFilesOptions): void {
    void served.stop(CLOSE_CONNECTIONS);
    serve(options);
}

function write(path: string, text: string): void {
    writeFileSync(join(folder, path), text);
}

function touchLater(path: string): void {
    const file = join(folder, path), later = statSync(file).mtimeMs / 1000 + LATER_SECONDS;
    utimesSync(file, later, later);
}

function versionOf(text: string): string {
    return fileVersionOf(new TextEncoder().encode(text));
}

function ask(path: string, headers: RequestHeaders = {}, method: string = "GET"): Promise<Response> {
    return fetch(`http://${LOOPBACK}:${served.port}${path}`, {method, headers: {"Accept-Encoding": "identity", ...headers}, decompress: false, redirect: "manual"});
}

function headersIn(response: Response, ...names: readonly string[]): (string | null)[] {
    return names.map(name => response.headers.get(name));
}

function countingCompressors(asked: ContentCoding[], compressedLength: number): Compressors {
    const compress = (coding: ContentCoding) => async (): Promise<Uint8Array> => {
        asked.push(coding);
        await Bun.sleep(1);
        return new Uint8Array(compressedLength);
    };
    return {[ContentCoding.Brotli]: compress(ContentCoding.Brotli), [ContentCoding.Gzip]: compress(ContentCoding.Gzip)};
}

if (hasFeature("bun")) describe("the files of a site in production", () => {
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-site-files-"));
        mkdirSync(join(folder, "tanks"));
        write("tanks/index.html", "the game page");
        write(SCRIPT_PATH, SCRIPT_TEXT);
        write(SONG_PATH, SONG_TEXT);
        serve(PLAIN_OPTIONS);
    });

    afterEach(() => {
        void served.stop(CLOSE_CONNECTIONS);
        rmSync(folder, {recursive: true, force: true});
    });

    test("the address a build writes with a file's version may be kept forever", async () => {
        const response = await ask(versionedUrl(SCRIPT_PATH, fileVersionOf(await Bun.file(join(folder, SCRIPT_PATH)).bytes())));
        expect([response.status, response.headers.get("Cache-Control"), await response.text()]).toEqual([HTTP_OK, FOREVER, SCRIPT_TEXT]);
    });

    test("an address without a version is asked about again", async () => {
        expect(headersIn(await ask(SCRIPT_PATH), "Cache-Control", "ETag", "Content-Type")).toEqual(["no-cache", `"${versionOf(SCRIPT_TEXT)}"`, "text/javascript; charset=utf-8"]);
    });

    test("another version is gone", async () => {
        const response = await ask(versionedUrl(SCRIPT_PATH, "older"), {"If-None-Match": "*"});
        expect([response.status, await response.text()]).toEqual([OUTDATED_FILE_STATUS, OUTDATED_PAGE_TEXT]);
        expect(headersIn(response, "Cache-Control", "ETag", "Vary", "Cross-Origin-Opener-Policy")).toEqual(["no-store", null, "Accept-Encoding", "same-origin"]);
        expect((await ask(`${SCRIPT_PATH}?v=`)).status).toBe(OUTDATED_FILE_STATUS);
    });

    test("without isolation a version is not kept forever", async () => {
        serveAgain({headers: {}, versionedCaching: VersionedCaching.AskedAgain});
        expect((await ask(versionedUrl(SCRIPT_PATH, versionOf(SCRIPT_TEXT)))).headers.get("Cache-Control")).toBe("no-cache");
        expect((await ask(versionedUrl(SCRIPT_PATH, "older"))).status).toBe(OUTDATED_FILE_STATUS);
    });

    test("a compressed file decodes to the file", async () => {
        const decoders = {[ContentCoding.Brotli]: brotliDecompressSync, [ContentCoding.Gzip]: gunzipSync};
        for (const coding of Object.values(ContentCoding)) {
            const response = await ask(SCRIPT_PATH, {"Accept-Encoding": coding}), bytes = await response.bytes();
            expect(headersIn(response, "Content-Encoding", "ETag", "Vary", "Content-Length", "Content-Type")).toEqual([coding, `"${versionOf(SCRIPT_TEXT)}-${coding}"`, "Accept-Encoding", String(bytes.length), "text/javascript; charset=utf-8"]);
            expect(bytes.length).toBeLessThan(SCRIPT_TEXT.length);
            expect(decoders[coding](bytes).toString()).toBe(SCRIPT_TEXT);
        }
    });

    test("a sound that does not shrink stays plain and does not vary", async () => {
        const response = await ask(SONG_PATH, {"Accept-Encoding": "br, gzip"});
        expect(headersIn(response, "Content-Encoding", "Vary", "Content-Type")).toEqual([null, null, "audio/ogg"]);
        expect(await response.text()).toBe(SONG_TEXT);
    });

    test("simultaneous first requests compress once for each encoding", async () => {
        const asked: ContentCoding[] = [];
        serveAgain({...PLAIN_OPTIONS, compressors: countingCompressors(asked, 1)});
        const askTogether = async (coding: ContentCoding): Promise<void> => {
            const answers = await Promise.all(Array.from({length: SIMULTANEOUS_REQUESTS}, (_, index) => ask(`${SCRIPT_PATH}?guess=${index}`, {"Accept-Encoding": coding})));
            expect(answers.map(answer => answer.headers.get("Content-Encoding"))).toEqual(answers.map(() => coding));
        };
        await askTogether(ContentCoding.Brotli);
        await askTogether(ContentCoding.Gzip);
        await askTogether(ContentCoding.Brotli);
        expect(asked).toEqual([ContentCoding.Brotli, ContentCoding.Gzip]);
    });

    test("a result that is not smaller is remembered and the file stays plain", async () => {
        const asked: ContentCoding[] = [];
        serveAgain({...PLAIN_OPTIONS, compressors: countingCompressors(asked, SCRIPT_TEXT.length)});
        for (let round = 0; round < 2; round++) {
            const response = await ask(SCRIPT_PATH, {"Accept-Encoding": "br"});
            expect(headersIn(response, "Content-Encoding", "ETag", "Vary")).toEqual([null, `"${versionOf(SCRIPT_TEXT)}"`, "Accept-Encoding"]);
            expect(await response.text()).toBe(SCRIPT_TEXT);
        }
        expect(asked).toEqual([ContentCoding.Brotli]);
    });

    test("a failed compression is tried again", async () => {
        const failures = [new Error("no memory")], asked: ContentCoding[] = [], working = countingCompressors(asked, 1);
        const failingOnce = (bytes: Uint8Array): Promise<Uint8Array> => failures.length > 0 ? Promise.reject(failures.pop()!) : working[ContentCoding.Brotli](bytes);
        const files = new SiteFiles({...PLAIN_OPTIONS, compressors: {...working, [ContentCoding.Brotli]: failingOnce}});
        const answer = (): Promise<Response | undefined> => files.answer(join(folder, SCRIPT_PATH), new Request(`http://${LOOPBACK}${SCRIPT_PATH}`, {headers: {"Accept-Encoding": "br"}}));
        expect(await answer().catch(String)).toBe("Error: no memory");
        expect((await answer())?.status).toBe(HTTP_OK);
    });

    test("a changed file has a new version and refuses the old one", async () => {
        const oldAddress = versionedUrl(SCRIPT_PATH, versionOf(SCRIPT_TEXT)), oldTag = (await ask(oldAddress, {"Accept-Encoding": "br"})).headers.get("ETag")!;
        write(SCRIPT_PATH, NEW_SCRIPT_TEXT);
        const response = await ask(SCRIPT_PATH, {"Accept-Encoding": "br", "If-None-Match": oldTag});
        expect([response.status, response.headers.get("ETag")]).toEqual([HTTP_OK, `"${versionOf(NEW_SCRIPT_TEXT)}-br"`]);
        expect(brotliDecompressSync(await response.bytes()).toString()).toBe(NEW_SCRIPT_TEXT);
        expect((await ask(oldAddress)).status).toBe(OUTDATED_FILE_STATUS);
        expect((await ask(versionedUrl(SCRIPT_PATH, versionOf(NEW_SCRIPT_TEXT)))).status).toBe(HTTP_OK);
    });

    test("an unchanged file written again keeps its version and compressed bytes", async () => {
        const asked: ContentCoding[] = [];
        serveAgain({...PLAIN_OPTIONS, compressors: countingCompressors(asked, 1)});
        const tag = (await ask(SCRIPT_PATH, {"Accept-Encoding": "br"})).headers.get("ETag")!;
        write(SCRIPT_PATH, SCRIPT_TEXT);
        touchLater(SCRIPT_PATH);
        expect((await ask(SCRIPT_PATH, {"Accept-Encoding": "br", "If-None-Match": tag})).status).toBe(HTTP_NOT_MODIFIED);
        expect((await ask(SCRIPT_PATH, {"Accept-Encoding": "br"})).headers.get("ETag")).toBe(tag);
        expect(asked).toEqual([ContentCoding.Brotli]);
    });

    test("a kept answer of this version is not sent again", async () => {
        const version = versionOf(SCRIPT_TEXT);
        const answeredTags: readonly (readonly [string, string])[] = [
            [`"${version}"`, `"${version}"`],
            [`W/"${version}-gzip"`, `"${version}-gzip"`],
            [`"other", W/"${version}-br"`, `"${version}-br"`],
            [`"${version}", "${version}-br"`, `"${version}-br"`],
            ["*", `"${version}-br"`],
        ];
        for (const [listed, tag] of answeredTags) {
            const response = await ask(versionedUrl(SCRIPT_PATH, version), {"Accept-Encoding": "br", "If-None-Match": listed});
            expect([response.status, await response.text()]).toEqual([HTTP_NOT_MODIFIED, ""]);
            expect(headersIn(response, "ETag", "Cache-Control", "Vary", "Cross-Origin-Embedder-Policy")).toEqual([tag, FOREVER, "Accept-Encoding", "require-corp"]);
        }
        for (const listed of [`"other"`, version, `"${version}-zstd"`, ""]) expect((await ask(SCRIPT_PATH, {"If-None-Match": listed})).status).toBe(HTTP_OK);
    });

    test("the home page and the icons on it are asked for again on every visit, and icons are sent as they are", async () => {
        for (const [path, coding, tagEnd] of [[HOME_PAGE_PATH, "br", "-br"], [APP_ICON_PATH, null, ""]] as const) {
            write(path, SCRIPT_TEXT);
            const tag = `"${versionOf(SCRIPT_TEXT)}${tagEnd}"`, first = await ask(path, {"Accept-Encoding": "br, gzip"});
            expect(headersIn(first, "Content-Encoding", "Cache-Control", "ETag")).toEqual([coding, "no-cache", tag]);
            expect((await ask(path, {"Accept-Encoding": "br, gzip", "If-None-Match": tag})).status).toBe(HTTP_NOT_MODIFIED);
            write(path, NEW_SCRIPT_TEXT);
            expect((await ask(path, {"Accept-Encoding": "br, gzip", "If-None-Match": tag})).status).toBe(HTTP_OK);
        }
    });

    test("no answer to a request for a part may be kept for good", async () => {
        const address = versionedUrl(SONG_PATH, versionOf(SONG_TEXT)), beyond = `bytes=${SONG_TEXT.length}-`;
        const parts = await Promise.all(["bytes=2-5", beyond].map(range => ask(address, {Range: range})));
        expect(parts.map(({status, headers}) => [status, headers.get("Cache-Control")])).toEqual([[HTTP_PARTIAL, "no-cache"], [HTTP_RANGE_NOT_SATISFIABLE, "no-cache"]]);
    });

    test("a part of a file comes from the plain file", async () => {
        for (const [path, text, vary] of [[SCRIPT_PATH, SCRIPT_TEXT, "Accept-Encoding"], [SONG_PATH, SONG_TEXT, null]] as const) {
            const tag = `"${versionOf(text)}"`, part = await ask(path, {"Accept-Encoding": "br", Range: "bytes=2-5"});
            expect([part.status, await part.text()]).toEqual([HTTP_PARTIAL, text.slice(2, 6)]);
            expect(headersIn(part, "Content-Range", "ETag", "Vary", "Content-Encoding", "Cross-Origin-Opener-Policy")).toEqual([`bytes 2-5/${text.length}`, tag, vary, null, "same-origin"]);
            const beyond = await ask(path, {Range: `bytes=${text.length}-`});
            expect([beyond.status, beyond.headers.get("Content-Range")]).toEqual([HTTP_RANGE_NOT_SATISFIABLE, `bytes */${text.length}`]);
            expect((await ask(path, {Range: "bytes=2-5", "If-Range": tag})).status).toBe(HTTP_PARTIAL);
        }
    });

    test("a part of another version is answered with the whole file", async () => {
        const version = versionOf(SCRIPT_TEXT);
        for (const named of [`"older"`, `W/"${version}"`, `"${version}-br"`, new Date().toUTCString()]) {
            const response = await ask(SCRIPT_PATH, {"Accept-Encoding": "br", Range: "bytes=2-5", "If-Range": named});
            expect([response.status, response.headers.get("ETag"), await response.text()]).toEqual([HTTP_OK, `"${version}"`, SCRIPT_TEXT]);
        }
    });

    test("asking for the headers alone gives the same ones", async () => {
        const cases: readonly (readonly [string, RequestHeaders])[] = [
            [SCRIPT_PATH, {"Accept-Encoding": "br"}], [SCRIPT_PATH, {}], [SONG_PATH, {}], [versionedUrl(SCRIPT_PATH, "older"), {}], ["/missing.js", {}], [SCRIPT_PATH, {"If-None-Match": "*"}],
        ];
        for (const [path, headers] of cases) {
            const whole = await ask(path, headers), alone = await ask(path, headers, "HEAD");
            const shown = (response: Response): unknown => [response.status, ...headersIn(response, "Content-Length", "Content-Encoding", "Content-Type", "ETag", "Cache-Control", "Vary")];
            expect(shown(alone)).toEqual(shown(whole));
            expect(await alone.text()).toBe("");
        }
    });

    test("a missing file and a folder's redirect are not kept", async () => {
        const missing = await ask("/missing.js"), redirect = await ask("/tanks?match=K7QF3M");
        expect([missing.status, ...headersIn(missing, "Cache-Control", "Cross-Origin-Opener-Policy")]).toEqual([HTTP_NOT_FOUND, "no-store", "same-origin"]);
        expect([redirect.status, ...headersIn(redirect, "Cache-Control", "Location")]).toEqual([HTTP_FOUND, "no-cache", "./tanks/?match=K7QF3M"]);
    });

    test("a file that disappears after it was found has no answer", async () => {
        const files = new SiteFiles(PLAIN_OPTIONS), path = join(folder, SCRIPT_PATH), request = new Request(`http://${LOOPBACK}${SCRIPT_PATH}`);
        expect((await files.answer(path, request))?.status).toBe(HTTP_OK);
        rmSync(path);
        expect(await files.answer(path, request)).toBeUndefined();
        const reading = files.answer(join(folder, SONG_PATH), request);
        rmSync(join(folder, SONG_PATH));
        expect(await reading).toBeUndefined();
    });
});
