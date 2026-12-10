import {readFileSync, writeFileSync} from "fs";
import {MemorySaveDataStore} from "../../src/engine/saveData";
import {savedGhostTrackOf} from "../../demo/marble/scripts/ghostTrack";
import type {SavedGhostTrack} from "../../demo/marble/scripts/ghostTrack";
import {marbleProgressOf} from "../../demo/marble/scripts/progress";
import type {LevelPlay} from "../../tests/support/marble/levelPlays";
import {playFirstRoll, playFirstRollForGems} from "../../tests/support/marble/levelRoutes";
import {startCellsMarble} from "../../tests/support/marble/session";

const ATTRACT_RUNS_FILE = "demo/marble/assets/attractRuns.asset.json";
const FIRST_LEVEL = 0;
const JSON_INDENT = 2;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

interface AttractRecording {
    readonly name: string;
    readonly play: LevelPlay;
}

interface AttractRunJson {
    readonly name: string;
    readonly durationMs: number;
    readonly sampleIntervalMs: number;
    readonly positionStepUnits: number;
    readonly positions: string;
}

interface AttractRunsDocumentJson {
    readonly fields: {runs: AttractRunJson[]};
}

const RECORDINGS: readonly AttractRecording[] = [
    {name: "firstRollRace", play: playFirstRoll},
    {name: "firstRollGems", play: playFirstRollForGems},
];

async function recordedRun(recording: AttractRecording): Promise<AttractRunJson> {
    const session = await startCellsMarble(new MemorySaveDataStore()), {driver, world} = session;
    if (!await driver.startLevelFromTitle(FIRST_LEVEL)) throw new Error(`${recording.name}: the first level did not start`);
    if (!recording.play(driver)) throw new Error(`${recording.name}: the bot did not reach the goal`);
    driver.release();
    driver.awaitResults();
    const level = driver.config.levels[FIRST_LEVEL], track = marbleProgressOf(world).data.ghosts.get(level.id);
    world.stop();
    if (track === undefined) throw new Error(`${recording.name}: the run kept no ghost track`);
    const saved: SavedGhostTrack = savedGhostTrackOf(track);
    return {name: recording.name, durationMs: Math.round(saved.durationMs), sampleIntervalMs: saved.sampleIntervalMs, positionStepUnits: saved.positionStepUnits, positions: saved.positions};
}

async function main(): Promise<void> {
    const document = JSON.parse(readFileSync(ATTRACT_RUNS_FILE, "utf8")) as AttractRunsDocumentJson;
    const runs: AttractRunJson[] = [];
    for (const recording of RECORDINGS) runs.push(await recordedRun(recording));
    document.fields.runs = runs;
    writeFileSync(ATTRACT_RUNS_FILE, JSON.stringify(document, null, JSON_INDENT) + "\n");
    process.stdout.write(`wrote ${runs.map(run => `${run.name} (${run.durationMs.toFixed()} ms)`).join(", ")} to ${ATTRACT_RUNS_FILE}\n`);
    process.exit(SUCCESS_EXIT_CODE);
}

main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(FAILURE_EXIT_CODE);
});
