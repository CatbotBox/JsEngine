import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {noPreviewAudioContext} from "./audioClipPreview";
import {ConsoleLog} from "./consoleLog";
import {editorSessionOf} from "./editorSession";
import type {EditorSession, EntityRemap} from "./editorSession";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {FakeEditorWorld} from "./fakeEditorWorld";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {ProjectWorldWorkspace} from "./projectWorldWorkspace";

const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const NO_REMAP: EntityRemap = new Map();
const PLAY_TICKS = 3;
const FAILED_NODE = {graph: "Mover", path: "blueprints/mover.blueprint.json", nodeId: "advance"};
const WAIT_LIMIT_MS = 2000;
const POLL_MS = 1;

const hosts: ProjectWorldWorkspace[] = [];

afterEach(() => {
    for (const host of hosts.splice(0)) host.dispose();
});

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (!condition()) {
        if (Date.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return true;
}

function hostOver(consoleLog: ConsoleLog = new ConsoleLog()): ProjectWorldWorkspace {
    const host = new ProjectWorldWorkspace({storage: new MemoryEditorStorage(), prompts: new RecordingEditorPrompts(), createPreviewAudioContext: noPreviewAudioContext, consoleLog});
    hosts.push(host);
    return host;
}

function sessionOver(world: FakeEditorWorld, host: ProjectWorldWorkspace): EditorSession {
    return editorSessionOf({client: world.client, events: host.events}, {files: FILES, project: PROJECT});
}

describe("ProjectWorldWorkspace (the editor app's one workspace over the project world's sessions)", () => {
    test("the first started world mounts a workspace over its session, loads its schemas and binds the start tab to the world's scene", async () => {
        const host = hostOver();
        const world = new FakeEditorWorld();
        expect(host.workspace).toBeUndefined();
        const session = sessionOver(world, host);
        const mounting = host.sessionChanged("started", session, NO_REMAP);
        expect(host.workspace?.session).toBe(session);
        await mounting;
        const ops: readonly string[] = world.requests.map(request => request.op);
        expect(["describeSchemas", "describeAssetTypes", "setActiveScene"].every(op => ops.includes(op))).toBe(true);
    });

    test("a hot reload keeps the workspace and maps its selection through the reload's remap; a stopped world changes nothing", async () => {
        const host = hostOver();
        const before = new FakeEditorWorld(), after = new FakeEditorWorld();
        const kept = before.add("kept"), dropped = before.add("dropped");
        const carried = after.add("kept");
        await host.sessionChanged("started", sessionOver(before, host), NO_REMAP);
        const workspace = host.workspace!;
        workspace.select([kept, dropped]);
        await host.sessionChanged("stopped", undefined, NO_REMAP);
        expect(workspace.selection).toEqual([kept, dropped]);
        const reloaded = sessionOver(after, host);
        await host.sessionChanged("reloaded", reloaded, new Map<Entity, Entity>([[kept, carried]]));
        expect([host.workspace, workspace.session, workspace.selection]).toEqual([workspace, reloaded, [carried]]);
    });

    test("a world started again after it stopped is rebound with unchanged handles, like the DOM editor's second mount", async () => {
        const host = hostOver();
        const first = new FakeEditorWorld(), second = new FakeEditorWorld();
        const entity = first.add("entity");
        second.add("entity");
        await host.sessionChanged("started", sessionOver(first, host), NO_REMAP);
        const workspace = host.workspace!;
        expect(await waitUntil(() => workspace.entities.length > 0)).toBe(true);
        workspace.select([entity]);
        await host.sessionChanged("started", sessionOver(second, host), NO_REMAP);
        expect([host.workspace, workspace.selection]).toEqual([workspace, [entity]]);
    });

    test("closing stops the workspace and forgets it; the next started world mounts a fresh workspace over its own session", async () => {
        const host = hostOver();
        const first = new FakeEditorWorld(), second = new FakeEditorWorld();
        await host.sessionChanged("started", sessionOver(first, host), NO_REMAP);
        const closed = host.workspace!;
        host.close();
        expect(host.workspace).toBeUndefined();
        host.receive({kind: "modeChanged", mode: "play", gameplayTicks: PLAY_TICKS});
        expect(closed.mode).toBe("edit");
        const reopened = sessionOver(second, host);
        await host.sessionChanged("started", reopened, NO_REMAP);
        expect([host.workspace === closed, host.workspace?.session]).toEqual([false, reopened]);
        expect(second.requests.some(request => request.op === "describeSchemas")).toBe(true);
    });

    test("closing while the workspace still starts drops the rest of its start and any failure it would report", async () => {
        const host = hostOver();
        const world = new FakeEditorWorld();
        const starting = host.sessionChanged("started", sessionOver(world, host), NO_REMAP);
        host.close();
        await starting;
        expect(host.workspace).toBeUndefined();
    });

    test("world events reach the workspace through the relay, and its notices and the world's console events with their blueprint source land in the console log it was given", async () => {
        const consoleLog = new ConsoleLog();
        const host = hostOver(consoleLog);
        host.receive({kind: "modeChanged", mode: "play", gameplayTicks: PLAY_TICKS});
        await host.sessionChanged("started", sessionOver(new FakeEditorWorld(), host), NO_REMAP);
        const workspace = host.workspace!;
        expect(workspace.mode).toBe("edit");
        host.receive({kind: "modeChanged", mode: "play", gameplayTicks: PLAY_TICKS});
        host.receive({kind: "console", level: "warn", text: "from the world", timeMs: 1, blueprint: FAILED_NODE});
        workspace.notice("info", "from the workspace");
        expect([workspace.mode, workspace.gameplayTicks]).toEqual(["play", PLAY_TICKS]);
        expect(consoleLog.entries.map(entry => `${entry.level}: ${entry.text}`)).toEqual(["warn: from the world", "info: from the workspace"]);
        expect(consoleLog.entries.map(entry => entry.blueprint)).toEqual([FAILED_NODE, undefined]);
    });
});
