import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {System} from "../core/system";
import {GamepadSettings} from "./gamepadSettings";
import {Input} from "./input";
import {applyInputEvent, LastInputDevice} from "./lastInputDevice";

export class LastInputDeviceSystem extends System {
    private readonly defaultSettings = new GamepadSettings();

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.world.resources.getOrCreate(LastInputDevice);
        this.requireResourceForUpdate(Input);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const last = resources.get(LastInputDevice);
        const settings = resources.tryGet(GamepadSettings) ?? this.defaultSettings;
        for (const event of resources.get(Input).events) applyInputEvent(last, event, settings);
    }
}
