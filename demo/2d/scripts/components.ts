import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

const DEMO_2D_CATEGORY = "Demo 2D";

export class Player extends Component {
    public static readonly category = DEMO_2D_CATEGORY;
}

export class RandomizeTint extends Component {
    public static readonly category = DEMO_2D_CATEGORY;
}

export class Demo2dHud extends Component {
    public static readonly category = DEMO_2D_CATEGORY;

    public hud: Entity = NULL_ENTITY;
    public entityCounter: Entity = NULL_ENTITY;
    public fpsCounter: Entity = NULL_ENTITY;
}

export class CaveGround extends Component {
    public static readonly category = DEMO_2D_CATEGORY;
}

export class CaveRock extends Component {
    public static readonly category = DEMO_2D_CATEGORY;
}

export class CaveWalker extends Component {
    public static readonly category = DEMO_2D_CATEGORY;

    public speedUnitsPerSecond = 0;
    public reachUnits = 0;
    public facingX = 1;
    public facingY = 0;
}

export class CaveFriend extends Component {
    public static readonly category = DEMO_2D_CATEGORY;

    public keepsUnits = 0;
}
