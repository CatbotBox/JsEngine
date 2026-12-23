import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {TextColor} from "@jsengine/engine/rendering";
import {UI_INPUT_SYSTEMS, UiText, UiTooltip} from "@jsengine/engine/ui";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EDITOR_TITLE, EditorAppDocumentStatusSystem, NOT_SAVED_YET_TOOLTIP} from "./documentStatus";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppDocumentTitle, EditorAppStatusMessage} from "./menuComponents";

const UNTITLED = "Fixture - Untitled";
const LONG_ERROR = "Could not save scenes/main.scene.json: the disk is full";

describe("the editor app's title and status line", () => {
    let ui: AppUiTestWorld;
    let project: EditorAppProject;

    async function shown(name: "title" | "message"): Promise<UiText> {
        await ui.settle();
        return ui.component(ui.entityNamed(name), UiText);
    }

    beforeEach(async () => {
        ui = new AppUiTestWorld(new World({platform: new MemoryPlatform()}));
        createSystems(ui.world, [...UI_INPUT_SYSTEMS, EditorAppDocumentStatusSystem]);
        ui.world.entityManager.createEntity("title", [new UiText(), new UiTooltip(), new EditorAppDocumentTitle()]);
        ui.world.entityManager.createEntity("message", [new UiText(), new UiTooltip(), new EditorAppStatusMessage()]);
        project = ui.world.resources.getOrCreate(EditorAppProject);
        await ui.settle();
    });

    afterEach(() => project.dispose());

    test("without a project the window is called the editor; an open one shows its name and scene, with a mark for unsaved changes", async () => {
        const hostWindow = ui.world.resources.get(HostWindow);
        expect([(await shown("title")).text, hostWindow.title]).toEqual(["", EDITOR_TITLE]);
        openFakeWorkspace(project, new FakeEditorWorld().client, new MemoryProjectTree());
        expect([(await shown("title")).text, hostWindow.title]).toEqual([UNTITLED, UNTITLED]);
        expect(ui.component(ui.entityNamed("title"), UiTooltip).text).toBe(NOT_SAVED_YET_TOOLTIP);
        project.workspace!.scenes.activeTab.scenes[0].dirty = true;
        expect([(await shown("title")).text, hostWindow.title]).toEqual([`${UNTITLED} *`, `${UNTITLED} *`]);
        project.close();
        expect([(await shown("title")).text, hostWindow.title]).toEqual(["", EDITOR_TITLE]);
    });

    test("the last message stays in the status line, errors in their own colour, until the project closes", async () => {
        project.notice("error", LONG_ERROR);
        const message = await shown("message");
        expect([message.text, ui.component(ui.entityNamed("message"), UiTooltip).text]).toEqual([LONG_ERROR, LONG_ERROR]);
        const errorColor = message.foreground;
        openFakeWorkspace(project, new FakeEditorWorld().client, new MemoryProjectTree());
        await ui.settle();
        project.workspace!.notice("info", "Saved scenes/main.scene.json");
        const info = await shown("message");
        expect([info.text, info.foreground === errorColor, TextColor.isDefault(errorColor)]).toEqual(["Saved scenes/main.scene.json", false, false]);
        project.close();
        expect((await shown("message")).text).toBe("");
    });
});
