import {commandBufferOf, INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig} from "../../generated/resources";
import type {FreeForAllConfig} from "../../generated/resources";
import {Crate, isAlive, NO_PLAYER, Pickup, Shell, Tank, TankRound} from "../components";
import {isServerHost, isVersus, TANKS_CONFIG_FILE, ticksOf} from "../session";
import {runsArena} from "../flow/runPhases";
import {RoundSystem} from "../roundSystem";
import {ShellContacts} from "../shellContacts";
import {ModeChoice, TanksCrew} from "../online/onlineComponents";
import {NO_PHASE_END, NO_SLOT, VersusKill, VersusMatch, VersusPhase, VersusStanding} from "./versusComponents";
import {copyVersus, FIRST_ROUND, resetVersus, showsVersus, TanksVersus} from "./versusState";
import {VersusTankHits} from "./versusContactsSystem";
import {StandingRecords} from "./versusRanking";

const MATCH_PREFAB_FIELD = "TanksConfig.freeForAll.matchPrefab";
const KILL_PREFAB_FIELD = "TanksConfig.freeForAll.killPrefab";
const FIRST_SLOT = 1;
const NO_COUNT = 0;
const ONE = 1;
const NO_KILL_SERIAL = 0;
const STANDING_WRITE_ROWS = {write: {standing: VersusStanding}};
const MATCH_ROWS = {write: {match: VersusMatch}};
const ROUND_ROWS = {read: {round: TankRound}};
const SHELL_ROWS = {read: {shell: Shell}};
const KILL_ROWS = {read: {kill: VersusKill}};
const CREW_ROWS = {read: {crew: TanksCrew, owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

class SlotTallies {
    public readonly wins: number[] = [];
    public readonly kills: number[] = [];
    public readonly deaths: number[] = [];
    public readonly shots: number[] = [];
    public readonly hits: number[] = [];
    public changed = false;

    public resize(slots: number): void {
        for (const tally of [this.wins, this.kills, this.deaths, this.shots, this.hits]) {
            tally.length = slots + FIRST_SLOT;
            tally.fill(NO_COUNT);
        }
        this.changed = false;
    }

    public add(tally: number[], slot: number): void {
        if (slot < FIRST_SLOT || slot >= tally.length) return;
        tally[slot]++;
        this.changed = true;
    }
}

export class VersusMatchSystem extends System {
    private _matches = this.createEntityQuery([VersusMatch]);
    private _standings = this.createEntityQuery([VersusStanding]);
    private _kills = this.createEntityQuery([VersusKill]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _tanks = this.createEntityQuery([Tank]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _pickups = this.createEntityQuery([Pickup]);
    private _crews = this.createEntityQuery([TanksCrew, GhostOwner]);
    private readonly _tallies = new SlotTallies();
    private readonly _records = new StandingRecords();
    private readonly _killedTargets = new Map<Entity, number>();
    private readonly _voteBaselines = new Map<number, number>();
    private _seenShells = new Set<Entity>();
    private _liveShells = new Set<Entity>();
    private _config!: FreeForAllConfig;
    private _buffer!: EntityCommandBuffer;
    private _tick = 0;
    private _killSerial = NO_KILL_SERIAL;
    private _roundWinner = NO_PLAYER;
    private _votes = NO_COUNT;
    private _voters = NO_COUNT;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [RoundSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        this._buffer = commandBufferOf(this.world);
        if (!isServerHost(this.world) || !isVersus(this.world)) {
            this.tearDown();
            return;
        }
        const config = this.world.resources.get(TanksConfig), versus = this.world.resources.getOrCreate(TanksVersus);
        this._config = config.freeForAll;
        this._tick = this.world.time.tickCount;
        this._tallies.resize(config.maxPlayers);
        const players = this.world.resources.get(NetworkServer).connections.length;
        if (players === NO_COUNT) {
            if (versus.phase !== VersusPhase.Waiting) this.endMatch(versus);
        } else if (versus.phase === VersusPhase.Waiting) {
            this.beginMatch(versus);
        } else {
            this.advance(versus);
        }
        this.world.resources.tryGet(VersusTankHits)?.clear();
        this.expireKills();
        this.showMatch(versus);
    }

    private advance(versus: TanksVersus): void {
        switch (versus.phase) {
            case VersusPhase.Countdown:
                if (this._tick < versus.phaseEndTick || !runsArena(this.world)) return;
                versus.phase = VersusPhase.Round;
                versus.phaseEndTick = NO_PHASE_END;
                return;
            case VersusPhase.Round:
                this.playRound(versus);
                return;
            case VersusPhase.Results:
                if (this._tick < versus.phaseEndTick) return;
                versus.round++;
                this.beginCountdown(versus);
                return;
            case VersusPhase.MatchOver:
                this.countRematchVotes(versus);
                if (this._voters > NO_COUNT && this._votes === this._voters) this.beginMatch(versus);
                return;
        }
    }

    private playRound(versus: TanksVersus): void {
        this._records.gather(this._standings);
        this.tallyShots();
        this.tallyHits();
        this._roundWinner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._roundWinner = round.winnerPlayer;
        });
        if (this._roundWinner !== NO_PLAYER) this._tallies.add(this._tallies.wins, this._roundWinner);
        this.applyTallies();
        if (this._roundWinner !== NO_PLAYER) this.endRound(versus, this._roundWinner);
    }

    private endRound(versus: TanksVersus, winner: number): void {
        this._records.gather(this._standings);
        versus.roundWinner = winner;
        const winnerWins = this._records.ofSlot(winner)?.wins ?? NO_COUNT, lastRound = versus.round + ONE >= this._config.rounds;
        if (winnerWins < this._config.roundWinsToWin && !lastRound) {
            versus.phase = VersusPhase.Results;
            versus.phaseEndTick = this._tick + ticksOf(this.world, this._config.resultsMs);
            return;
        }
        versus.phase = VersusPhase.MatchOver;
        versus.phaseEndTick = NO_PHASE_END;
        versus.matchWinner = this.leaderSlot();
        versus.rematchReady = NO_COUNT;
        this._voteBaselines.clear();
        this.countRematchVotes(versus);
    }

    private beginMatch(versus: TanksVersus): void {
        this._standings.stream(STANDING_WRITE_ROWS).consume(({standing}) => {
            standing.wins = standing.kills = standing.deaths = standing.shots = standing.hits = NO_COUNT;
        });
        versus.round = FIRST_ROUND;
        versus.matchWinner = NO_SLOT;
        versus.rematchReady = versus.rematchVoters = NO_COUNT;
        this.beginCountdown(versus);
    }

    private beginCountdown(versus: TanksVersus): void {
        versus.phase = VersusPhase.Countdown;
        versus.phaseEndTick = this._tick + ticksOf(this.world, this._config.countdownMs);
        versus.roundWinner = NO_SLOT;
        this.clearField();
    }

    private endMatch(versus: TanksVersus): void {
        resetVersus(versus);
        this._buffer.destroyQuery(this._standings);
        this._buffer.destroyQuery(this._kills);
        this._voteBaselines.clear();
        this._seenShells.clear();
    }

    private tearDown(): void {
        if (this._matches.entityCountIncludingDisabled() > NO_COUNT) this._buffer.destroyQuery(this._matches);
        if (this._standings.entityCountIncludingDisabled() > NO_COUNT) this._buffer.destroyQuery(this._standings);
        if (this._kills.entityCountIncludingDisabled() > NO_COUNT) this._buffer.destroyQuery(this._kills);
        const versus = this.world.resources.tryGet(TanksVersus);
        if (versus !== undefined && versus.phase !== VersusPhase.Waiting) resetVersus(versus);
    }

    private clearField(): void {
        const buffer = this._buffer;
        buffer.destroyQuery(this._tanks);
        buffer.destroyQuery(this._shells);
        buffer.destroyQuery(this._crates);
        buffer.destroyQuery(this._pickups);
        buffer.destroyQuery(this._rounds);
        buffer.destroyQuery(this._kills);
        this.world.resources.tryGet(ShellContacts)?.clear();
        this.world.resources.tryGet(VersusTankHits)?.clear();
        this._seenShells.clear();
    }

    private leaderSlot(): number {
        return this._records.ranked()[0]?.slot ?? this._roundWinner;
    }

    private tallyShots(): void {
        const live = this._liveShells;
        live.clear();
        this._shells.stream(SHELL_ROWS, WITH_ENTITIES).consume(({entity, shell}) => {
            live.add(entity);
            if (!this._seenShells.has(entity)) this._tallies.add(this._tallies.shots, shell.team);
        });
        this._liveShells = this._seenShells;
        this._seenShells = live;
    }

    private tallyHits(): void {
        const hits = this.world.resources.tryGet(VersusTankHits);
        if (hits === undefined || hits.count === NO_COUNT) return;
        const entities = this.world.entityManager, killed = this._killedTargets;
        killed.clear();
        for (let hit = 0; hit < hits.count; hit++) {
            const target = hits.targets[hit], tank = entities.getComponent<Tank>(target, Tank);
            this._tallies.add(this._tallies.hits, hits.shooterTeams[hit]);
            if (tank !== undefined && !isAlive(tank)) killed.set(target, hit);
        }
        for (const [target, hit] of killed) {
            const killer = hits.shooterTeams[hit], victim = entities.getComponent<Tank>(target, Tank)!.team;
            this._tallies.add(this._tallies.kills, killer);
            this._tallies.add(this._tallies.deaths, victim);
            this.spawnKill(killer, victim);
        }
    }

    private spawnKill(killer: number, victim: number): void {
        const prefab = requirePrefab(this._config.killPrefab, KILL_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const kill = this.world.resources.get(PrefabSpawner).spawn(this._buffer, prefab).rootComponent(VersusKill);
        kill.serial = ++this._killSerial;
        kill.killer = killer;
        kill.killerBot = this._records.ofSlot(killer)?.bot === true;
        kill.victim = victim;
        kill.victimBot = this._records.ofSlot(victim)?.bot === true;
        kill.expiryTick = this._tick + ticksOf(this.world, this._config.killFeedMs);
    }

    private applyTallies(): void {
        const tallies = this._tallies;
        if (!tallies.changed) return;
        this._standings.stream(STANDING_WRITE_ROWS).consume(({standing}) => {
            const slot = standing.slot;
            const wins = tallies.wins[slot] ?? NO_COUNT, kills = tallies.kills[slot] ?? NO_COUNT, deaths = tallies.deaths[slot] ?? NO_COUNT;
            const shots = tallies.shots[slot] ?? NO_COUNT, hits = tallies.hits[slot] ?? NO_COUNT;
            if (wins + kills + deaths + shots + hits === NO_COUNT) return Unchanged;
            standing.wins += wins;
            standing.kills += kills;
            standing.deaths += deaths;
            standing.shots += shots;
            standing.hits += hits;
            return undefined;
        });
        tallies.resize(tallies.wins.length - FIRST_SLOT);
    }

    private countRematchVotes(versus: TanksVersus): void {
        this._votes = this._voters = NO_COUNT;
        this._crews.stream(CREW_ROWS, INCLUDING_DISABLED).consume(({crew, owner}) => {
            this._voters++;
            if (crew.modeChoice === ModeChoice.Unreported) return;
            const baseline = this._voteBaselines.get(owner.connectionId);
            if (baseline === undefined) this._voteBaselines.set(owner.connectionId, crew.retryPresses);
            else if (crew.retryPresses !== baseline) this._votes++;
        });
        versus.rematchReady = this._votes;
        versus.rematchVoters = this._voters;
    }

    private expireKills(): void {
        const oldestShown = this._killSerial - this._config.killFeedLines;
        this._kills.stream(KILL_ROWS, WITH_ENTITIES).consume(({entity, kill}) => {
            if (this._tick >= kill.expiryTick || kill.serial <= oldestShown) this._buffer.destroyEntity(entity);
        });
    }

    private showMatch(versus: TanksVersus): void {
        if (this._matches.entityCountIncludingDisabled() === NO_COUNT) {
            const prefab = requirePrefab(this._config.matchPrefab, MATCH_PREFAB_FIELD, TANKS_CONFIG_FILE);
            copyVersus(this.world.resources.get(PrefabSpawner).spawn(this._buffer, prefab).rootComponent(VersusMatch), versus);
            return;
        }
        this._matches.stream(MATCH_ROWS).consume(({match}) => {
            if (showsVersus(match, versus)) return Unchanged;
            copyVersus(match, versus);
            return undefined;
        });
    }
}
