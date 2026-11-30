import {System} from "../core/system";
import {applyGamepadActions} from "./gamepadActions";
import {Gamepads} from "./gamepads";
import {GamepadLayouts} from "./gamepadLayouts";
import {GamepadSettings} from "./gamepadSettings";
import {GamepadStickRepeats} from "./gamepadStickRepeats";
import {Input} from "./input";

const AFTER_INPUT_BEFORE_GAME_PRIORITY = -1e308;

export class GamepadInputSystem extends System {
    private readonly defaultSettings = new GamepadSettings();

    override priority(): number {
        return AFTER_INPUT_BEFORE_GAME_PRIORITY;
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const settings = resources.tryGet(GamepadSettings) ?? this.defaultSettings;
        const input = resources.getOrCreate(Input);
        const gamepads = resources.getOrCreate(Gamepads);
        const stickRepeats = resources.getOrCreate(GamepadStickRepeats);
        stickRepeats.beginFrame();
        gamepads.beginFrame(input.events, settings, resources.tryGet(GamepadLayouts));
        applyGamepadActions(input, gamepads, stickRepeats, settings, this.world.time.deltaTimeMs);
    }
}
