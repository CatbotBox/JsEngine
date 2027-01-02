import {appendFileSync} from "fs";
import {loadavg} from "os";
import {parseArgs} from "util";
import {DEFAULT_SNAPSHOTS_PER_SECOND} from "../src/engine/network";
import {TABLE_HEAD, tableRowOf} from "./networkLoad/loadResult";
import {runLoad} from "./networkLoad/loadRun";
import {LoadPlace} from "./networkLoad/loadScenario";

const EXIT_USAGE = 2;
const LIST_SEPARATOR = ",";
const LINE_END = "\n";
const USAGE = `usage: bun scripts/measureNetworkLoad.ts [options]
  --players=10,50,100     how many bots play, one run for each number
  --places=spread,together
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

function placeFrom(text: string): LoadPlace {
    const place = Object.values(LoadPlace).find(known => known === text);
    if (place === undefined) throw new Error(`--places takes ${Object.values(LoadPlace).join(" and ")}, not "${text}"`);
    return place;
}

async function main(): Promise<void> {
    const {values} = parseArgs({options: OPTIONS}), number = (name: Exclude<keyof typeof OPTIONS, "profile" | "results" | "players" | "places">): number => numberFrom(values[name], name);
    const places = values.places.split(LIST_SEPARATOR).map(placeFrom), playerCounts = values.players.split(LIST_SEPARATOR).map(text => numberFrom(text, "players"));
    console.log(TABLE_HEAD);
    for (const place of places) {
        for (const players of playerCounts) {
            const loadBefore = loadavg()[0], result = await runLoad({
                players,
                place,
                things: number("things"),
                relevancyRadiusUnits: number("radius"),
                snapshotBudgetBytes: number("budget"),
                snapshotsPerSecond: number("snapshots"),
                ticksPerSecond: number("ticks"),
            }, {
                botProcesses: number("bot-processes"),
                watchers: number("watchers"),
                joinsPerSecond: number("joins"),
                measuredSeconds: number("seconds"),
                profileFolderOrNone: values.profile,
            });
            console.log(tableRowOf(result));
            if (values.results !== undefined) appendFileSync(values.results, JSON.stringify({...result, loadBefore}) + LINE_END);
        }
    }
}

main().then(() => process.exit(), error => {
    console.error(`${error instanceof Error ? error.message : error}${LINE_END}${USAGE}`);
    process.exit(EXIT_USAGE);
});
