import {describe, expect, test} from "../../engine/testing/harness";
import {HttpProjectFileSystem} from "../../editor/project/httpProjectFileSystem";
import {ProjectFileConflictError, projectFileVersionOf} from "../../editor/project/projectFileVersions";
import {ProjectServerClient} from "../../editor/project/projectServerClient";
import type {HttpFetch} from "../../editor/project/httpFetch";
import type {ServerEventStream, StreamingFetch} from "../../editor/project/serverEvents";
import {errorText} from "../../engine/debugging/errorText";
import {nextTask} from "../../engine/testing/promises";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {InPageProjectServer, LOOKED_AT_ONLY, NOT_IN_A_BROWSER} from "./inPageProjectServer";
import {projectZipOf} from "../../editor/project/projectZip";
import {ProjectLibraryClient} from "../../editor/project/projectLibraryClient";
import {OPEN_ELSEWHERE, STORAGE_FULL} from "./projectLibraryKeeper";
import {MemoryProjectLocks} from "./projectLocks";
import {MemoryProjectStore, StorageFullError} from "./projectStore";
import type {StorageRoom} from "./storageRoom";
import type {InPageBuild, InPageToolchain} from "./inPageToolchain";

const GAME = "first-game";
const MANIFEST = "jsengine.project.json";
const SCRIPT = "scripts/a.ts";
const SCENE = "scenes/main.scene.json";
const FILES: Readonly<Record<string, string>> = {
    [MANIFEST]: JSON.stringify({name: "Game", startScene: SCENE}),
    [SCRIPT]: "export const a = 1;",
    [SCENE]: JSON.stringify({format: "jsengine.scene", version: 1, entities: []}),
};
const WEB_PIXELS = {target: "web", backend: "pixels"} as const;

class CountingToolchain {
    public builds = 0;
    public readonly builtWithoutCode: string[] = [];
    public failing = false;

    public constructor(private readonly fileSystem: MemoryFileSystem) {
    }

    public build(folder: string): InPageBuild {
        this.builds++;
        if (this.failing) return {ok: false, errors: ["scripts/a.ts:1 broken"]};
        return {ok: true, code: this.fileSystem.readText(`${folder}/${SCRIPT}`), warnings: [], typeDiagnostics: []};
    }

    public buildWithoutCode(folder: string): InPageBuild {
        this.builtWithoutCode.push(folder);
        return {ok: true, code: "only the engine", warnings: [], typeDiagnostics: []};
    }
}

class Browser {
    public readonly store = new MemoryProjectStore();
    public readonly locks = new MemoryProjectLocks();
    public room: StorageRoom = {usedBytes: 0, offeredBytes: 1e10, keptByBrowser: true};
    public nowMs = 1_000;

    public tab(): Tab {
        return new Tab(this, this);
    }
}

class Tab {
    public readonly fileSystem = new MemoryFileSystem();
    public readonly toolchain = new CountingToolchain(this.fileSystem);
    public readonly library: ProjectLibraryClient;
    public readonly fetch: HttpFetch & StreamingFetch;

    public constructor({store, locks}: Browser, browser: Browser = {} as Browser) {
        const server = new InPageProjectServer({
            fileSystem: this.fileSystem,
            store,
            keepsProjects: true,
            locks,
            room: async () => browser.room ?? {usedBytes: 0, offeredBytes: 1e10, keptByBrowser: true},
            examples: [{name: GAME, title: "First game", description: ""}],
            readExample: async () => bytesOf(FILES),
            toolchain: async () => this.toolchain as unknown as InPageToolchain,
            nowMs: () => browser.nowMs ?? 1_000,
        });
        this.fetch = ((url: string, init?: RequestInit) => server.handle(new Request(new URL(url, "http://in-page.invalid"), init))) as unknown as HttpFetch & StreamingFetch;
        this.library = new ProjectLibraryClient(this.fetch);
    }

    public async client(): Promise<ProjectServerClient> {
        return (await ProjectServerClient.connect(this.fetch))!;
    }

    public async ask(method: string, route: string, body?: string): Promise<Response> {
        return await this.fetch(`/__project/${route}`, {method, body}) as unknown as Response;
    }
}

function bytesOf(files: Readonly<Record<string, string>>): Record<string, Uint8Array<ArrayBuffer>> {
    return Object.fromEntries(Object.entries(files).map(([path, text]) => [path, new TextEncoder().encode(text)]));
}

