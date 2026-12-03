import {Component} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, PrefabAsset, Rgb} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";

export const DasherPhase = {
    Drifting: "drifting",
    WindingUp: "windingUp",
    Lunging: "lunging",
} as const;

export type DasherPhase = typeof DasherPhase[keyof typeof DasherPhase];

export class Dasher extends Component {
    public static readonly schema = componentSchema(Dasher, "Dasher")
        .number("driftMs")
        .number("windUpMs")
        .number("lungeMs")
        .number("lungeSpeedUnitsPerSecond")
        .rgb("windUpTint")
        .number("flashIntervalMs")
        .enum("phase", DasherPhase).replicated()
        .number("phaseRemainingMs")
        .number("lungeX")
        .number("lungeY")
        .category(SWARM_CATEGORY)
        .build();

    public driftMs = 0;
    public windUpMs = 0;
    public lungeMs = 0;
    public lungeSpeedUnitsPerSecond = 0;
    public windUpTint: Rgb = WHITE_RGB;
    public flashIntervalMs = 0;
    public phase: DasherPhase = DasherPhase.Drifting;
    public phaseRemainingMs = 0;
    public lungeX = 0;
    public lungeY = 0;
    public shownPhase: DasherPhase | undefined = undefined;
    public restTint: Rgb = WHITE_RGB;
    public windUpElapsedMs = 0;
}

export class Weaver extends Component {
    public static readonly category = SWARM_CATEGORY;

    public weaveSpeedUnitsPerSecond = 0;
    public weaveFrequencyHz = 0;
    public phaseRad = 0;
}

export class Spitter extends Component {
    public static readonly category = SWARM_CATEGORY;

    public preferredDistanceUnits = 0;
    public distanceToleranceUnits = 0;
    public orbitSpeedFraction = 0;
    public fireIntervalMs = 0;
    public cooldownMs = 0;
    public projectile: PrefabAsset | undefined = undefined;
    public projectileSpeedUnitsPerSecond = 0;
}

export class Splitter extends Component {
    public static readonly category = SWARM_CATEGORY;

    public spawn: PrefabAsset | undefined = undefined;
    public spawnCount: Int = 0;
    public scatterSpeedUnitsPerSecond = 0;
    public scatterMs = 0;
}
