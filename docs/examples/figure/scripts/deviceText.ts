import {Component, System} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {UiText} from "@jsengine/engine/ui";

const NAMES: Readonly<Record<InputDevice, string>> = {
    [InputDevice.Keyboard]: "keyboard or mouse",
    [InputDevice.Gamepad]: "gamepad",
    [InputDevice.Touch]: "touch",
};

export class DeviceText extends Component {
}

export class DeviceTextSystem extends System {
    private readonly _texts = this.createEntityQuery([DeviceText, UiText]);

    onUpdate(): void {
        const text = `Last used: ${NAMES[lastInputDeviceOf(this.world)]}`;
        this._texts.stream({write: {label: UiText}}).forEach(({label}) => {
            if (label.text !== text) label.text = text;
        });
    }
}
