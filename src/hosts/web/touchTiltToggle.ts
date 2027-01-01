import type {TouchControlsGyroLayout} from "../../engine/input/touchControlsCommandDecoding";
import type {DomConsumable} from "./domInputEvents";
import type {TouchOrientationSensor, TouchOverlayElement, TouchOverlayPage, TouchPointerEvent} from "./touchControlsDom";
import {TOUCH_CONTROLS_CLASSES} from "./touchControlsStyle";
import type {StickDeflection} from "./touchStick";
import {TiltCalibration} from "./touchTilt";
import type {TiltReading} from "./touchTilt";

export enum TiltRefusal {
    Denied,
    NotAsked,
}

export interface TiltToggleListener {
    tiltTouched(): void;
    tiltToggled(): void;
    tilted(deflection: StickDeflection): void;
    tiltStopped(): void;
    tiltRefused(refusal: TiltRefusal, browserAnswer: string): void;
    tiltGranted(): void;
    tiltUnreadable(): void;
}

export const TILT_LABEL = "TILT";
export const TILT_ON_LABEL = "TILT ON";
export const TILT_BLOCKED_LABEL = "TILT BLOCKED";
export const NO_TILT_READINGS_LABEL = "NO SENSOR";
export const UNGRANTED_READING_WAIT_MS = 2000;

const GRANTED = "granted";
const CENTERED = 0;
const SWITCHED_ON = true;
const SWITCHED_OFF = false;

function keepFromControls(event: DomConsumable): void {
    event.stopPropagation();
}

function errorNameOf(error: unknown): string {
    return error instanceof Error ? error.name : String(error);
}

export class TouchTiltToggle<E extends TouchOverlayElement> {
    public readonly element: E;
    private active = false;
    private reportsUnreadable = false;
    private disposed = false;
    private requestGeneration = 0;
    private cancelReadingWait: (() => void) | undefined = undefined;
    private readonly calibration = new TiltCalibration();
    private readonly deflection: StickDeflection = {x: CENTERED, y: CENTERED};

    public constructor(
        private readonly page: TouchOverlayPage<E>,
        private readonly sensor: TouchOrientationSensor,
        private readonly gyro: TouchControlsGyroLayout,
        private readonly listener: TiltToggleListener,
    ) {
        const element = page.createElement();
        element.className = TOUCH_CONTROLS_CLASSES.tilt;
        element.textContent = TILT_LABEL;
        element.addEventListener("pointerdown", this.onPointerDown);
        element.addEventListener("touchstart", keepFromControls);
        element.addEventListener("click", this.onClick);
        this.element = element;
    }

    public get needsAsking(): boolean {
        return this.sensor.requestPermission !== undefined;
    }

    public steerByItself(): void {
        this.reportsUnreadable = true;
        this.start();
    }

    public askThenSteer(): void {
        this.reportsUnreadable = true;
        this.switchOn();
    }

    public recalibrate(): void {
        this.calibration.reset();
    }

    public dispose(): void {
        this.disposed = true;
        this.requestGeneration++;
        this.stop();
        this.element.removeEventListener("pointerdown", this.onPointerDown);
        this.element.removeEventListener("touchstart", keepFromControls);
        this.element.removeEventListener("click", this.onClick);
    }

    private readonly onPointerDown = (event: TouchPointerEvent): void => {
        keepFromControls(event);
        this.listener.tiltTouched();
    };

    private readonly onClick = (event: DomConsumable): void => {
        keepFromControls(event);
        if (this.active) this.stop();
        else this.switchOn();
        this.listener.tiltToggled();
    };

    private switchOn(): void {
        if (this.sensor.requestPermission === undefined) {
            this.start();
            return;
        }
        const generation = ++this.requestGeneration;
        let answer: Promise<string>;
        try {
            answer = this.sensor.requestPermission();
        } catch (error) {
            this.awaitReading(generation, TiltRefusal.NotAsked, errorNameOf(error));
            return;
        }
        answer.then(result => this.answered(generation, result), (error: unknown) => this.awaitReading(generation, TiltRefusal.NotAsked, errorNameOf(error)));
    }

    private answered(generation: number, result: string): void {
        if (result !== GRANTED) this.awaitReading(generation, TiltRefusal.Denied, result);
        else if (this.isWaitingFor(generation)) {
            this.listener.tiltGranted();
            this.start();
        }
    }

    private isWaitingFor(generation: number): boolean {
        return generation === this.requestGeneration && !this.disposed;
    }

    private awaitReading(generation: number, refusal: TiltRefusal, browserAnswer: string): void {
        if (!this.isWaitingFor(generation)) return;
        this.listen();
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, SWITCHED_OFF);
        this.element.textContent = TILT_LABEL;
        this.cancelReadingWait = this.page.startTimer(() => this.blocked(refusal, browserAnswer), UNGRANTED_READING_WAIT_MS);
    }

    private blocked(refusal: TiltRefusal, browserAnswer: string): void {
        this.stop();
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, SWITCHED_ON);
        this.element.textContent = TILT_BLOCKED_LABEL;
        this.listener.tiltRefused(refusal, browserAnswer);
    }

    private start(): void {
        this.endReadingWait();
        this.listen();
        this.showOn(NO_TILT_READINGS_LABEL);
        if (this.reportsUnreadable) this.cancelReadingWait = this.page.startTimer(() => this.listener.tiltUnreadable(), UNGRANTED_READING_WAIT_MS);
    }

    private listen(): void {
        this.active = true;
        this.calibration.reset();
        this.page.view.addEventListener("deviceorientation", this.onOrientation);
    }

    private showOn(label: string): void {
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltUnavailable, SWITCHED_OFF);
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltOn, SWITCHED_ON);
        this.element.textContent = label;
    }

    private endReadingWait(): void {
        this.cancelReadingWait?.();
        this.cancelReadingWait = undefined;
    }

    private stop(): void {
        if (!this.active) return;
        this.active = false;
        this.endReadingWait();
        this.page.view.removeEventListener("deviceorientation", this.onOrientation);
        this.element.classList.toggle(TOUCH_CONTROLS_CLASSES.tiltOn, SWITCHED_OFF);
        this.element.textContent = TILT_LABEL;
        this.listener.tiltStopped();
    }

    private readonly onOrientation = (reading: TiltReading): void => {
        if (!this.calibration.deflectionInto(reading, this.page.screenAngleDegrees(), this.gyro, this.deflection)) return;
        this.endReadingWait();
        if (this.element.textContent !== TILT_ON_LABEL) this.showOn(TILT_ON_LABEL);
        this.listener.tilted(this.deflection);
    };
}
