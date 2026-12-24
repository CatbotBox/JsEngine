import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {MotionSystem} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {FieldEdgeSystem} from "./fieldEdge";
import {OpenFieldSystem} from "./openField";
import {Wandering} from "./sheep";
import {SHEEP_HEIGHT, SHEEP_WIDTH} from "./sheepBody";

const ROOM_ACROSS = SHEEP_WIDTH + 2;
const ROOM_DOWN = SHEEP_HEIGHT + 1;
const PUSH_UNITS_PER_SECOND = 10;
const PUSH_UNITS_IN_NO_TIME = 1;
const MOST_LOOKS = 24;
const MOST_PUSHED_PER_TICK = 3000;
const FIRST_CAPACITY = 64;
const GROWTH_FACTOR = 2;
const NOBODY = -1;
const BESIDE = [-1, 0, 1];
const ACROSS_HASH = 73856093;
const DOWN_HASH = 19349663;

export class KeepingApartSystem extends System {
    private readonly _sheep = this.createEntityQuery([Wandering, LocalPosition]);
    private _x = new Float64Array(FIRST_CAPACITY);
    private _y = new Float64Array(FIRST_CAPACITY);
    private _first = new Int32Array(FIRST_CAPACITY);
    private _next = new Int32Array(FIRST_CAPACITY);
    private _count = 0;
    private _firstPushed = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem];
    }

    override updateBefore() {
        return [OpenFieldSystem, FieldEdgeSystem];
    }

    onUpdate(): void {
        const {deltaTimeMs} = this.world.time, mostUnits = deltaTimeMs === 0 ? PUSH_UNITS_IN_NO_TIME : PUSH_UNITS_PER_SECOND * deltaTimeMs / MS_PER_SECOND;
        this.makeRoomFor(this._sheep.enabledEntityCount());
        this._sheep.stream({read: {position: LocalPosition}}).forEach(({position}) => this.add(position.x, position.y));
        const count = this._count, first = this._firstPushed;
        let index = 0;
        this._sheep.stream({write: {position: LocalPosition}}).forEach(({position}) => {
            if ((index - first + count) % count < MOST_PUSHED_PER_TICK) this.push(position, index, mostUnits);
            index++;
        });
        this._firstPushed = count > MOST_PUSHED_PER_TICK ? (first + MOST_PUSHED_PER_TICK) % count : 0;
    }

    private makeRoomFor(sheep: number): void {
        let capacity = this._first.length;
        while (capacity < sheep) capacity *= GROWTH_FACTOR;
        if (capacity > this._first.length) {
            this._x = new Float64Array(capacity);
            this._y = new Float64Array(capacity);
            this._first = new Int32Array(capacity);
            this._next = new Int32Array(capacity);
        }
        this._first.fill(NOBODY);
        this._count = 0;
    }

    private add(x: number, y: number): void {
        const cell = this.cellOf(Math.floor(x / ROOM_ACROSS), Math.floor(y / ROOM_DOWN)), index = this._count++;
        this._x[index] = x;
        this._y[index] = y;
        this._next[index] = this._first[cell];
        this._first[cell] = index;
    }

    private push(position: LocalPosition, self: number, mostUnits: number): void {
        const x = this._x[self], y = this._y[self], column = Math.floor(x / ROOM_ACROSS), row = Math.floor(y / ROOM_DOWN);
        let pushX = 0, pushY = 0, neighbours = 0, looks = 0;
        for (const across of BESIDE) {
            for (const down of BESIDE) {
                for (let other = this._first[this.cellOf(column + across, row + down)]; other !== NOBODY && looks < MOST_LOOKS; other = this._next[other]) {
                    looks++;
                    if (other === self) continue;
                    const awayX = (x - this._x[other]) / ROOM_ACROSS, awayY = (y - this._y[other]) / ROOM_DOWN, distance = Math.hypot(awayX, awayY);
                    if (!(distance < 1)) continue;
                    neighbours++;
                    pushX += distance === 0 ? Math.sign(self - other) : awayX / distance * (1 - distance);
                    pushY += distance === 0 ? 0 : awayY / distance * (1 - distance);
                }
            }
        }
        if (neighbours === 0) return;
        const strength = Math.max(1, Math.hypot(pushX, pushY));
        position.x += pushX / strength * mostUnits;
        position.y += pushY / strength * mostUnits;
    }

    private cellOf(column: number, row: number): number {
        return (Math.imul(column, ACROSS_HASH) ^ Math.imul(row, DOWN_HASH)) & (this._first.length - 1);
    }
}
