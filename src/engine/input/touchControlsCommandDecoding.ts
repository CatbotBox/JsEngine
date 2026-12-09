import type {HostCommandReader} from "../hostCommands/hostCommandReader";
import {CHROMIUM_GAMEPAD_BUTTON_LIMIT} from "./inputEvent";
import type {GamepadButton} from "./gamepadButton";
import {SHOW_LAYOUT_BUTTON_FIELDS, SHOW_LAYOUT_FIELDS, shownOfField, TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES} from "./touchControlsCommands";
import {isTouchControlsVisibility} from "./touchControlsVisibility";
import type {TouchControlsVisibility} from "./touchControlsVisibility";

export interface TouchControlsLayoutButton {
    readonly button: GamepadButton;
    readonly label: string;
}

export interface TouchControlsLayout {
    readonly visibility: TouchControlsVisibility;
    readonly leftStick: boolean;
    readonly rightStick: boolean;
    readonly opacity: number;
    readonly buttons: readonly TouchControlsLayoutButton[];
}

export type TouchControlsCommand =
    | {readonly kind: "showLayout"; readonly layout: TouchControlsLayout}
    | {readonly kind: "remove"};

const FIRST_BUTTON = 0;

function readButton(reader: HostCommandReader, start: number, decoder: TextDecoder): TouchControlsLayoutButton {
    const button = reader.field(start + SHOW_LAYOUT_BUTTON_FIELDS.button);
    if (!Number.isInteger(button) || button < FIRST_BUTTON || button >= CHROMIUM_GAMEPAD_BUTTON_LIMIT) throw new Error(`readTouchControlsCommand: ${button} is not a gamepad button`);
    return {button: button as GamepadButton, label: decoder.decode(reader.payload(start + SHOW_LAYOUT_BUTTON_FIELDS.labelPayload))};
}

function readLayout(reader: HostCommandReader): TouchControlsLayout {
    const visibility = reader.field(SHOW_LAYOUT_FIELDS.visibility);
    if (!isTouchControlsVisibility(visibility)) throw new Error(`readTouchControlsCommand: ${visibility} is not a touch controls visibility`);
    const buttonCount = reader.field(SHOW_LAYOUT_FIELDS.buttonCount);
    const decoder = new TextDecoder();
    const buttons: TouchControlsLayoutButton[] = [];
    for (let index = 0; index < buttonCount; index++) buttons.push(readButton(reader, SHOW_LAYOUT_FIELDS.firstButton + index * SHOW_LAYOUT_BUTTON_FIELDS.count, decoder));
    return {
        visibility,
        leftStick: shownOfField(reader.field(SHOW_LAYOUT_FIELDS.leftStick)),
        rightStick: shownOfField(reader.field(SHOW_LAYOUT_FIELDS.rightStick)),
        opacity: reader.field(SHOW_LAYOUT_FIELDS.opacity),
        buttons,
    };
}

export function readTouchControlsCommand(reader: HostCommandReader): TouchControlsCommand {
    if (reader.channel !== TOUCH_CONTROLS_CHANNEL_NAME) throw new Error(`readTouchControlsCommand: the record is on the "${reader.channel}" channel, not "${TOUCH_CONTROLS_CHANNEL_NAME}"`);
    switch (reader.opcode) {
        case TOUCH_CONTROLS_OPCODES.showLayout:
            return {kind: "showLayout", layout: readLayout(reader)};
        case TOUCH_CONTROLS_OPCODES.remove:
            return {kind: "remove"};
        default:
            throw new Error(`readTouchControlsCommand: ${reader.opcode} is not a touch controls opcode`);
    }
}
