import {NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TanksPhase, TanksState} from "../../generated/resources";
import {Crate, NO_PICKUP, NO_PLAYER, PLAYERS_TEAM, Shell, Tank} from "../components";
import {isSolo} from "../session";
import {ShellContacts} from "../shellContacts";
import {ShellHitSystem} from "../shellHitSystem";
import {waveNumberOf} from "../survival/survivalWaves";
import {gained} from "./lifetimeStats";
import type {LifetimeStats} from "./lifetimeStats";
import {saveLifetimeStats, tanksProgressOf} from "./progress";

const NO_COUNT = 0;
const NO_TIME = 0;
const SHELL_ROWS = {read: {shell: Shell}};
const TANK_ROWS = {read: {tank: Tank}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class LifetimeStatsSystem extends System {
    private _shells = this.createEntityQuery([Shell]);
    private _tanks = this.createEntityQuery([Tank]);
    private readonly _crateHits = new Map<Entity, number>();
    private _seenShells = new Set<Entity>();
    private _liveShells = new Set<Entity>();
    private _stats!: LifetimeStats;
    private _kills = NO_COUNT;
    private _deaths = NO_COUNT;
    private _stageTimeMs = NO_TIME;
    private _pickupSerial = NO_PICKUP;
    private _phase: TanksPhase = TanksPhase.Title;
    private _playing = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShellHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(TanksState), solo = isSolo(this.world);
        this._stats = tanksProgressOf(this.world).stats;
        if (solo && state.phase !== TanksPhase.Title) this.countRun(state);
        this.follow(state);
        const playing = solo && state.phase === TanksPhase.Playing && !state.paused;
        if (playing) this.countField();
        else if (this._playing) saveLifetimeStats(this.world);
        this._playing = playing;
    }

    private countRun(state: Readonly<TanksState>): void {
        const stats = this._stats;
        stats.tanksDestroyed += gained(this._kills, state.kills);
        stats.tanksLost += gained(this._deaths, state.stageDeaths);
        stats.playedMs += gained(this._stageTimeMs, state.stageTimeMs);
        if (state.survival) stats.bestSurvivalWave = Math.max(stats.bestSurvivalWave, waveNumberOf(state.wave));
        else if (state.phase === TanksPhase.StageClear && this._phase === TanksPhase.Playing) stats.stagesCleared++;
    }

    private follow(state: Readonly<TanksState>): void {
        this._kills = state.kills;
        this._deaths = state.stageDeaths;
        this._stageTimeMs = state.stageTimeMs;
        this._phase = state.phase;
    }

    private countField(): void {
        this.countShots();
        this.countPickups();
        this.countHits();
    }

    private countShots(): void {
        this._liveShells.clear();
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell}) => {
            if (shell.team !== PLAYERS_TEAM) return;
            this._liveShells.add(entity);
            if (!this._seenShells.has(entity)) this._stats.shotsFired++;
        });
        [this._seenShells, this._liveShells] = [this._liveShells, this._seenShells];
    }

    private countPickups(): void {
        this._tanks.stream(TANK_ROWS).consume(({tank}) => {
            if (tank.playerNumber === NO_PLAYER) return;
            if (tank.lastPickupSerial !== NO_PICKUP && tank.lastPickupSerial !== this._pickupSerial) this._stats.powerUpsCollected++;
            this._pickupSerial = tank.lastPickupSerial;
        });
    }

    private countHits(): void {
        const contacts = this.world.resources.tryGet(ShellContacts), entities = this.world.entityManager;
        if (contacts === undefined || contacts.count === NO_COUNT) return;
        this._crateHits.clear();
        for (let contact = 0; contact < contacts.count; contact++) {
            const target = contacts.targets[contact], own = contacts.shooterTeams[contact] === PLAYERS_TEAM;
            const crate = entities.getComponent<Crate>(target, Crate);
            if (crate === undefined) {
                if (own) this._stats.shotsHit++;
                continue;
            }
            const hits = (this._crateHits.get(target) ?? NO_COUNT) + 1;
            this._crateHits.set(target, hits);
            if (own && hits === crate.hitPoints) this._stats.cratesBroken++;
        }
    }
}
