import {PLAYERS_TEAM} from "../../../../demo/tanks/scripts/components";
import {Obstacles} from "../obstacles";
import {ShellTrack} from "../shellTrack";
import type {MovingBox} from "../tankModel";
import type {SeenTank, Velocity2} from "../seen";
import {BACKWARD, FORWARD, isVulnerableAt, movingBoxOf, ReactionDelay, release, RELEASED} from "./playerPolicy";
import type {PlayerCommand, PlayerPolicy, PolicyContext} from "./playerPolicy";
import {laneTo, shotHitsAny} from "./shotLanes";
import {PathField} from "./pathField";
import type {Lane} from "./shotLanes";
import {PlanScorer, SHELL_WATCH_TICKS, turnOf, TurnMode} from "./skilledPlan";
import type {PlanCandidate, PlanSituation, ShellPath} from "./skilledPlan";

const DECISION_FRAMES = 3;
const VELOCITY_WINDOW_FRAMES = 6;
const BLOCKED_TARGET_PENALTY_UNITS = 25;
const PROTECTED_TARGET_PENALTY_UNITS = 30;
const CURRENT_TARGET_BONUS_UNITS = 6;
const NO_TARGET = -1;
const NO_TICKS = 0;
const FIRST_TICK = 1;
const CANDIDATES: readonly PlanCandidate[] = Object.values(TurnMode).flatMap(turnMode => [FORWARD, RELEASED, BACKWARD].map(drive => ({turnMode, drive})));
const NOT_PLANNED: PlanCandidate = {turnMode: TurnMode.Hold, drive: RELEASED};

function newShellPath(): ShellPath {
    return {xs: new Float64Array(SHELL_WATCH_TICKS + FIRST_TICK), ys: new Float64Array(SHELL_WATCH_TICKS + FIRST_TICK), lastLiveTick: NO_TICKS};
}

export class SkilledPolicy implements PlayerPolicy {
    private readonly driveObstacles: Obstacles;
    private readonly shotObstacles: Obstacles;
    private readonly scorer: PlanScorer;
    private readonly track = new ShellTrack();
    private readonly lane: Lane = {direction: 0, missUnits: 0, distanceUnits: 0};
    private readonly velocity: Velocity2 = {vx: 0, vy: 0};
    private readonly bots: SeenTank[] = [];
    private readonly botBoxes: MovingBox[] = [];
    private readonly targets: MovingBox[] = [];
    private readonly shiftedTargets: MovingBox[] = [];
    private readonly shellPaths: ShellPath[] = [];
    private plan: PlanCandidate = NOT_PLANNED;
    private aimDirection = 0;
    private targetEntity = NO_TARGET;
    private framesSinceDecision = DECISION_FRAMES;
    private pathField: PathField | undefined;
    private readonly reaction: ReactionDelay;

    public constructor(private readonly context: PolicyContext) {
        const blocks = context.perception.blocks;
        this.driveObstacles = new Obstacles(blocks);
        this.shotObstacles = new Obstacles(blocks);
        this.scorer = new PlanScorer(context.model, this.driveObstacles, this.shotObstacles);
        this.reaction = new ReactionDelay(context);
    }

    public decide(command: PlayerCommand): void {
        const perception = this.context.perception, own = perception.own, model = this.context.model;
        if (!own.alive) {
            release(command);
            this.framesSinceDecision = DECISION_FRAMES;
            return;
        }
        if (++this.framesSinceDecision >= DECISION_FRAMES) this.replan();
        command.turn = turnOf(this.plan.turnMode, own.heading, this.aimDirection, model.turnDirectionsPerTick);
        command.drive = this.plan.drive;
        command.fire = perception.tick >= own.nextFireTick && shotHitsAny(model, this.shotObstacles, own, this.shiftedTargetsNow(), this.track);
    }

    private shiftedTargetsNow(): readonly MovingBox[] {
        const frames = this.framesSinceDecision, shifted = this.shiftedTargets;
        shifted.length = 0;
        for (const target of this.targets) shifted.push({...target, x: target.x + target.vx * frames, y: target.y + target.vy * frames});
        return shifted;
    }

