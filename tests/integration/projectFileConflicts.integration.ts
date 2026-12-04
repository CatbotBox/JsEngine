import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import {createProjectServer} from "../../src/editor/desktop";
import type {ProjectServer} from "../../src/editor/desktop";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import {HttpProjectFileSystem} from "../../src/editor/project/httpProjectFileSystem";
import type {HttpRequestInit} from "../../src/editor/project/httpFetch";
import {entityTagOf, ETAG_HEADER, ProjectFileConflictError, projectFileVersionOf} from "../../src/editor/project/projectFileVersions";
import {projectApiUrl} from "../../src/editor/project/projectServerApi";
import type {OpenProjectResult} from "../../src/editor/project/projectServerApi";
import {ServerEventStream} from "../../src/editor/project/serverEvents";
import type {StreamingFetch, StreamingResponse} from "../../src/editor/project/serverEvents";
import {versionToOverwrite, writeExpectingVersion} from "../../src/editor/model/fileConflicts";
import {LoadedFileVersions, readVersionedText} from "../../src/editor/model/loadedFileVersions";

const ROOT = resolve(__dirname, "..", "..");
const SERVER_ORIGIN = "http://localhost";
const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "projectFileConflicts-fixture-";
const SCENE_PATH = "scenes/main.scene.json";
const ORIGINAL_TEXT = "{\"entities\": []}\n";
const A_TEXT = "{\"entities\": [\"a\"]}\n";
const B_TEXT = "{\"entities\": [\"b\"]}\n";
const LATE_TEXT = "{\"entities\": [\"late\"]}\n";
const TIMEOUT_MS = 10_000;
const POLL_INTERVAL_MS = 20;
const BUILD_UNAVAILABLE = "file conflict checks build nothing";

interface Client {
    readonly files: HttpProjectFileSystem;
    readonly versions: LoadedFileVersions;
    readonly events: ServerEventStream;
    readonly changedPaths: string[];
}

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_INTERVAL_MS);
    }
    return true;
}

function serverFetch(server: ProjectServer) {
    return (url: string, init?: HttpRequestInit) => server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit));
}

function streamingFetch(server: ProjectServer): StreamingFetch {
    return async (url, init) => await server.handle(new Request(new URL(url, SERVER_ORIGIN), init as RequestInit)) as unknown as StreamingResponse;
}

function client(server: ProjectServer, projectId: string): Client {
    const events = new ServerEventStream(projectApiUrl(`${encodeURIComponent(projectId)}/events`), {fetch: streamingFetch(server)});
    const files = new HttpProjectFileSystem({projectId, rootLabel: "fixture", fetch: serverFetch(server), events});
    const changedPaths: string[] = [];
    files.onChange(change => changedPaths.push(...change.paths));
    return {files, versions: new LoadedFileVersions(), events, changedPaths};
}

async function conflictOfWrite(write: Promise<void>): Promise<ProjectFileConflictError | undefined> {
    try {
        await write;
        return undefined;
    } catch (error) {
        if (error instanceof ProjectFileConflictError) return error;
        throw error;
    }
}

async function load(reader: Client): Promise<void> {
    const {version} = await readVersionedText(reader.files, SCENE_PATH);
    reader.versions.remember(SCENE_PATH, version);
}

function save(writer: Client, text: string): Promise<void> {
    return writeExpectingVersion(writer.files, writer.versions, SCENE_PATH, text, writer.versions.of(SCENE_PATH));
}

async function verifyTwoClients(server: ProjectServer, folder: string): Promise<void> {
    const openResponse = await serverFetch(server)(projectApiUrl("open"), {method: "POST", body: JSON.stringify({path: folder}), headers: JSON_HEADERS});
    const opened = await openResponse.json() as OpenProjectResult;
    const a = client(server, opened.id);
    const b = client(server, opened.id);
    const onDisk = () => readFileSync(join(folder, ...SCENE_PATH.split("/")), "utf8");
    try {
        await load(a);
        await load(b);
        const served = await serverFetch(server)(projectApiUrl(`${encodeURIComponent(opened.id)}/file/${SCENE_PATH}`));
        expect(served.headers.get(ETAG_HEADER) === entityTagOf(await projectFileVersionOf(ORIGINAL_TEXT)), "GET answers the content hash of the file as its ETag");

        await save(a, A_TEXT);
        expect(onDisk() === A_TEXT, "A's save with the version it loaded is written");
        const stale = await conflictOfWrite(save(b, B_TEXT));
        expect(stale !== undefined && stale.currentVersionOrNullIfMissing === a.versions.of(SCENE_PATH), "B's save with the version it loaded conflicts and names A's version");
        expect(onDisk() === A_TEXT, "B's stale save leaves A's file on disk");

        expect(await waitUntil(() => b.changedPaths.includes(SCENE_PATH)), "B hears that the scene changed on disk");
        expect((await readVersionedText(b.files, SCENE_PATH)).version === a.versions.of(SCENE_PATH), "the changed file reads back as the version A remembered, so A can tell its own save");

        await writeExpectingVersion(b.files, b.versions, SCENE_PATH, B_TEXT, stale === undefined ? undefined : versionToOverwrite(stale));
        expect(onDisk() === B_TEXT, "B overwrites once it names the version it saw in the conflict");
        expect(await conflictOfWrite(save(a, LATE_TEXT)) !== undefined, "A's next save now conflicts with B's");
        await a.files.write(SCENE_PATH, LATE_TEXT);
        expect(onDisk() === LATE_TEXT, "a save without an expected version still writes as before");
    } finally {
        a.events.close();
        b.events.close();
    }
}

function writeFixture(folder: string): void {
    const files: Readonly<Record<string, string>> = {[PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Conflicts fixture", startScene: SCENE_PATH}), [SCENE_PATH]: ORIGINAL_TEXT};
    for (const [path, text] of Object.entries(files)) {
        const target = join(folder, ...path.split("/"));
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
    }
}

async function main(): Promise<void> {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    writeFixture(folder);
    const server = createProjectServer({bun: {unavailableReason: BUILD_UNAVAILABLE}, browse: false});
    try {
        await verifyTwoClients(server, folder);
    } catch (error) {
        expect(false, `project file conflicts: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    } finally {
        server.close();
        rmSync(folder, {recursive: true, force: true});
    }
    if (failures > 0) {
        console.error(`${failures} project file conflict failures`);
        process.exit(1);
    }
    log("project file conflicts OK");
    process.exit(0);
}

void main();
