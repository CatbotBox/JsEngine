import {HALF} from "@jsengine/engine/math";

export const MARBLE_RADIUS = 0.3;
export const BOARD_THICKNESS = 0.14;
export const TAKES_NUMBERS = true;
export const OWN_NUMBERS = false;
export const LIFT_WIDTH = 1.2;

export enum RunFeature {
    None = "none",
    Lift = "lift",
    Shapes = "shapes",
    Friction = "friction",
    Bounce = "bounce",
    Crates = "crates",
    Plate = "plate",
}

export type LooseShape = "crate" | "slider" | "ball" | "capsule";
export type BoardLook = "rail" | "wall" | "special" | "plate";

export interface RunPoint {
    readonly x: number;
    readonly y: number;
}

export interface SectionPlace {
    readonly name: string;
    readonly feature: RunFeature;
    readonly top: number;
    readonly gap: number;
    readonly bottom: number;
    readonly textLeft: number;
    readonly textRight: number;
}

export interface RunRoom {
    readonly left: number;
    readonly right: number;
}

export interface Board extends RunPoint {
    readonly length: number;
    readonly angle: number;
    readonly look: BoardLook;
    readonly section: string;
    readonly takesNumbers: boolean;
}

export interface Loose extends RunPoint {
    readonly shape: LooseShape;
    readonly size: number;
    readonly angle: number;
    readonly section: string;
    readonly takesNumbers: boolean;
}

export interface Lift extends RunPoint {
    readonly highest: number;
    readonly angle: number;
    readonly section: string;
}

export interface Rail {
    readonly section: string;
    readonly start: RunPoint;
    readonly end: RunPoint;
    readonly peg: RunPoint;
}

export interface RunPlan {
    readonly boards: readonly Board[];
    readonly loose: readonly Loose[];
    readonly lifts: readonly Lift[];
    readonly rails: readonly Rail[];
}

const RADIANS_PER_DEGREE = Math.PI / 180;
const MARBLE_SIZE = 2 * MARBLE_RADIUS;
const SIDE_CLEARANCE = 0.4;
const LANE = 1;
const JOIN = 0.3;
const GAP_CLEARANCE = 0.1;
const STEP_DOWN = 0.08;
const RAIL_SPACING = 4.2;
const LEAST_FALL = 1.1;
const LEAST_RAIL_UNITS = 1.8;
const SLOPE = Math.tan(9 * RADIANS_PER_DEGREE);
const EXHIBIT_SLOPE = Math.tan(20 * RADIANS_PER_DEGREE);
const LEAST_SLOPE_UNITS = 0.15;
const PEG_HEIGHT = 0.5;
const PEG_INSET = 0.1;
const START_INSET = 0.5;
const CUP_HEIGHT = 0.9;
const LIFT_LEAST_WIDTH = 4.4;
const LIFT_ANGLE = 5 * RADIANS_PER_DEGREE;
const LIFT_HEADROOM = 1.05;
const EXHIBIT_HEADROOM = 1.9;
const EXHIBIT_CRATE = 0.7;
const EXHIBIT_SPACING = 0.98;
const EXHIBIT_RAISED = 0.02;
const SHELF_HEADROOM = 4;
const SMALL_CRATE = 0.45;
const CRATE_ROOM = 1.05;
const RAILS_PER_TURN = 2;
const LIFT_TURNS = 2;
const SMALL_BALL = 0.24;
const SHAFT_GAP = 0.16;
const PLATE_RAISED = 0.04;
const SHELF_BALLS = [{side: -1, height: 2}, {side: 0, height: 2.6}, {side: 1, height: 1.5}];
const CRATE_PILE = [{side: -HALF, floor: 0}, {side: HALF, floor: 0}, {side: 0, floor: 1}];
const UPRIGHT = Math.PI * HALF;
const EXTRA_HEIGHT: Readonly<Record<RunFeature, number>> = {
    [RunFeature.None]: 0, [RunFeature.Lift]: 5, [RunFeature.Shapes]: 4.2, [RunFeature.Friction]: 4.2, [RunFeature.Bounce]: 4.2, [RunFeature.Crates]: 0.6, [RunFeature.Plate]: 0,
};

class SectionBuilder {
    private readonly _inner: number;
    private readonly _outward: number;
    private readonly _width: number;

    public constructor(private readonly plan: MutablePlan, private readonly section: SectionPlace, room: RunRoom, isRight: boolean) {
        this._inner = isRight ? section.textRight + SIDE_CLEARANCE : section.textLeft - SIDE_CLEARANCE;
        this._outward = isRight ? 1 : -1;
        this._width = (isRight ? room.right - this._inner : this._inner - room.left) - SIDE_CLEARANCE;
    }

    public at(across: number): number {
        return this._inner + this._outward * across;
    }

