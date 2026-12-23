import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {GAMEPAD_CHANNEL_NAME} from "../../src/engine/input/gamepadCommands";
import {recordSkip} from "./integrationSkips";

const BUILT_SITE_FLAG = "--dist";
const NO_FAILURES = 0;
const FAILED_EXIT_CODE = 1;
const PASSED_EXIT_CODE = 0;

export interface ForbiddenWarnings {
    readonly name: string;
    readonly markers: readonly string[];
}

export const NETWORK_WARNINGS: ForbiddenWarnings = {
    name: "network warnings",
    markers: ["GhostReceiveSystem", "GhostSendSystem", "NetworkClientSystem", "NetworkClient:"],
};

export const GAMEPAD_CHANNEL_WARNINGS: ForbiddenWarnings = {
    name: "gamepad host command warning",
    markers: [`"${GAMEPAD_CHANNEL_NAME}" host commands`],
};

export enum ConsoleOutput {
    Shown,
    Hidden,
}

export enum TestEnd {
    Exit,
    WhenIdle,
}

export interface ConsoleRecord {
    readonly errors: readonly string[];
    readonly warnings: readonly string[];
}

interface ConsoleRecording extends ConsoleRecord {
    readonly recorder: Console;
    readonly forbiddenWarnings: ForbiddenWarnings | undefined;
}

export interface ConsoleRecordingOptions {
    readonly forbiddenWarnings?: ForbiddenWarnings;
    readonly output?: ConsoleOutput;
}

let failures = NO_FAILURES;
let activeRecording: ConsoleRecording | undefined;

export function log(message: string): void {
    process.stdout.write(message + "\n");
}

export function skipFile(reason: string): void {
    log(`skipped, nothing checked: ${reason}`);
    recordSkip({partOrNullForWholeFile: null, reason});
}

export function skippedWithoutProjectBuilds(): boolean {
    const servesBuiltSite = process.argv.includes(BUILT_SITE_FLAG);
    if (!servesBuiltSite && process.versions.bun !== undefined) return false;
    skipFile(servesBuiltSite ? "a built site holds no project sources to build" : "building projects needs bun");
    return true;
}

export function skipPart(part: string, reason: string): void {
    log(`skipped ${part}: ${reason}`);
    recordSkip({partOrNullForWholeFile: part, reason});
}

export function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

export function hasFailures(): boolean {
    return failures > NO_FAILURES;
}

export function recordConsole({forbiddenWarnings, output = ConsoleOutput.Shown}: ConsoleRecordingOptions = {}): ConsoleRecord {
    if (activeRecording !== undefined) throw new Error("the console is already being recorded");
    const errors: string[] = [], warnings: string[] = [];
    const recorder: Console = Object.create(originalConsole);
    recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
    recorder.warn = (...data: unknown[]) => warnings.push(data.map(String).join(" "));
    recorder.log = () => undefined;
    if (output === ConsoleOutput.Hidden) consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    activeRecording = {errors, warnings, recorder, forbiddenWarnings};
    return activeRecording;
}

function requireRecording(): ConsoleRecording {
    if (activeRecording === undefined) throw new Error("the console is not being recorded");
    return activeRecording;
}

export function stopRecordingConsole(): void {
    consoleOverride.removeConsoleEventListener(requireRecording().recorder);
    consoleOverride.addConsoleEventListener(originalConsole);
    activeRecording = undefined;
}

export function forbiddenWarningsLogged(): readonly string[] {
    const {warnings, forbiddenWarnings} = requireRecording();
    return warnings.filter(text => forbiddenWarnings?.markers.some(marker => text.includes(marker)));
}

function expectNoneLogged(name: string, logged: readonly string[]): void {
    expect(logged.length === 0, `no ${name}${logged.length > 0 ? ": " + logged.join(" | ") : ""}`);
}

export function expectNoErrorsLogged(momentSuffix = ""): void {
    expectNoneLogged(`errors logged${momentSuffix}`, requireRecording().errors);
}

export function expectNoForbiddenWarningsLogged(): void {
    const {forbiddenWarnings} = requireRecording();
    if (forbiddenWarnings !== undefined) expectNoneLogged(`${forbiddenWarnings.name} logged`, forbiddenWarningsLogged());
}

export function finishTest(name: string, end: TestEnd = TestEnd.Exit): void {
    if (activeRecording !== undefined) {
        expectNoErrorsLogged();
        expectNoForbiddenWarningsLogged();
        stopRecordingConsole();
    }
    if (failures > NO_FAILURES) {
        console.error(`${failures} ${name} failures`);
        process.exit(FAILED_EXIT_CODE);
    }
    log(`${name} OK`);
    if (end === TestEnd.Exit) process.exit(PASSED_EXIT_CODE);
}
