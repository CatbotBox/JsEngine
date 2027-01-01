import {Component} from "../core/component";
import {NO_CELL, PathCells} from "./pathCells";
import {PathField} from "./pathField";
import {LOWEST_WALK_COST} from "./pathGround";
import type {PathGround} from "./pathGround";
import {setWaypoint} from "./waypoint";
import type {Waypoint} from "./waypoint";

const DEFAULT_CELL_UNITS = 1;
const DEFAULT_CELLS_PER_STEP = 20_000;
const FIRST_STEP = 0;
const IDLE_STEPS = 300;
const LOOK_AHEAD_CELLS = 16;

class FieldsForSize {
    private readonly _fields: PathField[] = [];

    public constructor(public readonly cells: PathCells) {
    }

    public fieldTo(target: number, step: number): PathField | undefined {
        const field = this._fields.find(known => known.target === target);
        if (field !== undefined) field.askedStep = step;
        return field;
    }

    public startField(target: number, step: number): PathField {
        let field = this._fields.find(({askedStep}) => step - askedStep > IDLE_STEPS);
        if (field === undefined) this._fields.push(field = new PathField(this.cells));
        field.startAt(target);
        field.askedStep = step;
        return field;
    }

    public groundChanged(minX: number, minY: number, maxX: number, maxY: number): void {
        this.cells.lookAgain(minX, minY, maxX, maxY, cell => {
            for (const field of this._fields) if (field.target !== NO_CELL && field.hasSeen(cell)) field.forget();
        });
    }
}

export class PathGrid extends Component {
    public cellUnits = DEFAULT_CELL_UNITS;
    public cellsPerStep = DEFAULT_CELLS_PER_STEP;
    private _ground: PathGround | undefined;
    private _sizes: FieldsForSize[] = [];
    private _step = FIRST_STEP;
    private _workLeft = 0;

    public get ground(): PathGround | undefined {
        return this._ground;
    }

    public layOn(ground: PathGround): void {
        this._ground = ground;
        this._sizes = [];
    }

    public leaveGround(): void {
        this._ground = undefined;
        this._sizes = [];
    }

    public groundChanged(minX: number, minY: number, maxX: number, maxY: number): void {
        for (const size of this._sizes) size.groundChanged(minX, minY, maxX, maxY);
    }

    public startStep(): void {
        this._step++;
        this._workLeft = this.cellsPerStep;
    }

    public waypointToward(x: number, y: number, targetX: number, targetY: number, radiusUnits: number, into: Waypoint): boolean {
        const ground = this._ground;
        if (ground === undefined) return false;
        const size = this.fieldsFor(ground, radiusUnits), {cells} = size, start = cells.openCellNear(x, y), target = cells.openCellNear(targetX, targetY);
        if (start === NO_CELL || target === NO_CELL) return false;
        if (cells.isLineClear(x, y, targetX, targetY, start === target ? cells.walkCostOf(start) : LOWEST_WALK_COST)) {
            setWaypoint(into, targetX, targetY);
            into.endsPath = true;
            return true;
        }
        const field = size.fieldTo(target, this._step) ?? (this._workLeft > 0 ? size.startField(target, this._step) : undefined);
        if (field === undefined) return false;
        this._workLeft -= field.growTo(start, this._workLeft);
        if (!field.reaches(start)) return false;
        this.aimAlong(cells, field, start, x, y, into);
        return true;
    }

    public isWayClear(x: number, y: number, toX: number, toY: number, radiusUnits: number): boolean {
        return this._ground !== undefined && this.fieldsFor(this._ground, radiusUnits).cells.fitsAlong(x, y, toX, toY);
    }

    private aimAlong(cells: PathCells, field: PathField, start: number, x: number, y: number, into: Waypoint): void {
        const isThere = cells.isSpotOf(start, x, y);
        let aim = field.nextFrom(start);
        if (!cells.firstLegTo(x, y, cells.xOf(aim), cells.yOf(aim), into)) {
            setWaypoint(into, cells.xOf(start), cells.yOf(start));
            return;
        }
        if (into.behindCorner !== undefined) return;
        const dearest = cells.walkCostOf(start);
        for (let ahead = 1; ahead < LOOK_AHEAD_CELLS && aim !== field.target; ahead++) {
            const next = field.nextFrom(aim);
            if (!cells.isLineClear(x, y, cells.xOf(next), cells.yOf(next), dearest)) break;
            aim = next;
        }
        setWaypoint(into, cells.xOf(aim), cells.yOf(aim));
        into.endsPath = isThere && start === field.target;
    }

    private fieldsFor(ground: PathGround, radiusUnits: number): FieldsForSize {
        let size = this._sizes.find(({cells}) => cells.radiusUnits === radiusUnits && cells.cellUnits === this.cellUnits);
        if (size === undefined) this._sizes.push(size = new FieldsForSize(new PathCells(ground, this.cellUnits, radiusUnits)));
        return size;
    }
}
