import {readFileSync} from "fs";
import {join} from "path";
import {playRun} from "../../../scripts/tanks/balance/run";
import {DEFAULT_REACTION_MS} from "../../../scripts/tanks/balance/policies/playerPolicy";
import {PolicyKind, RunScope, StageOutcome} from "../../../scripts/tanks/balance/runTypes";
import type {RunJob, RunResult, StageResult} from "../../../scripts/tanks/balance/runTypes";
import type {ConfigOverride} from "../../../scripts/balance/configOverrides";

const SEED = 7;
const PAIRED_SEED = 13;
const NORMAL = 0;
const FIRST_STAGE = 0;
const MAX_STAGE_MINUTES = 3;
const SKILLED_STAGE_ONE_BUDGET_SECONDS = 70;
const SKILLED_MIN_WAVES = 8;
const IDLE_WAVES = 1;
const NO_POINTS = 0;
const FIRST_WAVE_NUMBER = 1;
const NO_OVERRIDES = [] as const;
const CONFIG_FILE = join(__dirname, "..", "..", "..", "demo", "tanks", "assets", "config.asset.json");
const HIT_STOP_FIELD = "feel.hitStopFrames";
const SPAWN_LIMIT_FIELDS: readonly string[] = ["count", "maxDecals", "maxLive"];
const JUICE_ROOTS: readonly string[] = ["effects", "feel.killPopup"];
const PATH_SEPARATOR = ".";
const SPAWNS_NOTHING = 0;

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

function jobOf(policy: PolicyKind, scope: RunScope, overrides: readonly ConfigOverride[] = NO_OVERRIDES, seed: number = SEED): RunJob {
    return {label: `NORMAL ${policy}`, settings: {
        seed, difficulty: NORMAL, firstStage: FIRST_STAGE, scope, policy,
        reactionMs: DEFAULT_REACTION_MS[policy], maxStageMinutes: MAX_STAGE_MINUTES, overrides,
    }};
}

function collectSpawnLimits(value: unknown, path: string, into: ConfigOverride[]): void {
    if (typeof value !== "object" || value === null) return;
    for (const [key, child] of Object.entries(value)) {
        const childPath = path + PATH_SEPARATOR + key;
        if (SPAWN_LIMIT_FIELDS.includes(key) && typeof child === "number") into.push([childPath, SPAWNS_NOTHING]);
        else collectSpawnLimits(child, childPath, into);
    }
}

function withoutJuice(): ConfigOverride[] {
    const fields: unknown = JSON.parse(readFileSync(CONFIG_FILE, "utf8")).fields, overrides: ConfigOverride[] = [[HIT_STOP_FIELD, SPAWNS_NOTHING]];
    for (const root of JUICE_ROOTS) collectSpawnLimits(root.split(PATH_SEPARATOR).reduce<unknown>((parent, key) => (parent as Record<string, unknown>)[key], fields), root, overrides);
    return overrides;
}

function playedAlike(a: RunResult, b: RunResult): boolean {
    return a.error === null && b.error === null && a.score === b.score && JSON.stringify(a.stages) === JSON.stringify(b.stages);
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

function endedUncleared(result: RunResult): boolean {
    const outcome = result.stages[result.stages.length - 1]?.outcome;
    return result.error === null && (outcome === StageOutcome.Lost || outcome === StageOutcome.TimedOut);
}

async function main(): Promise<void> {
    const skilled = await playRun(jobOf(PolicyKind.Skilled, RunScope.Stage)), skilledStage = stageOneOf(skilled);
    expect(skilled.error === null && skilledStage?.outcome === StageOutcome.Cleared && skilledStage.seconds <= SKILLED_STAGE_ONE_BUDGET_SECONDS,
        `the skilled policy clears NORMAL stage 1 on seed ${SEED} within ${SKILLED_STAGE_ONE_BUDGET_SECONDS} s (${described(skilledStage)})${skilled.error === null ? "" : ": " + skilled.error}`);
    const noJuice = withoutJuice(), juiced = await playRun(jobOf(PolicyKind.Skilled, RunScope.Stage, NO_OVERRIDES, PAIRED_SEED));
    const plain = await playRun(jobOf(PolicyKind.Skilled, RunScope.Stage, noJuice, PAIRED_SEED));
    expect(playedAlike(juiced, plain), `hit-stop and the effects change nothing on seed ${PAIRED_SEED}: ${noJuice.length} juice settings off play the same kills, deaths, shots and stage time (${described(stageOneOf(plain))})`);
    const idle = await playRun(jobOf(PolicyKind.Idle, RunScope.Stage)), idleStage = stageOneOf(idle);
    expect(idle.error === null && idleStage?.outcome === StageOutcome.Lost, `the idle policy loses NORMAL stage 1 on seed ${SEED} (${described(idleStage)})${idle.error === null ? "" : ": " + idle.error}`);
    const survivor = await playRun(jobOf(PolicyKind.Skilled, RunScope.Survival));
    expect(endedUncleared(survivor) && survivor.stages.length >= SKILLED_MIN_WAVES && survivor.stages.slice(0, -1).every(wave => wave.outcome === StageOutcome.Cleared),
        `the skilled policy clears every NORMAL wave on seed ${SEED} up to at least wave ${SKILLED_MIN_WAVES} (${survivalDescribed(survivor)})${survivor.error === null ? "" : ": " + survivor.error}`);
    const plainSurvivor = await playRun(jobOf(PolicyKind.Skilled, RunScope.Survival, noJuice));
    expect(playedAlike(survivor, plainSurvivor), `nor in the survival run: every wave plays out the same without the juice (${survivalDescribed(plainSurvivor)})`);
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
