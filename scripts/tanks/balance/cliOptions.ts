import {readFileSync} from "fs";
import {join} from "path";
import {availableParallelism} from "os";
import {parseOverrides} from "../../balance/configOverrides";
import {DEFAULT_REACTION_MS} from "./policies/playerPolicy";
import {PolicyKind, RunScope} from "./runTypes";
import type {RunJob} from "./runTypes";

export interface CliOptions {
    readonly jobs: readonly RunJob[];
    readonly labels: readonly string[];
    readonly stageCount: number;
    readonly workers: number;
    readonly runsPerProcess: number;
    readonly quiet: boolean;
    readonly jsonPath: string | undefined;
}

const CONFIG_FILE = join(__dirname, "..", "..", "..", "demo", "tanks", "assets", "config.asset.json");
const LIST_SEPARATOR = ",";
const RANGE_SEPARATOR = "-";
const ALL = "all";
const FLAG_PREFIX = "--";
const SPARE_CORES = 1;
const FIRST_SEED = 1;
const FIRST_STAGE_NUMBER = 1;
const PRESENT = "";
const ONE_RUN_PER_PROCESS = 1;
const UNLIMITED_RUNS_PER_PROCESS = Number.POSITIVE_INFINITY;
const DEFAULTS: Readonly<Record<string, string>> = {
    "seeds": "40", "stage": ALL, "difficulty": "NORMAL", "policy": "novice,skilled", "set": "", "max-minutes": "5",
    "workers": String(Math.max(1, availableParallelism() - SPARE_CORES)),
};

interface ConfigNames {
    readonly difficulties: readonly string[];
    readonly stageCount: number;
}

function configNames(): ConfigNames {
    const fields = (JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as {fields: {difficulties: {name: string}[], stages: unknown[]}}).fields;
    return {difficulties: fields.difficulties.map(difficulty => difficulty.name), stageCount: fields.stages.length};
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

function numbersOf(text: string, countForSingle: (count: number) => number[]): number[] {
    return text.split(LIST_SEPARATOR).flatMap(part => {
        const [from, to] = part.split(RANGE_SEPARATOR).map(Number);
        if (to !== undefined) return Array.from({length: to - from + 1}, (_, i) => from + i);
        return countForSingle(from);
    });
}

function seedsOf(text: string): number[] {
    return numbersOf(text, count => Array.from({length: count}, (_, i) => FIRST_SEED + i));
}

function stagesOf(text: string, stageCount: number): number[] {
    const numbers = text === ALL ? Array.from({length: stageCount}, (_, i) => FIRST_STAGE_NUMBER + i) : numbersOf(text, stage => [stage]);
    for (const number of numbers) {
        if (!Number.isInteger(number) || number < FIRST_STAGE_NUMBER || number > stageCount) throw new Error(`unknown stage "${number}": use 1 to ${stageCount}, a range like 2-4 or all`);
    }
    return numbers.map(number => number - FIRST_STAGE_NUMBER);
}

function difficultiesOf(text: string, names: readonly string[]): number[] {
    if (text === ALL) return names.map((_, index) => index);
    return text.split(LIST_SEPARATOR).map(part => {
        const index = names.indexOf(part.toUpperCase());
        if (index >= 0) return index;
        throw new Error(`unknown difficulty "${part}": use one of ${names.join(", ")} or all`);
    });
}

function policiesOf(text: string): PolicyKind[] {
    const kinds = Object.values(PolicyKind);
    if (text === ALL) return kinds;
    return text.split(LIST_SEPARATOR).map(part => {
        const kind = kinds.find(candidate => candidate === part);
        if (kind === undefined) throw new Error(`unknown policy "${part}": use ${kinds.join(", ")} or all`);
        return kind;
    });
}

function scopeOf(values: ReadonlyMap<string, string>): RunScope {
    if (values.has("survival")) return RunScope.Survival;
    return values.has("campaign") ? RunScope.Campaign : RunScope.Stage;
}

export function parseCli(argv: readonly string[]): CliOptions {
    const values = flagValues(argv), names = configNames(), value = (name: string) => values.get(name)!;
    const scope = scopeOf(values), overrides = parseOverrides(value("set"));
    const stages = stagesOf(value("stage"), names.stageCount), firstStages = scope === RunScope.Stage ? stages : [Math.min(...stages)];
    const seeds = seedsOf(value("seeds")), jobs: RunJob[] = [], labels: string[] = [];
    const overrideLabel = overrides.length === 0 ? "" : ` [${value("set")}]`;
    for (const difficulty of difficultiesOf(value("difficulty"), names.difficulties)) {
        for (const policy of policiesOf(value("policy"))) {
            const reactionMs = values.has("reaction-ms") ? Number(value("reaction-ms")) : DEFAULT_REACTION_MS[policy];
            const label = `${names.difficulties[difficulty]} ${policy} (${reactionMs} ms)${overrideLabel}`;
            labels.push(label);
            for (const firstStage of firstStages) {
                for (const seed of seeds) {
                    jobs.push({label, settings: {seed, difficulty, firstStage, scope, policy, reactionMs, maxStageMinutes: Number(value("max-minutes")), overrides}});
                }
            }
        }
    }
    const runsPerProcess = values.has("reuse-workers") ? UNLIMITED_RUNS_PER_PROCESS : ONE_RUN_PER_PROCESS;
    return {jobs, labels, stageCount: names.stageCount, workers: Number(value("workers")), runsPerProcess, quiet: values.has("quiet"), jsonPath: values.get("json") || undefined};
}