    public fill(top: number, bottom: number, isLast: boolean): void {
        const {section: {feature: wanted}, _width: width} = this, height = top - bottom;
        const feature = wanted === RunFeature.Lift && (width < LIFT_LEAST_WIDTH || height < EXTRA_HEIGHT[wanted] + LIFT_TURNS * RAILS_PER_TURN * LEAST_RAIL_UNITS) || height < EXTRA_HEIGHT[wanted] + RAIL_SPACING ? RunFeature.None : wanted, extra = EXTRA_HEIGHT[feature];
        const rails = RAILS_PER_TURN * Math.max(feature === RunFeature.Lift ? LIFT_TURNS : 1, Math.round((height - extra) / (RAILS_PER_TURN * RAIL_SPACING)));
        const drop = Math.max(LEAST_SLOPE_UNITS, Math.min((width - LANE) * SLOPE, (height - extra - (rails - 1) * LEAST_FALL) / rails)), fall = (height - extra - rails * drop) / (rails - 1);
        let y = top;
        for (let index = 0; index < rails; index += RAILS_PER_TURN) {
            const bay = index === 0 ? extra : 0, low = y - drop, next = low - fall - bay, usual = index === 0 ? feature : RunFeature.None;
            this.rail(0, y, width - LANE, low);
            this.wall(width, next, low + LEAST_FALL);
            const end = this.turnBack(usual, y, low, next, drop);
            y = next - drop - fall;
            if (index + RAILS_PER_TURN < rails) this.wall(0, y, end + LEAST_FALL);
        }
        if (isLast) this.wall(LANE, bottom, bottom + CUP_HEIGHT);
    }

    private turnBack(feature: RunFeature, top: number, low: number, next: number, drop: number): number {
        const {_width: width} = this, wall = width - LANE - JOIN, middle = (width + LANE) * HALF, at = (across: number): number => next - drop * (width - across) / (width - LANE);
        if (feature === RunFeature.Lift) {
            return this.lift(low, next, drop);
        }
        this.rail(width, next, LANE, next - drop, feature === RunFeature.Bounce ? "special" : "rail");
        if (feature === RunFeature.Shapes || feature === RunFeature.Friction) this.exhibit(feature, top - EXHIBIT_HEADROOM, wall);
        if (feature === RunFeature.Bounce) this.shelf(top - SHELF_HEADROOM, wall);
        if (feature === RunFeature.Plate) this.board(middle + LANE, at(middle + LANE) + PLATE_RAISED, middle - LANE, at(middle - LANE) + PLATE_RAISED, "plate");
        if (feature === RunFeature.Crates) {
            const angle = Math.atan(drop / (width - LANE)) * this._outward, half = SMALL_CRATE * HALF;
            for (const {side, floor} of CRATE_PILE) this.loose("crate", SMALL_CRATE, middle + side * SMALL_CRATE * CRATE_ROOM, at(middle + side * SMALL_CRATE) + half + floor * SMALL_CRATE, angle);
        }
        return next - drop;
    }

    private lift(low: number, bottom: number, drop: number): number {
        const {_width: width, section} = this, entry = width - LANE - JOIN, shaft = entry - LIFT_WIDTH - SHAFT_GAP, highest = low - LIFT_HEADROOM, tilt = LIFT_ANGLE * this._outward;
        this.board(width, bottom, entry, bottom - (LANE + JOIN) * SLOPE, "rail");
        this.wall(shaft, bottom - LANE, highest - JOIN);
        const settled = bottom - (LANE + JOIN) * SLOPE - JOIN * HALF - BOARD_THICKNESS;
        this.plan.lifts.push({x: this.at((entry + shaft) * HALF), y: settled, highest: highest - BOARD_THICKNESS * HALF, angle: tilt, section: section.name});
        const exit = highest - JOIN * HALF - STEP_DOWN, end = exit - drop * HALF;
        this.rail(shaft, exit, LANE, end);
        return end;
    }

    private exhibit(kind: RunFeature.Shapes | RunFeature.Friction, top: number, end: number): void {
        const start = LANE, slope = EXHIBIT_SLOPE, bottom = top - (end - start) * slope, angle = -Math.atan(slope) * this._outward, takesNumbers = kind === RunFeature.Friction;
        this.board(start, top, end, bottom, "special", takesNumbers);
        this.wall(end, bottom - BOARD_THICKNESS, bottom + EXHIBIT_CRATE);
        const shapes: readonly LooseShape[] = takesNumbers ? ["crate", "crate"] : ["ball", "slider", "capsule"];
        shapes.forEach((shape, index) => {
            const size = shape === "ball" || shape === "capsule" ? SMALL_BALL : takesNumbers ? EXHIBIT_CRATE : SMALL_CRATE, reach = shape === "ball" || shape === "capsule" ? size : size * HALF;
            const across = start + EXHIBIT_CRATE + (shapes.length - 1 - index) * EXHIBIT_SPACING;
            this.loose(shape, size, across + reach * Math.sin(Math.abs(angle)), top - (across - start) * slope + reach * Math.cos(angle) + EXHIBIT_RAISED, angle, takesNumbers);
        });
    }

