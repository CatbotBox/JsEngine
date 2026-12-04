import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiText} from "@jsengine/engine/ui";
import {UI_TOAST_SYSTEMS, UiToast} from "@jsengine/engine/ui/notice";
import {editorSessionOf} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppNoticeToastSystem, ERROR_TOAST_MS, WARNING_TOAST_MS} from "./noticeToasts";

const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const SETTLE_STEPS = 2;
const LINE_BREAK = "\n";
const WORD_SEPARATOR = " ";

interface ShownToast {
    readonly text: string;
    readonly foreground: TextColor;
    readonly durationMs: number;
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("EditorAppNoticeToastSystem (workspace and project notices as toasts)", () => {
    let world: World;
    let project: EditorAppProject;
    let toasts: EntityQuery<[typeof UiToast, typeof UiText]>;

    function shown(): ShownToast[] {
        const found: ShownToast[] = [];
        toasts.stream({read: {toast: UiToast, text: UiText}}).forEach(({toast, text}) => found.push({text: text.text.split(LINE_BREAK).join(WORD_SEPARATOR), foreground: text.foreground, durationMs: toast.durationMs}));
        return found;
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_TOAST_SYSTEMS, EditorAppNoticeToastSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        toasts = new EntityQuery(world, [UiToast, UiText]);
    });

    afterEach(() => project.dispose());

    test("a project notice before the workspace exists shows a toast in its level's colour and lasts its level's time", () => {
        project.notice("error", "The project world could not start");
        settle();
        expect(shown()).toEqual([{text: "The project world could not start", foreground: TextColor.BRIGHT_RED, durationMs: ERROR_TOAST_MS}]);
        expect(project.console.log.entries.map(entry => entry.text)).toEqual(["The project world could not start"]);
    });

    test("workspace notices reach the toasts as well as the console", async () => {
        const session = new FakeProjectWorldSession("pixels");
        session.editorSession = editorSessionOf({client: new FakeEditorWorld().client, events: project.workspaceHost.events}, {files: FILES, project: PROJECT});
        project.session = session;
        project.worldChanged("started");
        await settled();
        project.workspace!.notice("warn", "Undo is not available while the game runs; stop it first");
        settle();
        expect(shown()).toEqual([{text: "Undo is not available while the game runs; stop it first", foreground: TextColor.BRIGHT_YELLOW, durationMs: WARNING_TOAST_MS}]);
        expect(project.console.log.entries.some(entry => entry.text === "Undo is not available while the game runs; stop it first")).toBe(true);
    });
});
