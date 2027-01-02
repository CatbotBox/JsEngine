import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {UiTouchTargets} from "../ui/input/uiTouchTargets";
import {HostCommands} from "../hostCommands/hostCommands";
import {GamepadButton} from "./gamepadButton";
import {GamepadSettings} from "./gamepadSettings";
import {Input} from "./input";
import {InputSystem} from "./inputSystem";
import {DEFAULT_TOUCH_CONTROLS_OPACITY, TouchControls} from "./touchControls";
import {fieldOfShown, TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES} from "./touchControlsCommands";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroMode} from "./touchControlsGyro";
import {TouchControlsInputWatch} from "./touchControlsInputWatch";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "./touchControlsPlacement";
import {TouchStickStyle} from "./touchControlsStickStyle";
import {TouchControlsVisibility} from "./touchControlsVisibility";

const NO_TARGETS_SENT = 0;

class SentButton {
    public constructor(public readonly button: GamepadButton, public readonly label: string) {
    }
}

class SentTouchControls {
    public visibility = TouchControlsVisibility.Auto;
    public leftStick = false;
    public leftStickStyle = TouchStickStyle.Stick;
    public rightStick = false;
    public leftStickLabel = "";
    public rightStickLabel = "";
    public opacity = DEFAULT_TOUCH_CONTROLS_OPACITY;
    public gyroMode = TouchGyroMode.Off;
    public gyroFullTiltDegrees = DEFAULT_GYRO_FULL_TILT_DEGREES;
    public gyroDeadzoneDegrees = DEFAULT_GYRO_DEADZONE_DEGREES;
    public gyroXDirection = TouchGyroDirection.Normal;
    public gyroYDirection = TouchGyroDirection.Normal;
    public placement = TouchControlsPlacement.Overlay;
    public reservedCssPx = FIT_RESERVED_TO_CONTROLS;
    public readonly buttons: SentButton[] = [];

    public matches(controls: TouchControls): boolean {
        if (controls.visibility !== this.visibility || controls.leftStick !== this.leftStick || controls.leftStickStyle !== this.leftStickStyle || controls.rightStick !== this.rightStick
            || controls.leftStickLabel !== this.leftStickLabel || controls.rightStickLabel !== this.rightStickLabel
            || controls.opacity !== this.opacity || controls.buttons.length !== this.buttons.length || !this.gyroMatches(controls) || !this.placementMatches(controls)) return false;
        for (let index = 0; index < this.buttons.length; index++) {
            const sent = this.buttons[index], current = controls.buttons[index];
            if (sent.button !== current.button || sent.label !== current.label) return false;
        }
        return true;
    }

    private gyroMatches(controls: TouchControls): boolean {
        return controls.gyroMode === this.gyroMode && controls.gyroFullTiltDegrees === this.gyroFullTiltDegrees
            && controls.gyroDeadzoneDegrees === this.gyroDeadzoneDegrees && controls.gyroXDirection === this.gyroXDirection
            && controls.gyroYDirection === this.gyroYDirection;
    }

    private placementMatches(controls: TouchControls): boolean {
        return controls.placement === this.placement && controls.reservedCssPx === this.reservedCssPx;
    }

    public copyFrom(controls: TouchControls): void {
        this.visibility = controls.visibility;
        this.leftStick = controls.leftStick;
        this.leftStickStyle = controls.leftStickStyle;
        this.rightStick = controls.rightStick;
        this.leftStickLabel = controls.leftStickLabel;
        this.rightStickLabel = controls.rightStickLabel;
        this.opacity = controls.opacity;
        this.gyroMode = controls.gyroMode;
        this.gyroFullTiltDegrees = controls.gyroFullTiltDegrees;
        this.gyroDeadzoneDegrees = controls.gyroDeadzoneDegrees;
        this.gyroXDirection = controls.gyroXDirection;
        this.gyroYDirection = controls.gyroYDirection;
        this.placement = controls.placement;
        this.reservedCssPx = controls.reservedCssPx;
        this.buttons.length = 0;
        for (const button of controls.buttons) this.buttons.push(new SentButton(button.button, button.label));
    }
}

