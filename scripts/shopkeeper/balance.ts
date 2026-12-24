import {writeFileSync} from "fs";
import {MS_PER_SECOND} from "../../src/engine/math/units";
import {runJobs, serveJobs, WORKER_FLAG} from "../balance/workers";
import {parseCli} from "./balance/cliOptions";
import {fairReport, formReport, goalReport, runLine, summaryTable, timeAssumption, upgradeReport} from "./balance/report";
import {playRun} from "./balance/run";
import type {RunJob, RunResult} from "./balance/runTypes";

const USAGE = `bun scripts/shopkeeper/balance.ts [options]
  --seeds 200 | 1-200 | 3,7    seeds to play (a single number n means 1..n), default 200
  --difficulty Normal | all    difficulty names, comma separated
  --policy novice,skilled      accepter, novice, skilled, reader, book, saver, collector or all, comma separated, default all
  --without "Tea kettle"       also play every policy without ever buying that upgrade (names, comma separated, or each)
  --only "Tea kettle"          also play every policy buying only that upgrade and the ones it requires (names or each)
  --set "difficulties.Normal.deedGold=400;upgrades.Tea kettle.cost=20"
                               override numeric config fields for this run only (list entries by index or name);
                               fields of assets/people.asset.json start with people.
  --fair own,nothing           what the player sends to the town fair: own (their own choice), sameGoods (always the kind of the first day),
                               lowestPrice (their own lot for 1g or more), nothing, or all, comma separated, default own
  --max-days 60  --workers N  --runs  --json <file>
                               --runs prints one line per run`;
const HELP_FLAG = "--help";
const LINE_BREAK = "\n";
const PROGRESS_EVERY = 100;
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
    if (options.printsRuns) console.log(results.map(runLine).join(LINE_BREAK) + LINE_BREAK);
    const groups = options.labels.map(label => [label, results.filter(result => result.label === label)] as const);
    for (const group of groups) console.log(upgradeReport(group) + LINE_BREAK);
    console.log(summaryTable(groups));
    console.log(formReport(groups));
    console.log(fairReport(groups));
    console.log(goalReport(groups));
    console.log(timeAssumption());
    console.log(`${results.length} runs in ${((performance.now() - started) / MS_PER_SECOND).toFixed(ONE_DECIMAL)} s`);
    if (options.jsonPath !== undefined) writeFileSync(options.jsonPath, JSON.stringify(results, null, JSON_INDENT));
}

void main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    console.error(USAGE);
    process.exit(1);
});
