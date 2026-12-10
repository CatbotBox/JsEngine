import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ActionInput, PredictedSimulationGroup, writeActionInputValue} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {BotScaling, TanksConfig, TanksPhase, TanksState} from "../../generated/config";
import type {BotConfig, BotStyle} from "../../generated/config";
import {ArenaBlocks, ArenaBlocksSystem} from "../arenaBlocks";
import {isAlive, isProtectedAt, Pickup, Tank} from "../components";
import {directionIndexOf, headingToward, signedHeadingOffset, wrappedHeading} from "../directions";
import {isCoop, tickSecondsOf, ticksOf} from "../session";
import {botScalingOf} from "../campaign";
import {seededNoiseOf} from "../seededNoise";
import {simulatedTickOf} from "../flow/heldTicks";
import {BotSight, LEFT_SIDE, NOT_ALIGNED, RIGHT_SIDE, TankBot} from "./tankBot";
import {BotPaths} from "./botPaths";
import type {Waypoint} from "./botPaths";

const RELEASED = 0;
const PRESSED = 1;
const HALF = 0.5;
const COIN_FLIP = 0.5;
const NO_DISTANCE = Number.POSITIVE_INFINITY;
const NO_TARGET_INDEX = -1;
const NO_FLANK = 0;
const TARGET_ROWS = {read: {tank: Tank, position: LocalPosition}};
const PICKUP_ROWS = {read: {pickup: Pickup, position: LocalPosition}};
const BOT_ROWS = {read: {tank: Tank, position: LocalPosition, collider: AABBCollider}, write: {bot: TankBot, input: ActionInput}};

interface BotIntent {
    drive: number;
    turn: number;
    fire: number;
}

