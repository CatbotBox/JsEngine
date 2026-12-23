import {BeforeTranslationSystemGroup, Component, Resource, System} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {Field} from "./field";
import {SHEEP_HALF_HEIGHT, SHEEP_HALF_WIDTH} from "./sheepBody";

const SPACE_BESIDE = 2.5;
const SPACE_ABOVE = 0.5;
const LEAST_ROOM_UNITS = 1;
const TRIES = 12;
const PASSES = 3;
const DEEPEST_STEP_UNITS = 4;
const CLEAR_UNITS = 0.01;

export class Obstacle extends Component {
    public widthUnits = 1;
    public heightUnits = 1;
}

interface Place {
    x: number;
    y: number;
}

interface Way {
    xUnitsPerSecond: number;
    yUnitsPerSecond: number;
}

interface Exit extends Place {
    readonly units: number;
    readonly isSideways: boolean;
}

export interface Entrance {
    readonly from: Place;
    readonly to: Place;
}

interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export type Meeting = "nothing" | "edge" | "trapped";

function between(random: Random, from: number, to: number): number {
    return from + random.next() * (to - from);
}

export class FreeGround extends Resource {
    public readonly view: Box = {left: 0, top: 0, right: 0, bottom: 0};
    private _isElsewhere = false;
    private readonly _boxes: Box[] = [];
    private _count = 0;

    public begin({widthUnits, heightUnits}: Readonly<Field>, {x, y}: Readonly<Place>): void {
        const {view} = this, left = x - widthUnits * HALF, right = x + widthUnits * HALF, top = y - heightUnits * HALF, bottom = y + heightUnits * HALF;
        this._isElsewhere = Math.abs(left - view.left) + Math.abs(right - view.right) > widthUnits * HALF || Math.abs(top - view.top) + Math.abs(bottom - view.bottom) > heightUnits;
        this._count = 0;
        Object.assign(view, {left, right, top, bottom});
    }

    public get isElsewhere(): boolean {
        return this._isElsewhere;
    }

    public add({widthUnits, heightUnits}: Readonly<Obstacle>, {x, y}: Readonly<Place>): void {
        const top = y - heightUnits * HALF - SHEEP_HALF_HEIGHT - SPACE_ABOVE, bottom = y + heightUnits * HALF + SHEEP_HALF_HEIGHT + SPACE_ABOVE;
        if (bottom < this.view.top - SHEEP_HALF_HEIGHT || top > this.view.bottom + SHEEP_HALF_HEIGHT) return;
        const box = this._boxes[this._count] ??= {left: 0, top: 0, right: 0, bottom: 0};
        this._count++;
        box.left = x - widthUnits * HALF - SHEEP_HALF_WIDTH - SPACE_BESIDE;
        box.right = x + widthUnits * HALF + SHEEP_HALF_WIDTH + SPACE_BESIDE;
        box.top = top;
        box.bottom = bottom;
    }

    public isInSight({x, y}: Readonly<Place>): boolean {
        const {left, top, right, bottom} = this.view;
        return x >= left - SHEEP_HALF_WIDTH && x <= right + SHEEP_HALF_WIDTH && y >= top - SHEEP_HALF_HEIGHT && y <= bottom + SHEEP_HALF_HEIGHT;
    }

    public turnInwards({x, y}: Readonly<Place>, way: Way): void {
        const {left, top, right, bottom} = this.view;
        if (x < left || x > right) way.xUnitsPerSecond = Math.abs(way.xUnitsPerSecond) * (x < left ? 1 : -1);
        if (y < top || y > bottom) way.yUnitsPerSecond = Math.abs(way.yUnitsPerSecond) * (y < top ? 1 : -1);
    }

    public isFarAway({x, y}: Readonly<Place>): boolean {
        const {left, top, right, bottom} = this.view, height = bottom - top;
        return this._isElsewhere || !(x > left - height && x < right + height && y > top - height && y < bottom + height);
    }

    public isFree(x: number, y: number): boolean {
        return this.boxAround(x, y) === undefined;
    }

