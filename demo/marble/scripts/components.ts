import {Component} from "@jsengine/engine/core";

const MARBLE_CATEGORY = "Marble";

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

export class Goal extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class Wall extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class StatusText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class BannerText extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

export class MovingPlatform extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public minXUnits = 0;
    public maxXUnits = 0;
    public speedUnitsPerSecond = 0;
}

export class TiltPivot extends Component {
    public static readonly category = MARBLE_CATEGORY;
}