export class TankBotSystem extends System {
    private _bots = this.createEntityQuery([TankBot, Tank, LocalPosition, AABBCollider, ActionInput]);
    private _targets = this.createEntityQuery([Tank, LocalPosition]);
    private _pickups = this.createEntityQuery([Pickup, LocalPosition]);
    private readonly _targetXs: number[] = [];
    private readonly _targetYs: number[] = [];
    private readonly _targetTeams: number[] = [];
    private readonly _pickupXs: number[] = [];
    private readonly _pickupYs: number[] = [];
    private readonly _intent: BotIntent = {drive: RELEASED, turn: RELEASED, fire: RELEASED};
    private _actions!: ProjectInputActions;
    private _blocks!: ArenaBlocks;
    private _paths!: BotPaths;
    private readonly _waypoint: Waypoint = {x: 0, y: 0};
    private _config!: TanksConfig;
    private _tuning!: BotConfig;
    private readonly _scaling = new BotScaling();
    private _style!: BotStyle;
    private _tick = 0;
    private _noiseTick = 0;
    private _shellRadiusUnits = 0;
    private _turnDeadZoneDirections = 0;
    private _reactionTicks = 0;
    private _stuckDistanceUnits = 0;
    private _wanderTicks = 0;
    private _fetchRangeUnits = 0;
    private _fighting = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ArenaBlocksSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._bots);
        this._actions = projectInputActionsOf(this.world);
        this._blocks = this.world.resources.getOrCreate(ArenaBlocks);
        this._paths = this.world.resources.getOrCreate(BotPaths);
    }

    onUpdate(): void {
        const config = this._config = this.world.resources.get(TanksConfig), tuning = this._tuning = config.bot, scaling = botScalingOf(this.world, this._scaling);
        this._tick = this.world.time.tickCount;
        this._noiseTick = simulatedTickOf(this.world);
        this._shellRadiusUnits = config.shell.radiusUnits;
        this._turnDeadZoneDirections = config.tank.turnDirectionsPerSecond * tuning.turnValue * tickSecondsOf(this.world) * HALF;
        this._reactionTicks = ticksOf(this.world, tuning.reactionMs * scaling.reactionMultiplier);
        this._stuckDistanceUnits = tuning.stuckDistanceUnits * this._reactionTicks / ticksOf(this.world, tuning.reactionMs);
        this._wanderTicks = ticksOf(this.world, tuning.wanderMs);
        this._fetchRangeUnits = config.powerUps.botFetchRangeUnits;
        this._fighting = !isCoop(this.world) || this.world.resources.get(TanksState).phase === TanksPhase.Playing;
        this.gatherVulnerableTargets();
        this.gatherLivePickups();
        this._bots.stream(BOT_ROWS).consume(({tank, position, collider, bot, input}) => {
            this.decide(tank, position.x, position.y, collider.halfExtentX, bot);
            return this.press(input) ? undefined : Unchanged;
        });
    }

    private gatherVulnerableTargets(): void {
        const xs = this._targetXs, ys = this._targetYs, teams = this._targetTeams;
        xs.length = ys.length = teams.length = 0;
        this._targets.stream(TARGET_ROWS).consume(({tank, position}) => {
            if (!isAlive(tank) || isProtectedAt(tank, this._tick)) return;
            xs.push(position.x);
            ys.push(position.y);
            teams.push(tank.team);
        });
    }

    private gatherLivePickups(): void {
        const xs = this._pickupXs, ys = this._pickupYs;
        xs.length = ys.length = 0;
        this._pickups.stream(PICKUP_ROWS).consume(({pickup, position}) => {
            if (this._tick >= pickup.expiryTick) return;
            xs.push(position.x);
            ys.push(position.y);
        });
    }

    private decide(tank: Readonly<Tank>, x: number, y: number, halfUnits: number, bot: TankBot): void {
        const intent = this._intent;
        intent.drive = intent.turn = intent.fire = RELEASED;
        if (!isAlive(tank) || !this._fighting) {
            bot.sight = BotSight.NoTarget;
            bot.nextLookTick = this._tick;
            bot.alignedSinceTick = NOT_ALIGNED;
            return;
        }
        if (this._tick >= bot.nextLookTick) this.look(tank, bot, x, y, halfUnits);
        const tuning = this._tuning, style = this._style = tuning.styles[bot.style];
        if (bot.sight === BotSight.Pickup) {
            bot.alignedSinceTick = NOT_ALIGNED;
            this.steer(bot, tank.heading, headingToward(bot.aimX - x, bot.aimY - y), style.driveValue);
            return;
        }
        if (bot.sight === BotSight.NoTarget) {
            bot.alignedSinceTick = NOT_ALIGNED;
            if (bot.followsPath) this.steer(bot, tank.heading, headingToward(bot.pathX - x, bot.pathY - y), style.driveValue);
            return;
        }
        const dx = bot.aimX - x, dy = bot.aimY - y, bearing = headingToward(dx, dy), distance = Math.hypot(dx, dy);
        const unsticking = this._tick < bot.wanderUntilTick, pathing = bot.followsPath && !unsticking;
        const wandering = unsticking || (bot.sight === BotSight.Blocked && !pathing);
        const closingIn = wandering || pathing || distance > style.engageRangeUnits;
        const retreating = !wandering && !pathing && distance < style.retreatRangeUnits;
        const flank = closingIn && !pathing ? style.flankDirections : NO_FLANK;
        const towardTarget = pathing ? headingToward(bot.pathX - x, bot.pathY - y) : directionIndexOf(bearing);
        const wanted = wrappedHeading(towardTarget + bot.wanderSide * (wandering ? tuning.wanderOffsetDirections : flank));
        this.steer(bot, tank.heading, wanted, retreating ? -style.driveValue : closingIn ? style.driveValue : RELEASED);
        if (wandering || bot.sight === BotSight.Blocked) bot.alignedSinceTick = NOT_ALIGNED;
        else if (this.isReadyToFire(tank, bot, bearing)) intent.fire = PRESSED;
    }

    private steer(bot: TankBot, heading: number, wanted: number, drive: number): void {
        const intent = this._intent, offset = signedHeadingOffset(heading, wanted);
        if (Math.abs(offset) > this._turnDeadZoneDirections) intent.turn = Math.sign(offset) * this._tuning.turnValue;
        if (drive === RELEASED || Math.abs(offset) > this._tuning.driveFacingDirections) return;
        intent.drive = drive;
        bot.droveSinceLook = true;
    }

    private look(tank: Readonly<Tank>, bot: TankBot, x: number, y: number, halfUnits: number): void {
        const tuning = this._tuning, tick = this._tick;
        const stuck = bot.droveSinceLook && Math.hypot(x - bot.lookedFromX, y - bot.lookedFromY) < this._stuckDistanceUnits;
        bot.nextLookTick = tick + this._reactionTicks;
        bot.droveSinceLook = false;
        bot.lookedFromX = x;
        bot.lookedFromY = y;
        if (!stuck && this.spotPickup(bot, x, y)) return;
        const target = this.nearestTargetTo(x, y, tank.team);
        if (target === NO_TARGET_INDEX) {
            bot.sight = BotSight.NoTarget;
            const away = Math.hypot(tank.spawnXUnits - x, tank.spawnYUnits - y) > tuning.regroupRadiusUnits;
            this.followPath(bot, away && this.pathWaypoint(x, y, tank.spawnXUnits, tank.spawnYUnits, halfUnits));
            return;
        }
        bot.aimX = this._targetXs[target];
        bot.aimY = this._targetYs[target];
        const sight = this._blocks.isSegmentClear(x, y, bot.aimX, bot.aimY, this._shellRadiusUnits) ? BotSight.Clear : BotSight.Blocked;
        if (stuck) {
            bot.wanderSide = -bot.wanderSide;
            bot.wanderUntilTick = tick + this._wanderTicks;
        } else if (sight === BotSight.Blocked && bot.sight !== BotSight.Blocked) {
            bot.wanderSide = seededNoiseOf(tuning.randomSeed, bot.noiseKey, this._noiseTick) < COIN_FLIP ? LEFT_SIDE : RIGHT_SIDE;
        }
        bot.sight = sight;
        this.followPath(bot, this.needsPath(bot, x, y, halfUnits) && this.pathWaypoint(x, y, bot.aimX, bot.aimY, halfUnits));
    }

    private spotPickup(bot: TankBot, x: number, y: number): boolean {
        const xs = this._pickupXs, ys = this._pickupYs;
        let nearest = NO_TARGET_INDEX, nearestDistance = this._fetchRangeUnits;
        for (let i = 0; i < xs.length; i++) {
            const distance = Math.hypot(xs[i] - x, ys[i] - y);
            if (distance >= nearestDistance || !this._blocks.isSegmentClear(x, y, xs[i], ys[i], this._shellRadiusUnits)) continue;
            nearest = i;
            nearestDistance = distance;
        }
        if (nearest === NO_TARGET_INDEX) return false;
        bot.aimX = xs[nearest];
        bot.aimY = ys[nearest];
        bot.sight = BotSight.Pickup;
        bot.followsPath = false;
        return true;
    }

    private followPath(bot: TankBot, found: boolean): void {
        bot.followsPath = found;
        if (!found) return;
        bot.pathX = this._waypoint.x;
        bot.pathY = this._waypoint.y;
    }

    private needsPath(bot: TankBot, x: number, y: number, halfUnits: number): boolean {
        if (bot.sight === BotSight.Blocked) return true;
        const style = this._tuning.styles[bot.style];
        return Math.hypot(bot.aimX - x, bot.aimY - y) > style.engageRangeUnits && !this._blocks.isSegmentClear(x, y, bot.aimX, bot.aimY, halfUnits);
    }

    private pathWaypoint(x: number, y: number, targetX: number, targetY: number, halfUnits: number): boolean {
        const config = this._config, tuning = this._tuning;
        this._paths.prepare(this._blocks, config.viewWidthUnits, config.viewHeightUnits, tuning.pathCellUnits, halfUnits);
        return this._paths.waypointToward(this._blocks, x, y, targetX, targetY, tuning.pathLookaheadCells, this._waypoint);
    }

    private nearestTargetTo(x: number, y: number, team: number): number {
        const xs = this._targetXs, ys = this._targetYs, teams = this._targetTeams;
        let nearest = NO_TARGET_INDEX, nearestDistance = NO_DISTANCE;
        for (let i = 0; i < xs.length; i++) {
            if (teams[i] === team) continue;
            const distance = Math.hypot(xs[i] - x, ys[i] - y);
            if (distance >= nearestDistance) continue;
            nearest = i;
            nearestDistance = distance;
        }
        return nearest;
    }

    private isReadyToFire(tank: Readonly<Tank>, bot: TankBot, bearing: number): boolean {
        const tick = this._tick, aimError = Math.abs(signedHeadingOffset(directionIndexOf(tank.heading), bearing));
        if (aimError > this._tuning.aimToleranceDirections) {
            bot.alignedSinceTick = NOT_ALIGNED;
            return false;
        }
        if (bot.alignedSinceTick === NOT_ALIGNED) bot.alignedSinceTick = tick;
        const style = this._style, scaling = this._scaling, world = this.world;
        if (tick - bot.alignedSinceTick < ticksOf(world, style.aimHoldMs * scaling.aimHoldMultiplier) || tick < bot.nextShotTick || tick < tank.nextFireTick) return false;
        const intervalTicks = ticksOf(world, style.fireIntervalMs * scaling.fireIntervalMultiplier), jitterTicks = ticksOf(world, style.fireIntervalJitterMs * scaling.fireIntervalMultiplier);
        bot.nextShotTick = tick + intervalTicks + Math.floor(seededNoiseOf(this._tuning.randomSeed, bot.noiseKey, this._noiseTick) * jitterTicks);
        return true;
    }

    private press(input: ActionInput): boolean {
        const actions = this._actions, intent = this._intent;
        let changed = writeActionInputValue(input, actions.forward, Math.max(RELEASED, intent.drive));
        changed = writeActionInputValue(input, actions.back, Math.max(RELEASED, -intent.drive)) || changed;
        changed = writeActionInputValue(input, actions.turnRight, Math.max(RELEASED, intent.turn)) || changed;
        changed = writeActionInputValue(input, actions.turnLeft, Math.max(RELEASED, -intent.turn)) || changed;
        changed = writeActionInputValue(input, actions.fire, intent.fire) || changed;
        return changed;
    }
}