    public stepOut(place: Place, way: Way): Meeting {
        for (let pass = 0; pass < PASSES; pass++) {
            const box = this.boxAround(place.x, place.y);
            if (box === undefined) return pass === 0 ? "nothing" : "edge";
            const exit = this.nearestExit(place, box);
            if (exit.units > DEEPEST_STEP_UNITS) return "trapped";
            place.x = exit.x;
            place.y = exit.y;
            if (exit.isSideways) way.xUnitsPerSecond = Math.abs(way.xUnitsPerSecond) * (exit.x < box.left ? -1 : 1);
            else way.yUnitsPerSecond = Math.abs(way.yUnitsPerSecond) * (exit.y < box.top ? -1 : 1);
        }
        return "trapped";
    }

    public somewhere(random: Random): Place | undefined {
        const {left, top, right, bottom} = this.view;
        for (let attempt = 0; attempt < TRIES; attempt++) {
            const x = between(random, left + SHEEP_HALF_WIDTH, right - SHEEP_HALF_WIDTH), y = between(random, top + SHEEP_HALF_HEIGHT, bottom - SHEEP_HALF_HEIGHT);
            if (this.boxAround(x, y) === undefined) return {x, y};
        }
        return undefined;
    }

    public entrance(random: Random): Entrance | undefined {
        const {left, top, right, bottom} = this.view;
        for (let attempt = 0; attempt < TRIES; attempt++) {
            const y = between(random, top, bottom), comesFromLeft = random.next() < HALF, end = this.wallAt(y, comesFromLeft);
            const outside = comesFromLeft ? left - SHEEP_HALF_WIDTH : right + SHEEP_HALF_WIDTH, inside = comesFromLeft ? left + SHEEP_HALF_WIDTH : right - SHEEP_HALF_WIDTH;
            const room = comesFromLeft ? end - inside : inside - end;
            if (room < LEAST_ROOM_UNITS) continue;
            return {from: {x: outside, y}, to: {x: between(random, inside, end), y}};
        }
        return undefined;
    }

    private nearestExit({x, y}: Readonly<Place>, {left, top, right, bottom}: Readonly<Box>): Exit {
        const exits: readonly Exit[] = [
            {x: left - CLEAR_UNITS, y, units: x - left, isSideways: true}, {x: right + CLEAR_UNITS, y, units: right - x, isSideways: true},
            {x, y: top - CLEAR_UNITS, units: y - top, isSideways: false}, {x, y: bottom + CLEAR_UNITS, units: bottom - y, isSideways: false},
        ];
        const nearest = (some: readonly Exit[]): Exit => some.reduce((best, exit) => exit.units < best.units ? exit : best);
        const free = exits.filter(exit => exit.units <= DEEPEST_STEP_UNITS && this.isFree(exit.x, exit.y));
        return nearest(free.length > 0 ? free : exits);
    }

    private wallAt(y: number, comesFromLeft: boolean): number {
        let wall = comesFromLeft ? this.view.right : this.view.left;
        for (let index = 0; index < this._count; index++) {
            const box = this._boxes[index];
            if (y <= box.top || y >= box.bottom) continue;
            wall = comesFromLeft ? Math.min(wall, box.left) : Math.max(wall, box.right);
        }
        return wall;
    }

    private boxAround(x: number, y: number): Box | undefined {
        for (let index = 0; index < this._count; index++) {
            const box = this._boxes[index];
            if (x > box.left && x < box.right && y > box.top && y < box.bottom) return box;
        }
        return undefined;
    }
}

export class FreeGroundSystem extends System {
    private readonly _fields = this.createEntityQuery([Field, LocalPosition]);
    private readonly _obstacles = this.createEntityQuery([Obstacle, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(FreeGround);
    }

    onUpdate(): void {
        const found = this._fields.tryGetSingleton({field: Field, position: LocalPosition}), ground = this.world.resources.get(FreeGround);
        if (found === undefined) return;
        ground.begin(found.field, found.position);
        this._obstacles.stream({read: {obstacle: Obstacle, position: LocalPosition}}).forEach(({obstacle, position}) => ground.add(obstacle, position));
    }
}
