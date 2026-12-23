import {NULL_ENTITY} from "../core";
import type {Component, ComponentCtor, Entity, World} from "../core";
import {HOST_WINDOW_SYSTEMS} from "../hostWindow/hostWindowSystems";
import type {InputEvent} from "../input/inputEvent";
import {GamepadButton} from "../input/gamepadButton";
import {GAMEPAD_SYSTEMS} from "../input/gamepadSystems";
import {Key} from "../input/key";
import {prefabSpawnerOf} from "../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../scene/sceneAssets";
import {engineRegistry} from "../testing/engineRegistry";
import {describe, expect, test} from "../testing/harness";
import {keyDown, padConnected, padDown} from "../testing/inputEvents";
import {centreOf, clickAt, componentOf, createUiTestWorld, focusOn, stepWith, tapKey, typeText} from "../testing/uiTestRig";
import {UI_BUTTON_SYSTEMS} from "../ui/controls/uiButtonSystem";
import {UiSlider} from "../ui/controls/uiSlider";
import {UiToggle} from "../ui/controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../ui/controls/uiToggleSystem";
import {MenuCue, MenuCues} from "../ui/gameMenu/menuCues";
import {UI_DROPDOWN_SYSTEMS} from "../ui/dropdown/uiDropdownSystem";
import {UiFocus} from "../ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../ui/input/uiInputSystems";
import {UI_NUMBER_FIELD_SYSTEMS} from "../ui/fields/uiNumberFieldSystem";
import {UiText} from "../ui/node/uiText";
import {UI_POPUP_SYSTEMS} from "../ui/popup/uiPopupDismissSystem";
import {popupContaining} from "../ui/popup/uiPopupScope";
import {UiTextField} from "../ui/textField/uiTextField";
import {GameSettings} from "./gameSettings";
import {GAME_SETTINGS_SYSTEMS} from "./gameSettingsSystems";
import {LOUDEST, savedSettingsIn, settingsMenuPrefab, startWithSettings} from "./settingsTestRig";
import type {Tuning} from "./settingsTestRig";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const SETTLE_FRAMES = 3;
const REPEATED = true;
const NOTHING_FIRST = (): void => undefined;

class SettingsPage {
    public readonly world: World;
    public readonly tuning: Tuning;
    private readonly entities: readonly Entity[];
    private readonly cues: MenuCues;

    public constructor(beforeFirstFrame: (world: World) => void = NOTHING_FIRST) {
        const {world, entityManager} = createUiTestWorld([...HOST_WINDOW_SYSTEMS, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS, ...GAMEPAD_SYSTEMS, ...GAME_SETTINGS_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT);
        this.world = world;
        this.tuning = startWithSettings(world);
        this.cues = world.resources.getOrCreate(MenuCues);
        this.entities = prefabSpawnerOf(world, engineRegistry(), platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate})).spawn(entityManager, settingsMenuPrefab()).entities;
        beforeFirstFrame(world);
        this.settle();
    }

    public settle(): this {
        for (let frame = 0; frame < SETTLE_FRAMES; frame++) this.world.step();
        this.cues.take();
        return this;
    }

    public named(name: string): Entity {
        return this.entities.find(entity => this.world.entityManager.nameOf(entity) === name)!;
    }

    public part<T extends Component>(name: string, type: ComponentCtor<T>): T {
        return componentOf(this.world.entityManager, this.named(name), type as new () => T);
    }

    public focus(name: string): this {
        focusOn(this.world, this.named(name));
        return this.settle();
    }

    public cuesAfter(events: readonly InputEvent[]): readonly MenuCue[] {
        stepWith(this.world, events);
        const cues = this.cues.take();
        this.settle();
        return cues;
    }

    public click(name: string): readonly MenuCue[] {
        return this.cuesAfter(clickAt(...centreOf(this.world.entityManager, this.named(name))));
    }
}

