import type {HttpFetch} from "../../editor/project/httpFetch";
import type {HttpProjectFileSystem} from "../../editor/project/httpProjectFileSystem";
import {ProjectFileConflictError, projectFileVersionOf} from "../../editor/project/projectFileVersions";
import {ProjectLibraryClient} from "../../editor/project/projectLibraryClient";
import type {LibraryProject} from "../../editor/project/projectLibraryApi";
import {ProjectServerClient} from "../../editor/project/projectServerClient";
import type {ServerEventStream, StreamingFetch} from "../../editor/project/serverEvents";
import {projectFilesInZip} from "../../editor/project/projectZip";
import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {FakeDisk, FakeWatching, MemoryKeptFolders} from "../../hosts/web/folders/folderTestFixtures";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {InPageProjectServer, LOOKED_AT_ONLY} from "./inPageProjectServer";
import type {InPageBuild, InPageToolchain} from "./inPageToolchain";
import {folderAccessNeeded, folderForgotten, noProjectInFolder, ONLY_WHEN_KEPT_HERE, OPEN_ELSEWHERE} from "./projectLibraryKeeper";
import {MemoryProjectLocks} from "./projectLocks";
import {MemoryProjectStore} from "./projectStore";

const MANIFEST = "jsengine.project.json";
const SCENE = "scenes/main.scene.json";
const SCRIPT = "scripts/a.ts";
const GENERATED = "generated/systems.ts";
const SETTINGS = ".jsengine/editor.json";
const HOOK = ".git/hooks/post-commit";
const PACKAGE = "node_modules/thing/index.js";
const FILES: Readonly<Record<string, string>> = {
    [MANIFEST]: JSON.stringify({name: "Space Race", startScene: SCENE}),
    [SCENE]: JSON.stringify({format: "jsengine.scene", version: 1, entities: []}),
    [SCRIPT]: "export const a = 1;",
    [GENERATED]: "// old",
    [HOOK]: "hook",
    [PACKAGE]: "package",
};
const WEB_PIXELS = {target: "web", backend: "pixels"} as const;
const LARGE_BYTES = 300_000;
const EMPTY_ROOM = async () => ({usedBytes: 0, offeredBytes: 1e10, keptByBrowser: true});
const ONE_SECOND = 1_000;

class GeneratingToolchain {
    public builds = 0;
    public generated = "// new";
    public more = 0;

    public constructor(private readonly fileSystem: MemoryFileSystem) {
    }

    public build(folder: string): InPageBuild {
        this.builds++;
        this.fileSystem.writeText(`${folder}/${GENERATED}`, this.generated);
        for (let file = 0; file < this.more; file++) this.fileSystem.writeText(`${folder}/generated/more${file}.ts`, "// more");
        return {ok: true, code: this.fileSystem.readText(`${folder}/${SCRIPT}`), warnings: [], typeDiagnostics: []};
    }

    public buildWithoutCode(): InPageBuild {
        return {ok: true, code: "only the engine", warnings: [], typeDiagnostics: []};
    }
}

class Visitor {
    public readonly store = new MemoryProjectStore();
    public readonly locks = new MemoryProjectLocks();
    public readonly kept = new MemoryKeptFolders();
    public readonly watching = new FakeWatching();

    public constructor(private readonly hasObserver: boolean = true) {
    }

    public tab(): Tab {
        const fileSystem = new MemoryFileSystem(), toolchain = new GeneratingToolchain(fileSystem);
        let nowMs = ONE_SECOND;
        const server = new InPageProjectServer({
            fileSystem, store: this.store, folders: this.kept, folderWatch: this.watching.sources(this.hasObserver), keepsProjects: true, locks: this.locks, room: EMPTY_ROOM, examples: [],
            readExample: () => Promise.reject(new Error("no examples")), toolchain: async () => toolchain as unknown as InPageToolchain, nowMs: () => ++nowMs, lookAfterMs: 0,
        });
        const fetch = ((url: string, init?: RequestInit) => server.handle(new Request(new URL(url, "http://in-page.invalid"), init))) as unknown as HttpFetch & StreamingFetch;
        return {fetch, toolchain, library: new ProjectLibraryClient(fetch), client: async () => (await ProjectServerClient.connect(fetch))!};
    }
}

