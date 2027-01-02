import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {componentSchema} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "../../land/groundComponents";

export const NOT_SEEN_YET = -1;

const LONG_AGO_MS = Number.POSITIVE_INFINITY;
const NOTHING = 0;
const FULL = 1;

export class WorkLook extends Component {
    public static readonly schema = componentSchema(WorkLook, "WorkLook").category(UNDERWORKS_CATEGORY).build();

    public seenStrikeTick = NOT_SEEN_YET;
    public seenJob = NOT_SEEN_YET;
    public sinceStrikeMs = LONG_AGO_MS;
}

export class HeldTool extends Component {
    public static readonly schema = componentSchema(HeldTool, "HeldTool").category(UNDERWORKS_CATEGORY).build();
}

export class JobTag extends Component {
    public static readonly schema = componentSchema(JobTag, "JobTag").category(UNDERWORKS_CATEGORY).build();

    public shownJob = NOT_SEEN_YET;
}

export class HeapLook extends Component {
    public static readonly schema = componentSchema(HeapLook, "HeapLook").category(UNDERWORKS_CATEGORY).build();

    public sinceHitMs = LONG_AGO_MS;
    public fullness = FULL;
}

export class GlintStar extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}

export class GlintRing extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}

export class FlyingPiece extends Component {
    public static readonly schema = componentSchema(FlyingPiece, "FlyingPiece").category(UNDERWORKS_CATEGORY).build();

    public owner: Entity = NULL_ENTITY;
    public picture: SpriteImage | undefined = undefined;
    public fromX = NOTHING;
    public fromY = NOTHING;
    public ageMs = NOTHING;
}

export class GainText extends Component {
    public static readonly schema = componentSchema(GainText, "GainText").category(UNDERWORKS_CATEGORY).build();

    public ageMs = NOTHING;
}
