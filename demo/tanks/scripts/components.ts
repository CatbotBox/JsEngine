import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import {Color} from "@jsengine/engine/rendering";
import type {Int} from "@jsengine/engine/scene";

export const TANKS_CATEGORY = "Tanks";
export const NETWORK_POSITION_STEP_UNITS = 1 / 32;
export const HEADING_STEP_DIRECTIONS = 1 / 64;
export const NO_PLAYER = 0;
export const ALIVE = 0;
export const UNPROTECTED = 0;
export const READY_TO_FIRE = 0;
export const EXPIRED = 0;
export const BOT_OWNER = -1;
export const BOT_TEAM = -1;
export const PLAYERS_TEAM = 0;
export const FIRST_BOT_STYLE = 0;
export const STANDARD_KIND = 0;
export const DESTROYED = 0;
export const NO_POWER_UP = 0;
export const POWER_UP_OVER = 0;
export const NO_PICKUP = 0;

const WALL_GREY: Color = Color.hex("#6a6a80");
const ONE_HIT_POINT = 1;

export class Tank extends Component {
    public static readonly schema = componentSchema(Tank, "Tank")
        .number("heading").replicated({quantizeStep: HEADING_STEP_DIRECTIONS})
        .number("spawnXUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("spawnYUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("spawnHeading").replicated({quantizeStep: HEADING_STEP_DIRECTIONS})
        .integer("playerNumber").replicated()
        .integer("kills").replicated()
        .integer("nextFireTick").replicated()
        .integer("respawnTick").replicated()
        .integer("protectedUntilTick").replicated()
        .integer("botStyle").replicated()
        .integer("team").replicated()
        .integer("kind").replicated()
        .integer("hitPoints").replicated()
        .integer("powerUp").replicated()
        .integer("powerUpUntilTick").replicated()
        .integer("lastPickupSerial").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public heading = 0;
    public spawnXUnits = 0;
    public spawnYUnits = 0;
    public spawnHeading = 0;
    public playerNumber: Int = NO_PLAYER;
    public kills: Int = 0;
    public nextFireTick: Int = READY_TO_FIRE;
    public respawnTick: Int = ALIVE;
    public protectedUntilTick: Int = UNPROTECTED;
    public botStyle: Int = FIRST_BOT_STYLE;
    public team: Int = PLAYERS_TEAM;
    public kind: Int = STANDARD_KIND;
    public hitPoints: Int = ONE_HIT_POINT;
    public powerUp: Int = NO_POWER_UP;
    public powerUpUntilTick: Int = POWER_UP_OVER;
    public lastPickupSerial: Int = NO_PICKUP;
}

export function isAlive(tank: Readonly<Tank>): boolean {
    return tank.respawnTick === ALIVE;
}

export function isProtectedAt(tank: Readonly<Tank>, tick: number): boolean {
    return tick < tank.protectedUntilTick;
}

export function hasPowerUpAt(tank: Readonly<Tank>, tick: number): boolean {
    return isAlive(tank) && tick < tank.powerUpUntilTick;
}

export class Shell extends Component {
    public static readonly schema = componentSchema(Shell, "Shell")
        .number("stepXUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .number("stepYUnits").replicated({quantizeStep: NETWORK_POSITION_STEP_UNITS})
        .integer("wallHits").replicated()
        .integer("expiryTick").replicated()
        .integer("team").replicated()
        .integer("kind").replicated()
        .integer("wallBounces").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public stepXUnits = 0;
    public stepYUnits = 0;
    public wallHits: Int = 0;
    public expiryTick: Int = EXPIRED;
    public team: Int = PLAYERS_TEAM;
    public kind: Int = STANDARD_KIND;
    public wallBounces: Int = 0;
}

export function isExpired(shell: Readonly<Shell>): boolean {
    return shell.expiryTick === EXPIRED;
}

export class Crate extends Component {
    public static readonly schema = componentSchema(Crate, "Crate")
        .integer("hitPoints").replicated()
        .integer("variant").replicated()
        .integer("noiseKey")
        .category(TANKS_CATEGORY)
        .build();

    public hitPoints: Int = 0;
    public variant: Int = 0;
    public noiseKey: Int = 0;
}

export class Pickup extends Component {
    public static readonly schema = componentSchema(Pickup, "Pickup")
        .integer("kind").replicated()
        .integer("serial").replicated()
        .integer("expiryTick").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public kind: Int = NO_POWER_UP;
    public serial: Int = NO_PICKUP;
    public expiryTick: Int = EXPIRED;
}

export class TankRound extends Component {
    public static readonly schema = componentSchema(TankRound, "TankRound")
        .integer("winnerPlayer").replicated()
        .category(TANKS_CATEGORY)
        .build();

    public winnerPlayer: Int = NO_PLAYER;
}

export class StaticBlock extends Component {
    public static readonly category = TANKS_CATEGORY;

    public rgb: Color = WALL_GREY;
}

export class OfflineEntity extends Component {
    public static readonly category = TANKS_CATEGORY;
}
