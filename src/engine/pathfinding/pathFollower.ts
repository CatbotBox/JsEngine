import {Component} from "../core/component";
import {Velocity} from "../motion/velocity";
import type {Waypoint} from "./waypoint";

const DEFAULT_RADIUS_UNITS = 0.5;
const STILL = 0;
const NOWHERE = 0;
const NOT_ASKED = Infinity;

export class PathFollower extends Component {
    static override readonly requires = [Velocity];

    public radiusUnits = DEFAULT_RADIUS_UNITS;
    public speedUnitsPerSecond = STILL;
    public isWalking = false;
    public hasWaypoint = false;
    public isWaiting = false;
    public targetX = NOWHERE;
    public targetY = NOWHERE;
    public askedX = NOT_ASKED;
    public askedY = NOT_ASKED;
    public readonly waypoint: Waypoint = {x: NOWHERE, y: NOWHERE};

    public goTo(x: number, y: number): void {
        if (!this.isWalking) {
            this.hasWaypoint = false;
            this.askedX = this.askedY = NOT_ASKED;
        }
        this.isWalking = true;
        this.targetX = x;
        this.targetY = y;
    }

    public stop(): void {
        this.isWalking = false;
    }
}
