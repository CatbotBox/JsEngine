import type {ArenaBlocks} from "../../../demo/tanks/scripts/arenaBlocks";
import {NO_BLOCK} from "../../../demo/tanks/scripts/arenaBlocks";
import type {SeenBox} from "./seen";

const STILL = 0;
const SEGMENT_START = 0;

function boxesOverlap(x: number, y: number, halfX: number, halfY: number, box: SeenBox): boolean {
    return Math.abs(x - box.x) < halfX + box.halfX && Math.abs(y - box.y) < halfY + box.halfY;
}

export class Obstacles {
    public readonly boxes: SeenBox[] = [];

    public constructor(public readonly blocks: ArenaBlocks) {
    }

    public blocked(x: number, y: number, halfX: number, halfY: number): boolean {
        if (this.blocks.blockOverlapping(x, y, halfX, halfY) !== NO_BLOCK) return true;
        for (const box of this.boxes) if (boxesOverlap(x, y, halfX, halfY, box)) return true;
        return false;
    }

    public lineClear(fromX: number, fromY: number, toX: number, toY: number, marginUnits: number): boolean {
        if (!this.blocks.isSegmentClear(fromX, fromY, toX, toY, marginUnits)) return false;
        for (const box of this.boxes) if (segmentHitsBox(fromX, fromY, toX, toY, box, marginUnits)) return false;
        return true;
    }
}

function segmentHitsBox(fromX: number, fromY: number, toX: number, toY: number, box: SeenBox, marginUnits: number): boolean {
    const dx = toX - fromX, dy = toY - fromY, length = Math.hypot(dx, dy);
    if (length === STILL) return false;
    const along = Math.max(SEGMENT_START, Math.min(length, ((box.x - fromX) * dx + (box.y - fromY) * dy) / length));
    const nearestX = fromX + dx / length * along, nearestY = fromY + dy / length * along;
    return Math.abs(nearestX - box.x) < box.halfX + marginUnits && Math.abs(nearestY - box.y) < box.halfY + marginUnits;
}
