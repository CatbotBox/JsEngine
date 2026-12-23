import {finishTest, forbiddenWarningsLogged, GAMEPAD_CHANNEL_WARNINGS, recordConsole, TestEnd} from "../integrationReport";

export {expect, log} from "../integrationReport";

recordConsole({forbiddenWarnings: GAMEPAD_CHANNEL_WARNINGS});

export function gamepadChannelWarningCount(): number {
    return forbiddenWarningsLogged().length;
}

export function finishSwarmTest(name: string): void {
    finishTest(name, TestEnd.WhenIdle);
}
