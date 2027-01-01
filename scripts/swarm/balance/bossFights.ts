import {MS_PER_SECOND} from "../../../src/engine/math/units";
import type {BossesConfig, BossKind} from "../../../demo/swarm/generated/resources";
import {bossStatsOf} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {BossOutcome} from "./runTypes";
import type {BossFight} from "./runTypes";

interface ActiveFight {
    readonly boss: string;
    readonly wave: number;
    readonly startMs: number;
}

const NO_BOSSES = 0;

export class BossFights {
    public readonly fights: BossFight[] = [];
    private active: ActiveFight | undefined = undefined;
    private livesLost = 0;
    private lastLives = 0;

    public constructor(private readonly bosses: BossesConfig) {
    }

    public observe(liveBosses: number, firstLiveBoss: BossKind | undefined, wave: number, lives: number, nowMs: number): void {
        if (this.active === undefined && liveBosses > NO_BOSSES && firstLiveBoss !== undefined) {
            this.active = {boss: bossStatsOf(this.bosses, firstLiveBoss).name, wave, startMs: nowMs};
            this.livesLost = 0;
            this.lastLives = lives;
        }
        if (this.active === undefined) return;
        if (lives < this.lastLives) this.livesLost += this.lastLives - lives;
        this.lastLives = lives;
        if (liveBosses === NO_BOSSES) this.close(BossOutcome.Killed, nowMs);
    }

    public finish(outcome: BossOutcome, lives: number, nowMs: number): void {
        if (this.active === undefined) return;
        if (lives < this.lastLives) this.livesLost += this.lastLives - lives;
        this.close(outcome, nowMs);
    }

    private close(outcome: BossOutcome, nowMs: number): void {
        const active = this.active!;
        this.fights.push({boss: active.boss, wave: active.wave, outcome, seconds: (nowMs - active.startMs) / MS_PER_SECOND, livesLost: this.livesLost});
        this.active = undefined;
    }
}
