import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {GamepadSettings, Input} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";

export const SwarmInputDevice = {
    Keys: "keys",
    Pad: "pad",
} as const;

export type SwarmInputDevice = typeof SwarmInputDevice[keyof typeof SwarmInputDevice];

const POINTER_MOVE_THRESHOLD_UNITS = 1;

export class LastInputDevice extends Resource {
    public device: SwarmInputDevice = SwarmInputDevice.Keys;
    public pointerAnchorX: number | undefined = undefined;
    public pointerAnchorY: number | undefined = undefined;
}

export function lastInputDeviceOf(world: World): SwarmInputDevice {
    return world.resources.tryGet(LastInputDevice)?.device ?? SwarmInputDevice.Keys;
}

function anchorPointer(last: LastInputDevice, x: number, y: number): void {
    last.pointerAnchorX = x;
    last.pointerAnchorY = y;
}

function pointerMovedFar(last: LastInputDevice, x: number, y: number): boolean {
    if (last.pointerAnchorX === undefined || last.pointerAnchorY === undefined) return false;
    return Math.hypot(x - last.pointerAnchorX, y - last.pointerAnchorY) >= POINTER_MOVE_THRESHOLD_UNITS;
}

export function applyInputEvent(last: LastInputDevice, event: InputEvent, settings: GamepadSettings): void {
    switch (event.type) {
        case "keyDown":
            last.device = SwarmInputDevice.Keys;
            return;
        case "pointerDown":
            last.device = SwarmInputDevice.Keys;
            anchorPointer(last, event.x, event.y);
            return;
        case "pointerMove":
            if (last.device === SwarmInputDevice.Pad && !pointerMovedFar(last, event.x, event.y)) {
                if (last.pointerAnchorX === undefined) anchorPointer(last, event.x, event.y);
                return;
            }
            last.device = SwarmInputDevice.Keys;
            anchorPointer(last, event.x, event.y);
            return;
        case "gamepadButton":
            if (event.pressed || event.value > settings.triggerDeadzone) last.device = SwarmInputDevice.Pad;
            return;
        case "gamepadAxis":
            if (Math.abs(event.value) > settings.stickDeadzone) last.device = SwarmInputDevice.Pad;
            return;
        default:
            return;
    }
}

export class LastInputDeviceSystem extends System {
    private readonly _defaultSettings = new GamepadSettings();

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(LastInputDevice);
        this.requireResourceForUpdate(Input);
    }

    onUpdate(): void {
        const last = this.world.resources.get(LastInputDevice);
        const settings = this.world.resources.tryGet(GamepadSettings) ?? this._defaultSettings;
        for (const event of this.world.resources.get(Input).events) applyInputEvent(last, event, settings);
    }
}
