import {mkdirSync, readdirSync, writeFileSync} from "fs";
import {join} from "path";
import {LeaderboardGroup, LeaderboardPlayers, LeaderboardSettings, reportTeamScore} from "../../src/engine/leaderboards";
import type {World} from "../../src/engine/core";
import type {NetworkTransportConnection} from "../../src/engine/network";
import {BunWebSocketServerTransport, HostedServerReach, runHostedGameServer} from "../../src/hosts/server";
import {isHostedGameServerRequest} from "../../src/hosts/server/hostedGameServerMessages";
import {hostedGameServerParentOf} from "../../src/hosts/server/hostedGameServerParent";
import type {StartedProcess} from "../../src/hosts/server/hostedGameServerParent";
import {nodePlatform} from "../../src/hosts/terminal";
import {gameServerScriptIn, matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import {writeBuiltFile, writeBuiltGameWithoutBoards} from "../../src/toolchain/testing/builtGame";

export const ScriptedBehaviour = {
    Playing: "playing",
    Silent: "silent",
    Breaking: "breaking",
    Stubborn: "stubborn",
    Hosted: "hosted",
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
    ReportTeamScore: 248,
} as const;

export const SCRIPTED_TEAM_BOARD = {group: "coop", board: "hard"} as const;
export const SCRIPTED_TEAM_GROUP = {id: SCRIPTED_TEAM_BOARD.group, players: "Team", best: "Highest", min: 1, max: 255, details: [{id: "wave", max: 255}], boards: [SCRIPTED_TEAM_BOARD.board]};
export const HOSTED_TEAM_SCORE = {score: 77, details: {wave: 7}} as const;
export const BREAKING_TEXT = "the scripted match breaks down";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const FINISHED_EXIT_CODE = 0;
const BROKEN_EXIT_CODE = 3;
const FLOOD_MESSAGE_BYTES = 32_768;
const FLOOD_INTERVAL_MS = 20;
const TOO_MUCH_MEMORY_BYTES = 768 * 1024 * 1024;
const HOSTED_REPORT_INTERVAL_MS = 1000;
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
        case ScriptedCommand.ReportTeamScore:
            process.send!({kind: "teamScore", ...SCRIPTED_TEAM_BOARD, score: message[1], details: {wave: message[2]}});
            return;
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

async function reportHostedScores(world: World): Promise<void> {
    const group = Object.assign(new LeaderboardGroup(), {...SCRIPTED_TEAM_GROUP, players: LeaderboardPlayers.Team});
    world.resources.insert(Object.assign(new LeaderboardSettings(), {groups: [group]}));
    setInterval(() => reportTeamScore(world, SCRIPTED_TEAM_BOARD, HOSTED_TEAM_SCORE.score, HOSTED_TEAM_SCORE.details), HOSTED_REPORT_INTERVAL_MS);
}

export function runScriptedMatch(behaviour: ScriptedBehaviour, processesFolder: string): void {
    writeFileSync(join(processesFolder, String(process.pid)), "");
    if (behaviour === ScriptedBehaviour.Breaking) breakDown();
    if (behaviour === ScriptedBehaviour.Hosted) {
        runHostedGameServer(nodePlatform(), {lanAddresses: () => []}, reportHostedScores);
        return;
    }
    const parent = hostedGameServerParentOf(process as unknown as StartedProcess);
    parent.onRequest(request => {
        if (!isHostedGameServerRequest(request) || behaviour === ScriptedBehaviour.Silent) return;
        if (request.kind === "stop") {
            if (behaviour !== ScriptedBehaviour.Stubborn) process.exit(FINISHED_EXIT_CODE);
        } else if (request.kind === "signOfLife") {
            giveSignOfLife();
        } else if (request.kind === "start" && request.reach === HostedServerReach.ThisComputer) {
            parent.report({kind: "listening", port: listen(), lanAddresses: []});
        }
    });
}
