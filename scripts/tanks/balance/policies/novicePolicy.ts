import {directionIndexOf, headingToward, signedHeadingOffset} from "../../../../demo/tanks/scripts/directions";
import type {SeenTank} from "../seen";
import {BACKWARD, FORWARD, ReactionDelay, release, RELEASED, TURN_LEFT, TURN_RIGHT} from "./playerPolicy";
import type {PlayerCommand, PlayerPolicy, PolicyContext} from "./playerPolicy";

const TURN_DEAD_ZONE_DIRECTIONS = 0.75;
const TURN_PULSE_FRAMES = 3;
const TURN_PULSE_ON_FRAMES = 2;
const DRIVE_FACING_DIRECTIONS = 2;
const STOP_RANGE_UNITS = 10;
const FIRE_TOLERANCE_DIRECTIONS = 1;
const STUCK_CHECK_FRAMES = 45;
const STUCK_DISTANCE_UNITS = 1;
const MOSTLY_DRIVING_FRACTION = 0.5;
const UNSTICK_FRAMES = 50;
const COIN_FLIP = 0.5;
const NO_DISTANCE = Number.POSITIVE_INFINITY;
const REACTION_ROLL_FRAMES = 30;

export class NovicePolicy implements PlayerPolicy {
    private frame = 0;
    private unstickFramesLeft = 0;
    private unstickTurn = TURN_RIGHT;
    private checkX = 0;
    private checkY = 0;
    private droveFrames = 0;
    private readonly reaction: ReactionDelay;

    public constructor(private readonly context: PolicyContext) {
        this.reaction = new ReactionDelay(context);
    }

    public decide(command: PlayerCommand): void {
        const perception = this.context.perception, own = perception.own;
        this.frame++;
        if (!own.alive) {
            release(command);
            this.restartStuckCheck(own);
            return;
        }
        if (this.unstickFramesLeft > 0) {
            this.unstickFramesLeft--;
            command.drive = BACKWARD;
            command.turn = this.unstickTurn;
            command.fire = false;
            return;
        }
        if (this.frame % REACTION_ROLL_FRAMES === 0) this.reaction.roll();
        const target = this.nearestBot(perception.seen(this.reaction.frames).bots, own);
        if (target === undefined) {
            release(command);
            return;
        }
        const dx = target.x - own.x, dy = target.y - own.y, bearing = headingToward(dx, dy), offset = signedHeadingOffset(own.heading, bearing);
        const pulseOn = this.frame % TURN_PULSE_FRAMES < TURN_PULSE_ON_FRAMES;
        command.turn = Math.abs(offset) > TURN_DEAD_ZONE_DIRECTIONS && pulseOn ? (offset > 0 ? TURN_RIGHT : TURN_LEFT) : RELEASED;
        command.drive = Math.abs(offset) < DRIVE_FACING_DIRECTIONS && Math.hypot(dx, dy) > STOP_RANGE_UNITS ? FORWARD : RELEASED;
        command.fire = Math.abs(signedHeadingOffset(directionIndexOf(own.heading), bearing)) <= FIRE_TOLERANCE_DIRECTIONS;
        this.watchForStuck(own, command.drive !== RELEASED);
    }

    private nearestBot(bots: readonly SeenTank[], own: Readonly<SeenTank>): SeenTank | undefined {
        let nearest: SeenTank | undefined, nearestDistance = NO_DISTANCE;
        for (const bot of bots) {
            if (!bot.alive) continue;
            const distance = Math.hypot(bot.x - own.x, bot.y - own.y);
            if (distance >= nearestDistance) continue;
            nearest = bot;
            nearestDistance = distance;
        }
        return nearest;
    }

    private watchForStuck(own: Readonly<SeenTank>, driving: boolean): void {
        if (driving) this.droveFrames++;
        if (this.frame % STUCK_CHECK_FRAMES !== 0) return;
        const stuck = this.droveFrames > STUCK_CHECK_FRAMES * MOSTLY_DRIVING_FRACTION && Math.hypot(own.x - this.checkX, own.y - this.checkY) < STUCK_DISTANCE_UNITS;
        this.restartStuckCheck(own);
        if (!stuck) return;
        this.unstickFramesLeft = UNSTICK_FRAMES;
        this.unstickTurn = this.context.random.next() < COIN_FLIP ? TURN_LEFT : TURN_RIGHT;
    }

    private restartStuckCheck(own: Readonly<SeenTank>): void {
        this.checkX = own.x;
        this.checkY = own.y;
        this.droveFrames = 0;
    }
}
