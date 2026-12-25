import {mkdirSync} from "fs";
import {join} from "path";
import {CHECKS_FOLDER, runInTurn} from "./heavyJobQueue";
import {jobsAtOnceOn} from "./jobsAtOnce";

const TIMES_FILE = join(CHECKS_FOLDER, "unitMs.json");
const TEST_TIMEOUT_MS = 60_000;
const FIRST_ARGUMENT = 2;

const FILTERS = process.argv.slice(FIRST_ARGUMENT);

async function main(): Promise<void> {
    if (FILTERS.length > 0) process.exit(Bun.spawnSync([process.execPath, "test", ...FILTERS], {stdio: ["inherit", "inherit", "inherit"]}).exitCode);
    mkdirSync(CHECKS_FOLDER, {recursive: true});
    process.exit(await runInTurn([process.execPath, "--no-orphans", "test", `--parallel=${jobsAtOnceOn()}`, "--no-isolate", `--timeout=${TEST_TIMEOUT_MS}`, `--timings=${TIMES_FILE}`, "--update-timings"]));
}

void main();