class OpenedGame {
    public readonly events: string[] = [];

    private constructor(public readonly id: string, public readonly client: ProjectServerClient, public readonly files: HttpProjectFileSystem, public readonly toolchain: CountingToolchain, private readonly stream: ServerEventStream) {
        for (const name of ["files-changed", "rebuilt", "build-failed"]) stream.on(name, () => this.events.push(name));
    }

    public static async open(browser: Browser = new Browser(), tab: Tab = new Tab(browser, browser)): Promise<OpenedGame> {
        const client = await tab.client(), {id} = await client.open(GAME), stream = client.events(id);
        const game = new OpenedGame(id, client, client.files(id, "Game", stream), tab.toolchain, stream);
        await game.settle();
        return game;
    }

    public async settle(): Promise<void> {
        for (let task = 0; task < 20; task++) await nextTask();
    }

    public close(): void {
        this.stream.close();
    }
}

async function withGame(body: (game: OpenedGame) => Promise<void>): Promise<void> {
    const game = await OpenedGame.open();
    try {
        await body(game);
    } finally {
        game.close();
    }
}

async function problemOf(work: Promise<unknown>): Promise<string> {
    return await work.then(() => "no problem", (error: Error) => error.message);
}

describe("the project server inside a page", () => {
    test("opens an example and nothing else", () => withGame(async ({client}) => {
        expect((await client.open(GAME)).validation.ok).toBe(true);
        expect(await problemOf(client.open("../../etc"))).toBe("../../etc is not one of the examples: first-game");
        expect((await client.packageProject((await client.open(GAME)).id)).output).toEqual([NOT_IN_A_BROWSER]);
    }));

    test("lists, reads, writes, moves and removes files", () => withGame(async ({files}) => {
        expect((await files.list()).map(entry => entry.path)).toEqual([MANIFEST, "scenes", SCENE, "scripts", SCRIPT]);
        await files.write("sounds/beep.wav", new Uint8Array([1, 2, 255]));
        expect([...await files.read("sounds/beep.wav")]).toEqual([1, 2, 255]);
        await files.makeDirectory("empty");
        const moved = await files.move({moves: [{from: "scenes", to: "levels"}], updates: {kind: "all"}} as unknown as Parameters<typeof files.move>[0]).catch((error: Error) => error.message);
        if (typeof moved === "string") throw new Error(moved);
        expect((await files.list()).map(entry => entry.path)).toEqual(["empty", MANIFEST, "levels", "levels/main.scene.json", "scripts", SCRIPT, "sounds", "sounds/beep.wav"]);
        await files.remove("scripts");
        expect(await problemOf(files.read(SCRIPT))).toBe(`Could not read ${SCRIPT}: ${SCRIPT} is not a file in the project`);
        expect(await problemOf(files.remove("scripts"))).toBe("Could not remove scripts: scripts does not exist in the project");
    }));

    test("refuses a manifest the project would not open with", () => withGame(async ({files}) => {
        const before = await files.readText(MANIFEST), broken = await files.write(MANIFEST, "{").then(() => "written", errorText);
        expect([broken.includes("would not open"), await files.readText(MANIFEST)]).toEqual([true, before]);
        await files.write(MANIFEST, JSON.stringify({name: "Renamed", startScene: SCENE}));
        expect((await files.readText(MANIFEST)).includes("Renamed")).toBe(true);
    }));

    test("keeps every path inside the project", async () => {
        const tab = new Browser().tab(), ask = (method: string, route: string, body?: string) => tab.ask(method, route, body);
        tab.fileSystem.writeText("/jsengine-secret.ts", "secret");
        const {id} = await (await ask("POST", "open", JSON.stringify({path: GAME}))).json() as {readonly id: string};
        for (const path of ["..%2F..%2Fjsengine-secret.ts", "%2Fjsengine-secret.ts", "a%2F..%2F..%2Fb", "C%3A%5Ca", "a%00b"]) {
            expect([path, (await ask("GET", `${id}/file/${path}`)).status, (await ask("PUT", `${id}/file/${path}`, "x")).status]).toEqual([path, 400, 400]);
        }
        expect((await ask("POST", `${id}/rename`, JSON.stringify({moves: [{from: MANIFEST, to: "../out.json"}]}))).status).toBe(400);
        expect((await tab.fetch("/online/marble", {})).status).toBe(404);
    });

    test("refuses to overwrite a file that changed since it was read", () => withGame(async ({files}) => {
        const read = await projectFileVersionOf(FILES[SCRIPT]);
        await files.write(SCRIPT, "export const a = 2;", read);
        const conflict = await files.write(SCRIPT, "export const a = 3;", read).catch((error: unknown) => error);
        expect(conflict instanceof ProjectFileConflictError).toBe(true);
        expect(await files.readText(SCRIPT)).toBe("export const a = 2;");
    }));

    test("rebuilds when code changes, and tells the editor only when the game's code differs", () => withGame(async game => {
        const {id, client, files, toolchain, events} = game;
        const first = await client.build(id, WEB_PIXELS);
        await game.settle();
        events.splice(0);
        await files.write(SCENE, `${FILES[SCENE]} `);
        await game.settle();
        expect([events.splice(0), toolchain.builds]).toEqual([["files-changed"], 2]);
        await files.write(SCRIPT, "export const a = 2;");
        await game.settle();
        expect(events.splice(0)).toEqual(["files-changed", "rebuilt"]);
        expect(JSON.stringify(await client.latestBuild(id)) === JSON.stringify(first)).toBe(false);
        await files.write("sounds/beep.wav", "x");
        await game.settle();
        expect([events.splice(0), toolchain.builds]).toEqual([["files-changed"], 3]);
    }));

    test("repaired code is announced although it is the code that ran before", () => withGame(async game => {
        const {id, client, files, toolchain, events} = game;
        await client.build(id, WEB_PIXELS);
        toolchain.failing = true;
        await files.write(SCRIPT, "broken");
        await game.settle();
        toolchain.failing = false;
        await files.write(SCRIPT, FILES[SCRIPT]);
        await game.settle();
        expect(events.slice(-4)).toEqual(["files-changed", "build-failed", "files-changed", "rebuilt"]);
    }));

    test("a project whose code does not build opens without it when the editor asks for that, and its repair is announced", () => withGame(async game => {
        const {id, client, files, toolchain, events} = game;
        toolchain.failing = true;
        expect(await client.build(id, WEB_PIXELS)).toEqual({errors: ["scripts/a.ts:1 broken"]});
        const opened = await client.buildOrLatest(id, WEB_PIXELS);
        expect(["workerUrl" in opened, "codeErrors" in opened && opened.codeErrors]).toEqual([true, ["scripts/a.ts:1 broken"]]);
        await files.write(SCRIPT, "still broken");
        await game.settle();
        expect(events.slice(-1)).toEqual(["build-failed"]);
        toolchain.failing = false;
        await files.write(SCRIPT, FILES[SCRIPT]);
        await game.settle();
        expect(events.slice(-1)).toEqual(["rebuilt"]);
    }));

    test("keeps the chosen game target with the project", () => withGame(async ({id, client}) => {
        await client.updateEditorSettings(id, {gameTarget: {target: "web", backend: "cells"}});
        expect((await client.editorSettings(id)).gameTarget).toEqual({target: "web", backend: "cells"});
    }));
});

