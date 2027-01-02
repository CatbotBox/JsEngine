import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../../cave/caveComponents";
import {NEVER_TICK} from "../pipeComponents";

export const NOT_SEEN_YET = -1;

const LONG_AGO_MS = Number.POSITIVE_INFINITY;
const NOTHING = 0;

export class PipeLook extends Component {
    public static readonly schema = componentSchema(PipeLook, "PipeLook").category(UNDERWORKS_CATEGORY).build();

    public seenTick = NOT_SEEN_YET;
    public sinceChangeMs = LONG_AGO_MS;
    public puffsInMs = NOTHING;
}

export class PipeWorkLook extends Component {
    public static readonly schema = componentSchema(PipeWorkLook, "PipeWorkLook").category(UNDERWORKS_CATEGORY).build();

    public seenStageTick = NOT_SEEN_YET;
}

export class LoweredBridge extends Component {
    public static readonly schema = componentSchema(LoweredBridge, "LoweredBridge").category(UNDERWORKS_CATEGORY).build();

    public work = NOTHING;
    public startsTick = NEVER_TICK;
    public topUnits = NOTHING;
    public heightUnits = NOTHING;
}

export class CrateCount extends Component {
    public static readonly schema = componentSchema(CrateCount, "CrateCount").category(UNDERWORKS_CATEGORY).build();

    public shown = NOTHING;
}