    private shelf(y: number, end: number): void {
        const start = LANE + JOIN, middle = (start + end) * HALF;
        this.board(start, y, end, y, "special", TAKES_NUMBERS);
        for (const {side, height} of SHELF_BALLS) this.loose("ball", SMALL_BALL, middle + side * (end - start) * HALF * HALF, y + height, 0, TAKES_NUMBERS);
    }

    private rail(from: number, high: number, to: number, low: number, look: BoardLook = "rail"): void {
        const way = Math.sign(to - from), startAt = from + way * START_INSET, slope = (high - low) / Math.abs(to - from);
        this.board(from, high, to, low, look, look === "special");
        this.plan.rails.push({
            section: this.section.name,
            start: {x: this.at(startAt), y: high - START_INSET * slope + MARBLE_RADIUS + STEP_DOWN},
            end: {x: this.at(to), y: low},
            peg: {x: this.at(to - way * PEG_INSET), y: low + PEG_HEIGHT * HALF},
        });
    }

    private wall(across: number, bottom: number, top: number): void {
        this.plan.boards.push(standingBoard(this.at(across), bottom, top, this.section.name));
    }

    private board(from: number, fromY: number, to: number, toY: number, look: BoardLook, takesNumbers = OWN_NUMBERS): void {
        this.plan.boards.push(boardBetween({x: this.at(from), y: fromY}, {x: this.at(to), y: toY}, look, this.section.name, takesNumbers));
    }

    private loose(shape: LooseShape, size: number, across: number, y: number, angle: number, takesNumbers = OWN_NUMBERS): void {
        this.plan.loose.push({shape, size, x: this.at(across), y, angle, section: this.section.name, takesNumbers});
    }
}

interface MutablePlan extends RunPlan {
    readonly boards: Board[];
    readonly loose: Loose[];
    readonly lifts: Lift[];
    readonly rails: Rail[];
}

export function standingBoard(x: number, bottom: number, top: number, section: string): Board {
    return {x, y: (bottom + top) * HALF, length: top - bottom, angle: UPRIGHT, look: "wall", section, takesNumbers: false};
}

export function boardBetween(one: RunPoint, other: RunPoint, look: BoardLook, section: string, takesNumbers: boolean): Board {
    const [from, to] = one.x < other.x ? [one, other] : [other, one], angle = Math.atan2(to.y - from.y, to.x - from.x), below = BOARD_THICKNESS * HALF;
    return {
        x: (from.x + to.x) * HALF + Math.sin(angle) * below, y: (from.y + to.y) * HALF - Math.cos(angle) * below,
        length: Math.hypot(to.x - from.x, to.y - from.y), angle, look, section, takesNumbers,
    };
}

function cross(plan: MutablePlan, section: SectionPlace, from: number, to: number, startY: number, endY: number): void {
    const way = Math.sign(to - from);
    plan.boards.push(boardBetween({x: from, y: startY}, {x: to, y: endY}, "rail", section.name, OWN_NUMBERS));
    plan.rails.push({
        section: section.name,
        start: {x: from + way * START_INSET, y: startY + MARBLE_RADIUS + STEP_DOWN},
        end: {x: to, y: endY},
        peg: {x: to - way * PEG_INSET, y: endY + PEG_HEIGHT * HALF},
    });
}

export function pageRunOf(sections: readonly SectionPlace[], room: RunRoom): RunPlan {
    const plan: MutablePlan = {boards: [], loose: [], lifts: [], rails: []};
    let before: SectionBuilder | undefined, top = sections.length === 0 ? 0 : sections[0].top - sections[0].gap;
    sections.forEach((section, index) => {
        const builder = new SectionBuilder(plan, section, room, index % 2 === 0), next = sections[index + 1];
        if (before !== undefined) {
            const startY = section.top - GAP_CLEARANCE - MARBLE_SIZE, endY = section.top - section.gap + GAP_CLEARANCE + BOARD_THICKNESS;
            cross(plan, section, before.at(LANE + JOIN), builder.at(0), startY, Math.min(endY, startY));
            top = Math.min(endY, startY) - STEP_DOWN;
        }
        const bottom = next === undefined ? section.bottom : next.top - GAP_CLEARANCE - MARBLE_SIZE + STEP_DOWN;
        builder.fill(top, bottom, next === undefined);
        before = builder;
    });
    return plan;
}
