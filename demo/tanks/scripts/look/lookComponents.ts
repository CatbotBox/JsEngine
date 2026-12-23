import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {ArenaTheme} from "../art/arenaThemes";
import {EffectLook} from "../art/effectArt";
import {TANKS_CATEGORY} from "../components";

export const UNSEEN_STATUS = -1;
export const UNSEEN_VARIANT = -1;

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
    public dustUnits = 0;
}

export class ArenaFloor extends Component {
    public static readonly schema = componentSchema(ArenaFloor, "ArenaFloor")
        .number("widthUnits")
        .number("heightUnits")
        .enum("theme", ArenaTheme)
        .category(TANKS_CATEGORY)
        .build();

    public widthUnits = 0;
    public heightUnits = 0;
    public theme: ArenaTheme = ArenaTheme.Town;
}

export class TanksEffect extends Component {
    public static readonly schema = componentSchema(TanksEffect, "TanksEffect")
        .enum("look", EffectLook)
        .category(TANKS_CATEGORY)
        .build();

    public look: EffectLook = EffectLook.None;
    public direction = 0;
    public variant = 0;
}

export class FlyingPiece extends Component {
    public static readonly schema = componentSchema(FlyingPiece, "FlyingPiece")
        .number("restMs")
        .category(TANKS_CATEGORY)
        .build();

    public restMs = 0;
    public landed = false;
}

export class CrateLook extends Component {
    public static readonly category = TANKS_CATEGORY;

    public flashRemainingMs = 0;
    public wobbleRemainingMs = 0;
    public variant: Int = UNSEEN_VARIANT;
}
