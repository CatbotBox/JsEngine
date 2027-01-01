import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig, TanksState} from "../../generated/resources";
import type {TankSpawnPoint} from "../../generated/resources";
import {BOT_OWNER, BOT_TEAM, Crate, isAlive, STANDARD_KIND, Tank} from "../components";
import {playsSurvival, TANKS_CONFIG_FILE} from "../session";
import {runsArena} from "../flow/runPhases";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {PlayerTankSystem} from "../playerTankSystem";
import {waveFieldBotsAt} from "../campaign";
import {botWakeTickOf, spawnBotTank} from "../bots/botSpawns";
import {TankBotSystem} from "../bots/tankBotSystem";
import {tankKindAt} from "../tankKinds";
import {noiseKeyOf} from "../seededNoise";
import {survivalArenaAt, waveLineupOf} from "./survivalWaves";

const NO_WAVE = -1;
const NO_BOTS = 0;
const NEXT_TICK = 1;
const NO_EXTENT = 0;
const TANK_PREFAB_FIELD = "TanksConfig.tankPrefab";
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}};
const CRATE_ROWS = {read: {position: LocalPosition, collider: AABBCollider}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SurvivalWaveSystem extends System {
    private _tanks = this.createEntityQuery([Tank, LocalPosition]);
    private _crates = this.createEntityQuery([Crate, LocalPosition, AABBCollider]);
    private readonly _occupiedXs: number[] = [];
    private readonly _occupiedYs: number[] = [];
    private readonly _crateXs: number[] = [];
    private readonly _crateYs: number[] = [];
    private readonly _crateHalfXs: number[] = [];
    private readonly _crateHalfYs: number[] = [];
    private readonly _halfExtentsByKind = new Map<number, number>();
    private readonly _lineup: number[] = [];
    private _lineupWave = NO_WAVE;
    private _lineupBots = NO_BOTS;
    private _buffer!: EntityCommandBuffer;
    private _config!: TanksConfig;
    private _tick = 0;
    private _botsOnField = NO_BOTS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksGameFlowSystem, PlayerTankSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TankBotSystem, PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireResourceForUpdate(TanksState);
    }

    onUpdate(): void {
        if (!runsArena(this.world) || !playsSurvival(this.world)) return;
        this._buffer = commandBufferOf(this.world);
        this._config = this.world.resources.get(TanksConfig);
        this._tick = this.world.time.tickCount;
        this.clearWrecks();
        this.deploy(this.world.resources.get(TanksState));
    }

    private clearWrecks(): void {
        this._occupiedXs.length = this._occupiedYs.length = 0;
        this._botsOnField = NO_BOTS;
        this._tanks.stream(TANK_ROWS, WITH_ENTITIES).consume(({entity, tank, position}) => {
            const alive = isAlive(tank);
            if (alive) {
                this._occupiedXs.push(position.x);
                this._occupiedYs.push(position.y);
            }
            if (tank.team !== BOT_TEAM) return;
            if (!alive && this._tick + NEXT_TICK >= tank.respawnTick) this._buffer.destroyEntity(entity);
            else this._botsOnField++;
        });
    }

    private gatherCrates(): void {
        this._crateXs.length = this._crateYs.length = this._crateHalfXs.length = this._crateHalfYs.length = 0;
        this._crates.stream(CRATE_ROWS).consume(({position, collider}) => {
            this._crateXs.push(position.x);
            this._crateYs.push(position.y);
            this._crateHalfXs.push(collider.halfExtentX);
            this._crateHalfYs.push(collider.halfExtentY);
        });
    }

    private deploy(state: TanksState): void {
        if (state.waveDeployed >= state.waveBots) return;
        const survival = this._config.survival, points = survivalArenaAt(survival, state.wave).botPoints, fieldBots = waveFieldBotsAt(this.world, points.length);
        if (this._botsOnField >= fieldBots) return;
        this.gatherCrates();
        const lineup = this.lineupOf(state), wakeTick = botWakeTickOf(this.world);
        while (state.waveDeployed < state.waveBots && this._botsOnField < fieldBots) {
            const style = lineup[state.waveDeployed], point = this.freePoint(points, state.waveDeployed, this.halfExtentOfStyle(style));
            if (point === undefined) return;
            spawnBotTank(this.world, this._buffer, {xUnits: point.xUnits, yUnits: point.yUnits, heading: point.heading, style}, BOT_OWNER, BOT_TEAM, wakeTick, noiseKeyOf(state.wave, state.waveDeployed));
            this._occupiedXs.push(point.xUnits);
            this._occupiedYs.push(point.yUnits);
            state.waveDeployed++;
            this._botsOnField++;
        }
    }

    private lineupOf(state: TanksState): readonly number[] {
        if (state.wave !== this._lineupWave || state.waveBots !== this._lineupBots) {
            waveLineupOf(this._config.survival, state.wave, state.waveBots, this._lineup);
            this._lineupWave = state.wave;
            this._lineupBots = state.waveBots;
        }
        return this._lineup;
    }

    private halfExtentOfStyle(style: number): number {
        const kind = this._config.bot.styles[style]?.kind ?? STANDARD_KIND, known = this._halfExtentsByKind.get(kind);
        if (known !== undefined) return known;
        const prefab = tankKindAt(this._config, kind).prefab ?? requirePrefab(this._config.tankPrefab, TANK_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const collider = this.world.resources.get(PrefabSpawner).templateOf(prefab).rootComponentDefaults(AABBCollider);
        const half = Math.max(collider?.halfExtentX ?? NO_EXTENT, collider?.halfExtentY ?? NO_EXTENT);
        this._halfExtentsByKind.set(kind, half);
        return half;
    }

    private freePoint(points: readonly TankSpawnPoint[], first: number, halfExtent: number): TankSpawnPoint | undefined {
        for (let offset = 0; offset < points.length; offset++) {
            const point = points[(first + offset) % points.length];
            if (this.isClear(point.xUnits, point.yUnits, halfExtent)) return point;
        }
        return undefined;
    }

    private isClear(x: number, y: number, halfExtent: number): boolean {
        const clearance = this._config.survival.spawnClearanceUnits, xs = this._occupiedXs, ys = this._occupiedYs;
        for (let i = 0; i < xs.length; i++) {
            if (Math.hypot(xs[i] - x, ys[i] - y) < clearance) return false;
        }
        for (let i = 0; i < this._crateXs.length; i++) {
            if (Math.abs(this._crateXs[i] - x) < this._crateHalfXs[i] + halfExtent && Math.abs(this._crateYs[i] - y) < this._crateHalfYs[i] + halfExtent) return false;
        }
        return true;
    }
}
