import {EntityQuery} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {ActionInput, actionInputValue, PredictionTick} from "../../../src/engine/network";
import {AABBCollider} from "../../../src/engine/physics";
import {LocalPosition} from "../../../src/engine/translation";
import {projectInputActionsOf} from "../../../demo/tanks/generated/inputActions";
import type {ProjectInputActions} from "../../../demo/tanks/generated/inputActions";
import {ArenaBlocks} from "../../../demo/tanks/scripts/arenaBlocks";
import {Crate, isAlive, isExpired, NO_PLAYER, Shell, Tank} from "../../../demo/tanks/scripts/components";
import {BotSight, TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {heldTicksOf, simulatedTickOf} from "../../../demo/tanks/scripts/flow/heldTicks";
import type {SeenBox, SeenFrame, SeenTank, Velocity2} from "./seen";

const TANK_ROWS = {read: {tank: Tank, position: LocalPosition, collider: AABBCollider, input: ActionInput}, optional: {bot: TankBot}};
const SHELL_ROWS = {read: {shell: Shell, position: LocalPosition}};
const CRATE_ROWS = {read: {crate: Crate, position: LocalPosition, collider: AABBCollider}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NO_TANK: SeenTank = {entity: -1, x: 0, y: 0, heading: 0, alive: false, protectedUntilTick: 0, nextFireTick: 0, halfX: 0, halfY: 0, driving: false, sightBlocked: false, kills: 0};
const NO_HIT_POINTS = 0;
const STILL = 0;
const MAX_PLAUSIBLE_UNITS_PER_TICK = 1;
const NOT_OBSERVED = Number.NaN;
const UNSEEN_TICK = 0;

function emptyFrame(): SeenFrame {
    return {tick: UNSEEN_TICK, bots: [], shells: []};
}

export class TankPerception {
    public own: SeenTank = {...NO_TANK};
    public readonly crates: SeenBox[] = [];
    public readonly blocks: ArenaBlocks;
    public tick = 0;
    private observedAt = NOT_OBSERVED;
    private readonly frames: SeenFrame[];
    private newest = 0;
    private readonly tanks: EntityQuery;
    private readonly shells: EntityQuery;
    private readonly crateQuery: EntityQuery;
    private readonly actions: ProjectInputActions;

    public constructor(private readonly world: World, historyFrames: number) {
        this.tanks = new EntityQuery(world, [Tank, LocalPosition, AABBCollider, ActionInput]);
        this.shells = new EntityQuery(world, [Shell, LocalPosition]);
        this.crateQuery = new EntityQuery(world, [Crate, LocalPosition, AABBCollider]);
        this.blocks = world.resources.getOrCreate(ArenaBlocks);
        this.actions = projectInputActionsOf(world);
        this.frames = Array.from({length: historyFrames}, emptyFrame);
    }

    public simulationAdvanced(): boolean {
        return simulatedTickOf(this.world) !== this.observedAt;
    }

    public observe(): void {
        const held = heldTicksOf(this.world);
        this.observedAt = simulatedTickOf(this.world);
        this.tick = this.world.resources.getOrCreate(PredictionTick).tick - held;
        this.newest = (this.newest + 1) % this.frames.length;
        const frame = this.frames[this.newest], actions = this.actions;
        frame.tick = this.tick;
        frame.bots.length = frame.shells.length = this.crates.length = 0;
        this.own = {...NO_TANK};
        this.tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank, position, collider, input, bot}) => {
            const seen: SeenTank = {
                entity, x: position.x, y: position.y, heading: tank.heading, alive: isAlive(tank),
                protectedUntilTick: tank.protectedUntilTick - held, nextFireTick: tank.nextFireTick - held,
                halfX: collider.halfExtentX, halfY: collider.halfExtentY,
                driving: actionInputValue(input, actions.forward) > STILL || actionInputValue(input, actions.back) > STILL,
                sightBlocked: bot?.sight === BotSight.Blocked, kills: tank.kills,
            };
            if (tank.playerNumber === NO_PLAYER) frame.bots.push(seen);
            else this.own = seen;
        });
        this.shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell, position}) => {
            if (!isExpired(shell)) frame.shells.push({entity, x: position.x, y: position.y, stepX: shell.stepXUnits, stepY: shell.stepYUnits, wallHits: shell.wallHits, team: shell.team});
        });
        this.crateQuery.stream(CRATE_ROWS).consume(({crate, position, collider}) => {
            if (crate.hitPoints > NO_HIT_POINTS) this.crates.push({x: position.x, y: position.y, halfX: collider.halfExtentX, halfY: collider.halfExtentY});
        });
    }

    public forget(): void {
        for (const frame of this.frames) {
            frame.bots.length = frame.shells.length = 0;
            frame.tick = this.tick;
        }
    }

    public seen(delayFrames: number): SeenFrame {
        const length = this.frames.length, back = Math.min(delayFrames, length - 1);
        return this.frames[(this.newest - back + length) % length];
    }

    public current(): SeenFrame {
        return this.frames[this.newest];
    }

    public velocityOf(bot: Readonly<SeenTank>, delayFrames: number, windowFrames: number, into: Velocity2): Velocity2 {
        const now = this.seen(delayFrames), before = this.seen(delayFrames + windowFrames), ticks = now.tick - before.tick;
        const old = before.bots.find(other => other.entity === bot.entity);
        into.vx = into.vy = STILL;
        if (old === undefined || ticks <= STILL || !old.alive || !bot.alive) return into;
        const vx = (bot.x - old.x) / ticks, vy = (bot.y - old.y) / ticks;
        if (Math.hypot(vx, vy) > MAX_PLAUSIBLE_UNITS_PER_TICK) return into;
        into.vx = vx;
        into.vy = vy;
        return into;
    }

    public dispose(): void {
        this.tanks.dispose();
        this.shells.dispose();
        this.crateQuery.dispose();
    }
}
