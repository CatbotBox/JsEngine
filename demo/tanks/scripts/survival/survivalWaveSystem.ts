import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig, TanksState} from "../../generated/config";
import type {TankSpawnPoint} from "../../generated/config";
import {BOT_OWNER, BOT_TEAM, isAlive, Tank} from "../components";
import {playsSurvival} from "../session";
import {runsArena} from "../flow/runPhases";
import {TanksGameFlowSystem} from "../flow/gameFlowSystem";
import {PlayerTankSystem} from "../playerTankSystem";
import {waveFieldBotsAt} from "../campaign";
import {botWakeTickOf, spawnBotTank} from "../bots/botSpawns";
import {TankBotSystem} from "../bots/tankBotSystem";
import {survivalArenaAt, waveLineupOf} from "./survivalWaves";

const NO_WAVE = -1;
const NO_BOTS = 0;
const NEXT_TICK = 1;
const TANK_ROWS = {read: {tank: Tank, position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SurvivalWaveSystem extends System {
    private _tanks = this.createEntityQuery([Tank, LocalPosition]);
    private readonly _occupiedXs: number[] = [];
    private readonly _occupiedYs: number[] = [];
    private readonly _lineup: number[] = [];
    private _lineupWave = NO_WAVE;
    private _lineupBots = NO_BOTS;
    private _buffer!: EntityCommandBuffer;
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
        this._tick = this.world.time.tickCount;
        this.clearWrecks();
        this.deploy(this.world.resources.get(TanksConfig), this.world.resources.get(TanksState));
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

    private deploy(config: TanksConfig, state: TanksState): void {
        if (state.waveDeployed >= state.waveBots) return;
        const points = survivalArenaAt(config.survival, state.wave).botPoints, fieldBots = waveFieldBotsAt(this.world, points.length);
        if (this._botsOnField >= fieldBots) return;
        const lineup = this.lineupOf(config, state), wakeTick = botWakeTickOf(this.world), clearance = config.survival.spawnClearanceUnits;
        while (state.waveDeployed < state.waveBots && this._botsOnField < fieldBots) {
            const point = this.freePoint(points, state.waveDeployed, clearance);
            if (point === undefined) return;
            const style = lineup[state.waveDeployed];
            spawnBotTank(this.world, this._buffer, {xUnits: point.xUnits, yUnits: point.yUnits, heading: point.heading, style}, BOT_OWNER, BOT_TEAM, wakeTick);
            this._occupiedXs.push(point.xUnits);
            this._occupiedYs.push(point.yUnits);
            state.waveDeployed++;
            this._botsOnField++;
        }
    }

    private lineupOf(config: TanksConfig, state: TanksState): readonly number[] {
        if (state.wave !== this._lineupWave || state.waveBots !== this._lineupBots) {
            waveLineupOf(config.survival, state.wave, state.waveBots, this._lineup);
            this._lineupWave = state.wave;
            this._lineupBots = state.waveBots;
        }
        return this._lineup;
    }

    private freePoint(points: readonly TankSpawnPoint[], first: number, clearance: number): TankSpawnPoint | undefined {
        for (let offset = 0; offset < points.length; offset++) {
            const point = points[(first + offset) % points.length];
            if (this.isClear(point.xUnits, point.yUnits, clearance)) return point;
        }
        return undefined;
    }

    private isClear(x: number, y: number, clearance: number): boolean {
        const xs = this._occupiedXs, ys = this._occupiedYs;
        for (let i = 0; i < xs.length; i++) {
            if (Math.hypot(xs[i] - x, ys[i] - y) < clearance) return false;
        }
        return true;
    }
}
