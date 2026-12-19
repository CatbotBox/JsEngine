#!/usr/bin/env bun
import {TOOLCHAIN_SERVER_COMMAND} from "../editor/desktop/toolchainServerProtocol";
import {CliError, EXIT_FAILURE, EXIT_USAGE, usageError} from "./cliArguments";
import {KEEP_RUNNING} from "./commands/command";
import type {Command, CommandResult} from "./commands/command";
import {helpCommand} from "./commands/help";
import {reportWgslModuleChanges, writeWgslModules} from "./generate/wgslModules";

const COMMANDS: Readonly<Record<string, Command>> = {
    run: async args => (await import("./commands/run")).runCommand(args),
    build: async args => (await import("./commands/build")).buildCommand(args),
    package: async args => (await import("./commands/package")).packageCommand(args),
    generate: async args => (await import("./commands/generate")).generateCommand(args),
    serve: async args => (await import("./commands/serve")).serveCommand(args),
    edit: async args => (await import("./commands/edit")).editCommand(args),
    migrate: async args => (await import("./commands/migrate")).migrateCommand(args),
    new: async args => (await import("./commands/new")).newCommand(args),
    link: async args => (await import("./commands/link")).linkCommand(args),
    import: async args => (await import("./commands/import")).importCommand(args),
    inspect: async args => (await import("./commands/inspect")).inspectCommand(args),
    data: async args => (await import("./commands/data")).dataCommand(args),
    world: async args => (await import("./commands/world")).worldCommand(args),
    [TOOLCHAIN_SERVER_COMMAND]: async args => (await import("./commands/toolchainServer")).toolchainServerCommand(args),
    help: helpCommand,
};

const BUILDING_COMMANDS: readonly string[] = ["run", "build", "package", "serve", "edit"];
const HELP_FLAGS: readonly string[] = ["--help", "-h"];
const ERROR_PREFIX = "jsengine: ";
const DETAIL_INDENT = "  ";

function printError(error: unknown): number {
    if (!(error instanceof CliError)) {
        console.error(ERROR_PREFIX + (error instanceof Error ? error.stack ?? error.message : String(error)));
        return EXIT_FAILURE;
    }
    console.error(ERROR_PREFIX + error.message);
    for (const detail of error.details) console.error(DETAIL_INDENT + detail);
    return error.exitCode;
}

export async function runCli(argv: readonly string[]): Promise<CommandResult> {
    const [name, ...args] = argv;
    try {
        if (name === undefined || HELP_FLAGS.includes(name)) return await helpCommand();
        const command = COMMANDS[name];
        if (command === undefined) throw usageError(`unknown command "${name}"; use one of ${Object.keys(COMMANDS).join(", ")}`);
        if (BUILDING_COMMANDS.includes(name)) reportWgslModuleChanges(writeWgslModules());
        return await command(args);
    } catch (error) {
        return printError(error);
    }
}

async function main(): Promise<void> {
    if (typeof Bun === "undefined") {
        console.error(`${ERROR_PREFIX}jsengine runs under bun (https://bun.sh); start it with bun`);
        process.exit(EXIT_USAGE);
    }
    const result = await runCli(process.argv.slice(2));
    if (result !== KEEP_RUNNING) process.exitCode = result;
}

if (require.main === module) void main();
