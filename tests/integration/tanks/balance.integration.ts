import {playRun} from "../../../scripts/tanks/balance/run";
import {DEFAULT_REACTION_MS} from "../../../scripts/tanks/balance/policies/playerPolicy";
import {PolicyKind, RunScope, StageOutcome} from "../../../scripts/tanks/balance/runTypes";
import type {RunJob, RunResult, StageResult} from "../../../scripts/tanks/balance/runTypes";

const SEED = 7;
const NORMAL = 0;
const FIRST_STAGE = 0;
const MAX_STAGE_MINUTES = 3;
const SKILLED_STAGE_ONE_BUDGET_SECONDS = 70;
const SKILLED_MIN_WAVES = 5;
const IDLE_WAVES = 1;
const NO_POINTS = 0;
const FIRST_WAVE_NUMBER = 1;
const NO_OVERRIDES = [] as const;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function jobOf(policy: PolicyKind, scope: RunScope): RunJob {
    return {label: `NORMAL ${policy}`, settings: {
        seed: SEED, difficulty: NORMAL, firstStage: FIRST_STAGE, scope, policy,
        reactionMs: DEFAULT_REACTION_MS[policy], maxStageMinutes: MAX_STAGE_MINUTES, overrides: NO_OVERRIDES,
    }};
}

function stageOneOf(result: RunResult): StageResult | undefined {
    return result.stages.find(stage => stage.stage === FIRST_STAGE);
}

function described(stage: StageResult | undefined): string {
    return stage === undefined ? "no stage played" : `${stage.outcome} in ${stage.seconds.toFixed(1)} s, ${stage.kills} kills, ${stage.deaths} deaths`;
}

function survivalDescribed(result: RunResult): string {
    const last = result.stages[result.stages.length - 1];
    return last === undefined ? "no wave played" : `reached wave ${last.stage + FIRST_WAVE_NUMBER} (${last.outcome}), score ${result.score}`;
}

function endedByLosing(result: RunResult): boolean {
    return result.error === null && result.stages[result.stages.length - 1]?.outcome === StageOutcome.Lost;
}

async function main(): Promise<void> {
    const skilled = await playRun(jobOf(PolicyKind.Skilled, RunScope.Stage)), skilledStage = stageOneOf(skilled);
    expect(skilled.error === null && skilledStage?.outcome === StageOutcome.Cleared && skilledStage.seconds <= SKILLED_STAGE_ONE_BUDGET_SECONDS,
        `the skilled policy clears NORMAL stage 1 on seed ${SEED} within ${SKILLED_STAGE_ONE_BUDGET_SECONDS} s (${described(skilledStage)})${skilled.error === null ? "" : ": " + skilled.error}`);
    const idle = await playRun(jobOf(PolicyKind.Idle, RunScope.Stage)), idleStage = stageOneOf(idle);
    expect(idle.error === null && idleStage?.outcome === StageOutcome.Lost, `the idle policy loses NORMAL stage 1 on seed ${SEED} (${described(idleStage)})${idle.error === null ? "" : ": " + idle.error}`);
    const survivor = await playRun(jobOf(PolicyKind.Skilled, RunScope.Survival));
    expect(endedByLosing(survivor) && survivor.stages.length >= SKILLED_MIN_WAVES && survivor.stages.slice(0, -1).every(wave => wave.outcome === StageOutcome.Cleared),
        `the skilled policy survives at least ${SKILLED_MIN_WAVES} NORMAL waves on seed ${SEED} before its lives run out (${survivalDescribed(survivor)})${survivor.error === null ? "" : ": " + survivor.error}`);
    const idleSurvivor = await playRun(jobOf(PolicyKind.Idle, RunScope.Survival));
    expect(endedByLosing(idleSurvivor) && idleSurvivor.stages.length === IDLE_WAVES && idleSurvivor.score === NO_POINTS,
        `the idle policy loses every life on NORMAL wave 1 (${survivalDescribed(idleSurvivor)})${idleSurvivor.error === null ? "" : ": " + idleSurvivor.error}`);
    if (failures > 0) {
        console.error(`${failures} tanks balance integration failures`);
        process.exit(1);
    }
    log("tanks balance integration test OK");
    process.exit(0);
}

void main();
