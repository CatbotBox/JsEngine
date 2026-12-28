import {mkdirSync, readdirSync, writeFileSync} from "fs";
import {join} from "path";
import type {NetworkTransportConnection} from "../../src/engine/network";
import {BunWebSocketServerTransport, HostedServerReach} from "../../src/hosts/server";
import {isHostedGameServerRequest} from "../../src/hosts/server/hostedGameServerMessages";
import {hostedGameServerParentOf} from "../../src/hosts/server/hostedGameServerParent";
import type {StartedProcess} from "../../src/hosts/server/hostedGameServerParent";
import {gameServerScriptIn, matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import {writeBuiltFile, writeBuiltGameWithoutBoards} from "../../src/toolchain/testing/builtGame";

export const ScriptedBehaviour = {
    Playing: "playing",
    Silent: "silent",
    Breaking: "breaking",
    Stubborn: "stubborn",
} as const;

export type ScriptedBehaviour = typeof ScriptedBehaviour[keyof typeof ScriptedBehaviour];

export const ScriptedCommand = {
    CountPlayers: 240,
    Finish: 241,
    BreakDown: 242,
    Hang: 243,
    Flood: 244,
    FloodErrors: 245,
    FloodSite: 246,
    FillMemory: 247,
} as const;

export const BREAKING_TEXT = "the scripted match breaks down";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const FINISHED_EXIT_CODE = 0;
const BROKEN_EXIT_CODE = 3;
const FLOOD_MESSAGE_BYTES = 32_768;
const FLOOD_INTERVAL_MS = 20;
const TOO_MUCH_MEMORY_BYTES = 768 * 1024 * 1024;
const DATA_FILE = "scenes/arena.scene.json";
const PROCESSES_SUFFIX = "-processes";
const FLOODING_TEXT = "the scripted match prints and prints";

const hoarded: Buffer[] = [];

function processesFolderOf(siteFolder: string, game: string): string {
    return join(siteFolder + PROCESSES_SUFFIX, game);
}

export function scriptedProcessesOf(siteFolder: string, game: string): readonly number[] {
    return readdirSync(processesFolderOf(siteFolder, game)).map(Number).sort((a, b) => a - b);
}

export function buildScriptedData(siteFolder: string, game: string, text: string): void {
    writeBuiltFile(siteFolder, game, DATA_FILE, text);
}

export function writeScriptedGame(siteFolder: string, game: string, behaviour: ScriptedBehaviour): void {
    const place = matchServersOf(siteFolder), processes = processesFolderOf(siteFolder, game);
    for (const folder of [place.scriptsFolder, processes]) mkdirSync(folder, {recursive: true});
    writeBuiltGameWithoutBoards(siteFolder, game);
    buildScriptedData(siteFolder, game, "the arena");
    writeFileSync(gameServerScriptIn(place, game), `require(${JSON.stringify(__filename)}).runScriptedMatch(${JSON.stringify(behaviour)}, ${JSON.stringify(processes)});`);
}

function breakDown(): never {
    console.error(BREAKING_TEXT);
    process.exit(BROKEN_EXIT_CODE);
}

function repeatForever(step: () => unknown): never {
    for (;;) step();
}

function giveSignOfLife(): void {
    process.send!({kind: "alive", residentBytes: process.memoryUsage.rss()});
}

function obey(connection: NetworkTransportConnection, message: Uint8Array, playerCount: number): void {
    switch (message[0]) {
        case ScriptedCommand.CountPlayers:
            connection.send(Uint8Array.of(ScriptedCommand.CountPlayers, playerCount));
            return;
        case ScriptedCommand.Finish:
            process.exit(FINISHED_EXIT_CODE);
        case ScriptedCommand.BreakDown:
            breakDown();
        case ScriptedCommand.Hang:
            repeatForever(() => undefined);
        case ScriptedCommand.Flood:
            setInterval(() => connection.send(new Uint8Array(FLOOD_MESSAGE_BYTES)), FLOOD_INTERVAL_MS);
            return;
        case ScriptedCommand.FloodErrors:
            repeatForever(() => console.error(FLOODING_TEXT));
        case ScriptedCommand.FloodSite:
            repeatForever(giveSignOfLife);
        case ScriptedCommand.FillMemory:
            hoarded.push(Buffer.alloc(TOO_MUCH_MEMORY_BYTES, 1));
            return;
    }
    connection.send(message);
}

function listen(): number {
    const players = new Set<NetworkTransportConnection>();
    return new BunWebSocketServerTransport({hostname: LOOPBACK}).listen(ANY_FREE_PORT, connection => {
        players.add(connection);
        return {opened: () => undefined, received: message => obey(connection, message, players.size), closed: () => players.delete(connection)};
    }).port;
}

export function runScriptedMatch(behaviour: ScriptedBehaviour, processesFolder: string): void {
    writeFileSync(join(processesFolder, String(process.pid)), "");
    if (behaviour === ScriptedBehaviour.Breaking) breakDown();
    const parent = hostedGameServerParentOf(process as unknown as StartedProcess);
    parent.onRequest(request => {
        if (!isHostedGameServerRequest(request) || behaviour === ScriptedBehaviour.Silent) return;
        if (request.kind === "stop") {
            if (behaviour !== ScriptedBehaviour.Stubborn) process.exit(FINISHED_EXIT_CODE);
        } else if (request.kind === "signOfLife") {
            giveSignOfLife();
        } else if (request.reach === HostedServerReach.ThisComputer) {
            parent.report({kind: "listening", port: listen(), lanAddresses: []});
        }
    });
}
