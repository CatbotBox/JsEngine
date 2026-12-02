import {afterEach, beforeEach, describe, expect, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import type {EditorEvent} from "../../editorProtocol";
import {editorSessionOf} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {EditorAppProject} from "./editorAppProject";

const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const PROJECT_WORLD_BACKEND = "pixels";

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
        await settled();
        expect([project.workspace, workspace.session.client, workspace.selection]).toEqual([workspace, second.client, [carried]]);
    });

    test("without an editor session (no world running) no workspace is made", () => {
        project.worldChanged("stopped");
        expect(project.workspace).toBeUndefined();
    });
});
