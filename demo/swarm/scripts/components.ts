import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, PrefabAsset, Rgb, TextLines} from "@jsengine/engine/scene";
import {BossKind, SwarmPhase} from "../generated/config";

export const HIDDEN_OPACITY = 0;
export const NORMAL_DAMAGE_TAKEN = 1;

const SWARM_CATEGORY = "Swarm";
const NO_STEER_COS = 1;
const NO_STEER_SIN = 0;
const NO_PRESSES = 0;

export const NETWORK_POSITION_STEP_UNITS = 1 / 32;
export const NETWORK_TIMER_STEP_MS = 1 / 1024;
export const NETWORK_SHOT_STEP = 1 / 1024;
export const UNSEEN_COUNT = -1;
export const NO_AUGMENT_CHOICE = -1;
export const NO_RUN_OPTION_CHOICE = -1;
export const FIRST_SHIP_MODEL = 0;

export class Ship extends Component {
    public static readonly schema = componentSchema(Ship, "Ship")
        .number("xUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("yUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("spawnXUnits")
        .number("spawnYUnits")
        .number("fireCooldownMs").replicated({quantizeStep: NETWORK_TIMER_STEP_MS})
        .number("magazineShots").replicated({quantizeStep: NETWORK_SHOT_STEP})
        .number("invulnerableRemainingMs").replicated({quantizeStep: NETWORK_TIMER_STEP_MS})
        .integer("bombsDropped").replicated()
        .integer("hitsTaken").replicated()
        .integer("model").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public xUnits = 0;
    public yUnits = 0;
    public spawnXUnits = 0;
    public spawnYUnits = 0;
    public fireCooldownMs = 0;
    public magazineShots = 0;
    public invulnerableRemainingMs = 0;
    public bombsDropped: Int = 0;
    public hitsTaken: Int = 0;
    public model: Int = FIRST_SHIP_MODEL;
    public shownBombsDropped = UNSEEN_COUNT;
    public shownHitsTaken = UNSEEN_COUNT;
    public shownModel = UNSEEN_COUNT;
}

export class ShipCommand extends Component {
    public static readonly isInputCommand = true;
    public static readonly schema = componentSchema(ShipCommand, "ShipCommand")
        .number("aimXUnits").replicated()
        .number("aimYUnits").replicated()
        .integer("bombPresses").replicated()
        .integer("restartPresses").replicated()
        .integer("augmentChoice").replicated()
        .integer("augmentPresses").replicated()
        .integer("rerollPresses").replicated()
        .integer("skipPresses").replicated()
        .integer("ship").replicated()
        .integer("difficulty").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public aimXUnits = 0;
    public aimYUnits = 0;
    public bombPresses: Int = NO_PRESSES;
    public restartPresses: Int = NO_PRESSES;
    public augmentChoice: Int = NO_AUGMENT_CHOICE;
    public augmentPresses: Int = NO_PRESSES;
    public rerollPresses: Int = NO_PRESSES;
    public skipPresses: Int = NO_PRESSES;
    public ship: Int = NO_RUN_OPTION_CHOICE;
    public difficulty: Int = NO_RUN_OPTION_CHOICE;
    public appliedBombPresses = NO_PRESSES;
    public appliedRestartPresses = NO_PRESSES;
    public appliedAugmentPresses = NO_PRESSES;
    public appliedRerollPresses = NO_PRESSES;
    public appliedSkipPresses = NO_PRESSES;
}

export class SwarmAugment extends Component {
    public static readonly schema = componentSchema(SwarmAugment, "SwarmAugment")
        .integer("augment").replicated()
        .integer("picks").replicated()
        .integer("offeredAs").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public augment: Int = 0;
    public picks: Int = 0;
    public offeredAs: Int = NO_AUGMENT_CHOICE;
}

export class Enemy extends Component {
    public static readonly schema = componentSchema(Enemy, "Enemy")
        .integer("hitPoints").replicated()
        .number("speedUnitsPerSecond")
        .integer("points")
        .integer("armour")
        .rgb("woundedTint")
        .number("steerCos")
        .number("steerSin")
        .category(SWARM_CATEGORY)
        .build();

