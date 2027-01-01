import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Key, NO_MODIFIERS} from "@jsengine/engine/input";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {UI_LIST_SYSTEMS, UI_PICKER_SYSTEMS, UI_TABS_SYSTEMS, UI_TOGGLE_SYSTEMS, UiLayout, UiRect, UiSize, UiDropdown, UiTabs, UiText, UiTextField, UiTextFieldState, UiToggle, UiFocus} from "@jsengine/engine/ui";
import {inputMapText} from "../../model/inputMapDraft";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import type {ProjectServerServices} from "../../model/projectServerServices";
import {VISITOR} from "../../model/projectSharingAccess";
import {SPLASH_MODES} from "../../model/projectManifestEdits";
import {CLIENT_COUNT_HINT, NETWORK_UNAVAILABLE_TEXT, PROJECT_SETTINGS_TABS, UNSAVED_TEXT} from "../../model/projectSettingsTexts";
import type {ProjectSettingsTabName} from "../../model/projectSettingsTexts";
import {DEFAULT_NETWORK_PLAY_SETTINGS} from "../../project/editorSettings";
import type {EditorSettings} from "../../project/editorSettings";
import {CachedNetworkPlaySettings, serverNetworkPlaySettings} from "../../project/networkPlaySettings";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {DialogTestWorld} from "./dialogTestWorld";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProjectSettingsSystem} from "./projectSettings";

const MANIFEST_PATH = "jsengine.project.json";
const INPUT_PATH = "assets/input.asset.json";
const SCENE_PATH = "scenes/main.scene.json";
const SPLASH_IMAGE = "art/logo.png";
const SPLASH_IMAGE_CHOICE = 1;
const TOO_LONG_SPLASH_MS = "99999";
const SPLASH_MS = "3000";
const MANIFEST = JSON.stringify({name: "Game", startScene: SCENE_PATH, resources: [{type: "InputMap", path: INPUT_PATH}]}, null, 2) + "\n";
const INPUT_MAP = inputMapText({fields: {actions: []}, actions: [{name: "jump", bindings: [{kind: "key", key: "Space"}], saved: {}}]});
const REFORMATTED_MANIFEST = JSON.stringify(JSON.parse(MANIFEST));
const SHIFT = {...NO_MODIFIERS, shift: true};
const RENAMED = "Renamed game";
const DISCARD_INDEX = 1;
const ONE_LINE = 1;
const ONE_CHARACTER = 1;
const PREFIX_LENGTH = 20;
const SAVED_LATENCY_MS = 40;
const TOO_MANY_CLIENTS = "9";
const TWO_CLIENTS = "2";

async function openedProjectSettings(backend?: RenderBackendKind): Promise<{app: DialogTestWorld, files: MemoryProjectTree}> {
    const app = new DialogTestWorld(new MemoryPlatform(), [...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppProjectSettingsSystem, EditorAppChoicePromptSystem]);
    if (backend !== undefined) insertRenderBackendMarker(app.world, backend);
    const files = new MemoryProjectTree();
    await files.write(MANIFEST_PATH, MANIFEST);
    await files.write(INPUT_PATH, INPUT_MAP);
    await files.write(SCENE_PATH, "{}");
    await files.write(SPLASH_IMAGE, "");
    await app.openWorkspace(files);
    expect(app.project.commands.file.projectSettings.runAlone()).toBe(true);
    await app.settle();
    return {app, files};
}

