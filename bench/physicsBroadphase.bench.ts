import * as os from "node:os";
import {writeFileSync} from "node:fs";
import {join} from "node:path";
import {MIXED_SIZES_SPEC, MOSTLY_STILL_SPEC} from "./physicsBroadphase/boxScenes";
import {CHURN_REBUILD_SHARE, PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR, SPAWN_REBUILD_SHARE} from "../src/engine/physics/bvh/clusteredBvh";
import {CLUSTERED_BVH_NAME} from "./physicsBroadphase/clusteredBvh";
import {bvhSweepContenders, contendersFor} from "./physicsBroadphase/contenders";
import {ECS_PHYSICS_NAME} from "./physicsBroadphase/ecsPhysics";
import {crossCheck} from "./physicsBroadphase/crossCheck";
import type {SceneSpec} from "./physicsBroadphase/scenes";
import {swarmWaveSpec} from "./physicsBroadphase/swarmScene";
import {rebuildTable, resultTable} from "./physicsBroadphase/table";
import {timeScene} from "./physicsBroadphase/timing";
import type {Broadphase} from "./physicsBroadphase/broadphase";

const DEFAULT_ROUNDS = 7;
const SWEEP_FLAG = "--sweep";
const SWARM_SINGLE = 1, SWARM_QUADRUPLE = 4;
const OUTPUT_FILE = join(__dirname, "physicsBroadphase.out.txt");
const SWEEP_OUTPUT_FILE = join(__dirname, "physicsBroadphase.sweep.out.txt");
const MS_PER_SECOND = 1000;
const SECONDS_DECIMALS = 1;

const SCENES: SceneSpec[] = [swarmWaveSpec(SWARM_SINGLE), swarmWaveSpec(SWARM_QUADRUPLE), MIXED_SIZES_SPEC, MOSTLY_STILL_SPEC];

function parseRounds(): number {
    const i = process.argv.indexOf("--rounds");
    if (i < 0) return DEFAULT_ROUNDS;
    const n = Number(process.argv[i + 1]);
    if (!Number.isInteger(n) || n < 1) throw new Error("--rounds expects a positive integer");
    return n;
}

function runtimeLabel(): string {
    const bunVersion = (process.versions as Record<string, string | undefined>).bun;
    return bunVersion ? `bun ${bunVersion}` : `node ${process.version}`;
}

function main(): void {
    const started = performance.now();
    const rounds = parseRounds(), sweep = process.argv.includes(SWEEP_FLAG);
    const contendersOf: (spec: SceneSpec) => Broadphase[] = sweep ? () => bvhSweepContenders() : contendersFor;
    const cpu = os.cpus()[0]?.model.trim() ?? "unknown cpu";
    const lines = [
        `physics broadphase bench${sweep ? " (BVH sweep)" : ""} | ${runtimeLabel()} | ${os.platform()} ${os.arch()} | ${cpu}`,
        `median ms per tick over ${rounds} rounds (+1 warm-up), contenders interleaved, one identically seeded scene per contender`,
        `clustered BVH (engine): PLOC window radius ${PLOC_WINDOW_RADIUS}; remove + insert leaves, rebuild when refitted internal area > ${REBUILD_AREA_FACTOR}x built,`,
        `  one tick's spawns > ${SPAWN_REBUILD_SHARE} of the items, or leaves inserted since the last build > ${CHURN_REBUILD_SHARE} of the leaves`,
        "swarm: an enemy reaching the ship or a bullet leaving the arena despawns and spawns (raw BVH: remove + insert; ECS: destroy + create entity)",
        `${ECS_PHYSICS_NAME}: the scene as entities in a World; build = physics group update (membership, gather, refit or rebuild)`,
        "",
    ];
    console.log(lines.join("\n"));

    for (const spec of SCENES) console.log(crossCheck(spec, contendersOf(spec)));
    console.log("");

    const results = SCENES.map(spec => {
        const result = timeScene(spec, contendersOf(spec), rounds);
        console.log(`timed ${spec.name}: ${result.ticksPerSample} ticks per sample`);
        return result;
    });
    const table = sweep
        ? rebuildTable(results, () => true)
        : [...resultTable(results), "", ...rebuildTable(results, result => result.name === CLUSTERED_BVH_NAME || result.name === ECS_PHYSICS_NAME)];
    const elapsed = `total bench time ${((performance.now() - started) / MS_PER_SECOND).toFixed(SECONDS_DECIMALS)} s`;
    console.log(["", ...table, "", elapsed].join("\n"));
    writeFileSync(sweep ? SWEEP_OUTPUT_FILE : OUTPUT_FILE, [...lines, ...table, "", elapsed, ""].join("\n"));
}

main();
