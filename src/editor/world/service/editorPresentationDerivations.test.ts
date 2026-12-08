import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import type {Entity} from "../../../engine/core";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import {UiButtonSystem} from "../../../engine/ui/controls/uiButtonSystem";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UI_BORDER_STYLES} from "../../../engine/ui/layout/flexStyle";
import {ask, byName, childrenOf, disposeEditorWorlds, editorWorld, FRAME_INTERVAL_MS} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const PANEL_PREFAB = "prefabs/panel.prefab.json";
const PANEL_SCENE = "scenes/panel.scene.json";
const MOVED_X = 2;
const FRAMES_BETWEEN_SAVES = 4;
const DRIVEN_BY_THE_TEST = false;
const BORDERED = UI_BORDER_STYLES.single;

const PANEL_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [
        {id: 1, name: "Panel", enabled: true, components: {UiLayout: {}, UiOffset: {x: 1, y: 1}}},
        {id: 2, name: "Button", enabled: true, components: {Parent: {entity: 1}, UiButton: {border: BORDERED}, UiText: {text: "GO"}}},
    ],
});

afterEach(disposeEditorWorlds);

function buttonWorld(): Harnessed {
    return editorWorld(world => {
        world.getOrCreateSystem(UiButtonSystem);
    }, {drivenFrames: DRIVEN_BY_THE_TEST});
}

function frames(harnessed: Harnessed, count: number): void {
    for (let frame = 0; frame < count; frame++) harnessed.frameAfter(FRAME_INTERVAL_MS);
}

function borderOf(harnessed: Harnessed, entity: Entity): string | undefined {
    return harnessed.world.entityManager.getComponent<UiBox>(entity, UiBox)?.border;
}

async function savedText(harnessed: Harnessed, sceneText: string): Promise<string> {
    const loaded = await ask(harnessed, {op: "loadScene", sceneText, path: PANEL_SCENE});
    return (await ask(harnessed, {op: "saveScene", scene: {id: loaded.sceneId, path: PANEL_SCENE}})).sceneText;
}

describe("presentation derived while editing", () => {
    test("a scene saved straight after loading matches one saved after frames, and saving it again changes nothing", async () => {
        const harnessed = buttonWorld();
        const straight = await savedText(harnessed, PANEL_TEXT);
        const loaded = await ask(harnessed, {op: "loadScene", sceneText: PANEL_TEXT, path: PANEL_SCENE});
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        const afterFrames = (await ask(harnessed, {op: "saveScene", scene: {id: loaded.sceneId, path: PANEL_SCENE}})).sceneText;
        expect(straight).toBe(afterFrames);
        expect(await savedText(harnessed, straight)).toBe(straight);
        expect(straight.includes(`"border": "${BORDERED}"`)).toBe(true);
    });

    test("a prefab instance holding a themed button lists only real edits as overrides, and reverting keeps the button's look", async () => {
        const harnessed = buttonWorld();
        const root = (await ask(harnessed, {op: "instantiateEntities", documentText: PANEL_TEXT, prefabSourcePath: PANEL_PREFAB})).roots[0];
        const button = childrenOf(harnessed.world, root)[0];
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        expect(borderOf(harnessed, button)).toBe(BORDERED);

        await ask(harnessed, {op: "setField", entity: root, typeName: "UiOffset", key: "x", value: MOVED_X});
        expect((await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides).toEqual(["/UiOffset.x"]);

        await ask(harnessed, {op: "revertPrefabInstance", entity: root});
        frames(harnessed, FRAMES_BETWEEN_SAVES);
        expect([(await ask(harnessed, {op: "getPrefabOverrides", entity: root})).overrides, borderOf(harnessed, button)]).toEqual([[], BORDERED]);
        expect(byName((await ask(harnessed, {op: "listEntities"})).entities, "Button")?.entity).toBe(button);
    });
});
