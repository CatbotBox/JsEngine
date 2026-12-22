import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {ANY_PAD, GamepadButton, Gamepads, Input} from "@jsengine/engine/input";
import type {Key} from "@jsengine/engine/input";
import {closeUiModal, UiModal, UiText, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {ControlDevice, PAD_BUTTONS, padCodeOf} from "../../../input/controls/controlCodes";
import type {ControlCode} from "../../../input/controls/controlCodes";
import {SwarmControlPrompt} from "./controlsComponents";
import {openControlPrompt} from "./controlsOpening";

export interface CaptureTarget {
    readonly action: string;
    readonly device: ControlDevice;
}

const CANCEL_BUTTONS: Readonly<Record<ControlDevice, GamepadButton>> = {
    [ControlDevice.Key]: GamepadButton.East,
    [ControlDevice.Pad]: GamepadButton.Select,
};

export class ControlCapture {
    private _target: CaptureTarget | undefined = undefined;
    private _prompt: Entity = NULL_ENTITY;
    private _capturedKey: Key | undefined = undefined;

    public constructor(private readonly _world: World) {
    }

    public get target(): CaptureTarget | undefined {
        return this._target;
    }

    public begin(target: CaptureTarget): void {
        this._target = target;
        this._prompt = openControlPrompt(this._world);
    }

    public end(): void {
        if (this._target !== undefined) closeUiModal(this._world, this._prompt, WITHOUT_CANCEL);
        this._target = undefined;
        this._prompt = NULL_ENTITY;
    }

    public wasDismissed(): boolean {
        const entityManager = this._world.entityManager;
        if (!entityManager.exists(this._prompt)) return true;
        return entityManager.getComponent<UiModal>(this._prompt, UiModal)?.closing !== false || this.padPressed(CANCEL_BUTTONS[this._target!.device]);
    }

    public showPrompt(text: string): void {
        const entityManager = this._world.entityManager;
        const label = entityManager.getComponent<UiText>(entityManager.getComponent<SwarmControlPrompt>(this._prompt, SwarmControlPrompt)?.text ?? NULL_ENTITY, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    public pressedCode(): ControlCode | undefined {
        if (this._target!.device === ControlDevice.Key) return this.pressedKey();
        const button = PAD_BUTTONS.find(each => this.padPressed(each));
        return button === undefined ? undefined : padCodeOf(button);
    }

    public isHeldCapture(key: Key): boolean {
        return key === this._capturedKey;
    }

    public forgetReleasedKey(): void {
        for (const event of this._world.resources.get(Input).events) if (event.type === "keyUp" && event.key === this._capturedKey) this._capturedKey = undefined;
    }

    private pressedKey(): Key | undefined {
        for (const event of this._world.resources.get(Input).events) {
            if (event.type !== "keyDown" || event.repeat || event.ctrl || event.alt || event.meta) continue;
            this._capturedKey = event.key;
            return event.key;
        }
        return undefined;
    }

    private padPressed(button: GamepadButton): boolean {
        return this._world.resources.tryGet(Gamepads)?.buttonPressed(ANY_PAD, button) === true;
    }
}
