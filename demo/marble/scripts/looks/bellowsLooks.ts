import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {JumpPad} from "../pieceComponents";
import {BellowsPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";
import {spawnRipple} from "./ripples";

const FOLDED_UNITS = 0.01;
const FLOOR_LIFT_UNITS = 0.03;
const BELLOWS_ROWS = {write: {part: BellowsPart, scale: LocalScale}};

export class BellowsLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([BellowsPart, LocalScale]);

    protected animate(): void {
        this.parts.stream(BELLOWS_ROWS).consume(this.stretch);
    }

    private readonly stretch = ({part, scale}: {part: BellowsPart; scale: LocalScale}): void => {
        const entities = this.world.entityManager, spring = entities.getComponent<LocalPosition>(part.owner, LocalPosition), plate = entities.getComponent<LocalScale>(part.owner, LocalScale);
        const pad = entities.getComponent<JumpPad>(part.pad, JumpPad), padAt = entities.getComponent<LocalPosition>(part.pad, LocalPosition);
        if (spring === undefined || plate === undefined || pad === undefined || padAt === undefined) return;
        scale.y = Math.max(FOLDED_UNITS, spring.y - plate.y);
        if (pad.springRemainingMs > part.springSeenMs) spawnRipple(this.world, this.looks.jumpRipple, [padAt.x, padAt.y + FLOOR_LIFT_UNITS, padAt.z]);
        part.springSeenMs = pad.springRemainingMs;
    };
}
