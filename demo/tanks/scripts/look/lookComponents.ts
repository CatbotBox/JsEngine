import {Component} from "@jsengine/engine/core";
import type {Int} from "@jsengine/engine/scene";
import {TANKS_CATEGORY} from "../components";

export const UNSEEN_STATUS = -1;

export const TankSighting = {
    Unseen: 0,
    Alive: 1,
    Destroyed: 2,
} as const;

export type TankSighting = typeof TankSighting[keyof typeof TankSighting];

export const UNSEEN_POSITION = Number.NaN;

export class TankLook extends Component {
    public static readonly category = TANKS_CATEGORY;

    public sighting: TankSighting = TankSighting.Unseen;
    public flashRemainingMs = 0;
    public shownHitPoints: Int = UNSEEN_STATUS;
    public shownPowerUpUntilTick: Int = UNSEEN_STATUS;
    public showedPowerUp = false;
    public seenX = UNSEEN_POSITION;
    public seenY = UNSEEN_POSITION;
    public markX = UNSEEN_POSITION;
    public markY = UNSEEN_POSITION;
    public treadTravelUnits = 0;
    public recoilRemainingMs = 0;
    public smokeRemainingMs = 0;
}

export class ArenaFloor extends Component {
    public static readonly category = TANKS_CATEGORY;

    public widthUnits = 0;
    public heightUnits = 0;
}

export class TanksEffect extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class CrateLook extends Component {
    public static readonly category = TANKS_CATEGORY;

    public flashRemainingMs = 0;
    public wobbleRemainingMs = 0;
}
