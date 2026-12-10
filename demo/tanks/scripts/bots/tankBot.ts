import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {FIRST_BOT_STYLE, TANKS_CATEGORY} from "../components";

export const NOT_ALIGNED = -1;
export const LEFT_SIDE = -1;
export const RIGHT_SIDE = 1;

export const BotSight = {
    NoTarget: 0,
    Clear: 1,
    Blocked: 2,
    Pickup: 3,
} as const;

export type BotSight = typeof BotSight[keyof typeof BotSight];

export class TankBot extends Component {
    public static readonly category = TANKS_CATEGORY;

    public sight: BotSight = BotSight.NoTarget;
    public aimX = 0;
    public aimY = 0;
    public nextLookTick: Int = 0;
    public lookedFromX = 0;
    public lookedFromY = 0;
    public droveSinceLook = false;
    public wanderSide: Int = RIGHT_SIDE;
    public wanderUntilTick: Int = 0;
    public alignedSinceTick: Int = NOT_ALIGNED;
    public nextShotTick: Int = 0;
    public followsPath = false;
    public pathX = 0;
    public pathY = 0;
    public style: Int = FIRST_BOT_STYLE;
    public noiseKey: Int = 0;
}
