import {existsSync} from "fs";

const LINUX_PLATFORM = "linux";
const XVFB = "Xvfb";
const FIRST_DISPLAY_NUMBER = 90;
const LAST_DISPLAY_NUMBER = 199;
const SCREEN = "1920x1080x24";
const READY_POLL_MS = 100;
const READY_TIMEOUT_MS = 10_000;
const WINDOW_MANAGER = "openbox";
const WINDOW_MANAGER_SETTLE_MS = 1000;

export enum XServerOrigin {
    Existing = "existing",
    StartedForRun = "startedForRun",
}

export interface XDisplay {
    readonly nameOrNone: string | undefined;
    readonly description: string;
    readonly origin: XServerOrigin;
    stop(): void;
}

export interface NoXDisplay {
    readonly skipReason: string;
}

function stopNothing(): void {
}

function socketOf(displayNumber: number): string {
    return `/tmp/.X11-unix/X${displayNumber}`;
}

function isTaken(displayNumber: number): boolean {
    return existsSync(socketOf(displayNumber)) || existsSync(`/tmp/.X${displayNumber}-lock`);
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

async function startedXvfb(xvfb: string): Promise<XDisplay | NoXDisplay> {
    let displayNumber = FIRST_DISPLAY_NUMBER;
    while (displayNumber <= LAST_DISPLAY_NUMBER && isTaken(displayNumber)) displayNumber++;
    if (displayNumber > LAST_DISPLAY_NUMBER) return {skipReason: `no free X display number from :${FIRST_DISPLAY_NUMBER} to :${LAST_DISPLAY_NUMBER} for ${XVFB}`};
    const name = `:${displayNumber}`;
    const server = Bun.spawn([xvfb, name, "-screen", "0", SCREEN, "-nolisten", "tcp"], {stdout: "ignore", stderr: "ignore"});
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (!existsSync(socketOf(displayNumber)) && server.exitCode === null && Date.now() < deadline) await sleep(READY_POLL_MS);
    if (existsSync(socketOf(displayNumber))) return {nameOrNone: name, description: `${XVFB} on ${name}, started for this run`, origin: XServerOrigin.StartedForRun, stop: () => server.kill()};
    server.kill();
    return {skipReason: `${XVFB} ${name} did not start within ${READY_TIMEOUT_MS} ms`};
}

export async function xDisplayFor(environmentDisplayOrNone: string | undefined): Promise<XDisplay | NoXDisplay> {
    if (process.platform !== LINUX_PLATFORM) return {nameOrNone: undefined, description: `the ${process.platform} desktop`, origin: XServerOrigin.Existing, stop: stopNothing};
    if (environmentDisplayOrNone !== undefined && environmentDisplayOrNone !== "") return {nameOrNone: environmentDisplayOrNone, description: `$DISPLAY ${environmentDisplayOrNone}`, origin: XServerOrigin.Existing, stop: stopNothing};
    const xvfb = Bun.which(XVFB);
    if (xvfb === null) return {skipReason: `$DISPLAY is not set and ${XVFB} is not installed`};
    return await startedXvfb(xvfb);
}

export async function xDisplayWithWindowManagerFor(environmentDisplayOrNone: string | undefined): Promise<XDisplay | NoXDisplay> {
    const display = await xDisplayFor(environmentDisplayOrNone);
    if ("skipReason" in display || display.origin === XServerOrigin.Existing) return display;
    const windowManager = Bun.which(WINDOW_MANAGER);
    if (windowManager === null) {
        display.stop();
        return {skipReason: `${WINDOW_MANAGER} is not installed to manage the windows on ${display.description}`};
    }
    const manager = Bun.spawn([windowManager], {env: {...process.env, DISPLAY: display.nameOrNone}, stdout: "ignore", stderr: "ignore"});
    await sleep(WINDOW_MANAGER_SETTLE_MS);
    return {
        ...display,
        description: `${display.description} with ${WINDOW_MANAGER}`,
        stop: () => {
            manager.kill();
            display.stop();
        },
    };
}
