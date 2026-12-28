import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {componentSchema} from "@jsengine/engine/scene";
import {MARBLE_CATEGORY} from "../components";

export class Decoration extends Component {
    public static readonly schema = componentSchema(Decoration, "Decoration").presenceOnly().category(MARBLE_CATEGORY).build();

    public isHeld = false;
}

export class PiecePart extends Component {
    public constructor(public owner: Entity = NULL_ENTITY) {
        super();
    }
}

export class FollowingPart extends PiecePart {
}

export class JewelPart extends PiecePart {
}

export class HaloPart extends PiecePart {
    public placed = false;
    public floorColor = Color.BLACK;
}

export class BumperCapPart extends PiecePart {
    public flashSeenMs = 0;

    public constructor(owner: Entity = NULL_ENTITY, public footYUnits: number = 0) {
        super(owner);
    }
}

export class ChevronPart extends Component {
    public constructor(public slot: number = 0) {
        super();
    }
}

export class BeltRibsPart extends Component {
    public constructor(public homeX: number = 0, public homeZ: number = 0, public forwardX: number = 0, public forwardZ: number = 0, public pitchUnits: number = 1) {
        super();
    }
}

export class GateSlotPart extends PiecePart {
    public constructor(owner: Entity = NULL_ENTITY, public slotMesh: Mesh | undefined = undefined) {
        super(owner);
    }
}

export class SwitchCapPart extends PiecePart {
    public pressedFraction = 0;

    public constructor(owner: Entity = NULL_ENTITY, public floorSwitch: Entity = NULL_ENTITY, public floorYUnits: number = 0) {
        super(owner);
    }
}

export class CountdownPart extends PiecePart {
}

export class LampPart extends Component {
}

export class SweepArcPart extends PiecePart {
    public drawn = false;

    public constructor(owner: Entity = NULL_ENTITY, public radiusUnits: number = 0) {
        super(owner);
    }
}

export class BellowsPart extends PiecePart {
    public springSeenMs = 0;

    public constructor(owner: Entity = NULL_ENTITY, public pad: Entity = NULL_ENTITY) {
        super(owner);
    }
}

export class FlagPart extends Component {
    public untilBeaconMs = 0;

    public constructor(public goalX: number = 0, public goalY: number = 0, public goalZ: number = 0) {
        super();
    }
}

export class Ripple extends Component {
    public remainingMs: number;

    public constructor(public lifetimeMs: number = 1, public fromUnits: number = 0, public toUnits: number = 0, public color: Color = Color.BLACK, public fadeColor: Color = Color.BLACK) {
        super();
        this.remainingMs = lifetimeMs;
    }
}
