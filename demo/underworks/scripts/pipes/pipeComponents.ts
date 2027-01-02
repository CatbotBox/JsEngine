import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../cave/caveComponents";

export const NO_PLACE = 0;
export const NEVER_TICK = 0;
export const NOBODY = -1;

const NOTHING = 0;
const OPEN_FOR_WORK = false;
const NOT_HELD = false;

export const PipeShape = {
    None: "None",
    End: "End",
    Straight: "Straight",
    Bend: "Bend",
    Tee: "Tee",
} as const;

export type PipeShape = typeof PipeShape[keyof typeof PipeShape];

export const PipePart = {
    Gap: "Gap",
    Fixed: "Fixed",
    Valve: "Valve",
    Inlet: "Inlet",
} as const;

export type PipePart = typeof PipePart[keyof typeof PipePart];

export const PipeWorkStage = {
    Broken: "Broken",
    Steaming: "Steaming",
    Awake: "Awake",
} as const;

export type PipeWorkStage = typeof PipeWorkStage[keyof typeof PipeWorkStage];

export class PipePlace extends Component {
    public static readonly schema = componentSchema(PipePlace, "PipePlace")
        .integer("work").replicated()
        .integer("column").replicated()
        .integer("row").replicated()
        .enum("part", PipePart).replicated()
        .enum("shape", PipeShape).replicated()
        .integer("turns").replicated()
        .integer("changedTick").replicated()
        .integer("worker").replicated()
        .integer("heldUntilTick").replicated()
        .integer("steamTick").replicated()
        .boolean("isLocked").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public work: Int = NOTHING;
    public column: Int = NOTHING;
    public row: Int = NOTHING;
    public part: PipePart = PipePart.Gap;
    public shape: PipeShape = PipeShape.None;
    public turns: Int = NOTHING;
    public changedTick: Int = NEVER_TICK;
    public worker: Int = NOBODY;
    public heldUntilTick: Int = NEVER_TICK;
    public steamTick: Int = NEVER_TICK;
    public isLocked = OPEN_FOR_WORK;
}

export class PipeWork extends Component {
    public static readonly schema = componentSchema(PipeWork, "PipeWork")
        .integer("work").replicated()
        .enum("stage", PipeWorkStage).replicated()
        .integer("pieces").replicated()
        .integer("stageTick").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public work: Int = NOTHING;
    public stage: PipeWorkStage = PipeWorkStage.Broken;
    public pieces: Int = NOTHING;
    public stageTick: Int = NEVER_TICK;
}

export class PipeHand extends Component {
    public static readonly schema = componentSchema(PipeHand, "PipeHand")
        .enum("chosen", PipeShape).replicated()
        .boolean("wasChoosing").replicated()
        .integer("place").replicated()
        .enum("shape", PipeShape).replicated()
        .integer("turns").replicated()
        .integer("changedTick").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public chosen: PipeShape = PipeShape.Straight;
    public wasChoosing = NOT_HELD;
    public place: Int = NO_PLACE;
    public shape: PipeShape = PipeShape.None;
    public turns: Int = NOTHING;
    public changedTick: Int = NEVER_TICK;
}

export class PipeWorkSite extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public work = "";
}