interface Tab {
    readonly fetch: HttpFetch & StreamingFetch;
    readonly toolchain: GeneratingToolchain;
    readonly library: ProjectLibraryClient;
    client(): Promise<ProjectServerClient>;
}

class OpenedFolder {
    public readonly changes: string[][] = [];

    private constructor(public readonly disk: FakeDisk, public readonly visitor: Visitor, public readonly tab: Tab, public readonly project: LibraryProject, public readonly client: ProjectServerClient, public readonly files: HttpProjectFileSystem, private readonly stream: ServerEventStream) {
        stream.on("files-changed", data => this.changes.push([...(data as {readonly paths: readonly string[]}).paths]));
    }

    public static async open(disk: FakeDisk = new FakeDisk("race", FILES), visitor: Visitor = new Visitor()): Promise<OpenedFolder> {
        const tab = visitor.tab(), {id} = await tab.library.openFolder(await visitor.kept.keep(disk.handle())), project = await tab.library.allowCode(id), client = await tab.client();
        await client.open(id);
        const stream = client.events(id), opened = new OpenedFolder(disk, visitor, tab, project, client, client.files(id, project.name, stream), stream);
        await settle();
        disk.touched.splice(0);
        return opened;
    }

    public async problemOf(work: Promise<unknown>): Promise<unknown> {
        return await work.then(() => "no problem", (error: unknown) => error);
    }

    public close(): void {
        this.stream.close();
    }
}

async function settle(): Promise<void> {
    for (let task = 0; task < 40; task++) await nextTask();
}

async function withFolder(body: (opened: OpenedFolder) => Promise<void>, hasObserver: boolean = true): Promise<void> {
    const opened = await OpenedFolder.open(new FakeDisk("race", FILES), new Visitor(hasObserver));
    try {
        await body(opened);
    } finally {
        opened.close();
    }
}

async function problemOf(work: Promise<unknown>): Promise<string> {
    return await work.then(() => "no problem", (error: Error) => error.message);
}

