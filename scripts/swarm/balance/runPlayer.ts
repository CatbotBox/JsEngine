import type {World} from "../../../src/engine/core";
import {Input, Key} from "../../../src/engine/input";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "../../../src/engine/math/units";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/resources";
import type {Int} from "../../../src/engine/scene";
import {SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {shipLoadoutOf} from "../../../demo/swarm/scripts/augments/shipLoadouts";
import {SwarmBot} from "./bot";
import {BotInput} from "./botInput";
import {BotRandom} from "./botRandom";
import {BossFights} from "./bossFights";
import {HitCauses} from "./hitCauses";
import {SwarmPerception} from "./perception";
import {AugmentAction, chooseAugment} from "./augmentPolicy";
import {BossOutcome, RunOutcome} from "./runTypes";
import type {AugmentOffer, RunJob, RunResult, ShipHit} from "./runTypes";
import {FRAME_MS, nextTask} from "../../balance/frames";

const CHOICE_KEYS: readonly Key[] = [Key.Num1, Key.Num2, Key.Num3];
const YIELD_EVERY_FRAMES = 600;
const BOT_SEED_SALT = 0x5eed;
const NO_REROLLS = 0;
const NOT_PICKED = 0;
const CLEARED_WAVE_OFFSET = 1;
const FRAMES_PER_SECOND = MS_PER_SECOND / FRAME_MS;

export class RunPlayer {
    private readonly state: SwarmState;
    private readonly config: SwarmConfig;
    private readonly perception: SwarmPerception;
    private readonly bot: SwarmBot;
    private readonly input: BotInput;
    private readonly random: BotRandom;
    private readonly bossFights: BossFights;
    private readonly hitCauses: HitCauses;
    private readonly hits: ShipHit[] = [];
    private readonly offers: AugmentOffer[] = [];
    private handledChoices: readonly Int[] | undefined = undefined;
    private rerolls = NO_REROLLS;
    private frame = 0;

    public constructor(private readonly world: World, private readonly job: RunJob) {
        this.state = world.resources.get(SwarmState);
        this.config = world.resources.get(SwarmConfig);
        this.perception = new SwarmPerception(world);
        this.random = new BotRandom(job.settings.seed ^ BOT_SEED_SALT);
        this.bot = new SwarmBot({reactionMs: job.settings.reactionMs, aimErrorDegrees: job.settings.aimErrorDegrees}, this.random, FRAME_MS);
        this.input = new BotInput(world.resources.getOrCreate(Input));
        this.bossFights = new BossFights(this.config.bosses);
        this.hitCauses = new HitCauses(world, () => this.perception.firstLiveBoss, cause => this.hits.push({wave: this.state.wave, cause, seconds: this.nowMs() / MS_PER_SECOND}));
    }

    public async play(): Promise<RunResult> {
        const settings = this.job.settings, state = this.state, maxFrames = settings.maxMinutes * SECONDS_PER_MINUTE * FRAMES_PER_SECOND;
        let outcome: RunOutcome = RunOutcome.TimedOut;
        for (; this.frame < maxFrames; this.frame++) {
            if (state.phase === SwarmPhase.GameOver) {
                outcome = RunOutcome.Died;
                break;
            }
            if (state.wave > settings.maxWave) {
                outcome = RunOutcome.Capped;
                break;
            }
            if (state.phase === SwarmPhase.Choosing) this.choose();
            else this.fight();
            this.world.step(FRAME_MS);
            if (this.frame % YIELD_EVERY_FRAMES === 0) await nextTask();
        }
        this.bossFights.finish(outcome === RunOutcome.Died ? BossOutcome.Died : BossOutcome.Unfinished, state.lives, this.nowMs());
        return this.result(outcome);
    }

    private nowMs(): number {
        return this.frame * FRAME_MS;
    }

    private fight(): void {
        const view = this.perception.view(FRAME_MS);
        this.bossFights.observe(this.perception.liveBosses, this.perception.firstLiveBoss, this.state.wave, this.state.lives, this.nowMs());
        this.input.apply(this.bot.decide(view), this.world.resources.get(SwarmArena).view);
    }

    private choose(): void {
        this.input.release();
        const state = this.state, offered = state.augmentChoices;
        if (offered === this.handledChoices) return;
        this.handledChoices = offered;
        const list = this.config.augments.list, ship = this.perception.ship();
        const choice = chooseAugment(this.job.settings.policy, offered, list, shipLoadoutOf(this.world, ship.model), state.rerolls, this.random);
        const wave = state.wave - CLEARED_WAVE_OFFSET, names = offered.map(augment => list[augment].name);
        switch (choice.action) {
            case AugmentAction.Reroll:
                this.rerolls++;
                this.input.tap(Key.R);
                return;
            case AugmentAction.Skip:
                this.offers.push({wave, offered: names, picked: null, rerolls: this.rerolls});
                this.input.tap(Key.X);
                break;
            case AugmentAction.Pick:
                this.offers.push({wave, offered: names, picked: names[choice.choice], rerolls: this.rerolls});
                this.input.tap(CHOICE_KEYS[choice.choice]);
                break;
        }
        this.rerolls = NO_REROLLS;
    }

    private result(outcome: RunOutcome): RunResult {
        const state = this.state, list = this.config.augments.list, augments: Record<string, number> = {};
        list.forEach((augment, index) => {
            const picks = picksOf(state.augmentPicks, index);
            if (picks > NOT_PICKED) augments[augment.name] = picks;
        });
        const lastHit = this.hits[this.hits.length - 1];
        return {
            label: this.job.label, seed: this.job.settings.seed, outcome, waveReached: state.wave,
            deathCause: outcome === RunOutcome.Died ? lastHit?.cause ?? null : null,
            seconds: state.runTimeMs / MS_PER_SECOND, score: state.score, kills: state.kills, augments,
            offers: this.offers, hits: this.hits, bosses: this.bossFights.fights, error: null,
        };
    }
}
