import {CliError} from "../cliArguments";
import {REPO_ROOT} from "../repoPaths";

const INTERRUPT_SIGNAL = "SIGINT";

export async function runWithInheritedStdio(command: readonly string[], fix: string): Promise<number> {
    let child: ReturnType<typeof Bun.spawn>;
    try {
        child = Bun.spawn([...command], {cwd: REPO_ROOT, stdio: ["inherit", "inherit", "inherit"]});
    } catch (error) {
        throw new CliError(`could not start the game: ${error instanceof Error ? error.message : String(error)}; ${fix}`);
    }
    const ignoreInterrupt = (): void => undefined;
    process.on(INTERRUPT_SIGNAL, ignoreInterrupt);
    try {
        return await child.exited;
    } finally {
        process.off(INTERRUPT_SIGNAL, ignoreInterrupt);
    }
}
