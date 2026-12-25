import type {Command} from "../tests/support/childServers";
import {runInTurn} from "./heavyJobQueue";

const FIRST_ARGUMENT = 2;
const ARGUMENTS_MARK = "--";

function commandFrom(args: readonly string[]): Command {
    const [executable, ...rest] = args[0] === ARGUMENTS_MARK ? args.slice(1) : args;
    if (executable === undefined) throw new Error("name the command to run: bun run queued -- <command>");
    return [executable, ...rest];
}

async function main(): Promise<void> {
    process.exit(await runInTurn(commandFrom(process.argv.slice(FIRST_ARGUMENT))));
}

void main();