describe("SettingRowsSystem", () => {
    test("every widget shows its setting, with the row's limits and texts", () => {
        const page = new SettingsPage(), {min, max, step, value} = page.part("volume.value", UiSlider);
        expect([min, max, step, value, page.part("volume.value", UiText).text]).toEqual([0, LOUDEST, 0.25, 0.5, "x0.50"]);
        expect([page.part("shake.value", UiToggle).on, page.part("shake.value", UiText).text]).toEqual([true, "Full"]);
        expect([page.part("pilot.value", UiTextField).text, page.part("seed.value", UiTextField).text]).toEqual(["ACE", ""]);
        page.tuning.volume = LOUDEST;
        page.settle();
        expect(page.part("volume.value", UiSlider).value).toBe(LOUDEST);
    });

    test("left and right change the focused row, also while held, and are denied at the end of its range", () => {
        const page = new SettingsPage().focus("volume.label");
        expect([page.cuesAfter(tapKey(Key.Right)), page.cuesAfter([keyDown(Key.Right, REPEATED)]), page.tuning.volume]).toEqual([[MenuCue.Move], [MenuCue.Move], LOUDEST]);
        expect([page.cuesAfter(tapKey(Key.Right)), page.tuning.volume]).toEqual([[MenuCue.Denied], LOUDEST]);
        page.focus("glyphs.label");
        expect([page.cuesAfter(tapKey(Key.Right)), page.tuning.glyphs, page.cuesAfter(tapKey(Key.Right))]).toEqual([[MenuCue.Move], "smooth", [MenuCue.Denied]]);
        page.focus("shake.label");
        expect([page.cuesAfter(tapKey(Key.Left)), page.tuning.shake]).toEqual([[MenuCue.Move], false]);
        expect(savedSettingsIn(page.world)).toEqual({volume: LOUDEST, glyphs: "smooth", shake: false});
    });

    test("confirming or clicking a switch's label flips it and leaves the sound to the menu's button", () => {
        const page = new SettingsPage().focus("shake.label");
        expect([page.cuesAfter(tapKey(Key.Enter)), page.tuning.shake]).toEqual([[], false]);
        expect([page.click("shake.label"), page.tuning.shake]).toEqual([[], true]);
        expect([page.click("volume.label"), page.tuning.volume]).toEqual([[], 0.5]);
    });

    test("a changed widget changes its setting once", () => {
        const page = new SettingsPage();
        expect([page.click("shake.value"), page.tuning.shake, page.part("shake.value", UiText).text]).toEqual([[MenuCue.Move], false, "Off"]);
    });

    test("typed text is taken when it fits the row, and put back when it doesn't", () => {
        const page = new SettingsPage().focus("seed.value");
        page.cuesAfter([...typeText("42"), ...tapKey(Key.Enter)]);
        expect([page.tuning.seed, page.part("seed.value", UiTextField).text]).toEqual([42, "42"]);
        page.cuesAfter([...typeText("0"), ...tapKey(Key.Enter)]);
        expect([page.tuning.seed, page.part("seed.value", UiTextField).text]).toEqual([42, "42"]);
    });

    test("Enter opens a choice's list, chooses in it and leaves it closed", () => {
        const page = new SettingsPage().focus("glyphs.value"), listShown = () => popupContaining(page.world, page.world.resources.get(UiFocus).focused) !== NULL_ENTITY;
        page.cuesAfter(tapKey(Key.Enter));
        expect(listShown()).toBe(true);
        page.cuesAfter(tapKey(Key.Down));
        expect([page.cuesAfter(tapKey(Key.Enter)), listShown(), page.tuning.glyphs]).toEqual([[MenuCue.Move], false, "smooth"]);
    });

    test("a pad steps a number field from what was typed into it", () => {
        const page = new SettingsPage().focus("lives.value");
        expect([page.cuesAfter([...typeText("7"), padConnected(), padDown(GamepadButton.DPadRight)]), page.tuning.lives]).toEqual([[MenuCue.Move], 8]);
    });

    test("rows shown before the game has set up its settings wait one frame for them, then say what is missing", () => {
        const page = new SettingsPage(world => {
            const settings = world.resources.get(GameSettings);
            world.resources.remove(GameSettings);
            world.step();
            world.resources.insert(settings);
        });
        expect(page.part("volume.value", UiSlider).value).toBe(0.5);
        expect(() => new SettingsPage(world => void world.resources.remove(GameSettings))).toThrow("call useGameSettings");
    });

    test("the fullscreen row only shows where the host can switch", () => {
        const page = new SettingsPage(), shown = () => page.world.entityManager.isEnabled(page.named("display.fullscreen"));
        expect(shown()).toBe(false);
        page.cuesAfter([{type: "windowState", fullscreen: true, fullscreenSwitchable: true, fullscreenNeedsPlayerAction: false}]);
        expect(shown()).toBe(true);
    });
});
