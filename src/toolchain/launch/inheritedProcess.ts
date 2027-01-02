import {CliError} from "../cliArguments";
import {REPO_ROOT} from "../repoPaths";

const INTERRUPT_SIGNAL = "SIGINT";
const STOP_SIGNAL = "SIGTERM";

export async function runWithInheritedStdio(command: readonly string[], fix: string): Promise<number> {
    let child: ReturnType<typeof Bun.spawn>;
    try {
        child = Bun.spawn([...command], {cwd: REPO_ROOT, stdio: ["inherit", "inherit", "inherit"]});
    } catch (error) {
        throw new CliError(`could not start the game: ${error instanceof Error ? error.message : String(error)}; ${fix}`);
    }
    const ignoreInterrupt = (): void => undefined;
    const stopChild = (): void => child.kill(STOP_SIGNAL);
    process.on(INTERRUPT_SIGNAL, ignoreInterrupt);
    process.on(STOP_SIGNAL, stopChild);
    try {
        return await child.exited;
    } finally {
        process.off(INTERRUPT_SIGNAL, ignoreInterrupt);
        process.off(STOP_SIGNAL, stopChild);
    }
}
