import {Color} from "./color";
import {Light} from "./light";
import {Prop} from "./prop";

export interface Medium {
    readonly bottomY: number;
    readonly topY: number;
    readonly steps: number;
    readonly scatter: Color;
    readonly bottomAmbient: Color;
    readonly topAmbient: Color;
    readonly shadowSteps: number;
    readonly shadowStepUnits: number;
    readonly density: (x: number, y: number, z: number) => number;
}

export interface Lens {
    readonly distance: number;
    readonly focusDistance: number;
    readonly apertureRadius: number;
}

export interface Grade {
    readonly key: Color;
    readonly keyShare: number;
    readonly saturation: number;
    readonly meanLuma: number;
    readonly centerShade: number;
    readonly bloomShare: number;
}

export interface World {
    readonly props: readonly Prop[];
    readonly lights: readonly Light[];
    readonly sky: (directionX: number, directionY: number, directionZ: number) => Color;
    readonly mediumOrNull: Medium | null;
    readonly lens: Lens;
    readonly grade: Grade;
}
