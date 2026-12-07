import {EXIT_FAILURE, EXIT_SUCCESS} from "../cliArguments";
import {LiveWorldHost} from "./liveWorldHost";
import {liveWorldHostOptionsOf} from "./liveWorldHostArguments";

const STOP_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

function logLine(line: string): void {
    console.log(`${new Date().toISOString()} ${line}`);
}

async function runLiveWorldHost(): Promise<void> {
    const host = new LiveWorldHost(liveWorldHostOptionsOf(process.argv.slice(2)), logLine);
    for (const signal of STOP_SIGNALS) process.once(signal, () => void host.stop());
    const started = await host.start();
    if (!started) await host.stop();
    await host.whenStopped;
    logLine("stopped");
    process.exit(started ? EXIT_SUCCESS : EXIT_FAILURE);
}

if (require.main === module) void runLiveWorldHost();
