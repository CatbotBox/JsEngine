import type {TouchControlsGyroLayout} from "../../engine/input/touchControlsCommandDecoding";
import type {DomConsumable} from "./domInputEvents";
import type {TouchOrientationSensor, TouchOverlayElement, TouchOverlayPage, TouchPointerEvent} from "./touchControlsDom";
import {TOUCH_CONTROLS_CLASSES} from "./touchControlsStyle";
import type {StickDeflection} from "./touchStick";
import {TiltCalibration} from "./touchTilt";
import type {TiltReading} from "./touchTilt";

export enum TiltPermission {
    Unasked,
    Granted,
    Denied,
}

export class TiltPermissionState {
    public value = TiltPermission.Unasked;
}

export interface TiltToggleListener {
    tiltTouched(): void;
    tiltToggled(): void;
    tilted(deflection: StickDeflection): void;
    tiltStopped(): void;
}

export const TILT_LABEL = "TILT";
export const TILT_ON_LABEL = "TILT ON";
export const TILT_BLOCKED_LABEL = "TILT BLOCKED";
export const NO_TILT_READINGS_LABEL = "NO SENSOR";

const GRANTED = "granted";
const TOUCH_POINTER_TYPE = "touch";
const CENTERED = 0;
const SWITCHED_ON = true;
const SWITCHED_OFF = false;

function consume(event: DomConsumable): void {
    event.preventDefault();
    event.stopPropagation();
}

export class TouchTiltToggle<E extends TouchOverlayElement> {
    public readonly element: E;
    private active = false;
    private disposed = false;
    private requestGeneration = 0;
    private readonly calibration = new TiltCalibration();
    private readonly deflection: StickDeflection = {x: CENTERED, y: CENTERED};

    public constructor(
        private readonly page: TouchOverlayPage<E>,
        private readonly sensor: TouchOrientationSensor,
        private readonly gyro: TouchControlsGyroLayout,
        private readonly permission: TiltPermissionState,
        private readonly listener: TiltToggleListener,
    ) {
        const element = page.createElement();
        element.className = TOUCH_CONTROLS_CLASSES.tilt;
        element.textContent = permission.value === TiltPermission.Denied ? TILT_BLOCKED_LABEL : TILT_LABEL;
        element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, permission.value === TiltPermission.Denied);
        element.addEventListener("pointerdown", this.onPointerDown);
        element.addEventListener("pointerup", this.onPointerUp);
        element.addEventListener("touchend", this.onTouchEnd);
        this.element = element;
    }

    public recalibrate(): void {
        this.calibration.reset();
    }

    public dispose(): void {
        this.disposed = true;
        this.requestGeneration++;
        this.stop();
        this.element.removeEventListener("pointerdown", this.onPointerDown);
        this.element.removeEventListener("pointerup", this.onPointerUp);
        this.element.removeEventListener("touchend", this.onTouchEnd);
    }

    private readonly onPointerDown = (event: TouchPointerEvent): void => {
        consume(event);
        this.listener.tiltTouched();
    };

    private readonly onPointerUp = (event: TouchPointerEvent): void => {
        if (event.pointerType === TOUCH_POINTER_TYPE) return;
        consume(event);
        this.toggle();
    };

    private readonly onTouchEnd = (event: DomConsumable): void => {
        consume(event);
        this.toggle();
    };

    private toggle(): void {
        if (this.active) this.stop();
        else this.switchOn();
        this.listener.tiltToggled();
    }

    private switchOn(): void {
        if (this.permission.value === TiltPermission.Denied) return;
        if (this.sensor.requestPermission === undefined || this.permission.value === TiltPermission.Granted) {
            this.start();
            return;
        }
        const generation = ++this.requestGeneration;
        let answer: Promise<string>;
        try {
            answer = this.sensor.requestPermission();
        } catch {
            this.showBlocked();
            return;
        }
        answer.then(result => this.answered(generation, result), () => this.showBlocked());
    }

    private answered(generation: number, result: string): void {
        if (result !== GRANTED) {
            this.permission.value = TiltPermission.Denied;
            this.showBlocked();
            return;
        }
        this.permission.value = TiltPermission.Granted;
        if (generation === this.requestGeneration && !this.disposed) this.start();
    }

    private showBlocked(): void {
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, SWITCHED_ON);
        this.element.textContent = TILT_BLOCKED_LABEL;
    }

    private start(): void {
        this.active = true;
        this.calibration.reset();
        this.page.view.addEventListener("deviceorientation", this.onOrientation);
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, SWITCHED_OFF);
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltOn, SWITCHED_ON);
        this.element.textContent = NO_TILT_READINGS_LABEL;
    }

    private stop(): void {
        if (!this.active) return;
        this.active = false;
        this.page.view.removeEventListener("deviceorientation", this.onOrientation);
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltOn, SWITCHED_OFF);
        this.element.textContent = TILT_LABEL;
        this.listener.tiltStopped();
    }

    private readonly onOrientation = (reading: TiltReading): void => {
        if (!this.calibration.deflectionInto(reading, this.page.screenAngleDegrees(), this.gyro, this.deflection)) return;
        if (this.element.textContent !== TILT_ON_LABEL) this.element.textContent = TILT_ON_LABEL;
        this.listener.tilted(this.deflection);
    };
}
