#!/usr/bin/env bun
import {TOOLCHAIN_SERVER_COMMAND} from "../editor/desktop/toolchainServerProtocol";
import {EXIT_USAGE, usageError} from "./cliArguments";
import {KEEP_RUNNING} from "./commands/command";
import type {Command, CommandResult} from "./commands/command";
import {helpCommand} from "./commands/help";
import {COMMAND_NAMES, isCommandName} from "./commands/helpTexts";
import type {CommandName} from "./commands/helpTexts";
import {printError} from "./output/errorOutput";
import {closeMatchHint} from "./projectData/closeMatchHint";
import {reportWgslModuleChanges, writeWgslModules} from "./generate/wgslModules";

const COMMANDS: Readonly<Record<CommandName, Command>> = {
    run: async args => (await import("./commands/run")).runCommand(args),
    build: async args => (await import("./commands/build")).buildCommand(args),
    package: async args => (await import("./commands/package")).packageCommand(args),
    generate: async args => (await import("./commands/generate")).generateCommand(args),
    serve: async args => (await import("./commands/serve")).serveCommand(args),
    edit: async args => (await import("./commands/edit")).editCommand(args),
    new: async args => (await import("./commands/new")).newCommand(args),
    link: async args => (await import("./commands/link")).linkCommand(args),
    import: async args => (await import("./commands/import")).importCommand(args),
    inspect: async args => (await import("./commands/inspect")).inspectCommand(args),
    data: async args => (await import("./commands/data")).dataCommand(args),
    scores: async args => (await import("./commands/scores")).scoresCommand(args),
    online: async args => (await import("./commands/online")).onlineCommand(args),
    world: async args => (await import("./commands/world")).worldCommand(args),
    [TOOLCHAIN_SERVER_COMMAND]: async args => (await import("./commands/toolchainServer")).toolchainServerCommand(args),
};

const BUILDING_COMMANDS: readonly string[] = ["run", "build", "package", "serve", "edit"];
const HELP_COMMAND = "help";
const HELP_FLAGS: readonly string[] = ["--help", "-h"];
export async function runCli(argv: readonly string[]): Promise<CommandResult> {
    const [name, ...args] = argv;
    try {
        if (name === undefined || name === HELP_COMMAND || HELP_FLAGS.includes(name)) return await helpCommand(args);
        if (!isCommandName(name)) throw usageError(`unknown command "${name}"${closeMatchHint(name, COMMAND_NAMES)}; jsengine help lists them`);
        if (args.some(arg => HELP_FLAGS.includes(arg))) return await helpCommand([name]);
        if (BUILDING_COMMANDS.includes(name)) reportWgslModuleChanges(writeWgslModules());
        return await COMMANDS[name](args);
    } catch (error) {
        return printError(error);
    }
}

async function main(): Promise<void> {
    if (typeof Bun === "undefined") {
        console.error(`jsengine: this runs under bun (https://bun.sh); start it with bun`);
        process.exit(EXIT_USAGE);
    }
    const result = await runCli(process.argv.slice(2));
    if (result !== KEEP_RUNNING) process.exitCode = result;
}

if (require.main === module) void main();
