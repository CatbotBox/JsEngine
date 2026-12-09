import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../components";

export const TankSighting = {
    Unseen: 0,
    Alive: 1,
    Destroyed: 2,
} as const;

export type TankSighting = typeof TankSighting[keyof typeof TankSighting];

export class TankLook extends Component {
    public static readonly category = TANKS_CATEGORY;

    public sighting: TankSighting = TankSighting.Unseen;
    public flashRemainingMs = 0;
    public blinkRemainingMs = 0;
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
}
