import {playRun} from "../../../scripts/tanks/balance/run";
import {DEFAULT_REACTION_MS} from "../../../scripts/tanks/balance/policies/playerPolicy";
import {PolicyKind, RunScope, StageOutcome} from "../../../scripts/tanks/balance/runTypes";
import type {RunJob, RunResult, StageResult} from "../../../scripts/tanks/balance/runTypes";

const SEED = 7;
const NORMAL = 0;
const FIRST_STAGE = 0;
const MAX_STAGE_MINUTES = 3;
const SKILLED_STAGE_ONE_BUDGET_SECONDS = 70;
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

function stageOneJob(policy: PolicyKind): RunJob {
    return {label: `NORMAL ${policy}`, settings: {
        seed: SEED, difficulty: NORMAL, firstStage: FIRST_STAGE, scope: RunScope.Stage, policy,
        reactionMs: DEFAULT_REACTION_MS[policy], maxStageMinutes: MAX_STAGE_MINUTES, overrides: NO_OVERRIDES,
    }};
}

function stageOneOf(result: RunResult): StageResult | undefined {
    return result.stages.find(stage => stage.stage === FIRST_STAGE);
}

function described(stage: StageResult | undefined): string {
    return stage === undefined ? "no stage played" : `${stage.outcome} in ${stage.seconds.toFixed(1)} s, ${stage.kills} kills, ${stage.deaths} deaths`;
}

async function main(): Promise<void> {
    const skilled = await playRun(stageOneJob(PolicyKind.Skilled)), skilledStage = stageOneOf(skilled);
    expect(skilled.error === null && skilledStage?.outcome === StageOutcome.Cleared && skilledStage.seconds <= SKILLED_STAGE_ONE_BUDGET_SECONDS,
        `the skilled policy clears NORMAL stage 1 on seed ${SEED} within ${SKILLED_STAGE_ONE_BUDGET_SECONDS} s (${described(skilledStage)})${skilled.error === null ? "" : ": " + skilled.error}`);
    const idle = await playRun(stageOneJob(PolicyKind.Idle)), idleStage = stageOneOf(idle);
    expect(idle.error === null && idleStage?.outcome === StageOutcome.Lost, `the idle policy loses NORMAL stage 1 on seed ${SEED} (${described(idleStage)})${idle.error === null ? "" : ": " + idle.error}`);
    if (failures > 0) {
        console.error(`${failures} tanks balance integration failures`);
        process.exit(1);
    }
    log("tanks balance integration test OK");
    process.exit(0);
}

void main();
