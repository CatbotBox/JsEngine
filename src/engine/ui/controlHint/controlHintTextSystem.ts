import {NetworkRoles, System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core";
import {hintTextFor} from "../../input/deviceHint";
import {lastInputDeviceOf} from "../../input/lastInputDevice";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiText} from "../node/uiText";
import {ControlHintText} from "./controlHintText";

const HINT_ROWS = {read: {hint: ControlHintText}, write: {label: UiText}};

export class ControlHintTextSystem extends System {
    private readonly _hints = this.createEntityQuery([ControlHintText, UiText]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._hints);
    }

    onUpdate(): void {
        const device = lastInputDeviceOf(this.world);
        this._hints.stream(HINT_ROWS).consume(({hint, label}) => {
            const text = hintTextFor(hint, device);
            if (label.text === text) return Unchanged;
            label.text = text;
            return undefined;
        });
    }
}

export const CONTROL_HINT_SYSTEMS: readonly SystemCtor<System>[] = [ControlHintTextSystem];
