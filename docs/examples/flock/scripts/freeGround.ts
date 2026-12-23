import {BeforeTranslationSystemGroup, Component, Resource, System} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import type {Random} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {Field} from "./field";

const SHEEP_WIDTH = 7;
const SHEEP_HEIGHT = 5;
const SPACE_BESIDE = 2.5;
const SPACE_ABOVE = 0.5;
const LEAST_ROOM_UNITS = 1;
const TRIES = 12;
const PASSES = 3;
const DEEPEST_STEP_UNITS = 4;

export class Obstacle extends Component {
    public widthUnits = 1;
    public heightUnits = 1;
}

interface Place {
    x: number;
    y: number;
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

export class FreeGround extends Resource {
    public readonly view: Box = {left: 0, top: 0, right: 0, bottom: 0};
    private readonly _boxes: Box[] = [];
    private _count = 0;

    public begin({widthUnits, heightUnits}: Readonly<Field>, {x, y}: Readonly<Place>): void {
        this._count = 0;
        this.view.left = x - widthUnits * HALF;
        this.view.right = x + widthUnits * HALF;
        this.view.top = y - heightUnits * HALF;
        this.view.bottom = y + heightUnits * HALF;
    }

    public add({widthUnits, heightUnits}: Readonly<Obstacle>, {x, y}: Readonly<Place>): void {
        const top = y - heightUnits * HALF - SHEEP_HEIGHT - SPACE_ABOVE, bottom = y + heightUnits * HALF + SPACE_ABOVE;
        if (bottom < this.view.top - SHEEP_HEIGHT || top > this.view.bottom) return;
        const box = this._boxes[this._count] ??= {left: 0, top: 0, right: 0, bottom: 0};
        this._count++;
        box.left = x - widthUnits * HALF - SHEEP_WIDTH - SPACE_BESIDE;
        box.right = x + widthUnits * HALF + SPACE_BESIDE;
        box.top = top;
        box.bottom = bottom;
    }

    public isInSight({x, y}: Readonly<Place>): boolean {
        const {left, top, right, bottom} = this.view;
        return x >= left - SHEEP_WIDTH && x <= right && y >= top - SHEEP_HEIGHT && y <= bottom;
    }

    public isFree(x: number, y: number): boolean {
        return this.boxAround(x, y) === undefined;
    }

    public stepOut(place: Place): Meeting {
        for (let pass = 0; pass < PASSES; pass++) {
            const box = this.boxAround(place.x, place.y);
            if (box === undefined) return pass === 0 ? "nothing" : "edge";
            const left = place.x - box.left, right = box.right - place.x, up = place.y - box.top, down = box.bottom - place.y, least = Math.min(left, right, up, down);
            if (least > DEEPEST_STEP_UNITS) return "trapped";
            if (least === left) place.x = box.left;
            else if (least === right) place.x = box.right;
            else if (least === up) place.y = box.top;
            else place.y = box.bottom;
        }
        return "trapped";
    }

    public somewhere(random: Random): Place | undefined {
        const {left, top, right, bottom} = this.view;
        for (let attempt = 0; attempt < TRIES; attempt++) {
            const x = left + random.next() * (right - left), y = top + random.next() * (bottom - top);
            if (this.boxAround(x, y) === undefined) return {x, y};
        }
        return undefined;
    }

    public entrance(random: Random): Entrance | undefined {
        const {left, top, right, bottom} = this.view;
        for (let attempt = 0; attempt < TRIES; attempt++) {
            const y = top + random.next() * (bottom - top), comesFromLeft = random.next() < HALF, end = this.wallAt(y, comesFromLeft);
            const room = comesFromLeft ? end - left : right - SHEEP_WIDTH - end;
            if (room < LEAST_ROOM_UNITS) continue;
            const inwards = random.next() * room;
            return comesFromLeft ? {from: {x: left - SHEEP_WIDTH, y}, to: {x: left + inwards, y}} : {from: {x: right, y}, to: {x: right - SHEEP_WIDTH - inwards, y}};
        }
        return undefined;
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
