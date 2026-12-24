import {readFileSync} from "fs";
import {availableParallelism} from "os";
import {join} from "path";
import {parseOverrides} from "../../balance/configOverrides";
import {FairHabit, PolicyKind} from "./runTypes";
import type {RunJob} from "./runTypes";

export interface CliOptions {
    readonly jobs: readonly RunJob[];
    readonly labels: readonly string[];
    readonly workers: number;
    readonly printsRuns: boolean;
    readonly jsonPath: string | undefined;
}

const CONFIG_FILE = join(__dirname, "..", "..", "..", "demo", "shopkeeper", "assets", "config.asset.json");
const LIST_SEPARATOR = ",";
const RANGE_SEPARATOR = "-";
const ALL = "all";
const EACH = "each";
const FLAG_PREFIX = "--";
const SPARE_CORES = 1;
const FIRST_SEED = 1;
const PRESENT = "";
const DEFAULTS: Readonly<Record<string, string>> = {
    "seeds": "200", "difficulty": "Normal", "policy": ALL, "without": "", "only": "", "set": "", "fair": FairHabit.Own, "max-days": "60",
    "workers": String(Math.max(1, availableParallelism() - SPARE_CORES)),
};

interface ListedUpgrade {
    readonly name: string;
    readonly requires: string | null;
}

interface ListedConfig {
    readonly difficulties: readonly {readonly name: string}[];
    readonly upgrades: readonly ListedUpgrade[];
}

interface UpgradeChoice {
    readonly label: string;
    readonly allowed: readonly string[] | null;
}

const ANY_UPGRADE: UpgradeChoice = {label: "", allowed: null};

function listedConfig(): ListedConfig {
    return (JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as {fields: ListedConfig}).fields;
}

function flagValues(argv: readonly string[]): Map<string, string> {
    const values = new Map(Object.entries(DEFAULTS));
    for (let i = 0; i < argv.length; i++) {
        if (!argv[i].startsWith(FLAG_PREFIX)) throw new Error(`unexpected argument "${argv[i]}"`);
        const name = argv[i].slice(FLAG_PREFIX.length), next = argv[i + 1];
        if (next === undefined || next.startsWith(FLAG_PREFIX)) values.set(name, PRESENT);
        else values.set(name, argv[++i]);
    }
    return values;
}

function seedsOf(text: string): number[] {
    return text.split(LIST_SEPARATOR).flatMap(part => {
        const [from, to] = part.split(RANGE_SEPARATOR).map(Number);
        const first = to === undefined ? FIRST_SEED : from, last = to ?? from;
        return Array.from({length: last - first + 1}, (_, i) => first + i);
    });
}

function namesOf(text: string, names: readonly string[], what: string): string[] {
    if (text === ALL) return [...names];
    return text.split(LIST_SEPARATOR).map(part => {
        const name = names.find(candidate => candidate.toUpperCase() === part.trim().toUpperCase());
        if (name === undefined) throw new Error(`unknown ${what} "${part}": use ${names.join(", ")} or all`);
        return name;
    });
}

function upgradesNamed(text: string, upgrades: readonly ListedUpgrade[]): string[] {
    return text === PRESENT ? [] : namesOf(text === EACH ? ALL : text, upgrades.map(({name}) => name), "upgrade");
}

function chainOf(name: string, upgrades: readonly ListedUpgrade[]): string[] {
    const requires = upgrades.find(upgrade => upgrade.name === name)?.requires ?? null;
    return requires === null ? [name] : [...chainOf(requires, upgrades), name];
}

function upgradeChoicesOf(without: string, only: string, upgrades: readonly ListedUpgrade[]): UpgradeChoice[] {
    const names = upgrades.map(({name}) => name);
    return [
        ANY_UPGRADE,
        ...upgradesNamed(without, upgrades).map(refused => ({label: ` without ${refused}`, allowed: names.filter(name => name !== refused)})),
        ...upgradesNamed(only, upgrades).map(name => ({label: ` only ${name}`, allowed: chainOf(name, upgrades)})),
    ];
}

export function parseCli(argv: readonly string[]): CliOptions {
    const values = flagValues(argv), listed = listedConfig(), value = (name: string) => values.get(name)!;
    const seeds = seedsOf(value("seeds")), overrides = parseOverrides(value("set")), jobs: RunJob[] = [], labels: string[] = [];
    const difficulties = listed.difficulties.map(({name}) => name), choices = upgradeChoicesOf(value("without"), value("only"), listed.upgrades);
    const fairHabits = namesOf(value("fair"), Object.values(FairHabit), "fair habit") as FairHabit[];
    const overrideLabel = overrides.length === 0 ? "" : ` [${value("set")}]`;
    for (const difficulty of namesOf(value("difficulty"), difficulties, "difficulty")) {
        for (const policy of namesOf(value("policy"), Object.values(PolicyKind), "policy") as PolicyKind[]) {
            for (const choice of choices) {
                for (const fairHabit of fairHabits) {
                    const label = `${difficulty} ${policy}${choice.label}${fairHabit === FairHabit.Own ? "" : ` fair ${fairHabit}`}${overrideLabel}`;
                    labels.push(label);
                    for (const seed of seeds) jobs.push({label, settings: {seed, difficulty: difficulties.indexOf(difficulty), policy, allowedUpgradesOrNullForAll: choice.allowed, fairHabit, maxDays: Number(value("max-days")), overrides}});
                }
            }
        }
    }
    return {jobs, labels, workers: Number(value("workers")), printsRuns: values.has("runs"), jsonPath: values.get("json") || undefined};
}
