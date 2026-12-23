import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UI_INPUT_SYSTEMS} from "@jsengine/engine/ui";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {loadAppPanel} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppGameCameraNotice, EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppGameCameraNoticeSystem} from "./gameCameraNotice";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const SCHEMAS = [EditorAppGameCameraNotice, EditorAppGameView].map(ctor => ({kind: "component" as const, ctor, name: ctor.name, fields: []}));

describe("the editor app's notice for a game without a camera", () => {
    let ui: AppUiTestWorld;
    let project: EditorAppProject;
    let notice: Entity;

    async function cameraReported(present: boolean): Promise<boolean> {
        project.receive({kind: "gameCameraChanged", present});
        await ui.settle();
        return ui.world.entityManager.isEnabled(notice);
    }

    beforeEach(async () => {
        ui = new AppUiTestWorld(new World({platform: new MemoryPlatform()}));
        createSystems(ui.world, [...UI_INPUT_SYSTEMS, EditorAppGameCameraNoticeSystem]);
        notice = loadAppPanel(ui.world, {panelName: "gamePanel", schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT}).get("gameCameraNotice")!;
        project = ui.world.resources.getOrCreate(EditorAppProject);
        openFakeWorkspace(project, new FakeEditorWorld().client, new MemoryProjectTree());
        await ui.settle();
    });

    afterEach(() => project.dispose());

    test("it is hidden until the game reports that it has no camera, and goes as soon as one exists", async () => {
        expect(ui.world.entityManager.isEnabled(notice)).toBe(false);
        expect([await cameraReported(false), await cameraReported(true)]).toEqual([true, false]);
    });

    test("another project's world starts without the notice", async () => {
        expect(await cameraReported(false)).toBe(true);
        openFakeWorkspace(project, new FakeEditorWorld().client, new MemoryProjectTree());
        await ui.settle();
        expect(ui.world.entityManager.isEnabled(notice)).toBe(false);
    });
});
