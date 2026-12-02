import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, Rgb, TextLines} from "@jsengine/engine/scene";
import {SwarmPhase} from "../generated/config";

export const HIDDEN_OPACITY = 0;

const SWARM_CATEGORY = "Swarm";
const NO_STEER_COS = 1;
const NO_STEER_SIN = 0;
const NO_PRESSES = 0;

export const NETWORK_POSITION_STEP_UNITS = 1 / 32;
export const NETWORK_TIMER_STEP_MS = 1 / 1024;
export const NETWORK_SHOT_STEP = 1 / 1024;
export const UNSEEN_COUNT = -1;
export const NO_AUGMENT_CHOICE = -1;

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
    public shownBombsDropped = UNSEEN_COUNT;
    public shownHitsTaken = UNSEEN_COUNT;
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
        .category(SWARM_CATEGORY)
        .build();

    public aimXUnits = 0;
    public aimYUnits = 0;
    public bombPresses: Int = NO_PRESSES;
    public restartPresses: Int = NO_PRESSES;
    public augmentChoice: Int = NO_AUGMENT_CHOICE;
    public augmentPresses: Int = NO_PRESSES;
    public appliedBombPresses = NO_PRESSES;
    public appliedRestartPresses = NO_PRESSES;
    public appliedAugmentPresses = NO_PRESSES;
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
        .rgb("woundedTint")
        .number("steerCos")
        .number("steerSin")
        .category(SWARM_CATEGORY)
        .build();

    public hitPoints: Int = 0;
    public speedUnitsPerSecond = 0;
    public points: Int = 0;
    public woundedTint: Rgb = WHITE_RGB;
    public steerCos = NO_STEER_COS;
    public steerSin = NO_STEER_SIN;
    public shownHitPoints = UNSEEN_COUNT;
}

export class SwarmScoreboard extends Component {
    public static readonly schema = componentSchema(SwarmScoreboard, "SwarmScoreboard")
        .enum("phase", SwarmPhase).replicated()
        .integer("score").replicated()
        .integer("kills").replicated()
        .integer("wave").replicated()
        .integer("lives").replicated()
        .integer("bombs").replicated()
        .number("intermissionRemainingMs").replicated()
        .boolean("lastClearEarnedBomb").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public phase: SwarmPhase = SwarmPhase.Title;
    public score: Int = 0;
    public kills: Int = 0;
    public wave: Int = 0;
    public lives: Int = 0;
    public bombs: Int = 0;
    public intermissionRemainingMs = 0;
    public lastClearEarnedBomb = false;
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

export class Spark extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class BombShockwave extends Component {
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
    ConfirmReset: "confirmReset",
    CancelReset: "cancelReset",
} as const;

export type SwarmSettingAction = typeof SwarmSettingAction[keyof typeof SwarmSettingAction];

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
