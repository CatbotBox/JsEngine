import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int, Rgb} from "@jsengine/engine/scene";

export const TANKS_CATEGORY = "Tanks";
export const NETWORK_POSITION_STEP_UNITS = 1 / 32;
export const HEADING_STEP_DIRECTIONS = 1 / 64;
export const NO_PLAYER = 0;
export const ALIVE = 0;
export const DUMMY_OWNER = -1;

const WALL_GREY: Rgb = 0x6a6a80;

export class Tank extends Component {
    public static readonly schema = componentSchema(Tank, "Tank")
        .number("xUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("yUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("heading").replicated({quantizeStep: HEADING_STEP_DIRECTIONS})
        .number("spawnXUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("spawnYUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("spawnHeading").replicated({quantizeStep: HEADING_STEP_DIRECTIONS})
        .integer("playerNumber").replicated()
        .integer("kills").replicated()
        .integer("fireCooldownTicks").replicated()
        .integer("respawnRemainingTicks").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public xUnits = 0;
    public yUnits = 0;
    public heading = 0;
    public spawnXUnits = 0;
    public spawnYUnits = 0;
    public spawnHeading = 0;
    public playerNumber: Int = NO_PLAYER;
    public kills: Int = 0;
    public fireCooldownTicks: Int = 0;
    public respawnRemainingTicks: Int = ALIVE;
}

export class Shell extends Component {
    public static readonly schema = componentSchema(Shell, "Shell")
        .number("stepXUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("stepYUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .integer("wallHits").replicated()
        .integer("remainingTicks").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public stepXUnits = 0;
    public stepYUnits = 0;
    public wallHits: Int = 0;
    public remainingTicks: Int = 0;
}

export class Crate extends Component {
    public static readonly schema = componentSchema(Crate, "Crate")
        .integer("hitPoints").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public hitPoints: Int = 0;
}

export class TankRound extends Component {
    public static readonly schema = componentSchema(TankRound, "TankRound")
        .integer("winnerPlayer").replicated()
        .integer("resetRemainingTicks").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public winnerPlayer: Int = NO_PLAYER;
    public resetRemainingTicks: Int = 0;
}

export class StaticBlock extends Component {
    public static readonly category = TANKS_CATEGORY;

    public rgb: Rgb = WALL_GREY;
}

export class OfflineEntity extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksHud extends Component {
    public static readonly category = TANKS_CATEGORY;

    public scores: Entity = NULL_ENTITY;
    public banner: Entity = NULL_ENTITY;
    public hint: Entity = NULL_ENTITY;
}
