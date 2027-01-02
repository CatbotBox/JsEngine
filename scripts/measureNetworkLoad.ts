import {appendFileSync} from "fs";
import {loadavg} from "os";
import {parseArgs} from "util";
import {DEFAULT_SNAPSHOTS_PER_SECOND} from "../src/engine/network";
import {LoadGameName} from "./networkLoad/loadGame";
import {TABLE_HEAD, tableRowOf} from "./networkLoad/loadResult";
import {runLoad, walkOnServer} from "./networkLoad/loadRun";
import type {LoadRunOptions} from "./networkLoad/loadRun";
import {LoadPlace} from "./networkLoad/loadScenario";
import type {LoadScenario} from "./networkLoad/loadScenario";

const EXIT_USAGE = 2;
const LIST_SEPARATOR = ",";
const LINE_END = "\n";
const BYTES_PER_KBIT = 125;
const USAGE = `usage: bun scripts/measureNetworkLoad.ts [options]
  --game=plain            or underworks, which plays with the radius, budget, snapshots and ticks of its project
  --join=<url>            bots walk on a server that runs already, for --seconds; nothing is measured
  --players=10,50,100     how many bots play, one run for each number
  --places=spread,together
  --tile-changes=0        how many tiles change each second near the players, in a game with an online tile map
  --item-steps=0          how often each second something changes in the bag of each player, in the plain game
  --shared-places=0       how many places a chest has that every player looks into while it changes, in the plain game
  --line-kbit=0           how fast each bot's line brings data, 0 for no limit, with --line-ms one way
  --radius=24             the relevancy radius in units, 0 for none
  --budget=0              the most bytes of a snapshot, 0 for no limit
  --things=0              resting things beside the players
  --snapshots=20          snapshots a second
  --ticks=60              ticks a second
  --seconds=20            how long to measure
  --joins=40              how many bots join each second
  --bot-processes=4
  --watchers=40           how many bots read all they get; the others read only what they need to walk
  --profile=<folder>      writes a CPU profile of the server for each run
  --results=<file>        appends each result as a line of JSON`;

const OPTIONS = {
    "tile-changes": {type: "string", default: "0"},
    "item-steps": {type: "string", default: "0"},
    "shared-places": {type: "string", default: "0"},
    "line-kbit": {type: "string", default: "0"},
    "line-ms": {type: "string", default: "0"},
    game: {type: "string", default: LoadGameName.Plain},
    join: {type: "string"},
    players: {type: "string", default: "10,50,100"},
    places: {type: "string", default: Object.values(LoadPlace).join(LIST_SEPARATOR)},
    radius: {type: "string", default: "24"},
    budget: {type: "string", default: "0"},
    things: {type: "string", default: "0"},
    snapshots: {type: "string", default: `${DEFAULT_SNAPSHOTS_PER_SECOND}`},
    ticks: {type: "string", default: "60"},
    seconds: {type: "string", default: "20"},
    joins: {type: "string", default: "40"},
    "bot-processes": {type: "string", default: "4"},
    watchers: {type: "string", default: "40"},
    profile: {type: "string"},
    results: {type: "string"},
} as const;

function numberFrom(text: string, name: string): number {
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value) || value < 0) throw new Error(`--${name} takes a number from 0, not "${text}"`);
    return value;
}

function gameFrom(text: string): LoadGameName {
    const game = Object.values(LoadGameName).find(known => known === text);
    if (game === undefined) throw new Error(`--game takes ${Object.values(LoadGameName).join(" or ")}, not "${text}"`);
    return game;
}

function placeFrom(text: string): LoadPlace {
    const place = Object.values(LoadPlace).find(known => known === text);
    if (place === undefined) throw new Error(`--places takes ${Object.values(LoadPlace).join(" and ")}, not "${text}"`);
    return place;
}

async function main(): Promise<void> {
    const {values} = parseArgs({options: OPTIONS}), number = (name: Exclude<keyof typeof OPTIONS, "profile" | "results" | "players" | "places" | "game" | "join">): number => numberFrom(values[name], name);
    const places = values.places.split(LIST_SEPARATOR).map(placeFrom), playerCounts = values.players.split(LIST_SEPARATOR).map(text => numberFrom(text, "players"));
    const scenarioOf = (players: number, place: LoadPlace): LoadScenario => ({
        game: gameFrom(values.game),
        players,
        place,
        things: number("things"),
        relevancyRadiusUnits: number("radius"),
        snapshotBudgetBytes: number("budget"),
        snapshotsPerSecond: number("snapshots"),
        ticksPerSecond: number("ticks"),
        tileChangesPerSecond: number("tile-changes"),
        itemStepsPerPlayerPerSecond: number("item-steps"),
        sharedPlaces: number("shared-places"),
        line: number("line-kbit") === 0 ? undefined : {bytesPerSecond: number("line-kbit") * BYTES_PER_KBIT, oneWayMs: number("line-ms")},
    });
    const options: LoadRunOptions = {
        botProcesses: number("bot-processes"),
        watchers: number("watchers"),
        joinsPerSecond: number("joins"),
        measuredSeconds: number("seconds"),
        profileFolderOrNone: values.profile,
    };
    if (values.join !== undefined) {
        for (const lost of await walkOnServer(scenarioOf(playerCounts[0], places[0]), values.join, options)) console.error(`a bot lost its connection: ${lost}`);
        return;
    }
    console.log(TABLE_HEAD);
    for (const place of places) {
        for (const players of playerCounts) {
            const loadBefore = loadavg()[0], result = await runLoad(scenarioOf(players, place), options);
            console.log(tableRowOf(result));
            if (values.results !== undefined) appendFileSync(values.results, JSON.stringify({...result, loadBefore}) + LINE_END);
        }
    }
}

main().then(() => process.exit(), error => {
    console.error(`${error instanceof Error ? error.message : error}${LINE_END}${USAGE}`);
    process.exit(EXIT_USAGE);
});
