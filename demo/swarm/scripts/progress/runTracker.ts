import type {BossKind, SwarmState} from "../../generated/resources";

export interface RunRecord {
    ship: string;
    readonly earnsMedals: boolean;
    wave: number;
    kills: number;
    bestCombo: number;
    playTimeMs: number;
    readonly bossesDefeated: Map<BossKind, number>;
}

export interface TeamCounts {
    hitsTaken: number;
    bombsDropped: number;
}

export const NO_WAVE_CLEARED = -1;

const NO_KILLS = 0;
const NO_TIME_MS = 0;
const NO_DEFEATS = 0;
const ONE_DEFEAT = 1;

export class RunTracker {
    public run: RunRecord | undefined;
    public waveClearedUnhurt = NO_WAVE_CLEARED;
    public waveClearedWithoutBombs = NO_WAVE_CLEARED;
    private _killsBefore = NO_KILLS;
    private _timeBeforeMs = NO_TIME_MS;
    private _hitsTaken = 0;
    private _bombsDropped = 0;
    private _unhurt = false;
    private _bombless = false;

    public follow(state: SwarmState, ship: string, earnsMedals: boolean, team: TeamCounts, defeatedBosses: ReadonlySet<BossKind>): void {
        const run = this.run ?? this.begin(state, ship, earnsMedals, team);
        this.forgetClearedWave();
        if (team.hitsTaken > this._hitsTaken) this._unhurt = false;
        if (team.bombsDropped > this._bombsDropped) this._bombless = false;
        this._hitsTaken = team.hitsTaken;
        this._bombsDropped = team.bombsDropped;
        if (state.wave > run.wave) {
            if (this._unhurt) this.waveClearedUnhurt = run.wave;
            if (this._bombless) this.waveClearedWithoutBombs = run.wave;
            this._unhurt = true;
            this._bombless = true;
        }
        run.ship = ship;
        run.wave = state.wave;
        run.kills = state.kills - this._killsBefore;
        run.bestCombo = state.bestCombo;
        run.playTimeMs = state.runTimeMs - this._timeBeforeMs;
        for (const boss of defeatedBosses) run.bossesDefeated.set(boss, (run.bossesDefeated.get(boss) ?? NO_DEFEATS) + ONE_DEFEAT);
    }

    public finish(): RunRecord | undefined {
        const finished = this.run;
        this.run = undefined;
        this.forgetClearedWave();
        return finished;
    }

    private begin(state: SwarmState, ship: string, earnsMedals: boolean, team: TeamCounts): RunRecord {
        const sawWaveStart = state.intermissionRemainingMs > NO_TIME_MS;
        this._killsBefore = state.kills;
        this._timeBeforeMs = state.runTimeMs;
        this._hitsTaken = team.hitsTaken;
        this._bombsDropped = team.bombsDropped;
        this._unhurt = sawWaveStart;
        this._bombless = sawWaveStart;
        this.run = {ship, earnsMedals, wave: state.wave, kills: NO_KILLS, bestCombo: state.bestCombo, playTimeMs: NO_TIME_MS, bossesDefeated: new Map()};
        return this.run;
    }

    private forgetClearedWave(): void {
        this.waveClearedUnhurt = NO_WAVE_CLEARED;
        this.waveClearedWithoutBombs = NO_WAVE_CLEARED;
    }
}
