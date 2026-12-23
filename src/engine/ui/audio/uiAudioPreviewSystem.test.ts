import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryHostCommandPlayer} from "../../testing/memoryHostCommandPlayer";
import {takePlayedAudioCommands} from "../../testing/playedAudioCommands";
import {centreOf, componentOf, createUiTestWorld, focusOn, pointerAt, stepWith, tapKey} from "../../testing/uiTestRig";
import {AudioClip} from "../../audio/audioClip";
import {AUDIO_CHANNEL_NAME, AUDIO_REPLY_OPCODES} from "../../audio/audioCommands";
import type {Entity, EntityManager, World} from "../../core";
import {HostCommands} from "../../hostCommands/hostCommands";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiInteractable} from "../input/uiInteractable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiLayout} from "../node/uiLayout";
import {UiText} from "../node/uiText";
import {PLAY_PREVIEW_GLYPH, STOP_PREVIEW_GLYPH, UiAudioPreview} from "./uiAudioPreview";
import {UiAudioPreviews} from "./uiAudioPreviews";
import {UI_AUDIO_PREVIEW_SYSTEMS} from "./uiAudioPreviewSystem";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const HALF_VOLUME = 0.5;
const POP_SECONDS = 1;

function clipNamed(name: string): AudioClip {
    return new AudioClip(`sounds/${name}.wav`, new Uint8Array([1]));
}

describe("UiAudioPreviewSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;
    let player: MemoryHostCommandPlayer;

    function preview(clip: AudioClip | undefined, fields: Partial<UiAudioPreview> = {}): Entity {
        const button = entityManager.createEntity("preview", [Object.assign(new UiAudioPreview(), {clip, ...fields}), new Parent(root)]);
        const siblings = componentOf(entityManager, root, Children);
        siblings.addChild(button);
        world.step();
        return button;
    }

    function click(button: Entity, pointerButton: PointerButton = PointerButton.Left): void {
        const [x, y] = centreOf(entityManager, button);
        stepWith(world, [pointerAt("pointerDown", x, y, pointerButton), pointerAt("pointerUp", x, y, pointerButton)]);
    }

    function report(opcode: number, ...fields: number[]): void {
        world.resources.get(HostCommands).receive({channel: AUDIO_CHANNEL_NAME, opcode, fields});
        world.step();
    }

    function textOf(button: Entity): string {
        return componentOf(entityManager, button, UiText).text;
    }

    function played(): string[] {
        return takePlayedAudioCommands(player).map(command => {
            const {kind, voice} = command as {readonly kind: string, readonly voice?: number};
            return voice === undefined ? kind : `${kind} ${voice}`;
        }).filter(text => text !== "setBusGain");
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_AUDIO_PREVIEW_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        player = new MemoryHostCommandPlayer();
        world.resources.getOrCreate(HostCommands).player = player;
        root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"}), new Children()]);
        world.step();
    });

    test("a click plays the clip and turns the button into stop; the next click stops it", () => {
        const button = preview(clipNamed("pop"));
        expect(textOf(button)).toBe(PLAY_PREVIEW_GLYPH);
        click(button);
        expect([played(), textOf(button)]).toEqual([["loadClip", "play 1"], STOP_PREVIEW_GLYPH]);
        click(button);
        expect([played(), textOf(button)]).toEqual([["stop 1"], PLAY_PREVIEW_GLYPH]);
    });

    test("the button turns back into play when the clip has ended", () => {
        const button = preview(clipNamed("pop"));
        click(button);
        report(AUDIO_REPLY_OPCODES.clipDecoded, 1, POP_SECONDS);
        expect(textOf(button)).toBe(STOP_PREVIEW_GLYPH);
        report(AUDIO_REPLY_OPCODES.voiceEnded, 1);
        expect(textOf(button)).toBe(PLAY_PREVIEW_GLYPH);
    });

    test("only one preview plays at a time, and every button of the playing clip shows stop", () => {
        const pop = clipNamed("pop"), first = preview(pop), same = preview(pop), other = preview(clipNamed("hum"));
        click(first);
        played();
        expect([first, same, other].map(textOf)).toEqual([STOP_PREVIEW_GLYPH, STOP_PREVIEW_GLYPH, PLAY_PREVIEW_GLYPH]);
        click(other);
        expect(played()).toEqual(["stop 1", "loadClip", "play 2"]);
        expect([first, same, other].map(textOf)).toEqual([PLAY_PREVIEW_GLYPH, PLAY_PREVIEW_GLYPH, STOP_PREVIEW_GLYPH]);
    });

    test("the preview stops when its button goes away or gets another clip", () => {
        const button = preview(clipNamed("pop"));
        click(button);
        entityManager.addComponent(button, Object.assign(componentOf(entityManager, button, UiAudioPreview), {clip: clipNamed("hum")}));
        world.step();
        expect([played(), textOf(button)]).toEqual([["loadClip", "play 1", "stop 1"], PLAY_PREVIEW_GLYPH]);
        click(button);
        entityManager.destroyEntity(button);
        world.step();
        expect(played()).toEqual(["loadClip", "play 2", "stop 2"]);
    });

    test("Enter on the focused button previews it; a right click, a disabled button and one without a clip do nothing", () => {
        const button = preview(clipNamed("pop"), {volume: HALF_VOLUME}), empty = preview(undefined);
        click(button, PointerButton.Right);
        click(empty);
        componentOf(entityManager, button, UiInteractable).disabled = true;
        click(button);
        expect(played()).toEqual([]);
        componentOf(entityManager, button, UiInteractable).disabled = false;
        focusOn(world, button);
        stepWith(world, tapKey(Key.Enter));
        expect(played()).toEqual(["loadClip", "play 1"]);
    });

    test("a clip that cannot be played shows as failed until it is tried again; without a sound player previews are unavailable", () => {
        const pop = clipNamed("pop"), button = preview(pop), previews = world.resources.get(UiAudioPreviews);
        click(button);
        report(AUDIO_REPLY_OPCODES.clipFailed, 1);
        expect([previews.stateOf(world, pop), textOf(button)]).toEqual(["failed", PLAY_PREVIEW_GLYPH]);
        click(button);
        expect(previews.stateOf(world, pop)).toBe("loading");
        world.resources.get(HostCommands).player = undefined;
        expect(previews.stateOf(world, pop)).toBe("unavailable");
    });
});