describe("a project in a folder of the visitor's computer", () => {
    test("opens where it is, as somebody else's code: until the visitor agrees nothing in it changes", async () => {
        const visitor = new Visitor(), tab = visitor.tab(), disk = new FakeDisk("race", FILES), folderId = await visitor.kept.keep(disk.handle());
        const project = await tab.library.openFolder(folderId), client = await tab.client();
        expect([project.name, project.origin, project.mayRun, project.inFolder]).toEqual(["Space Race", "somebodyElse", false, {id: folderId, name: "race"}]);
        expect((await client.open(project.id)).withoutCode).toBe(true);
        await client.build(project.id, WEB_PIXELS);
        const files = client.files(project.id, "", client.events(project.id));
        for (const change of [files.write(SCRIPT, "x"), files.remove(SCRIPT), files.makeDirectory("new"), files.move({moves: [{from: "scripts", to: "code"}]})]) expect((await problemOf(change)).endsWith(LOOKED_AT_ONLY)).toBe(true);
        expect([tab.toolchain.builds, disk.touched, disk.texts()]).toEqual([0, [], FILES]);
        expect(await visitor.store.entriesOf(project.id)).toEqual([]);
    });

    test("a save is on the disk when it is answered, and touches that file only", () => withFolder(async ({files, disk}) => {
        expect((await files.list()).map(({path}) => path)).toEqual(["generated", GENERATED, MANIFEST, "scenes", SCENE, "scripts", SCRIPT]);
        await files.write(SCRIPT, "export const a = 2;", await projectFileVersionOf(FILES[SCRIPT]));
        await files.write("sounds/new/beep.txt", "beep");
        expect([disk.touched, disk.texts()]).toEqual([[SCRIPT, "sounds/new/beep.txt"], {...FILES, [SCRIPT]: "export const a = 2;", "sounds/new/beep.txt": "beep"}]);
    }));

    test("a write that fails halfway changes nothing and says why", () => withFolder(async ({files, disk}) => {
        for (const [stage, name, words] of [["write", "QuotaExceededError", "no room left"], ["close", "AbortError", "stopped the write"], ["create", "NoModificationAllowedError", "read-only"], ["create", "NotAllowedError", "does not allow"]] as const) {
            disk.writeFailure = {path: SCRIPT, stage, error: Object.assign(new Error("raw"), {name})};
            expect((await problemOf(files.write(SCRIPT, "export const a = 2;", await projectFileVersionOf(FILES[SCRIPT])))).includes(words)).toBe(true);
            expect([disk.texts(), await files.readText(SCRIPT)]).toEqual([FILES, FILES[SCRIPT]]);
        }
        disk.writeFailure = undefined;
        await files.write(SCRIPT, "export const a = 2;", await projectFileVersionOf(FILES[SCRIPT]));
        expect(disk.text(SCRIPT)).toBe("export const a = 2;");
    }));

    test("a move that fails halfway is taken back", () => withFolder(async ({files, disk}) => {
        await files.write("scripts/b.ts", "export const b = 1;");
        const before = disk.texts();
        disk.writeFailure = {path: "code/b.ts", stage: "close", error: new Error("broken")};
        expect(await problemOf(files.move({moves: [{from: "scripts", to: "code"}]}))).toBe("Could not rename scripts: broken");
        expect([disk.texts(), disk.hasFolder("code"), (await files.list()).some(({path}) => path.startsWith("code"))]).toEqual([before, false, false]);
        disk.writeFailure = undefined;
        await files.move({moves: [{from: "scripts", to: "code"}]});
        expect([disk.text("code/b.ts"), disk.text(SCRIPT), disk.hasFolder("scripts")]).toEqual(["export const b = 1;", undefined, false]);
    }));

    test("a move whose old files cannot be removed is taken back", () => withFolder(async ({files, disk}) => {
        disk.writeFailure = {path: SCRIPT, stage: "remove", error: new Error("in use")};
        expect(await problemOf(files.move({moves: [{from: "scripts", to: "code"}]}))).toBe("Could not rename scripts: in use");
        expect([disk.texts(), disk.hasFolder("code"), await files.readText(SCRIPT), (await files.list()).some(({path}) => path.startsWith("code"))]).toEqual([FILES, false, FILES[SCRIPT], false]);
    }));

    test("a change seen while the folder was going away is still a conflict later", () => withFolder(async ({files, disk, visitor, problemOf: errorOf}) => {
        const loaded = await projectFileVersionOf(FILES[SCRIPT]);
        disk.put(SCRIPT, "theirs");
        disk.afterReading = path => {
            if (path === SCRIPT) disk.isThere = false;
        };
        for (const {tell} of visitor.watching.observers) tell([SCRIPT, SCENE].map(path => ({type: "modified", relativePathComponents: path.split("/")})));
        await settle();
        disk.afterReading = undefined;
        disk.isThere = true;
        expect([await errorOf(files.write(SCRIPT, "mine", loaded)) instanceof ProjectFileConflictError, disk.text(SCRIPT)]).toEqual([true, "theirs"]);
    }));

    test("writing many generated files does not hide a change made next to them", () => withFolder(async ({files, disk, client, project, tab, problemOf: errorOf}) => {
        const loaded = await projectFileVersionOf(FILES[SCENE]);
        tab.toolchain.more = 60;
        disk.put(SCENE, "theirs");
        await client.build(project.id, WEB_PIXELS);
        expect([disk.text("generated/more59.ts"), await errorOf(files.write(SCENE, "mine", loaded)) instanceof ProjectFileConflictError, disk.text(SCENE)]).toEqual(["// more", true, "theirs"]);
    }));

    test("when both sides changed a file the save is a conflict, with or without an observer", async () => {
        for (const hasObserver of [true, false]) await withFolder(async ({files, disk, problemOf: errorOf}) => {
            const loaded = await projectFileVersionOf(FILES[SCRIPT]);
            disk.put(SCRIPT, "theirs");
            const conflict = await errorOf(files.write(SCRIPT, "mine", loaded));
            expect([conflict instanceof ProjectFileConflictError, disk.text(SCRIPT), await files.readText(SCRIPT)]).toEqual([true, "theirs", "theirs"]);
            expect((conflict as ProjectFileConflictError).currentVersionOrNullIfMissing).toBe(await projectFileVersionOf("theirs"));
            await files.write(SCRIPT, "mine", await projectFileVersionOf("theirs"));
            disk.put(SCRIPT, "theirs again");
            expect(await errorOf(files.write(SCRIPT, "mine, without saying what it was")) instanceof ProjectFileConflictError).toBe(true);
            disk.put("scripts/new.ts", "theirs");
            expect(await errorOf(files.write("scripts/new.ts", "mine")) instanceof ProjectFileConflictError).toBe(true);
            disk.put(SCENE, "theirs");
            expect(await problemOf(files.remove("scenes"))).toBe(`Could not remove scenes: ${SCENE} changed on disk since it was loaded`);
            expect([disk.text(SCRIPT), disk.text("scripts/new.ts"), disk.text(SCENE)]).toEqual(["theirs again", "theirs", "theirs"]);
        }, hasObserver);
    });

    test("a change in the last moment of a save is not overwritten", () => withFolder(async ({files, disk, problemOf: errorOf}) => {
        disk.beforeClose = () => disk.put(SCRIPT, "theirs");
        expect(await errorOf(files.write(SCRIPT, "mine", await projectFileVersionOf(FILES[SCRIPT]))) instanceof ProjectFileConflictError).toBe(true);
        expect([disk.text(SCRIPT), await files.readText(SCRIPT)]).toEqual(["theirs", "theirs"]);
    }));

    test("changes of another program show up: at once with an observer, on focus without", async () => {
        for (const hasObserver of [true, false]) await withFolder(async ({files, disk, visitor, changes, client, project, tab}) => {
            await client.build(project.id, WEB_PIXELS);
            const {builds} = tab.toolchain;
            disk.put(SCRIPT, "export const a = 3;");
            disk.put("scripts/more/new.ts", "new");
            disk.drop(SCENE);
            disk.put(".git/index", "x");
            if (hasObserver) for (const path of [SCRIPT, "scripts/more", SCENE, ".git/index"]) visitor.watching.tell("modified", path);
            else visitor.watching.focus();
            await settle();
            expect([changes.flat().sort(), await files.readText(SCRIPT), await files.readText("scripts/more/new.ts"), tab.toolchain.builds > builds]).toEqual([[SCENE, SCRIPT, "scripts/more", "scripts/more/new.ts"].sort(), "export const a = 3;", "new", true]);
            changes.splice(0);
            await files.write(SCRIPT, "export const a = 4;");
            await settle();
            visitor.watching.tell("modified", SCRIPT);
            await settle();
            expect(changes).toEqual([[SCRIPT]]);
        }, hasObserver);
    });

    test("a folder that goes away is not taken for deleted files, and a save then says what is wrong", () => withFolder(async ({files, disk, visitor, changes}) => {
        disk.isThere = false;
        visitor.watching.tell("errored", "");
        await settle();
        expect([changes, await files.readText(SCRIPT)]).toEqual([[], FILES[SCRIPT]]);
        expect((await problemOf(files.write(SCRIPT, "mine"))).includes("is not there any more")).toBe(true);
        disk.isThere = true;
        await files.write(SCRIPT, "mine");
        expect(disk.text(SCRIPT)).toBe("mine");
    }));

    test("generated files are written like the desktop editor does, and a change in them builds nothing", () => withFolder(async ({disk, client, project, tab, visitor}) => {
        await client.build(project.id, WEB_PIXELS);
        expect([disk.touched, disk.text(GENERATED)]).toEqual([[GENERATED], "// new"]);
        await client.build(project.id, WEB_PIXELS);
        expect(disk.touched).toEqual([GENERATED]);
        const {builds} = tab.toolchain;
        disk.put(GENERATED, "// by another version");
        visitor.watching.tell("modified", GENERATED);
        await settle();
        expect([tab.toolchain.builds, disk.text(GENERATED)]).toEqual([builds, "// by another version"]);
        disk.writeFailure = {path: GENERATED, stage: "close", error: new Error("broken")};
        const built = await client.build(project.id, WEB_PIXELS);
        expect("warnings" in built && built.warnings[0].startsWith("generated/ on your disk is not up to date: broken")).toBe(true);
    }));

    test("leaves .git, node_modules and links alone", () => withFolder(async ({files, disk, problemOf: errorOf}) => {
        disk.put("scripts/node_modules/x.js", "x");
        for (const path of [HOOK, ".GIT/config", "git~1/config", PACKAGE, "scripts/node_modules/x.js", ".jsengine/cache/x"]) {
            expect([path, await errorOf(files.write(path, "x")) instanceof Error, await errorOf(files.read(path)) instanceof Error]).toEqual([path, true, true]);
        }
        expect((await problemOf(files.remove("scripts"))).includes("also holds scripts/node_modules")).toBe(true);
        expect((await problemOf(files.move({moves: [{from: "scripts", to: "code"}]}))).includes("also holds scripts/node_modules")).toBe(true);
        expect([disk.touched, disk.text(SCRIPT)]).toEqual([[], FILES[SCRIPT]]);
        disk.links.add("scenes/link");
        expect((await problemOf(files.remove("scenes"))).includes("does not show")).toBe(true);
        expect([disk.hasFolder("scenes"), disk.text(SCENE), await files.readText(SCENE)]).toEqual([true, FILES[SCENE], FILES[SCENE]]);
    }));

    test("the chosen target goes into the file the desktop editor reads", () => withFolder(async ({disk, client, project}) => {
        await client.updateEditorSettings(project.id, {gameTarget: {target: "web", backend: "cells"}});
        expect(JSON.parse(disk.text(SETTINGS)!)).toEqual({gameTarget: {target: "web", backend: "cells"}});
    }));

    test("large files stay on the disk until they are asked for, and move and export whole", async () => {
        const large = "x".repeat(LARGE_BYTES), disk = new FakeDisk("race", {...FILES, "sounds/long.wav": large}), opened = await OpenedFolder.open(disk), {files, client, project} = opened;
        expect(disk.readPaths.includes("sounds/long.wav")).toBe(false);
        expect((await files.list()).find(({path}) => path === "sounds/long.wav")?.size).toBe(LARGE_BYTES);
        expect((await files.read("sounds/long.wav")).length).toBe(LARGE_BYTES);
        await files.move({moves: [{from: "sounds", to: "audio"}]});
        expect([disk.text("audio/long.wav") === large, disk.text("sounds/long.wav")]).toEqual([true, undefined]);
        const zipped = await projectFilesInZip(new Uint8Array(await client.exportProject(project.id)));
        expect(Object.keys(zipped).sort()).toEqual(["audio/long.wav", MANIFEST, SCENE, SCRIPT].sort());
        opened.close();
    });
});

