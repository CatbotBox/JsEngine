import {writeFileSync} from "fs";
import {MS_PER_SECOND} from "../../src/engine/math/units";
import {parseCli} from "./balance/cliOptions";
import {configReport, runLine, summaryTable} from "./balance/report";
import {AugmentPolicyKind} from "./balance/runTypes";
import type {RunJob, RunResult} from "./balance/runTypes";
import {playRun} from "./balance/run";
import {runJobs, serveJobs, WORKER_FLAG} from "../balance/workers";

const USAGE = `bun scripts/swarm/balance.ts [options]
  --seeds 100 | 1-200 | 3,7    seeds to play (a single number n means 1..n), default 100
  --ship INTERCEPTOR | all     ship names or indices, comma separated
  --difficulty NORMAL | all    difficulty names or indices, comma separated
  --augments random            random, greedy, skip, always:<NAME> or always:each, comma separated
  --skill mid                  low, mid, high or 0..1, comma separated
  --reaction-ms N  --aim-error N   override the skill's reaction delay and aim error (degrees)
  --set "waves.enemyCount.perWaveSquared=12;augments.list.OVERCLOCK.fireRateMultiplier=1.4"
                               override numeric config fields for this run only (list entries by index or name)
  --max-wave 30  --arena 160x90  --max-minutes 30  --workers N  --quiet  --json <file>`;
const HELP_FLAG = "--help";
const LINE_BREAK = "\n";
const PROGRESS_EVERY = 10;
const JSON_INDENT = 0;
const ONE_DECIMAL = 1;

function byLabelAndSeed(a: RunResult, b: RunResult): number {
    return a.label.localeCompare(b.label) || a.seed - b.seed;
}

async function main(): Promise<void> {
    const argv = process.argv.slice(2);
    if (argv.includes(WORKER_FLAG)) {
        await serveJobs(playRun);
        return;
    }
    if (argv.includes(HELP_FLAG)) {
        console.log(USAGE);
        return;
    }
    const options = parseCli(argv), started = performance.now();
    let done = 0;
    const results = await runJobs<RunJob, RunResult>(process.argv[1], options.jobs, options.workers, () => {
        done++;
        if (done % PROGRESS_EVERY === 0 || done === options.jobs.length) process.stderr.write(`${done}/${options.jobs.length} runs\r`);
    });
    process.stderr.write(LINE_BREAK);
    results.sort(byLabelAndSeed);
    if (!options.quiet) console.log(results.map(runLine).join(LINE_BREAK) + LINE_BREAK);
    const groups = options.labels.map(label => [label, results.filter(result => result.label === label)] as const);
    for (const [label, group] of groups) {
        const randomPicks = options.jobs.some(job => job.label === label && job.settings.policy.kind === AugmentPolicyKind.Random);
        console.log(configReport(label, group, options.names.augments, randomPicks) + LINE_BREAK);
    }
    if (groups.length > 1) console.log(summaryTable(groups) + LINE_BREAK);
    console.log(`${results.length} runs in ${((performance.now() - started) / MS_PER_SECOND).toFixed(ONE_DECIMAL)} s`);
    if (options.jsonPath !== undefined) writeFileSync(options.jsonPath, JSON.stringify(results, null, JSON_INDENT));
}

void main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    console.error(USAGE);
    process.exit(1);
});
