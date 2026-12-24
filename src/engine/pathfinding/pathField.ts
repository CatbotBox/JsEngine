import {NO_CELL, STRAIGHT_MOVES, TIGHT_FACTOR} from "./pathCells";
import type {PathCells} from "./pathCells";

const NEVER = -Infinity;
const NOT_REACHED = 0x7fffffff;
const TARGET_COST = 0;
const STRAIGHT_COST = 5;
const DIAGONAL_COST = 7;
const BOTH_CELLS = 2;
const KNOWN_CELL_WORK = 1;
const NEW_CELL_WORK = 10;

export class PathField {
    public target = NO_CELL;
    public askedStep = NEVER;
    private readonly _costs: Int32Array;
    private readonly _fronts: number[][];
    private _level = TARGET_COST;
    private _waiting = 0;

    public constructor(private readonly _cells: PathCells) {
        this._costs = new Int32Array(_cells.count);
        this._fronts = Array.from({length: DIAGONAL_COST * BOTH_CELLS * TIGHT_FACTOR * _cells.ground.highestWalkCost + 1}, () => []);
    }

    public startAt(target: number): void {
        this.target = target;
        this._costs.fill(NOT_REACHED);
        for (const front of this._fronts) front.length = 0;
        this._level = TARGET_COST;
        this._waiting = 0;
        this.offer(target, TARGET_COST);
    }

    public forget(): void {
        this.target = NO_CELL;
        this.askedStep = NEVER;
    }

    public reaches(cell: number): boolean {
        return this._costs[cell] <= this._level;
    }

    public hasSeen(cell: number): boolean {
        return this._costs[cell] !== NOT_REACHED || this._cells.moves.some(move => this._costs[cell + move] !== NOT_REACHED);
    }

    public growTo(wanted: number, mostWork: number): number {
        const costs = this._costs, fronts = this._fronts;
        let work = 0;
        while (costs[wanted] > this._level && this._waiting > 0 && work < mostWork) {
            const cell = fronts[this._level % fronts.length].pop();
            if (cell === undefined) {
                this._level++;
                continue;
            }
            this._waiting--;
            if (costs[cell] !== this._level) continue;
            work += this._cells.isKnown(cell) ? KNOWN_CELL_WORK : NEW_CELL_WORK;
            this.growFrom(cell);
        }
        return work;
    }

    public nextFrom(cell: number): number {
        const {moves, fieldCosts} = this._cells, exits = this._cells.exitsOf(cell);
        for (let k = 0; k < moves.length; k++) {
            const next = cell + moves[k];
            if ((exits & 1 << k) !== 0 && this._costs[next] + stepCostOf(k) * (fieldCosts[cell] + fieldCosts[next]) === this._costs[cell]) return next;
        }
        return cell;
    }

    private growFrom(cell: number): void {
        const {moves, fieldCosts} = this._cells, exits = this._cells.exitsOf(cell);
        for (let k = 0; k < moves.length; k++) {
            const next = cell + moves[k];
            if ((exits & 1 << k) !== 0) this.offer(next, this._level + stepCostOf(k) * (fieldCosts[cell] + fieldCosts[next]));
        }
    }

    private offer(cell: number, cost: number): void {
        if (cost >= this._costs[cell]) return;
        this._costs[cell] = cost;
        this._fronts[cost % this._fronts.length].push(cell);
        this._waiting++;
    }
}

function stepCostOf(move: number): number {
    return move < STRAIGHT_MOVES ? STRAIGHT_COST : DIAGONAL_COST;
}
