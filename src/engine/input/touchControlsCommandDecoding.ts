import {TOUCH_RECT_FIELDS} from "../ui/input/uiTouchTargets";
import type {HostCommandReader} from "../hostCommands/hostCommandReader";
import {CHROMIUM_GAMEPAD_BUTTON_LIMIT} from "./inputEvent";
import type {GamepadButton} from "./gamepadButton";
import {SHOW_LAYOUT_BUTTON_FIELDS, SHOW_LAYOUT_FIELDS, shownOfField, TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES} from "./touchControlsCommands";
import {isTouchGyroDirection, isTouchGyroMode} from "./touchControlsGyro";
import type {TouchGyroDirection, TouchGyroMode} from "./touchControlsGyro";
import {isTouchControlsPlacement} from "./touchControlsPlacement";
import type {TouchControlsPlacement} from "./touchControlsPlacement";
import {isTouchStickStyle} from "./touchControlsStickStyle";
import type {TouchStickStyle} from "./touchControlsStickStyle";
import {isTouchControlsVisibility} from "./touchControlsVisibility";
import type {TouchControlsVisibility} from "./touchControlsVisibility";

export interface TouchControlsLayoutButton {
    readonly button: GamepadButton;
    readonly label: string;
}

export interface TouchControlsGyroLayout {
    readonly mode: TouchGyroMode;
    readonly fullTiltDegrees: number;
    readonly deadzoneDegrees: number;
    readonly xDirection: TouchGyroDirection;
    readonly yDirection: TouchGyroDirection;
}

export interface TouchControlsLayout {
    readonly visibility: TouchControlsVisibility;
    readonly leftStick: boolean;
    readonly leftStickStyle: TouchStickStyle;
    readonly rightStick: boolean;
    readonly leftStickLabel: string;
    readonly rightStickLabel: string;
    readonly opacity: number;
    readonly gyro: TouchControlsGyroLayout;
    readonly placement: TouchControlsPlacement;
    readonly reservedCssPx: number;
    readonly buttons: readonly TouchControlsLayoutButton[];
}

export interface ScreenShare {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

export type TouchControlsCommand =
    | {readonly kind: "showLayout"; readonly layout: TouchControlsLayout}
    | {readonly kind: "remove"}
    | {readonly kind: "switchedFromTouch"}
    | {readonly kind: "recalibrateTilt"}
    | {readonly kind: "conceal"}
    | {readonly kind: "reveal"}
    | {readonly kind: "interfaceRects"; readonly rects: readonly ScreenShare[]};

const FIRST_BUTTON = 0;

function readButton(reader: HostCommandReader, start: number, decoder: TextDecoder): TouchControlsLayoutButton {
    const button = reader.field(start + SHOW_LAYOUT_BUTTON_FIELDS.button);
    if (!Number.isInteger(button) || button < FIRST_BUTTON || button >= CHROMIUM_GAMEPAD_BUTTON_LIMIT) throw new Error(`readTouchControlsCommand: ${button} is not a gamepad button`);
    return {button: button as GamepadButton, label: decoder.decode(reader.payload(start + SHOW_LAYOUT_BUTTON_FIELDS.labelPayload))};
}

function readGyroDirection(reader: HostCommandReader, field: number): TouchGyroDirection {
    const direction = reader.field(field);
    if (!isTouchGyroDirection(direction)) throw new Error(`readTouchControlsCommand: ${direction} is not a gyro direction`);
    return direction;
}

function readGyro(reader: HostCommandReader): TouchControlsGyroLayout {
    const mode = reader.field(SHOW_LAYOUT_FIELDS.gyroMode);
    if (!isTouchGyroMode(mode)) throw new Error(`readTouchControlsCommand: ${mode} is not a gyro mode`);
    return {
        mode,
        fullTiltDegrees: reader.field(SHOW_LAYOUT_FIELDS.gyroFullTiltDegrees),
        deadzoneDegrees: reader.field(SHOW_LAYOUT_FIELDS.gyroDeadzoneDegrees),
        xDirection: readGyroDirection(reader, SHOW_LAYOUT_FIELDS.gyroXDirection),
        yDirection: readGyroDirection(reader, SHOW_LAYOUT_FIELDS.gyroYDirection),
    };
}

function readInterfaceRects(reader: HostCommandReader): ScreenShare[] {
    return Array.from({length: Math.floor(reader.fieldCount / TOUCH_RECT_FIELDS)}, (_, index) => {
        const first = index * TOUCH_RECT_FIELDS;
        return {left: reader.field(first), top: reader.field(first + 1), width: reader.field(first + 2), height: reader.field(first + 3)};
    });
}

function readLayout(reader: HostCommandReader): TouchControlsLayout {
    const visibility = reader.field(SHOW_LAYOUT_FIELDS.visibility);
    if (!isTouchControlsVisibility(visibility)) throw new Error(`readTouchControlsCommand: ${visibility} is not a touch controls visibility`);
    const placement = reader.field(SHOW_LAYOUT_FIELDS.placement);
    if (!isTouchControlsPlacement(placement)) throw new Error(`readTouchControlsCommand: ${placement} is not a touch controls placement`);
    const leftStickStyle = reader.field(SHOW_LAYOUT_FIELDS.leftStickStyle);
    if (!isTouchStickStyle(leftStickStyle)) throw new Error(`readTouchControlsCommand: ${leftStickStyle} is not a touch stick style`);
    const buttonCount = reader.field(SHOW_LAYOUT_FIELDS.buttonCount);
    const decoder = new TextDecoder();
    const buttons: TouchControlsLayoutButton[] = [];
    for (let index = 0; index < buttonCount; index++) buttons.push(readButton(reader, SHOW_LAYOUT_FIELDS.firstButton + index * SHOW_LAYOUT_BUTTON_FIELDS.count, decoder));
    return {
        visibility,
        leftStick: shownOfField(reader.field(SHOW_LAYOUT_FIELDS.leftStick)),
        leftStickStyle,
        rightStick: shownOfField(reader.field(SHOW_LAYOUT_FIELDS.rightStick)),
        leftStickLabel: decoder.decode(reader.payload(SHOW_LAYOUT_FIELDS.leftStickLabelPayload)),
        rightStickLabel: decoder.decode(reader.payload(SHOW_LAYOUT_FIELDS.rightStickLabelPayload)),
        opacity: reader.field(SHOW_LAYOUT_FIELDS.opacity),
        gyro: readGyro(reader),
        placement,
        reservedCssPx: reader.field(SHOW_LAYOUT_FIELDS.reservedCssPx),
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
        case TOUCH_CONTROLS_OPCODES.switchedFromTouch:
            return {kind: "switchedFromTouch"};
        case TOUCH_CONTROLS_OPCODES.recalibrateTilt:
            return {kind: "recalibrateTilt"};
        case TOUCH_CONTROLS_OPCODES.conceal:
            return {kind: "conceal"};
        case TOUCH_CONTROLS_OPCODES.reveal:
            return {kind: "reveal"};
        case TOUCH_CONTROLS_OPCODES.interfaceRects:
            return {kind: "interfaceRects", rects: readInterfaceRects(reader)};
        default:
            throw new Error(`readTouchControlsCommand: ${reader.opcode} is not a touch controls opcode`);
    }
}
