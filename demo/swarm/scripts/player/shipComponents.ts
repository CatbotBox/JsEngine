import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY, UNSEEN_COUNT} from "../componentConventions";

const NO_PRESSES = 0;

export const NETWORK_POSITION_STEP_UNITS = 1 / 32;
export const NETWORK_TIMER_STEP_MS = 1 / 1024;
export const NETWORK_SHOT_STEP = 1 / 1024;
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

export class AimMarker extends Component {
    public static readonly category = SWARM_CATEGORY;

    public ship: Entity = NULL_ENTITY;
    public directionX = 0;
    public directionY = 0;
    public idleMs = 0;
}
