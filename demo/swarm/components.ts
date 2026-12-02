import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {Int, PrefabAsset, Rgb} from "@jsengine/engine/scene";

const SWARM_CATEGORY = "Swarm";
const NO_STEER_COS = 1;
const NO_STEER_SIN = 0;

export const DasherPhase = {
    Drifting: "drifting",
    WindingUp: "windingUp",
    Lunging: "lunging",
} as const;

export type DasherPhase = typeof DasherPhase[keyof typeof DasherPhase];

export class Ship extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class Enemy extends Component {
    public static readonly category = SWARM_CATEGORY;

    public hitPoints: Int = 0;
    public radiusUnits = 0;
    public speedUnitsPerSecond = 0;
    public points: Int = 0;
    public armour: Int = 0;
    public woundedTint: Rgb = WHITE_RGB;
    public steerCos = NO_STEER_COS;
    public steerSin = NO_STEER_SIN;
    public hitFlashRemainingMs = 0;
}

export class SteersItself extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class Dasher extends Component {
    public static readonly category = SWARM_CATEGORY;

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
    public restTint: Rgb = WHITE_RGB;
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

export class Scatter extends Component {
    public static readonly category = SWARM_CATEGORY;

    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
    public remainingMs = 0;
}

export class DeathPop extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class EnemyShot extends Component {
    public static readonly category = SWARM_CATEGORY;

    public radiusUnits = 0;
}

export class Bullet extends Component {
    public static readonly category = SWARM_CATEGORY;

    public remainingDamage: Int = 0;
    public radiusUnits = 0;
}

export class Ricochet extends Component {
    public static readonly category = SWARM_CATEGORY;

    public remainingBounces: Int = 0;
}

export class Homing extends Component {
    public static readonly category = SWARM_CATEGORY;

    public turnRadPerSecond = 0;
    public searchRadiusUnits = 0;
}

export class Explosive extends Component {
    public static readonly category = SWARM_CATEGORY;

    public radiusUnits = 0;
    public damage: Int = 0;
}

export class Needle extends Component {
    public static readonly category = SWARM_CATEGORY;

    public damageLossPerHit: Int = 0;
    public hitEnemies: Entity[] = [];
}

export class SpriteAnimation extends Component {
    public static readonly category = SWARM_CATEGORY;

    public frames: SpriteImage[] = [];
    public frameDurationMs = 0;
    public elapsedMs = 0;
}

export class RecycledAnimation extends Component {
    public static readonly category = SWARM_CATEGORY;

    public frames: SpriteImage[] = [];
    public frameDurationMs = 0;
    public elapsedMs = 0;
}

export class ScorePopup extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class FollowsShip extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmHud extends Component {
    public static readonly category = SWARM_CATEGORY;

    public status: Entity = NULL_ENTITY;
    public stats: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
}