describe("the window look's Project Settings grid", () => {
    let app: DialogTestWorld;

    afterEach(() => app.dispose());

    test("labels sit in a muted column of one width, controls fill the rest of the row and hints start under the controls", async () => {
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

    function shown(name: string): boolean {
        try {
            app.named(`projectSettings.manifest.${name}`);
            return true;
        } catch {
            return false;
        }
    }

    async function pickSplashMode(mode: (typeof SPLASH_MODES)[number]): Promise<void> {
        await app.pickDropdownOption(app.named("projectSettings.manifest.splashMode"), SPLASH_MODES.indexOf(mode));
        await app.settle();
    }

    function focusedName(): string | undefined {
        return app.world.entityManager.nameOf(app.world.resources.getOrCreate(UiFocus).focused);
    }

    function splashModeShown(): number {
        return app.component(app.named("projectSettings.manifest.splashMode"), UiDropdown).selected;
    }

    test("the Manifest tab's splash group shows each mode's fields, names a bad duration under it and saves only the shown mode", async () => {
        expect([splashModeShown(), shown("splashDuration"), shown("splashImage")]).toEqual([SPLASH_MODES.indexOf("off"), false, false]);
        await pickSplashMode("credit");
        expect([shown("splashDuration"), shown("splashSkippable"), shown("splashImage"), shown("splashText")]).toEqual([true, true, false, false]);
        await pickSplashMode("custom");
        expect([shown("splashImage"), shown("splashText")]).toEqual([true, true]);
        await app.pickDropdownOption(app.named("projectSettings.manifest.splashImage"), SPLASH_IMAGE_CHOICE);
        await app.typeAndSubmit(app.named("projectSettings.manifest.splashDuration"), TOO_LONG_SPLASH_MS);
        expect(app.component(app.named("projectSettings.manifest.splashDurationProblems"), UiText).text.startsWith(`"splash.durationMs" must be a number of milliseconds`)).toBe(true);
        for (let typed = 0; typed < TOO_LONG_SPLASH_MS.length; typed++) await app.press(Key.Backspace);
        await app.typeAndSubmit(app.named("projectSettings.manifest.splashDuration"), SPLASH_MS);
        expect(app.component(app.named("projectSettings.manifest.splashDurationProblems"), UiText).text).toBe("");
        await pickSplashMode("credit");
        expect(app.component(app.named("projectSettings.manifest.splashDuration"), UiTextField).text).toBe(SPLASH_MS);
        await pickSplashMode("custom");
        await app.focus(app.named("projectSettings.manifest.splashSkippable"));
        await app.press(Key.Space);
        await app.settle();
        expect(app.component(app.named("projectSettings.manifest.splashSkippable"), UiToggle).on).toBe(false);
        await app.click(app.named("projectSettings.save"));
        await app.settle();
        expect(JSON.parse(files.text(MANIFEST_PATH) ?? "{}").splash).toEqual({image: SPLASH_IMAGE, durationMs: Number(SPLASH_MS), skippable: false});
        await pickSplashMode("off");
        await app.click(app.named("projectSettings.save"));
        await app.settle();
        expect(files.text(MANIFEST_PATH)).toBe(MANIFEST);
    });

    test("stepping the splash Mode dropdown with the arrow keys keeps focus on it through each rebuild", async () => {
        await app.focus(app.named("projectSettings.manifest.splashMode"));
        await app.press(Key.Down);
        await app.press(Key.Down);
        expect([focusedName(), splashModeShown(), shown("splashImage"), shown("splashText")]).toEqual(["projectSettings.manifest.splashMode", SPLASH_MODES.indexOf("custom"), true, true]);
        await app.press(Key.Up);
        expect([focusedName(), splashModeShown(), shown("splashImage"), shown("splashDuration")]).toEqual(["projectSettings.manifest.splashMode", SPLASH_MODES.indexOf("credit"), false, true]);
    });

    test("a reload from disk keeps the focused text field's caret and selection", async () => {
        await app.focus(app.named("projectSettings.manifest.name"));
        await app.press(Key.Home);
        await app.frame({type: "keyDown", key: Key.Right, repeat: false, ...SHIFT}, {type: "keyUp", key: Key.Right, ...SHIFT});
        await files.write(MANIFEST_PATH, REFORMATTED_MANIFEST);
        files.announce([MANIFEST_PATH]);
        await app.settle();
        const state = app.component(app.named("projectSettings.manifest.name"), UiTextFieldState);
        expect([focusedName(), state.anchorIndex, state.caretIndex]).toEqual(["projectSettings.manifest.name", 0, ONE_CHARACTER]);
    });

    test("Add Action keeps focus on the Add Action button of the rebuilt Input Map page", async () => {
        await showTab("inputMap");
        await app.focus(app.named("projectSettings.inputMap.addAction"));
        await app.press(Key.Enter);
        await app.settle();
        expect([focusedName(), app.component(app.named("projectSettings.inputMap.action1Name"), UiTextField).text]).toEqual(["projectSettings.inputMap.addAction", "newAction"]);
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

    test("the tabs mark unsaved changes and problems, and Ctrl+S saves once the problems are gone", async () => {
        const titles = (): string[] => [...app.component(app.named("projectSettings.tabs"), UiTabs).titles];
        const saveKeys = async (): Promise<void> => {
            await app.frame({type: "keyDown", key: Key.S, repeat: false, ...NO_MODIFIERS, ctrl: true});
            await app.settle();
        };
        expect(titles()).toEqual(["Manifest", "Input Map", "Render", "Network"]);
        await showTab("inputMap");
        const actionName = app.named("projectSettings.inputMap.action0Name");
        await app.typeAndSubmit(actionName, " ");
        await saveKeys();
        expect([titles()[1], files.text(INPUT_PATH)]).toEqual(["Input Map * !", INPUT_MAP]);
        await app.focus(app.named("projectSettings.save"));
        await app.typeAndSubmit(actionName, "leap");
        expect(titles()[1]).toBe("Input Map *");
        await saveKeys();
        expect([titles()[1], (files.text(INPUT_PATH) ?? "").includes("leap")]).toEqual(["Input Map", true]);
    });

    test("without a project server the Network tab says there is nowhere to keep the network play settings", async () => {
        await showTab("network");
        expect(app.shownTexts().some(text => text.startsWith(NETWORK_UNAVAILABLE_TEXT.slice(0, PREFIX_LENGTH)))).toBe(true);
    });
});

describe("the editor app's Network tab with a project server", () => {
    let app: DialogTestWorld;
    let saved: EditorSettings[];

    beforeEach(async () => {
        saved = [];
        const settings: EditorSettings = {network: {...DEFAULT_NETWORK_PLAY_SETTINGS, oneWayLatencyMs: SAVED_LATENCY_MS}};
        const services: ProjectServerServices = {
            path: "/repo/fixture",
            name: "Fixture",
            buildUnavailableReason: undefined,
            sharing: VISITOR,
            exportZip: () => Promise.resolve(new Uint8Array(0)),
        generate: () => Promise.reject(new Error("not used")),
            targetReport: () => Promise.reject(new Error("not used")),
            packageProject: () => Promise.reject(new Error("not used")),
            blueprintReport: () => Promise.reject(new Error("not used")),
            editorSettings: async () => settings,
            updateEditorSettings: async update => {
                saved.push(update);
                return {...settings, ...update};
            },
        };
        app = new DialogTestWorld(new MemoryPlatform(), [...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppProjectSettingsSystem, EditorAppChoicePromptSystem]);
        app.session.services = services;
        app.session.networkPlaySettings = new CachedNetworkPlaySettings(serverNetworkPlaySettings(services));
        const files = new MemoryProjectTree();
        await files.write(MANIFEST_PATH, MANIFEST);
        await app.openWorkspace(files);
        expect(app.project.commands.file.projectSettings.runAlone()).toBe(true);
        await app.settle();
        app.component(app.named("projectSettings.tabs"), UiTabs).active = PROJECT_SETTINGS_TABS.indexOf("network");
        await app.settle();
    });

    afterEach(() => app.dispose());

    test("shows the saved settings, names a bad value under its field and saves a valid client count through the server", async () => {
        expect(app.shownTexts().some(text => text.startsWith(CLIENT_COUNT_HINT.slice(0, PREFIX_LENGTH)))).toBe(true);
        expect(app.component(app.named("projectSettings.network.oneWayLatencyMs"), UiTextField).text).toBe(String(SAVED_LATENCY_MS));
        const clients = app.named("projectSettings.network.clientCount");
        await app.typeAndSubmit(clients, TOO_MANY_CLIENTS);
        expect(app.component(app.named("projectSettings.network.clientCountProblems"), UiText).text.startsWith("Clients is a whole number")).toBe(true);
        await app.press(Key.Backspace);
        await app.typeAndSubmit(clients, TWO_CLIENTS);
        expect(app.component(clients, UiTextField).text).toBe(TWO_CLIENTS);
        expect(app.component(app.named("projectSettings.network.clientCountProblems"), UiText).text).toBe("");
        await app.click(app.named("projectSettings.save"));
        await app.settle();
        expect(saved).toEqual([{network: {...DEFAULT_NETWORK_PLAY_SETTINGS, oneWayLatencyMs: SAVED_LATENCY_MS, clientCount: Number(TWO_CLIENTS)}}]);
    });
});
