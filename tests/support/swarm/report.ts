import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {GAMEPAD_CHANNEL_NAME} from "../../../src/engine/input/gamepadCommands";

const GAMEPAD_CHANNEL_WARNING = `"${GAMEPAD_CHANNEL_NAME}" host commands`;
const errors: string[] = [];
const gamepadChannelWarnings: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
let failures = 0;

errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
errorRecorder.warn = (...data: unknown[]) => {
    const text = data.map(String).join(" ");
    if (text.includes(GAMEPAD_CHANNEL_WARNING)) gamepadChannelWarnings.push(text);
};
consoleOverride.addConsoleEventListener(errorRecorder);

export function log(message: string) {
    process.stdout.write(message + "\n");
}

export function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

export function gamepadChannelWarningCount(): number {
    return gamepadChannelWarnings.length;
}

export function finishSwarmTest(name: string): void {
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(gamepadChannelWarnings.length === 0, `no gamepad host command warning logged${gamepadChannelWarnings.length > 0 ? ": " + gamepadChannelWarnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);
    if (failures > 0) {
        console.error(`${failures} ${name} failures`);
        process.exit(1);
    }
    log(`${name} OK`);
}