describe("remembered folders", () => {
    test("the same folder is one project, its agreement is kept, and removing it leaves the files", () => withFolder(async ({visitor, disk, project, tab}) => {
        const again = await tab.library.openFolder(await visitor.kept.keep(disk.handle()));
        expect([again.id, again.mayRun]).toEqual([project.id, true]);
        expect(await problemOf(visitor.tab().library.delete(project.id))).toBe(OPEN_ELSEWHERE);
        for (const work of [tab.library.rename(project.id, "Mine"), tab.library.copy(project.id), tab.library.zipOf(project.id)]) expect(await problemOf(work)).toBe(ONLY_WHEN_KEPT_HERE);
        await tab.library.delete(project.id);
        expect([(await tab.library.library()).projects, await visitor.kept.folderOrNone(project.inFolder!.id), disk.texts()]).toEqual([[], undefined, FILES]);
    }));

    test("a folder without permission, gone, forgotten or without a project gives a clear message", async () => {
        const opened = await OpenedFolder.open(), {disk, visitor, project} = opened, later = visitor.tab(), client = await later.client();
        opened.close();
        await opened.tab.library.library();
        disk.access = "prompt";
        expect(await problemOf(client.open(project.id))).toBe(folderAccessNeeded("race"));
        disk.access = "granted";
        disk.isThere = false;
        expect((await problemOf(client.open(project.id))).includes("is not there any more")).toBe(true);
        disk.isThere = true;
        expect((await client.open(project.id)).id).toBe(project.id);
        const notes = new FakeDisk("notes", {"a.txt": "a"}), notesId = await visitor.kept.keep(notes.handle());
        expect([await problemOf(later.library.openFolder(notesId)), await visitor.kept.folderOrNone(notesId), notes.touched]).toEqual([noProjectInFolder("notes"), undefined, []]);
        await visitor.kept.forget(project.inFolder!.id);
        expect(await problemOf(visitor.tab().client().then(each => each.open(project.id)))).toBe(folderForgotten("race"));
    });
});
