import {System} from "../core/system";
import {Gamepads} from "./gamepads";
import {GamepadSettings} from "./gamepadSettings";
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
        resources.getOrCreate(Gamepads).beginFrame(resources.getOrCreate(Input).events, settings);
    }
}