    public hitPoints: Int = 0;
    public speedUnitsPerSecond = 0;
    public points: Int = 0;
    public armour: Int = 0;
    public woundedTint: Rgb = WHITE_RGB;
    public steerCos = NO_STEER_COS;
    public steerSin = NO_STEER_SIN;
    public shownHitPoints = UNSEEN_COUNT;
    public damageTakenMultiplier: Int = NORMAL_DAMAGE_TAKEN;
}

export const BossPhase = {
    First: "first",
    Second: "second",
} as const;

export type BossPhase = typeof BossPhase[keyof typeof BossPhase];

export class Boss extends Component {
    public static readonly schema = componentSchema(Boss, "Boss")
        .enum("kind", BossKind).replicated()
        .integer("maxHitPoints").replicated()
        .enum("phase", BossPhase).replicated()
        .boolean("enraged").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public kind: BossKind = BossKind.HiveQueen;
    public maxHitPoints: Int = 0;
    public phase: BossPhase = BossPhase.First;
    public enraged = false;
    public shownHitPoints = UNSEEN_COUNT;
    public flashElapsedMs = 0;
}

export class HiveQueen extends Component {
    public static readonly category = SWARM_CATEGORY;

    public broodCooldownMs = 0;
    public ringCooldownMs = 0;
    public turnRad = 0;
}

export const JuggernautAction = {
    Advancing: "advancing",
    Telegraphing: "telegraphing",
    Charging: "charging",
    Recovering: "recovering",
} as const;

export type JuggernautAction = typeof JuggernautAction[keyof typeof JuggernautAction];

export class Juggernaut extends Component {
    public static readonly schema = componentSchema(Juggernaut, "Juggernaut")
        .enum("action", JuggernautAction).replicated()
        .number("actionRemainingMs")
        .number("chargeX")
        .number("chargeY")
        .category(SWARM_CATEGORY)
        .build();

    public action: JuggernautAction = JuggernautAction.Advancing;
    public actionRemainingMs = 0;
    public chargeX = 0;
    public chargeY = 0;
}

export class TwinLancer extends Component {
    public static readonly category = SWARM_CATEGORY;

    public orbitOffsetRad = 0;
    public orbitRad = 0;
    public volleyCooldownMs = 0;
}

export class ExplosionChain extends Component {
    public static readonly category = SWARM_CATEGORY;

    public xUnits = 0;
    public yUnits = 0;
    public radiusUnits = 0;
    public fired: Int = 0;
    public remaining: Int = 0;
    public intervalMs = 0;
    public cooldownMs = 0;
}

export class SwarmScoreboard extends Component {
    public static readonly schema = componentSchema(SwarmScoreboard, "SwarmScoreboard")
        .enum("phase", SwarmPhase).replicated()
        .integer("score").replicated()
        .integer("kills").replicated()
        .integer("wave").replicated()
        .integer("startWave").replicated()
        .integer("lives").replicated()
        .integer("bombs").replicated()
        .number("intermissionRemainingMs").replicated()
        .boolean("lastClearEarnedBomb").replicated()
        .integer("combo").replicated()
        .integer("bestCombo").replicated()
        .number("runTimeMs").replicated()
        .integer("rerolls").replicated()
        .integer("difficulty").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public phase: SwarmPhase = SwarmPhase.Title;
    public score: Int = 0;
    public kills: Int = 0;
    public wave: Int = 0;
    public startWave: Int = 0;
    public lives: Int = 0;
    public bombs: Int = 0;
    public intermissionRemainingMs = 0;
    public lastClearEarnedBomb = false;
    public combo: Int = 0;
    public bestCombo: Int = 0;
    public runTimeMs = 0;
    public rerolls: Int = 0;
    public difficulty: Int = 0;
}

export class Bullet extends Component {
    public static readonly schema = componentSchema(Bullet, "Bullet")
        .integer("remainingDamage")
        .number("xUnitsPerSecond").replicated()
        .number("yUnitsPerSecond").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public remainingDamage: Int = 0;
    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
}

export const DasherPhase = {
    Drifting: "drifting",
    WindingUp: "windingUp",
    Lunging: "lunging",
} as const;

export type DasherPhase = typeof DasherPhase[keyof typeof DasherPhase];

export class SteersItself extends Component {
    public static readonly category = SWARM_CATEGORY;
}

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

export class Scatter extends Component {
    public static readonly category = SWARM_CATEGORY;

