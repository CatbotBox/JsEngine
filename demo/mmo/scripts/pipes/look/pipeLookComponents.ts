import {Component} from "@jsengine/engine/core";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {componentSchema} from "@jsengine/engine/scene";
import {MMO_CATEGORY} from "../../land/groundComponents";
import {NEVER_TICK} from "../pipeComponents";

export const NOT_SEEN_YET = -1;

const LONG_AGO_MS = Number.POSITIVE_INFINITY;
const NOTHING = 0;

export class PipeLook extends Component {
    public static readonly schema = componentSchema(PipeLook, "PipeLook").category(MMO_CATEGORY).build();

    public seenTick = NOT_SEEN_YET;
    public sinceChangeMs = LONG_AGO_MS;
    public puffsInMs = NOTHING;
}

export class PipeWorkLook extends Component {
    public static readonly schema = componentSchema(PipeWorkLook, "PipeWorkLook").category(MMO_CATEGORY).build();

    public seenStageTick = NOT_SEEN_YET;
}

export class LoweredBridge extends Component {
    public static readonly schema = componentSchema(LoweredBridge, "LoweredBridge").category(MMO_CATEGORY).build();

    public startsTick = NEVER_TICK;
    public leftUnits = NOTHING;
    public widthUnits = NOTHING;
}

export class CrateCount extends Component {
    public static readonly schema = componentSchema(CrateCount, "CrateCount").category(MMO_CATEGORY).build();

    public shown = NOTHING;
}

export class RolledShutter extends Component {
    public static readonly schema = componentSchema(RolledShutter, "RolledShutter").category(MMO_CATEGORY).build();

    public startsTick = NEVER_TICK;
    public topUnits = NOTHING;
    public whole: SpriteImage | undefined;
}

export class WorkMachine extends Component {
    public static readonly category = MMO_CATEGORY;

    public work = "";
}
