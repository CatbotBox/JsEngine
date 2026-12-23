import {Component} from "@jsengine/engine/core";

export const MARBLE_CATEGORY = "Marble";

export class Marble extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public previousSpeedUnitsPerSecond = 0;
}

export class Checkpoint extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class CheckpointMarker extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class StartPad extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class Goal extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class Wall extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class PlainFloor extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export const UNPAINTED_LEVEL_SET = -1;

export class Backdrop extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public paintedLevelSet = UNPAINTED_LEVEL_SET;
}

export class HelpText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class StatusText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class GemCountText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MedalPaceText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class BannerText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export const PlatformAxis = {
    X: "x",
    Y: "y",
    Z: "z",
} as const;

export type PlatformAxis = typeof PlatformAxis[keyof typeof PlatformAxis];

export class MovingPlatform extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public axis: PlatformAxis = PlatformAxis.X;
    public minUnits = 0;
    public maxUnits = 0;
    public speedUnitsPerSecond = 0;
    public pauseAtEndsMs = 0;
    public pauseRemainingMs = 0;
    public headingToMax = true;
}

export class TiltPivot extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MarbleShadow extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MarbleGhost extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class RaceGhost extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class GoalPad extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class Gem extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public collected = false;
}

export class Bumper extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public flashRemainingMs = 0;
}

export class BoostPad extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class Sparkle extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
    public zUnitsPerSecond = 0;
    public sizeUnits = 0;
    public lifetimeMs = 0;
    public remainingMs = 0;
}

export class AttractMarble extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public radiusUnits = 1;
}

export class TipBanner extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
