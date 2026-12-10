import {writeFileSync} from "fs";
import {MS_PER_SECOND} from "../../src/engine/math/units";
import {runJobs, serveJobs, WORKER_FLAG} from "../balance/workers";
import {parseCli} from "./balance/cliOptions";
import {configReport, runLine, summaryTable, survivalReport, survivalSummaryTable} from "./balance/report";
import {playRun} from "./balance/run";
import {RunScope} from "./balance/runTypes";
import type {RunJob, RunResult} from "./balance/runTypes";

const USAGE = `bun scripts/tanks/balance.ts [options]
  --seeds 40 | 1-200 | 3,7     seeds to play (a single number n means 1..n), default 40
  --stage all | 1 | 2-4        stages to play, 1-based, comma separated or a range
  --campaign                   play each run from the first listed stage to the end instead of one stage per run
  --survival                   play survival runs from wave 1 until the lives run out (--max-minutes caps each wave)
  --difficulty NORMAL | all    difficulty names, comma separated
  --policy novice,skilled      idle, novice, skilled or all, comma separated
  --reaction-ms N              override the policy's reaction delay
  --set "stages.0.killsToWin=6;bot.styles.rusher.aimHoldMs=500"
                               override numeric config fields for this run only (list entries by index or name)
  --reuse-workers              keep each worker process for many runs: several times faster, but a seed's
                               result then depends on the runs before it in that process
  --max-minutes 5  --workers N  --quiet  --json <file>`;
const HELP_FLAG = "--help";
const LINE_BREAK = "\n";
const PROGRESS_EVERY = 10;
const JSON_INDENT = 0;
const ONE_DECIMAL = 1;
const NO_STAGE = 0;

function byLabelAndSeed(a: RunResult, b: RunResult): number {
    return a.label.localeCompare(b.label) || a.seed - b.seed || (a.stages[0]?.stage ?? NO_STAGE) - (b.stages[0]?.stage ?? NO_STAGE);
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
    const options = parseCli(argv), started = performance.now(), scope = options.jobs[0]?.settings.scope;
    let done = 0;
    const results = await runJobs<RunJob, RunResult>(process.argv[1], options.jobs, options.workers, () => {
        done++;
        if (done % PROGRESS_EVERY === 0 || done === options.jobs.length) process.stderr.write(`${done}/${options.jobs.length} runs\r`);
    }, options.runsPerProcess);
    process.stderr.write(LINE_BREAK);
    results.sort(byLabelAndSeed);
    if (!options.quiet) console.log(results.map(runLine).join(LINE_BREAK) + LINE_BREAK);
    const groups = options.labels.map(label => [label, results.filter(result => result.label === label)] as const);
    if (scope === RunScope.Survival) {
        for (const [label, group] of groups) console.log(survivalReport(label, group) + LINE_BREAK);
        if (groups.length > 1) console.log(survivalSummaryTable(groups) + LINE_BREAK);
    } else if (scope !== undefined) {
        for (const [label, group] of groups) console.log(configReport(label, group, options.stageCount, scope) + LINE_BREAK);
        if (groups.length > 1) console.log(summaryTable(groups, options.stageCount, scope) + LINE_BREAK);
    }
    console.log(`${results.length} runs in ${((performance.now() - started) / MS_PER_SECOND).toFixed(ONE_DECIMAL)} s`);
    if (options.jsonPath !== undefined) writeFileSync(options.jsonPath, JSON.stringify(results, null, JSON_INDENT));
}

void main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    console.error(USAGE);
    process.exit(1);
});
