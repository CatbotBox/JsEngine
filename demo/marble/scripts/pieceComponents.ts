import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {MARBLE_CATEGORY} from "./components";

export const SurfaceKind = {
    Ice: "ice",
    Sand: "sand",
} as const;

export type SurfaceKind = typeof SurfaceKind[keyof typeof SurfaceKind];

export class FloorSurface extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public kind: SurfaceKind = SurfaceKind.Ice;
}

export const LATCHING_SWITCH_MS = 0;

export class FloorSwitch extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public channel: Int = 0;
    public openMs = LATCHING_SWITCH_MS;
    public pressed = false;
    public remainingMs = 0;
}

export class SwitchButton extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public halfUnits = 0;
}

export class SwitchGate extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public channel: Int = 0;
    public closedYUnits = 0;
    public open = false;
}

export const SweeperPace = {
    Slow: "slow",
    Fast: "fast",
} as const;

export type SweeperPace = typeof SweeperPace[keyof typeof SweeperPace];

export const TurnDirection = {
    Counterclockwise: "counterclockwise",
    Clockwise: "clockwise",
} as const;

export type TurnDirection = typeof TurnDirection[keyof typeof TurnDirection];

export class SweeperArm extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public pace: SweeperPace = SweeperPace.Slow;
    public direction: TurnDirection = TurnDirection.Counterclockwise;
}

export class Ramp extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
