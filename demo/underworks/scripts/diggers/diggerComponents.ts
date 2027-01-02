import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../land/groundComponents";

const FIRST = 0;
const NOT_SHOWN = -1;

export const DiggerFacing = {
    Down: "Down",
    Up: "Up",
    Left: "Left",
    Right: "Right",
} as const;

export type DiggerFacing = typeof DiggerFacing[keyof typeof DiggerFacing];

export class Digger extends Component {
    public static readonly schema = componentSchema(Digger, "Digger")
        .integer("firstName").replicated()
        .integer("secondName").replicated()
        .integer("suit").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public firstName: Int = FIRST;
    public secondName: Int = FIRST;
    public suit: Int = FIRST;
}

export class GroundTool extends Component {
    public static readonly schema = componentSchema(GroundTool, "GroundTool")
        .enum("facing", DiggerFacing).replicated()
        .integer("readyTick").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public facing: DiggerFacing = DiggerFacing.Down;
    public readyTick: Int = FIRST;
}

export class DiggerPose extends Component {
    public static readonly schema = componentSchema(DiggerPose, "DiggerPose").category(UNDERWORKS_CATEGORY).build();

    public shownSuit = NOT_SHOWN;
    public lastX = Number.NaN;
    public lastY = Number.NaN;
    public stillMs = Number.POSITIVE_INFINITY;
}

export class SeenThrough extends Component {
    public static readonly schema = componentSchema(SeenThrough, "SeenThrough").category(UNDERWORKS_CATEGORY).build();
}

export class NameTag extends Component {
    public static readonly schema = componentSchema(NameTag, "NameTag").category(UNDERWORKS_CATEGORY).build();

    public shownText = "";
    public shownAsOwn = false;
    public isWanted = false;
}
