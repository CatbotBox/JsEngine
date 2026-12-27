import {utilityProcess} from "electron";
import type {BrowserWindow} from "electron";
import type {GameServerProcess, WindowGameServer} from "./windowGameServer";

const KILL_SIGNAL = "SIGKILL";
const NEEDED_VARIABLES: readonly string[] = ["SystemRoot"];
const NO_ARGUMENTS: string[] = [];

export const GameServerOutput = {
    Shown: "inherit",
    Dropped: "ignore",
} as const;

export type GameServerOutput = typeof GameServerOutput[keyof typeof GameServerOutput];

export interface GameServerProcessOptions {
    readonly script: string;
    readonly name: string;
    readonly output: GameServerOutput;
}

function neededEnvironment(): Record<string, string> {
    return Object.fromEntries(NEEDED_VARIABLES.flatMap(name => {
        const value = process.env[name];
        return value === undefined ? [] : [[name, value]];
    }));
}

export function startGameServerProcess({script, name, output}: GameServerProcessOptions): GameServerProcess {
    const child = utilityProcess.fork(script, NO_ARGUMENTS, {serviceName: name, env: neededEnvironment(), execArgv: NO_ARGUMENTS, stdio: output});
    return {
        send: request => child.postMessage(request),
        kill: () => {
            if (child.pid === undefined) child.kill();
            else process.kill(child.pid, KILL_SIGNAL);
        },
        onReport: listener => void child.on("message", listener),
        onExit: listener => void child.on("exit", listener),
    };
}

export function stopGameServerWithItsPage(server: WindowGameServer, window: BrowserWindow): void {
    const stop = (): void => void server.stop();
    window.webContents.on("did-navigate", stop);
    window.webContents.on("render-process-gone", stop);
    window.on("closed", stop);
}
