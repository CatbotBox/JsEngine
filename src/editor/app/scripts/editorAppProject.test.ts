import {afterEach, beforeEach, describe, expect, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import type {EditorEvent, EditorRequest, EditorResultOf} from "../../editorProtocol";
import {editorSessionOf} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakePlaySessions} from "../../model/fakePlaySessions";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {EditorAppProject} from "./editorAppProject";

const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const PROJECT_WORLD_BACKEND = "pixels";
const RELOAD_TIMEOUT_MS = 5000;

function consoleEvent(text: string): EditorEvent {
    return {kind: "console", level: "log", text, timeMs: 1};
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("EditorAppProject (the app's project world, its play state, console and workspace)", () => {
    let project: EditorAppProject;
    let session: FakeProjectWorldSession;

    function attach(world: FakeEditorWorld): void {
        session.editorSession = editorSessionOf({client: world.client, events: project.workspaceHost.events}, {files: FILES, project: PROJECT});
    }

    function consoleTexts(): string[] {
        return project.console.log.entries.map(entry => entry.text);
    }

    beforeEach(() => {
        project = new EditorAppProject();
        session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
        project.session = session;
    });

    afterEach(() => project.dispose());

    test("world events reach the console before the workspace exists and through the workspace after, each logged once", async () => {
        project.receive(consoleEvent("before"));
        attach(new FakeEditorWorld());
        project.worldChanged("started");
        expect(project.workspace?.consoleLog).toBe(project.console.log);
        project.receive(consoleEvent("after"));
        project.receive({kind: "modeChanged", mode: "paused", gameplayTicks: 0});
        await settled();
        expect(consoleTexts().filter(text => text === "before" || text === "after")).toEqual(["before", "after"]);
        expect([project.play.mode, project.workspace?.mode]).toEqual(["paused", "paused"]);
    });

    test("a reload rebinds the same workspace to the new world's session through the reload's remap", async () => {
        const first = new FakeEditorWorld(), second = new FakeEditorWorld();
        const entity = first.add("hero");
        const carried = second.add("hero");
        attach(first);
        project.worldChanged("started");
        const workspace = project.workspace!;
        workspace.select([entity]);
        attach(second);
        project.worldChanged("reloaded", new Map<Entity, Entity>([[entity, carried]]));
        await project.workspaceHost.whenSettled();
        expect([project.workspace, workspace.session.client, workspace.selection]).toEqual([workspace, second.client, [carried]]);
    }, RELOAD_TIMEOUT_MS);

    test("without an editor session (no world running) no workspace is made", () => {
        project.worldChanged("stopped");
        expect(project.workspace).toBeUndefined();
    });

    test("Play pressed while the start scene is still loading waits for the load, then plays and starts the play sessions", async () => {
        const world = new LoadingEditorWorld();
        const order: string[] = [];
        session.playSessions = Object.assign(new FakePlaySessions(), {modeApplied: async (mode: string) => void order.push(`sessions follow ${mode}`)});
        attach(world);
        project.worldChanged("started");
        const played = project.play.togglePlay();
        await settled();
        expect([session.requests, project.play.mode]).toEqual([[], "edit"]);
        order.push("scene loaded");
        world.finishLoading();
        await played;
        expect([session.requests, project.play.mode, order]).toEqual([[{op: "setMode", mode: "play"}], "play", ["scene loaded", "sessions follow play"]]);
    });
});

class LoadingEditorWorld extends FakeEditorWorld {
    private finished = false;
    private readonly waiting: (() => void)[] = [];

    public finishLoading(): void {
        this.finished = true;
        for (const done of this.waiting.splice(0)) done();
    }

    public override request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        if (request.op !== "describeSchemas" || this.finished) return super.request(request);
        return new Promise<void>(done => this.waiting.push(done)).then(() => super.request(request));
    }
}
