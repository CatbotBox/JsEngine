import {describe, expect, test} from "../../engine/testing/harness";
import {HttpProjectFileSystem} from "../../editor/project/httpProjectFileSystem";
import {ProjectFileConflictError, projectFileVersionOf} from "../../editor/project/projectFileVersions";
import {ProjectServerClient} from "../../editor/project/projectServerClient";
import type {HttpFetch} from "../../editor/project/httpFetch";
import type {ServerEventStream, StreamingFetch} from "../../editor/project/serverEvents";
import {nextTask} from "../../engine/testing/promises";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {InPageProjectServer, NOT_IN_A_BROWSER} from "./inPageProjectServer";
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
    public failing = false;

    public constructor(private readonly fileSystem: MemoryFileSystem) {
    }

    public build(folder: string): InPageBuild {
        this.builds++;
        if (this.failing) return {ok: false, errors: ["scripts/a.ts:1 broken"]};
        return {ok: true, code: this.fileSystem.readText(`${folder}/${SCRIPT}`), warnings: [], typeDiagnostics: []};
    }
}

class OpenedGame {
    public readonly events: string[] = [];

    private constructor(public readonly client: ProjectServerClient, public readonly files: HttpProjectFileSystem, public readonly toolchain: CountingToolchain, private readonly stream: ServerEventStream) {
        for (const name of ["files-changed", "rebuilt", "build-failed"]) stream.on(name, () => this.events.push(name));
    }

    public static async open(): Promise<OpenedGame> {
        const fileSystem = new MemoryFileSystem(), toolchain = new CountingToolchain(fileSystem);
        const server = new InPageProjectServer({
            fileSystem,
            examples: [{name: GAME, title: "Game", description: ""}],
            readExample: async () => Object.fromEntries(Object.entries(FILES).map(([path, text]) => [path, new TextEncoder().encode(text)])),
            toolchain: async () => toolchain as unknown as InPageToolchain,
            nowMs: () => 5,
        });
        const fetch = ((url: string, init?: RequestInit) => server.handle(new Request(new URL(url, "http://in-page.invalid"), init))) as unknown as HttpFetch & StreamingFetch;
        const client = (await ProjectServerClient.connect(fetch))!, {id} = await client.open(GAME), stream = client.events(id);
        const game = new OpenedGame(client, client.files(id, "Game", stream), toolchain, stream);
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
        expect(await problemOf(client.create("/new", "New"))).toBe(NOT_IN_A_BROWSER);
        expect((await client.packageProject(GAME)).output).toEqual([NOT_IN_A_BROWSER]);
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

    test("keeps every path inside the project", async () => {
        const fileSystem = new MemoryFileSystem();
        fileSystem.writeText("/jsengine-secret.ts", "secret");
        const server = new InPageProjectServer({fileSystem, examples: [{name: GAME, title: "", description: ""}], readExample: async () => ({[MANIFEST]: new TextEncoder().encode(FILES[MANIFEST])}), toolchain: () => Promise.reject(new Error("no toolchain"))});
        const ask = async (method: string, route: string, body?: string) => await server.handle(new Request(`http://in-page.invalid/__project/${route}`, {method, body}));
        await ask("POST", "open", JSON.stringify({path: GAME}));
        for (const path of ["..%2F..%2Fjsengine-secret.ts", "%2Fjsengine-secret.ts", "a%2F..%2F..%2Fb", "C%3A%5Ca", "a%00b"]) {
            expect([path, (await ask("GET", `${GAME}/file/${path}`)).status, (await ask("PUT", `${GAME}/file/${path}`, "x")).status]).toEqual([path, 400, 400]);
        }
        expect((await ask("POST", `${GAME}/rename`, JSON.stringify({moves: [{from: MANIFEST, to: "../out.json"}]}))).status).toBe(400);
        expect((await server.handle(new Request("http://in-page.invalid/online/marble"))).status).toBe(404);
    });

    test("refuses to overwrite a file that changed since it was read", () => withGame(async ({files}) => {
        const read = await projectFileVersionOf(FILES[SCRIPT]);
        await files.write(SCRIPT, "export const a = 2;", read);
        const conflict = await files.write(SCRIPT, "export const a = 3;", read).catch((error: unknown) => error);
        expect(conflict instanceof ProjectFileConflictError).toBe(true);
        expect(await files.readText(SCRIPT)).toBe("export const a = 2;");
    }));

    test("rebuilds when code changes, and tells the editor only when the game's code differs", () => withGame(async game => {
        const {client, files, toolchain, events} = game;
        const first = await client.build(GAME, WEB_PIXELS);
        await game.settle();
        events.splice(0);
        await files.write(SCENE, `${FILES[SCENE]} `);
        await game.settle();
        expect([events.splice(0), toolchain.builds]).toEqual([["files-changed"], 2]);
        await files.write(SCRIPT, "export const a = 2;");
        await game.settle();
        expect(events.splice(0)).toEqual(["files-changed", "rebuilt"]);
        expect(JSON.stringify(await client.latestBuild(GAME)) === JSON.stringify(first)).toBe(false);
        await files.write("sounds/beep.wav", "x");
        await game.settle();
        expect([events.splice(0), toolchain.builds]).toEqual([["files-changed"], 3]);
    }));

    test("repaired code is announced although it is the code that ran before", () => withGame(async game => {
        const {client, files, toolchain, events} = game;
        await client.build(GAME, WEB_PIXELS);
        toolchain.failing = true;
        await files.write(SCRIPT, "broken");
        await game.settle();
        toolchain.failing = false;
        await files.write(SCRIPT, FILES[SCRIPT]);
        await game.settle();
        expect(events.slice(-4)).toEqual(["files-changed", "build-failed", "files-changed", "rebuilt"]);
    }));

    test("keeps the chosen game target with the project", () => withGame(async ({client}) => {
        await client.updateEditorSettings(GAME, {gameTarget: {target: "web", backend: "cells"}});
        expect((await client.editorSettings(GAME)).gameTarget).toEqual({target: "web", backend: "cells"});
    }));
});