    public xUnitsPerSecond = 0;
    public yUnitsPerSecond = 0;
    public remainingMs = 0;
}

export class EnemyShot extends Component {
    public static readonly schema = componentSchema(EnemyShot, "EnemyShot")
        .boolean("spent")
        .category(SWARM_CATEGORY)
        .build();

    public spent = false;
    public heard = false;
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
    public static readonly schema = componentSchema(Needle, "Needle")
        .integer("damageLossPerHit")
        .category(SWARM_CATEGORY)
        .build();

    public damageLossPerHit: Int = 0;
    public readonly hitEnemies: Entity[] = [];
}

export class Spark extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class BombShockwave extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class ScorePopup extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmEffect extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class FollowsShip extends Component {
    public static readonly category = SWARM_CATEGORY;

    public ship: Entity = NULL_ENTITY;
}

export class SwarmHud extends Component {
    public static readonly category = SWARM_CATEGORY;

    public hud: Entity = NULL_ENTITY;
    public status: Entity = NULL_ENTITY;
    public stats: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
    public bossBar: Entity = NULL_ENTITY;
    public selection: Entity = NULL_ENTITY;
    public shipText: Entity = NULL_ENTITY;
    public difficultyText: Entity = NULL_ENTITY;
    public promptText: Entity = NULL_ENTITY;
    public shipPreview: Entity = NULL_ENTITY;
    public unlockBanner: Entity = NULL_ENTITY;
    public bossIntro: Entity = NULL_ENTITY;
    public tip: Entity = NULL_ENTITY;
}

export class SwarmTitleLogo extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmStarfield extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmStar extends Component {
    public static readonly category = SWARM_CATEGORY;

    public layer: Int = 0;
    public across = 0;
    public down = 0;
}

export class SwarmAttract extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmAttractShip extends Component {
    public static readonly category = SWARM_CATEGORY;

    public slot: Int = 0;
}

export class SwarmArenaFrame extends Component {
    public static readonly category = SWARM_CATEGORY;

    public border: Entity = NULL_ENTITY;
    public top: Entity = NULL_ENTITY;
    public bottom: Entity = NULL_ENTITY;
    public left: Entity = NULL_ENTITY;
    public right: Entity = NULL_ENTITY;
}

export const SwarmSettingKind = {
    Number: "number",
    Toggle: "toggle",
    Text: "text",
    OptionalInteger: "optionalInteger",
    Choice: "choice",
} as const;

export type SwarmSettingKind = typeof SwarmSettingKind[keyof typeof SwarmSettingKind];

export const SwarmSettingAction = {
    Open: "open",
    Close: "close",
    Reset: "reset",
    ResetProgress: "resetProgress",
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
} as const;

export type SwarmSettingAction = typeof SwarmSettingAction[keyof typeof SwarmSettingAction];

export class SwarmResetConfirm extends Component {
    public static readonly category = SWARM_CATEGORY;

    public question: Entity = NULL_ENTITY;
}

export class SwarmSettingsMenu extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmSetting extends Component {
    public static readonly category = SWARM_CATEGORY;

    public field = "";
    public kind: SwarmSettingKind = SwarmSettingKind.Number;
    public step = 1;
    public min = 0;
    public max = 0;
    public decimals: Int = 0;
    public toggledOnValue: Int = 0;
    public choices: TextLines = [];
}

export class SwarmSettingValue extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmSettingButton extends Component {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmSettingAction = SwarmSettingAction.Close;
}

export const SwarmPauseAction = {
    Resume: "resume",
    Settings: "settings",
    Restart: "restart",
    QuitToTitle: "quitToTitle",
    QuitGame: "quitGame",
} as const;

export type SwarmPauseAction = typeof SwarmPauseAction[keyof typeof SwarmPauseAction];

export class SwarmPauseMenu extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmPauseNote extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmPauseButton extends Component {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmPauseAction = SwarmPauseAction.Resume;
}
