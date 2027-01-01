import type {World} from "../../../src/engine/core";
import {Input} from "../../../src/engine/input";
import {Mulberry32Random} from "../../../src/engine/math";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "../../../src/engine/math/units";
import {TanksConfig, TanksPhase, TanksState} from "../../../demo/tanks/generated/resources";
import {FRAME_MS, nextTask} from "../../balance/frames";
import {TankPerception} from "./perception";
import {PlayerInput} from "./playerInput";
import {IDLE_POLICY} from "./policies/playerPolicy";
import type {PlayerCommand, PlayerPolicy, PolicyContext} from "./policies/playerPolicy";
import {NovicePolicy} from "./policies/novicePolicy";
import {SkilledPolicy} from "./policies/skilledPolicy";
import {StageWatch} from "./stageWatch";
import {sceneLoadsSettled} from "./sceneLoadsSettled";
import {TankModel} from "./tankModel";
import {PolicyKind, RunScope, StageOutcome} from "./runTypes";
import type {RunJob, RunResult, StageResult} from "./runTypes";

const POLICY_SEED_SALT = 0x7a2c;
const HISTORY_SPARE_FRAMES = 30;
const HISTORY_REACTION_FACTOR = 1.5;
const YIELD_EVERY_FRAMES = 600;
const BETWEEN_STAGES_SECONDS = 15;
const FRAMES_PER_SECOND = MS_PER_SECOND / FRAME_MS;
const NO_STAGE = -1;
const HALF = 0.5;
const MAX_SURVIVAL_WAVES = 40;

function nothingAfterStep(): void {
}

function policyFor(kind: PolicyKind, context: PolicyContext): PlayerPolicy {
    switch (kind) {
        case PolicyKind.Idle:
            return IDLE_POLICY;
        case PolicyKind.Novice:
            return new NovicePolicy(context);
        case PolicyKind.Skilled:
            return new SkilledPolicy(context);
    }
}

export class RunPlayer {
    private readonly state: TanksState;
    private readonly perception: TankPerception;
    private readonly input: PlayerInput;
    private readonly context: PolicyContext;
    private readonly command: PlayerCommand = {turn: 0, drive: 0, fire: false};
    private readonly stages: StageResult[] = [];
    private policy: PlayerPolicy = IDLE_POLICY;
    private watch = new StageWatch(FRAME_MS);
    private stage = NO_STAGE;

    public constructor(private readonly world: World, private readonly job: RunJob) {
        this.state = world.resources.get(TanksState);
        const reactionFrames = Math.round(job.settings.reactionMs / FRAME_MS);
        this.perception = new TankPerception(world, Math.ceil(reactionFrames * HISTORY_REACTION_FACTOR) + HISTORY_SPARE_FRAMES);
        this.input = new PlayerInput(world.resources.getOrCreate(Input));
        const config = world.resources.get(TanksConfig);
        this.context = {
            perception: this.perception, model: new TankModel(config, FRAME_MS), random: new Mulberry32Random(job.settings.seed ^ POLICY_SEED_SALT), reactionFrames,
            arenaHalfWidthUnits: config.viewWidthUnits * HALF, arenaHalfHeightUnits: config.viewHeightUnits * HALF,
        };
    }

    public async play(afterStep: (frame: number) => void = nothingAfterStep): Promise<RunResult> {
        const settings = this.job.settings, state = this.state, maxStageMs = settings.maxStageMinutes * SECONDS_PER_MINUTE * MS_PER_SECOND;
        const stages = settings.scope === RunScope.Survival ? MAX_SURVIVAL_WAVES : this.world.resources.get(TanksConfig).stages.length;
        const maxFrames = (maxStageMs / FRAME_MS + BETWEEN_STAGES_SECONDS * FRAMES_PER_SECOND) * stages;
        for (let frame = 0; frame < maxFrames; frame++) {
            const playing = state.phase === TanksPhase.Playing && !state.paused;
            if (playing) {
                if (this.progressIndex() !== this.stage) this.beginStage();
                if (state.stageTimeMs > maxStageMs) {
                    this.record(StageOutcome.TimedOut);
                    break;
                }
                if (this.perception.simulationAdvanced()) {
                    this.perception.observe();
                    this.watch.observe(this.perception);
                    this.policy.decide(this.command);
                    this.input.apply(this.command);
                }
            } else this.input.release();
            this.world.step(FRAME_MS);
            afterStep(frame);
            if (playing && state.phase === TanksPhase.StageClear) {
                this.record(StageOutcome.Cleared);
                if (settings.scope === RunScope.Stage) break;
            }
            if (state.phase === TanksPhase.GameOver) {
                if (playing) this.record(StageOutcome.Lost);
                break;
            }
            if (state.phase === TanksPhase.Victory) break;
            if (!playing) await sceneLoadsSettled(this.world);
            else if (frame % YIELD_EVERY_FRAMES === 0) await nextTask();
        }
        this.perception.dispose();
        return {label: this.job.label, seed: settings.seed, stages: this.stages, score: state.score, error: null};
    }

    private progressIndex(): number {
        return this.state.survival ? this.state.wave : this.state.stage;
    }

    private beginStage(): void {
        this.stage = this.progressIndex();
        this.watch = new StageWatch(FRAME_MS);
        this.perception.forget();
        this.policy = policyFor(this.job.settings.policy, this.context);
    }

    private record(outcome: StageOutcome): void {
        const state = this.state, watch = this.watch;
        this.perception.observe();
        watch.observe(this.perception);
        this.stages.push({
            stage: this.progressIndex(), outcome, seconds: state.stageTimeMs / MS_PER_SECOND, kills: state.stageKills, botKills: watch.botKills, deaths: watch.deaths,
            spawnDeaths: watch.spawnDeaths, shotsFired: watch.shotsFired, points: state.score - state.stageStartScore,
            botStuckSeconds: watch.botStuckFrames * FRAME_MS / MS_PER_SECOND, blockedSpawns: watch.blockedSpawns,
        });
    }
}