async function zipOf(files: Readonly<Record<string, string>>): Promise<Uint8Array> {
    return await projectZipOf("sent", Object.entries(bytesOf(files)).map(([path, bytes]) => ({path, bytes, modifiedMs: 0})));
}

describe("the projects kept in a browser", () => {
    test("an example opens as a copy: the next visit finds the changes, and another copy is as the example was", async () => {
        const browser = new Browser(), game = await OpenedGame.open(browser);
        await game.files.write(SCRIPT, "export const a = 2;");
        game.close();
        const later = new Browser();
        Object.assign(later, {store: browser.store});
        const again = await OpenedGame.open(later);
        expect(await again.files.readText(SCRIPT)).toBe("export const a = 2;");
        again.close();
        const tab = browser.tab(), copy = await tab.library.copyExample(GAME);
        expect([copy.id === game.id, copy.name]).toEqual([false, "First game 2"]);
        expect(new TextDecoder().decode((await browser.store.entriesOf(copy.id)).find(entry => entry.path === SCRIPT)!.bytesOrNullForFolder!)).toBe(FILES[SCRIPT]);
    });

    test("projects are made from a template, renamed, duplicated and deleted", async () => {
        const browser = new Browser(), tab = browser.tab(), client = await tab.client(), {id} = await client.create("~/my-game", "My Game", "2d");
        expect((await client.files(id, "", client.events(id)).list()).some(entry => entry.path === "scenes/main.scene.json")).toBe(true);
        browser.nowMs = 2_000;
        expect((await tab.library.rename(id, "Space Race")).name).toBe("Space Race");
        const {validation} = await client.open(id);
        expect(validation.ok && validation.manifest.name).toBe("Space Race");
        const copy = await tab.library.copy(id);
        expect(copy.name).toBe("Space Race 2");
        await tab.library.delete(id);
        expect((await tab.library.library()).projects.map(project => project.id)).toEqual([copy.id]);
        expect(await browser.store.entriesOf(id)).toEqual([]);
        expect(await problemOf(tab.library.rename(copy.id, "  "))).toBe("The project needs a name.");
        expect((await problemOf(tab.library.rename(copy.id, "a\nb"))).includes("line break")).toBe(true);
    });

    test("an id is never given twice, also not to a project with the name of a deleted one", async () => {
        const browser = new Browser(), tab = browser.tab(), ids = new Set<string>();
        for (let round = 0; round < 5; round++) {
            const {id} = await tab.library.import(await zipOf(FILES));
            expect(/^game-[0-9a-f]{16}$/.test(id)).toBe(true);
            ids.add(id);
            await tab.library.delete(id);
        }
        expect(ids.size).toBe(5);
    });

    test("an address with an example's name opens the visitor's own copy, never a project that is only called so", async () => {
        const browser = new Browser(), tab = browser.tab(), client = await tab.client();
        const sent = await tab.library.import(await zipOf({...FILES, [MANIFEST]: JSON.stringify({name: GAME})})), {id} = await client.open(GAME);
        expect([id === sent.id, (await client.open(GAME)).id === id, (await tab.library.library()).projects.length]).toEqual([false, true, 2]);
    });

    test("a zip with an unusable name is refused in a few words", async () => {
        const tab = new Browser().tab();
        for (const name of ["Nice game\n\n\n.", "W ".repeat(100_000), "safe\u202Egame", "", 5]) {
            const problem = await problemOf(tab.library.import(await zipOf({...FILES, [MANIFEST]: JSON.stringify({name, startScene: SCENE})})));
            expect([problem.startsWith("The project in the zip has problems: \"name\""), problem.length < 600]).toEqual([true, true]);
        }
        expect((await tab.library.library()).projects).toEqual([]);
    });

    test("a kept project whose name is refused can be exported, renamed, copied and deleted", async () => {
        const browser = new Browser(), tab = browser.tab(), name = "line\n".repeat(1_000), id = "old-project";
        const kept = {id, name, createdAtMs: 0, changedAtMs: 0, exportedAtMsOrNull: null, origin: "somebodyElse", mayRun: false} as const;
        await browser.store.add(kept, Object.entries(bytesOf({...FILES, [MANIFEST]: JSON.stringify({name, startScene: SCENE})})).map(([path, bytesOrNullForFolder]) => ({path, bytesOrNullForFolder, writtenAtMs: 0})));
        expect((await tab.library.zipOf(id)).length).toBeGreaterThan(0);
        expect([...(await tab.library.copy(id)).name].length).toBe(80);
        expect((await tab.library.rename(id, "Short")).name).toBe("Short");
        expect((await (await tab.client()).open(id)).validation.ok).toBe(true);
        await tab.library.delete(id);
        expect((await tab.library.library()).projects.some(project => project.id === id)).toBe(false);
    });

    test("a project is open in one tab at a time", async () => {
        const browser = new Browser(), first = await OpenedGame.open(browser), second = browser.tab();
        expect(await problemOf((await second.client()).open(GAME))).toBe(OPEN_ELSEWHERE);
        for (const change of [() => second.library.rename(first.id, "Mine"), () => second.library.delete(first.id)]) expect(await problemOf(change())).toBe(OPEN_ELSEWHERE);
        await first.files.write(SCRIPT, "export const a = 2;");
        expect((await second.library.zipOf(first.id)).length).toBeGreaterThan(0);
        first.close();
    });

    test("closing a project lets another tab open it with the latest changes", async () => {
        const browser = new Browser(), tab = new Tab(browser, browser), first = await OpenedGame.open(browser, tab);
        await first.files.write(SCRIPT, "export const a = 2;");
        first.close();
        await first.settle();
        await tab.library.library();
        const second = await OpenedGame.open(browser);
        expect(await second.files.readText(SCRIPT)).toBe("export const a = 2;");
        second.close();
    });

    test("a save the browser has no room for changes nothing, says so and works once there is room", async () => {
        const browser = new Browser(), tab = new Tab(browser, browser), game = await OpenedGame.open(browser, tab);
        browser.store.failure = new StorageFullError("full");
        expect(await problemOf(game.files.write(SCRIPT, "export const a = 2;"))).toBe(`Could not write ${SCRIPT}: ${STORAGE_FULL}`);
        expect(await problemOf(game.files.move({moves: [{from: "scripts", to: "code"}]}))).toBe(`Could not rename scripts: ${STORAGE_FULL}`);
        expect([await game.files.readText(SCRIPT), (await tab.library.library()).storage.trouble]).toEqual([FILES[SCRIPT], "full"]);
        browser.store.failure = undefined;
        await game.files.write(SCRIPT, "export const a = 2;");
        expect([await game.files.readText(SCRIPT), (await tab.library.library()).storage.trouble]).toEqual(["export const a = 2;", "none"]);
        game.close();
    });

    test("the storage is called nearly full before it is full", async () => {
        const browser = new Browser(), tab = browser.tab();
        browser.room = {usedBytes: 95, offeredBytes: 100, keptByBrowser: false};
        expect((await tab.library.library()).storage).toEqual({usedBytes: 95, offeredBytes: 100, keptByBrowser: false, trouble: "nearlyFull"});
        expect((await problemOf(tab.library.import(await zipOf(FILES)))).startsWith("The project needs about")).toBe(true);
    });

    test("an imported project becomes one more project, and its code waits for an answer", async () => {
        const browser = new Browser(), tab = browser.tab(), client = await tab.client();
        await tab.library.copyExample(GAME);
        const imported = await tab.library.import(await zipOf({...FILES, [MANIFEST]: JSON.stringify({name: "First game", startScene: SCENE})}));
        expect(imported).toEqual({id: imported.id, name: "First game 2", createdAtMs: 1_000, changedAtMs: 1_000, exportedAtMsOrNull: null, origin: "somebodyElse", mayRun: false});
        const opened = await client.open(imported.id);
        expect(opened.withoutCode).toBe(true);
        await client.build(imported.id, WEB_PIXELS);
        expect([tab.toolchain.builds, tab.toolchain.builtWithoutCode.length]).toEqual([0, 1]);
        const files = client.files(imported.id, "", client.events(imported.id));
        for (const change of [files.write(SCRIPT, "x"), files.remove(SCRIPT), files.makeDirectory("new"), files.move({moves: [{from: "scripts", to: "code"}]})]) expect((await problemOf(change)).endsWith(LOOKED_AT_ONLY)).toBe(true);
        expect((await tab.library.allowCode(imported.id)).mayRun).toBe(true);
        expect((await client.open(imported.id)).withoutCode).toBe(undefined);
        await client.build(imported.id, WEB_PIXELS);
        expect(tab.toolchain.builds).toBe(1);
        expect((await browser.tab().library.library()).projects.find(({id}) => id === imported.id)?.mayRun).toBe(true);
    });

    test("an export remembers when it was made, and comes back whole", async () => {
        const browser = new Browser(), tab = browser.tab();
        const {id} = await tab.library.copyExample(GAME);
        browser.nowMs = 5_000;
        const zip = await tab.library.zipOf(id);
        expect((await tab.library.library()).projects[0].exportedAtMsOrNull).toBe(5_000);
        const back = await tab.library.import(zip), texts = async (projectId: string) => Object.fromEntries((await browser.store.entriesOf(projectId)).map(({path, bytesOrNullForFolder}) => [path, bytesOrNullForFolder === null ? null : new TextDecoder().decode(bytesOrNullForFolder)]));
        const [before, after] = [await texts(id), await texts(back.id)];
        expect({...after, [MANIFEST]: ""}).toEqual({...before, [MANIFEST]: ""});
    });
});