    private replan(): void {
        this.framesSinceDecision = 0;
        this.reaction.roll();
        const perception = this.context.perception, own = perception.own, tick = perception.tick;
        this.seeBots();
        this.shotObstacles.boxes.length = 0;
        this.shotObstacles.boxes.push(...perception.crates);
        this.driveObstacles.boxes.length = 0;
        this.driveObstacles.boxes.push(...this.botBoxes.filter((_, index) => this.bots[index].alive));
        this.targets.length = 0;
        this.bots.forEach((bot, index) => {
            if (isVulnerableAt(bot, tick)) this.targets.push(this.botBoxes[index]);
        });
        const target = this.chooseTarget();
        this.targetEntity = target === undefined ? NO_TARGET : this.bots[target].entity;
        const targetBox = target === undefined ? undefined : this.botBoxes[target];
        if (targetBox !== undefined) {
            const ahead = Math.hypot(targetBox.x - own.x, targetBox.y - own.y) / this.context.model.shellStepUnits;
            this.aimDirection = laneTo(own.x, own.y, targetBox.x + targetBox.vx * ahead, targetBox.y + targetBox.vy * ahead, this.lane).direction;
        }
        const situation: PlanSituation = {
            own, halfX: own.halfX, halfY: own.halfY, protectedTicks: Math.max(NO_TICKS, own.protectedUntilTick - tick), reloadTicks: Math.max(NO_TICKS, own.nextFireTick - tick),
            target: targetBox, targetEntity: this.targetEntity, aimDirection: this.aimDirection, bots: this.bots, shellPaths: this.watchShells(),
            huntField: this.huntFieldTo(targetBox),
        };
        let best = this.plan, bestScore = Number.NEGATIVE_INFINITY;
        for (const candidate of CANDIDATES) {
            const score = this.scorer.score(situation, candidate, this.plan);
            if (score <= bestScore) continue;
            best = candidate;
            bestScore = score;
        }
        this.plan = best;
    }

    private huntFieldTo(target: MovingBox | undefined): PathField | undefined {
        const own = this.context.perception.own;
        if (target === undefined || this.shotObstacles.lineClear(own.x, own.y, target.x, target.y, this.context.model.shellRadius)) return undefined;
        this.pathField ??= new PathField(this.context.perception.blocks, this.context.arenaHalfWidthUnits, this.context.arenaHalfHeightUnits, own.halfX);
        this.pathField.spreadFrom(target.x, target.y);
        return this.pathField;
    }

    private seeBots(): void {
        const perception = this.context.perception, delay = this.reaction.frames;
        this.bots.length = this.botBoxes.length = 0;
        for (const seen of perception.seen(delay).bots) {
            const velocity = perception.velocityOf(seen, delay, VELOCITY_WINDOW_FRAMES, this.velocity);
            const bot = {...seen, x: seen.x + velocity.vx * delay, y: seen.y + velocity.vy * delay};
            this.bots.push(bot);
            this.botBoxes.push(movingBoxOf(bot, velocity.vx, velocity.vy));
        }
    }

    private chooseTarget(): number | undefined {
        const own = this.context.perception.own, tick = this.context.perception.tick;
        let chosen: number | undefined, lowest = Number.POSITIVE_INFINITY;
        this.bots.forEach((bot, index) => {
            if (!bot.alive) return;
            let cost = Math.hypot(bot.x - own.x, bot.y - own.y);
            if (!this.shotObstacles.lineClear(own.x, own.y, bot.x, bot.y, this.context.model.shellRadius)) cost += BLOCKED_TARGET_PENALTY_UNITS;
            if (!isVulnerableAt(bot, tick)) cost += PROTECTED_TARGET_PENALTY_UNITS;
            if (bot.entity === this.targetEntity) cost -= CURRENT_TARGET_BONUS_UNITS;
            if (cost >= lowest) return;
            chosen = index;
            lowest = cost;
        });
        return chosen;
    }

    private watchShells(): ShellPath[] {
        const perception = this.context.perception, model = this.context.model, delay = this.reaction.frames, track = this.track, paths: ShellPath[] = [];
        for (const shell of perception.seen(delay).shells) {
            if (shell.team === PLAYERS_TEAM) continue;
            if (this.shellPaths.length <= paths.length) this.shellPaths.push(newShellPath());
            const path = this.shellPaths[paths.length];
            track.start(shell.x, shell.y, shell.stepX, shell.stepY, shell.wallHits);
            for (let tick = 0; tick < delay && track.live; tick++) track.step(model, this.shotObstacles);
            path.lastLiveTick = NO_TICKS;
            for (let tick = FIRST_TICK; tick <= SHELL_WATCH_TICKS && track.live; tick++) {
                track.step(model, this.shotObstacles);
                path.xs[tick] = track.x;
                path.ys[tick] = track.y;
                if (track.live) path.lastLiveTick = tick;
            }
            paths.push(path);
        }
        return paths;
    }
}
