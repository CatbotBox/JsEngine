import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {ActionInput, PredictedSimulationGroup, writeActionInputValue} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {BotScaling, TanksConfig, TanksPhase, TanksState} from "../../generated/config";
import type {BotConfig, BotStyle} from "../../generated/config";
import {ArenaBlocks, ArenaBlocksSystem} from "../arenaBlocks";
import {isAlive, isProtectedAt, Tank} from "../components";
import {directionIndexOf, headingToward, signedHeadingOffset, wrappedHeading} from "../directions";
import {isCoop, tickSecondsOf, ticksOf} from "../session";
import {botScalingOf} from "../campaign";
import {botNoiseOf} from "./botNoise";
import {BotSight, LEFT_SIDE, NOT_ALIGNED, RIGHT_SIDE, TankBot} from "./tankBot";

const RELEASED = 0;
const PRESSED = 1;
const HALF = 0.5;
const COIN_FLIP = 0.5;
const NO_DISTANCE = Number.POSITIVE_INFINITY;
const NO_TARGET_INDEX = -1;
const NO_FLANK = 0;
const TARGET_ROWS = {read: {tank: Tank, position: LocalPosition}};
const BOT_ROWS = {read: {tank: Tank, position: LocalPosition}, write: {bot: TankBot, input: ActionInput}};
const WITH_ENTITIES = {includeEntity: true} as const;

interface BotIntent {
    drive: number;
    turn: number;
    fire: number;
}

export class TankBotSystem extends System {
    private _bots = this.createEntityQuery([TankBot, Tank, LocalPosition, ActionInput]);
    private _targets = this.createEntityQuery([Tank, LocalPosition]);
    private readonly _targetXs: number[] = [];
    private readonly _targetYs: number[] = [];
    private readonly _targetTeams: number[] = [];
    private readonly _intent: BotIntent = {drive: RELEASED, turn: RELEASED, fire: RELEASED};
    private _actions!: ProjectInputActions;
    private _blocks!: ArenaBlocks;
    private _tuning!: BotConfig;
    private readonly _scaling = new BotScaling();
    private _style!: BotStyle;
    private _tick = 0;
    private _shellRadiusUnits = 0;
    private _turnDeadZoneDirections = 0;
    private _reactionTicks = 0;
    private _wanderTicks = 0;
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
    }

    onUpdate(): void {
        const config = this.world.resources.get(TanksConfig), tuning = this._tuning = config.bot, scaling = botScalingOf(this.world, this._scaling);
        this._tick = this.world.time.tickCount;
        this._shellRadiusUnits = config.shell.radiusUnits;
        this._turnDeadZoneDirections = config.tank.turnDirectionsPerSecond * tuning.turnValue * tickSecondsOf(this.world) * HALF;
        this._reactionTicks = ticksOf(this.world, tuning.reactionMs * scaling.reactionMultiplier);
        this._wanderTicks = ticksOf(this.world, tuning.wanderMs);
        this._fighting = !isCoop(this.world) || this.world.resources.get(TanksState).phase === TanksPhase.Playing;
        this.gatherVulnerableTargets();
        this._bots.stream(BOT_ROWS, WITH_ENTITIES).consume(({entity, tank, position, bot, input}) => {
            this.decide(entity, tank, position.x, position.y, bot);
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

    private decide(entity: Entity, tank: Readonly<Tank>, x: number, y: number, bot: TankBot): void {
        const intent = this._intent;
        intent.drive = intent.turn = intent.fire = RELEASED;
        if (!isAlive(tank) || !this._fighting) {
            bot.sight = BotSight.NoTarget;
            bot.nextLookTick = this._tick;
            bot.alignedSinceTick = NOT_ALIGNED;
            return;
        }
        if (this._tick >= bot.nextLookTick) this.look(entity, tank.team, bot, x, y);
        if (bot.sight === BotSight.NoTarget) {
            bot.alignedSinceTick = NOT_ALIGNED;
            return;
        }
        const tuning = this._tuning, style = this._style = tuning.styles[bot.style];
        const dx = bot.aimX - x, dy = bot.aimY - y, bearing = headingToward(dx, dy), distance = Math.hypot(dx, dy);
        const wandering = bot.sight === BotSight.Blocked || this._tick < bot.wanderUntilTick;
        const closingIn = wandering || distance > style.engageRangeUnits;
        const retreating = !wandering && distance < style.retreatRangeUnits;
        const flank = closingIn ? style.flankDirections : NO_FLANK;
        const wanted = wrappedHeading(bearing + bot.wanderSide * (wandering ? tuning.wanderOffsetDirections : flank));
        const offset = signedHeadingOffset(tank.heading, wanted);
        if (Math.abs(offset) > this._turnDeadZoneDirections) intent.turn = Math.sign(offset) * tuning.turnValue;
        if ((closingIn || retreating) && Math.abs(offset) <= tuning.driveFacingDirections) {
            intent.drive = retreating ? -style.driveValue : style.driveValue;
            bot.droveSinceLook = true;
        }
        if (wandering) bot.alignedSinceTick = NOT_ALIGNED;
        else if (this.isReadyToFire(entity, tank, bot, bearing)) intent.fire = PRESSED;
    }

    private look(entity: Entity, team: number, bot: TankBot, x: number, y: number): void {
        const tuning = this._tuning, tick = this._tick;
        const stuck = bot.droveSinceLook && Math.hypot(x - bot.lookedFromX, y - bot.lookedFromY) < tuning.stuckDistanceUnits;
        bot.nextLookTick = tick + this._reactionTicks;
        bot.droveSinceLook = false;
        bot.lookedFromX = x;
        bot.lookedFromY = y;
        const target = this.nearestTargetTo(x, y, team);
        if (target === NO_TARGET_INDEX) {
            bot.sight = BotSight.NoTarget;
            return;
        }
        bot.aimX = this._targetXs[target];
        bot.aimY = this._targetYs[target];
        const sight = this._blocks.isSegmentClear(x, y, bot.aimX, bot.aimY, this._shellRadiusUnits) ? BotSight.Clear : BotSight.Blocked;
        if (stuck) {
            bot.wanderSide = -bot.wanderSide;
            bot.wanderUntilTick = tick + this._wanderTicks;
        } else if (sight === BotSight.Blocked && bot.sight !== BotSight.Blocked) {
            bot.wanderSide = botNoiseOf(tuning.randomSeed, entity, tick) < COIN_FLIP ? LEFT_SIDE : RIGHT_SIDE;
        }
        bot.sight = sight;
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

    private isReadyToFire(entity: Entity, tank: Readonly<Tank>, bot: TankBot, bearing: number): boolean {
        const tick = this._tick, aimError = Math.abs(signedHeadingOffset(directionIndexOf(tank.heading), bearing));
        if (aimError > this._tuning.aimToleranceDirections) {
            bot.alignedSinceTick = NOT_ALIGNED;
            return false;
        }
        if (bot.alignedSinceTick === NOT_ALIGNED) bot.alignedSinceTick = tick;
        const style = this._style, scaling = this._scaling, world = this.world;
        if (tick - bot.alignedSinceTick < ticksOf(world, style.aimHoldMs * scaling.aimHoldMultiplier) || tick < bot.nextShotTick || tick < tank.nextFireTick) return false;
        const intervalTicks = ticksOf(world, style.fireIntervalMs * scaling.fireIntervalMultiplier), jitterTicks = ticksOf(world, style.fireIntervalJitterMs * scaling.fireIntervalMultiplier);
        bot.nextShotTick = tick + intervalTicks + Math.floor(botNoiseOf(this._tuning.randomSeed, entity, tick) * jitterTicks);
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
