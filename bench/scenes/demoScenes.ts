import {DEMO_FRAME_HASH_SCRIPTS, ScriptedInput} from "../../tests/support/demoFrameHashScripts";
import type {ScriptPhase} from "../../tests/support/demoFrameHashScripts";
import {DEMO_3D_CONFIG_FILE} from "../../demo/3d/scripts/modelCatalog";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo, withFields} from "./benchScene";
import type {BenchGame, BenchRun, BenchScene} from "./benchScene";
import type {BeforeFrame} from "./playedGame";
import {play3dDemo, playBugatti} from "./plays";

const START_FRAMES = 30;
const DEMO_3D_SEED = 20261128;
const SOFTWARE_3D_BACKENDS: readonly BenchBackend[] = ["gpu", "pixels"];
const FRAMES_WIDGETS_SCRIPT_REPEATS = 600;

async function startScripted(demo: "2d" | "widgets", backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo, backend}), script = DEMO_FRAME_HASH_SCRIPTS[demo], keys = new ScriptedInput(game.input);
    await game.run(START_FRAMES);
    let phaseIndex = 0, tick = 0;
    return {
        game,
        beforeFrame: () => {
            const phase: ScriptPhase = script[phaseIndex % script.length];
            if (tick === 0) phase.atStart?.(keys, game.world);
            phase.eachTick?.(tick, keys, game.world);
            tick++;
            if (tick < phase.ticks) return;
            tick = 0;
            phaseIndex++;
        },
    };
}

async function start3d(backend: BenchBackend, play: (game: BenchGame) => Promise<BeforeFrame>): Promise<BenchRun> {
    const game = await openDemo({demo: "3d", backend, overlays: {[DEMO_3D_CONFIG_FILE]: withFields(fields => {
        fields.randomSeed = DEMO_3D_SEED;
    })}});
    return {game, beforeFrame: await play(game)};
}

export const DEMO_SCENES: readonly BenchScene[] = [
    {name: "2d demo", backends: ALL_BACKENDS, start: backend => startScripted("2d", backend)},
    {name: "3d demo", backends: ALL_BACKENDS, start: backend => start3d(backend, play3dDemo)},
    {name: "3d bugatti", backends: SOFTWARE_3D_BACKENDS, start: backend => start3d(backend, playBugatti)},
    {name: "widgets gallery", backends: ALL_BACKENDS, warmUpFrames: FRAMES_WIDGETS_SCRIPT_REPEATS, start: backend => startScripted("widgets", backend)},
];