export class TouchControlsSystem extends System {
    private readonly sent = new SentTouchControls();
    private readonly encoder = new TextEncoder();
    private readonly inputWatch = new TouchControlsInputWatch();
    private readonly defaultGamepadSettings = new GamepadSettings();
    private layoutSent = false;
    private sentRecalibrations = 0;
    private sentConcealed = false;
    private sentTargetsVersion = NO_TARGETS_SENT;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup];
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const commands = resources.getOrCreate(HostCommands);
        if (commands.player === undefined) return;
        const controls = resources.tryGet(TouchControls);
        if (controls === undefined) {
            if (this.layoutSent) this.sendRemove(commands);
            return;
        }
        if (!this.layoutSent) {
            this.sentRecalibrations = controls.tiltRecalibrations;
            this.sentConcealed = false;
            this.sentTargetsVersion = NO_TARGETS_SENT;
        }
        if (!this.layoutSent || !this.sent.matches(controls)) this.sendLayout(commands, controls);
        if (controls.tiltRecalibrations !== this.sentRecalibrations) this.sendRecalibrateTilt(commands, controls);
        if (controls.concealed !== this.sentConcealed) this.sendConcealment(commands, controls);
        const targets = resources.tryGet(UiTouchTargets);
        if (targets !== undefined && targets.version !== this.sentTargetsVersion) this.sendInterfaceRects(commands, targets);
        if (this.watchedSwitchFromTouch() && controls.visibility === TouchControlsVisibility.Auto) this.sendSwitchedFromTouch(commands);
    }

    private watchedSwitchFromTouch(): boolean {
        const resources = this.world.resources;
        const input = resources.tryGet(Input);
        if (input === undefined) return false;
        const settings = resources.tryGet(GamepadSettings) ?? this.defaultGamepadSettings;
        for (const event of input.events) this.inputWatch.watch(event, settings);
        return this.inputWatch.takeSwitchedFromTouch();
    }

    private sendSwitchedFromTouch(commands: HostCommands): void {
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.switchedFromTouch);
    }

    private sendRecalibrateTilt(commands: HostCommands, controls: TouchControls): void {
        this.sentRecalibrations = controls.tiltRecalibrations;
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.recalibrateTilt);
    }

    private sendConcealment(commands: HostCommands, controls: TouchControls): void {
        this.sentConcealed = controls.concealed;
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), controls.concealed ? TOUCH_CONTROLS_OPCODES.conceal : TOUCH_CONTROLS_OPCODES.reveal);
    }

    private sendInterfaceRects(commands: HostCommands, {rects, version}: UiTouchTargets): void {
        this.sentTargetsVersion = version;
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.interfaceRects);
        for (const value of rects) commands.pushField(value);
    }

    private sendRemove(commands: HostCommands): void {
        this.layoutSent = false;
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.remove);
    }

    private sendLayout(commands: HostCommands, controls: TouchControls): void {
        this.layoutSent = true;
        this.sent.copyFrom(controls);
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.showLayout);
        commands.pushField(controls.visibility);
        commands.pushField(fieldOfShown(controls.leftStick));
        commands.pushField(fieldOfShown(controls.rightStick));
        commands.pushField(controls.opacity);
        commands.pushField(controls.gyroMode);
        commands.pushField(controls.gyroFullTiltDegrees);
        commands.pushField(controls.gyroDeadzoneDegrees);
        commands.pushField(controls.gyroXDirection);
        commands.pushField(controls.gyroYDirection);
        commands.pushField(controls.placement);
        commands.pushField(controls.reservedCssPx);
        commands.pushField(controls.leftStickStyle);
        commands.pushPayload(this.labelBytes(controls.leftStickLabel));
        commands.pushPayload(this.labelBytes(controls.rightStickLabel));
        commands.pushField(controls.buttons.length);
        for (const button of controls.buttons) {
            commands.pushField(button.button);
            commands.pushPayload(this.labelBytes(button.label));
        }
    }

    private labelBytes(label: string): ArrayBuffer {
        const encoded = this.encoder.encode(label);
        return encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
    }
}
