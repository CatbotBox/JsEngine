import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";

const NO_FAILURES = 0;
const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
let failures = NO_FAILURES;

errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(errorRecorder);

export function log(message: string): void {
    process.stdout.write(message + "\n");
}

export function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

export function finishMarbleTest(name: string): void {
    expect(errors.length === NO_FAILURES, `no errors logged${errors.length > NO_FAILURES ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);
    if (failures > NO_FAILURES) {
        console.error(`${failures} ${name} failures`);
        process.exit(1);
    }
    log(`${name} OK`);
    process.exit(0);
}
