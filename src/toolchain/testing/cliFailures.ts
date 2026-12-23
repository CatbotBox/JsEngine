import {expect} from "../../engine/testing/harness";
import {CliError, EXIT_USAGE} from "../cliArguments";

function cliErrorIn(error: unknown): CliError {
    if (error instanceof CliError) return error;
    throw error;
}

function noFailure(): Error {
    return new Error("expected a CliError");
}

export function cliErrorOf(action: () => unknown): CliError {
    try {
        action();
    } catch (error) {
        return cliErrorIn(error);
    }
    throw noFailure();
}

export async function cliFailureOf(command: Promise<unknown>): Promise<CliError> {
    try {
        await command;
    } catch (error) {
        return cliErrorIn(error);
    }
    throw noFailure();
}

export async function usageErrorOf(command: Promise<unknown>): Promise<string> {
    const {exitCode, message} = await cliFailureOf(command);
    expect([message, exitCode]).toEqual([message, EXIT_USAGE]);
    return message;
}
