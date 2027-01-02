import type {Random} from "../../src/engine/math";
import {spotIn} from "./spots";
import {WALK_UNITS_PER_SECOND, within} from "./loadScenario";
import type {LoadWalker} from "./loadGame";
import type {Spot} from "./loadScenario";

const STROLL_UNITS = 25;
const FAR_WALK_CHANCE = 0.1;
const REST_CHANCE = 0.4;
const SHORTEST_REST_SECONDS = 0.5;
const LONGEST_REST_SECONDS = 5;
const LONGEST_WALK_SECONDS = 12;
const ARRIVED_UNITS = 0.5;
const STILL = 0;
const LARGEST_SEED = 2 ** 31;

export interface WalkDirection {
    readonly x: number;
    readonly y: number;
}

const STANDING: WalkDirection = {x: STILL, y: STILL};

function directionAlong(distanceUnits: number): number {
    return Math.abs(distanceUnits) < ARRIVED_UNITS ? STILL : Math.sign(distanceUnits);
}

export class Walker implements LoadWalker {
    private x: number;
    private y: number;
    private goal: Spot;
    private restSecondsLeft = 0;
    private walkSecondsLeft = LONGEST_WALK_SECONDS;

    public constructor(start: Spot, private readonly halfSizeUnits: number, private readonly random: Random) {
        this.x = start.x;
        this.y = start.y;
        this.goal = this.nextGoal();
    }

    public get position(): Spot {
        return {x: this.x, y: this.y};
    }

    public step(seconds: number): WalkDirection {
        if (this.restSecondsLeft > 0) {
            this.restSecondsLeft -= seconds;
            return STANDING;
        }
        this.walkSecondsLeft -= seconds;
        const direction = {x: directionAlong(this.goal.x - this.x), y: directionAlong(this.goal.y - this.y)};
        const hasArrived = direction.x === STILL && direction.y === STILL;
        if (hasArrived || this.walkSecondsLeft <= 0) {
            this.startNextWalk();
            return STANDING;
        }
        this.x = within(this.x + direction.x * WALK_UNITS_PER_SECOND * seconds, this.halfSizeUnits);
        this.y = within(this.y + direction.y * WALK_UNITS_PER_SECOND * seconds, this.halfSizeUnits);
        return direction;
    }

    private startNextWalk(): void {
        this.goal = this.nextGoal();
        this.walkSecondsLeft = LONGEST_WALK_SECONDS;
        if (this.random.next() < REST_CHANCE) this.restSecondsLeft = this.random.between(SHORTEST_REST_SECONDS, LONGEST_REST_SECONDS);
    }

    private nextGoal(): Spot {
        const {random, halfSizeUnits} = this;
        if (random.next() < FAR_WALK_CHANCE) return spotIn(halfSizeUnits, random.indexBelow(LARGEST_SEED));
        return {
            x: within(this.x + random.between(-STROLL_UNITS, STROLL_UNITS), halfSizeUnits),
            y: within(this.y + random.between(-STROLL_UNITS, STROLL_UNITS), halfSizeUnits),
        };
    }
}
