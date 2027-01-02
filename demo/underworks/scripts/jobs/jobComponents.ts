import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../cave/caveComponents";

export const NO_JOB = 0;
export const NO_HEAP = 0;
export const NEVER_TICK = 0;

const NOTHING = 0;
const NO_PIECE = false;

export const StrikeResult = {
    Good: "Good",
    Perfect: "Perfect",
} as const;

export type StrikeResult = typeof StrikeResult[keyof typeof StrikeResult];

export class Worker extends Component {
    public static readonly schema = componentSchema(Worker, "Worker").integer("job").replicated().category(UNDERWORKS_CATEGORY).build();

    public job: Int = NO_JOB;
}

export class GlintChase extends Component {
    public static readonly schema = componentSchema(GlintChase, "GlintChase")
        .integer("heap").replicated()
        .integer("glint").replicated()
        .integer("direction").replicated()
        .integer("shownTick").replicated()
        .integer("readyTick").replicated()
        .integer("loosened").replicated()
        .integer("streak").replicated()
        .integer("strikes").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public heap: Int = NO_HEAP;
    public glint: Int = NOTHING;
    public direction: Int = NOTHING;
    public shownTick: Int = NEVER_TICK;
    public readyTick: Int = NEVER_TICK;
    public loosened: Int = NOTHING;
    public streak: Int = NOTHING;
    public strikes: Int = NOTHING;
}

export class Strike extends Component {
    public static readonly schema = componentSchema(Strike, "Strike")
        .integer("tick").replicated()
        .integer("standsUntilTick").replicated()
        .enum("result", StrikeResult).replicated()
        .number("x").replicated()
        .number("y").replicated()
        .boolean("freedPiece").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public tick: Int = NEVER_TICK;
    public standsUntilTick: Int = NEVER_TICK;
    public result: StrikeResult = StrikeResult.Good;
    public x = NOTHING;
    public y = NOTHING;
    public freedPiece = NO_PIECE;
}

export class Gathered extends Component {
    public static readonly schema = componentSchema(Gathered, "Gathered").integer("scrap").replicated().integer("pipePieces").replicated().category(UNDERWORKS_CATEGORY).build();

    public scrap: Int = NOTHING;
    public pipePieces: Int = NOTHING;
}

export class EmptiedHeaps extends Component {
    public static readonly schema = componentSchema(EmptiedHeaps, "EmptiedHeaps")
        .integer("firstHeap").replicated()
        .integer("firstUntilTick").replicated()
        .integer("secondHeap").replicated()
        .integer("secondUntilTick").replicated()
        .integer("thirdHeap").replicated()
        .integer("thirdUntilTick").replicated()
        .integer("fourthHeap").replicated()
        .integer("fourthUntilTick").replicated()
        .category(UNDERWORKS_CATEGORY)
        .build();

    public firstHeap: Int = NO_HEAP;
    public firstUntilTick: Int = NEVER_TICK;
    public secondHeap: Int = NO_HEAP;
    public secondUntilTick: Int = NEVER_TICK;
    public thirdHeap: Int = NO_HEAP;
    public thirdUntilTick: Int = NEVER_TICK;
    public fourthHeap: Int = NO_HEAP;
    public fourthUntilTick: Int = NEVER_TICK;
}

export class ToolPeg extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public job = "";
}

export class ScrapHeap extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public coreUnits = 0;
}

export class WorkYard extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}
