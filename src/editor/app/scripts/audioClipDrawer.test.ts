import {afterEach, beforeEach, describe, expect, MemoryHostCommandPlayer, MemoryPlatform, test} from "@jsengine/engine/testing";
import {AUDIO_CLIP_ASSET_TYPE_NAME, AUDIO_OPCODES} from "@jsengine/engine/audio";
import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiInteractable, UiText, UiTooltip} from "@jsengine/engine/ui";
import {PLAY_PREVIEW_GLYPH, STOP_PREVIEW_GLYPH} from "@jsengine/engine/ui/audio";
import {NO_CLIP_TOOLTIP, NO_SOUND_TOOLTIP} from "./audioPreviewButton";
import {AUDIO_PREVIEW_TEST_SYSTEMS, AudioTestPlayer} from "./audioTestPlayer";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const HORN = "Horn";
const HONK_PATH = "sounds/honk.wav";
const POP_PATH = "sounds/pop.wav";

interface ShownButton {
    readonly text: string;
    readonly disabled: boolean;
    readonly tooltip: string;
}

describe("an audio clip field in the Inspector", () => {
    let inspector: InspectorTestWorld;
    let horn: Entity;

    beforeEach(() => {
        inspector = new InspectorTestWorld(new MemoryPlatform(), AUDIO_PREVIEW_TEST_SYSTEMS);
        inspector.editorWorld.schemas.push(schema(HORN, [{key: "clip", kind: "asset", assetType: AUDIO_CLIP_ASSET_TYPE_NAME}]));
        inspector.editorWorld.assetTypes.push({name: AUDIO_CLIP_ASSET_TYPE_NAME, fileSuffixes: [".wav"], builtInPaths: [], dataAsset: false});
        for (const path of [HONK_PATH, POP_PATH]) inspector.files.texts.set(path, path);
    });

    afterEach(() => inspector.dispose());

    async function show(...clips: readonly SceneJsonValue[]): Promise<void> {
        const entities = clips.map((clip, index) => inspector.editorWorld.addInspected(`horn${index}`, [{typeName: HORN, fields: {clip}}]));
        horn = entities[0];
        await inspector.open();
        await inspector.select(...entities);
    }

    const button = (): Entity => inspector.entityNamed("inspector.Horn.clip.audioPreview");

    function shownButton(): ShownButton {
        return {
            text: inspector.component(button(), UiText).text,
            disabled: inspector.component(button(), UiInteractable).disabled,
            tooltip: inspector.component(button(), UiTooltip).text,
        };
    }

    test("the button beside the field plays the chosen clip and stops it; it changes nothing in the scene", async () => {
        const player = new AudioTestPlayer(inspector.world, new MemoryHostCommandPlayer());
        await show({path: HONK_PATH});
        expect([shownButton(), player.countOf(AUDIO_OPCODES.loadClip)]).toEqual([{text: PLAY_PREVIEW_GLYPH, disabled: false, tooltip: `Preview ${HONK_PATH}`}, 0]);
        await inspector.click(button());
        expect([shownButton(), player.countOf(AUDIO_OPCODES.play), player.countOf(AUDIO_OPCODES.loadClip)]).toEqual([{text: STOP_PREVIEW_GLYPH, disabled: false, tooltip: `Stop previewing ${HONK_PATH}`}, 1, 1]);
        await inspector.click(button());
        expect([shownButton().text, player.countOf(AUDIO_OPCODES.stop), inspector.workspace.undo.canUndo]).toEqual([PLAY_PREVIEW_GLYPH, 1, false]);
    });

    test("choosing another clip stops the preview, and the clip that is no longer previewed is unloaded", async () => {
        const player = new AudioTestPlayer(inspector.world, new MemoryHostCommandPlayer());
        await show({path: HONK_PATH});
        await inspector.click(button());
        const honk = player.lastClipOf(AUDIO_OPCODES.loadClip);
        player.decoded(honk, 1);
        inspector.editorWorld.setFieldOf(horn, HORN, "clip", {path: POP_PATH});
        await inspector.refreshFromWorld();
        await inspector.settle();
        expect([shownButton().tooltip, player.countOf(AUDIO_OPCODES.stop), player.lastClipOf(AUDIO_OPCODES.unloadClip)]).toEqual([`Preview ${POP_PATH}`, 1, honk]);
    });

    test("a clip that cannot be played says why", async () => {
        const player = new AudioTestPlayer(inspector.world, new MemoryHostCommandPlayer());
        await show({path: HONK_PATH});
        await inspector.click(button());
        player.failed(player.lastClipOf(AUDIO_OPCODES.loadClip), "not audio");
        await inspector.settle();
        expect(shownButton()).toEqual({text: PLAY_PREVIEW_GLYPH, disabled: false, tooltip: `Cannot preview ${HONK_PATH}: not audio`});
    });

    test("without one clip to play, or without sound, the button is off and says so", async () => {
        new AudioTestPlayer(inspector.world, new MemoryHostCommandPlayer());
        await show({path: HONK_PATH}, {path: POP_PATH});
        expect(shownButton()).toEqual({text: PLAY_PREVIEW_GLYPH, disabled: true, tooltip: NO_CLIP_TOOLTIP});
        const silent = new InspectorTestWorld(new MemoryPlatform(), AUDIO_PREVIEW_TEST_SYSTEMS);
        silent.editorWorld.schemas.push(...inspector.editorWorld.schemas.slice(-1));
        silent.editorWorld.assetTypes.push(...inspector.editorWorld.assetTypes.slice(-1));
        inspector.dispose();
        inspector = silent;
        await show({path: HONK_PATH});
        expect(shownButton()).toEqual({text: PLAY_PREVIEW_GLYPH, disabled: true, tooltip: NO_SOUND_TOOLTIP});
    });
});
