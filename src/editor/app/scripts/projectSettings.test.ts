import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UI_LIST_SYSTEMS, UI_PICKER_SYSTEMS, UI_TABS_SYSTEMS, UI_TOGGLE_SYSTEMS, UiLayout, UiRect, UiSize, UiTabs, UiText, UiTextField} from "@jsengine/engine/ui";
import {inputMapText} from "../../model/inputMapDraft";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {PROJECT_SETTINGS_TABS, UNSAVED_TEXT} from "../../model/projectSettingsTexts";
import type {ProjectSettingsTabName} from "../../model/projectSettingsTexts";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProjectSettingsSystem} from "./projectSettings";
import {NETWORK_UNAVAILABLE_IN_APP} from "./projectSettingsPages";

const MANIFEST_PATH = "jsengine.project.json";
const INPUT_PATH = "assets/input.asset.json";
const SCENE_PATH = "scenes/main.scene.json";
const MANIFEST = JSON.stringify({name: "Game", startScene: SCENE_PATH, resources: [{type: "InputMap", path: INPUT_PATH}]}, null, 2) + "\n";
const INPUT_MAP = inputMapText({fields: {actions: []}, actions: [{name: "jump", bindings: [{kind: "key", key: "Space"}], saved: {}}]});
const RENAMED = "Renamed game";
const DISCARD_INDEX = 1;
const ONE_LINE = 1;

async function openedProjectSettings(backend?: RenderBackendKind): Promise<{app: DialogTestWorld, files: MemoryProjectTree}> {
    const app = new DialogTestWorld(new MemoryPlatform(), [...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppProjectSettingsSystem, EditorAppChoicePromptSystem]);
    if (backend !== undefined) insertRenderBackendMarker(app.world, backend);
    const files = new MemoryProjectTree();
    await files.write(MANIFEST_PATH, MANIFEST);
    await files.write(INPUT_PATH, INPUT_MAP);
    await files.write(SCENE_PATH, "{}");
    await app.openWorkspace(files);
    expect(app.project.commands.file.projectSettings.runAlone()).toBe(true);
    await app.settle();
    return {app, files};
}

describe("the window look's Project Settings grid", () => {
    let app: DialogTestWorld;

    afterEach(() => app.dispose());

    test("labels sit in a muted column of the DOM's width, controls fill the rest of the row and hints start under the controls", async () => {
        ({app} = await openedProjectSettings("pixels"));
        const look = editorAppLookOf(app.world), form = look.settingsFormOrNone!;
        const label = app.named("projectSettings.manifest.nameLabel"), name = app.named("projectSettings.manifest.name");
        expect([app.component(label, UiText).foreground, app.component(label, UiSize).width, app.component(name, UiSize).widthMode]).toEqual([look.note, form.labelWidth, "fill"]);
        const tabs = app.component(app.named("projectSettings.tabs"), UiRect), field = app.component(name, UiRect);
        expect(tabs.x + tabs.width - (field.x + field.width)).toBeLessThan(form.labelWidth);
        const hintNode = app.named("projectSettings.manifest.targetsNote");
        expect(app.component(hintNode, UiRect).x + app.component(hintNode, UiLayout).paddingLeft).toBe(field.x);
        const entryNote = app.component(app.named("projectSettings.manifest.entryNote"), UiRect), startScene = app.component(app.named("projectSettings.manifest.startScene"), UiRect);
        expect([entryNote.height > ONE_LINE, entryNote.y + entryNote.height <= startScene.y]).toEqual([true, true]);
        expect(app.component(app.named("projectSettings.manifest.startScene"), UiSize).widthMode).toBe("fill");
    });
});

describe("EditorAppProjectSettingsSystem (File > Project Settings… in the editor app)", () => {
    let app: DialogTestWorld;
    let files: MemoryProjectTree;

    beforeEach(async () => {
        ({app, files} = await openedProjectSettings());
    });

    afterEach(() => app.dispose());

    async function showTab(tab: ProjectSettingsTabName): Promise<void> {
        app.component(app.named("projectSettings.tabs"), UiTabs).active = PROJECT_SETTINGS_TABS.indexOf(tab);
        await app.settle();
    }

    function status(): string {
        return app.component(app.named("projectSettings.status"), UiText).text;
    }

    test("the Manifest tab edits the name; Save writes the manifest and the tab shows it again", async () => {
        const name = app.named("projectSettings.manifest.name");
        expect(app.component(name, UiTextField).text).toBe("Game");
        await app.typeAndSubmit(name, RENAMED);
        expect(status()).toBe(UNSAVED_TEXT);
        await app.click(app.named("projectSettings.save"));
        await app.settle();
        expect([JSON.parse(files.text(MANIFEST_PATH) ?? "{}").name, status()]).toEqual([RENAMED, ""]);
        expect(app.component(app.named("projectSettings.manifest.name"), UiTextField).text).toBe(RENAMED);
    });

    test("the Input Map tab lists actions and bindings; Add Action, a picked binding and removing one are saved", async () => {
        await showTab("inputMap");
        expect(app.component(app.named("projectSettings.inputMap.action0Name"), UiTextField).text).toBe("jump");
        await app.click(app.named("projectSettings.inputMap.addAction"));
        await app.settle();
        await app.pickFrom(app.named("projectSettings.inputMap.action1Add"), "Enter");
        await app.click(app.named("projectSettings.inputMap.action0Binding0"));
        await app.settle();
        await app.click(app.named("projectSettings.save"));
        await app.settle();
        const saved = files.text(INPUT_PATH) ?? "";
        expect([saved.includes("newAction"), saved.includes("\"Enter\""), saved.includes("\"Space\"")]).toEqual([true, true, false]);
    });

    test("closing with unsaved changes asks first, and Discard closes without writing", async () => {
        await app.typeAndSubmit(app.named("projectSettings.manifest.name"), RENAMED);
        await app.click(app.named("projectSettings.close"));
        await app.settle();
        expect(app.modalCount).toBe(2);
        await app.click(app.named(`choicePrompt.choice${DISCARD_INDEX}`));
        await app.settle();
        expect([app.modalCount, JSON.parse(files.text(MANIFEST_PATH) ?? "{}").name]).toEqual([0, "Game"]);
    });

    test("the Network tab says why the editor app has no network settings", async () => {
        await showTab("network");
        expect(app.shownTexts().some(text => text.startsWith(NETWORK_UNAVAILABLE_IN_APP.slice(0, 20)))).toBe(true);
    });
});
