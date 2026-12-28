import {MemoryPixelPresenter} from "../../src/backends/pixels";
import type {PixelPresenterSize} from "../../src/backends/pixels";
import type {DebugWorld} from "../../src/engine/core";
import {GamepadAxis, Input, TOUCH_CONTROLS_PAD} from "../../src/engine/input";
import type {CoveredScreenEdges} from "../../src/engine/rendering";

const UNCOVERED = 0;
const TOUCH_PAD_ID = "touch controls";
const STANDARD_MAPPING = true;
const FULL_TILT = 1;
const RELEASED = 0;

export interface ScreenWindow extends PixelPresenterSize {
    readonly covered?: CoveredScreenEdges;
}

export interface PhoneScreen extends ScreenWindow {
    readonly label: string;
    readonly covered: CoveredScreenEdges;
    readonly hasTouchControls: boolean;
}

interface CoveredPx {
    readonly left?: number;
    readonly top?: number;
    readonly right?: number;
    readonly bottom?: number;
}

const WITH_TOUCH_CONTROLS = true;
const WITHOUT_TOUCH_CONTROLS = false;

function phoneScreen(label: string, widthPx: number, heightPx: number, covered: CoveredPx, hasTouchControls: boolean): PhoneScreen {
    const {left = UNCOVERED, top = UNCOVERED, right = UNCOVERED, bottom = UNCOVERED} = covered;
    return {label: `${label}, ${widthPx}x${heightPx}`, widthPx, heightPx, hasTouchControls, covered: {left: left / widthPx, top: top / heightPx, right: right / widthPx, bottom: bottom / heightPx}};
}

export const PHONE_SCREENS: readonly PhoneScreen[] = [
    phoneScreen("a phone with a notch", 844, 390, {left: 47, right: 47, bottom: 21}, WITHOUT_TOUCH_CONTROLS),
    phoneScreen("a phone with a Dynamic Island", 874, 402, {left: 62, right: 62, bottom: 21}, WITHOUT_TOUCH_CONTROLS),
    phoneScreen("a large phone with a Dynamic Island", 956, 440, {left: 62, right: 62, bottom: 21}, WITHOUT_TOUCH_CONTROLS),
    phoneScreen("a phone with a large Dynamic Island", 932, 430, {left: 59, right: 59, bottom: 21}, WITHOUT_TOUCH_CONTROLS),
    phoneScreen("a phone between its touch controls", 570, 390, {bottom: 21}, WITH_TOUCH_CONTROLS),
    phoneScreen("an upright phone above its touch controls", 390, 480, {top: 47}, WITH_TOUCH_CONTROLS),
];

export const UPRIGHT_PHONE_SCREENS: readonly PhoneScreen[] = [
    phoneScreen("an upright phone with a notch", 390, 844, {top: 47, bottom: 34}, WITHOUT_TOUCH_CONTROLS),
    phoneScreen("a large upright phone with a Dynamic Island", 430, 932, {top: 59, bottom: 34}, WITHOUT_TOUCH_CONTROLS),
];

export function connectTouchControls(world: DebugWorld): void {
    world.resources.getOrCreate(Input).enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_PAD_ID, standardMapping: STANDARD_MAPPING});
}

export function holdTouchStick(world: DebugWorld): void {
    tiltTouchStick(world, FULL_TILT);
}

export function releaseTouchStick(world: DebugWorld): void {
    tiltTouchStick(world, RELEASED);
}

function tiltTouchStick(world: DebugWorld, value: number): void {
    world.resources.getOrCreate(Input).enqueue({type: "gamepadAxis", pad: TOUCH_CONTROLS_PAD, axis: GamepadAxis.LeftX, value});
}

export class PhonePixelPresenter extends MemoryPixelPresenter {
    public constructor(size: PixelPresenterSize, private readonly covered: CoveredScreenEdges | undefined) {
        super(size);
    }

    public safeArea(): CoveredScreenEdges | undefined {
        return this.covered;
    }
}
