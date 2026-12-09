import {readFileSync} from "fs";
import {join} from "path";
import {availableParallelism} from "os";
import {SKILL_LEVELS, skillAt} from "./botRandom";
import {AugmentPolicyKind} from "./runTypes";
import {parseOverrides} from "../../balance/configOverrides";
import type {AugmentPolicy, RunJob} from "./runTypes";

export interface ConfigNames {
    readonly ships: readonly string[];
    readonly difficulties: readonly string[];
    readonly augments: readonly string[];
}

export interface CliOptions {
    readonly jobs: readonly RunJob[];
    readonly labels: readonly string[];
    readonly names: ConfigNames;
    readonly workers: number;
    readonly quiet: boolean;
    readonly jsonPath: string | undefined;
}

const CONFIG_FILE = join(__dirname, "..", "..", "..", "demo", "swarm", "assets", "config.asset.json");
const LIST_SEPARATOR = ",";
const RANGE_SEPARATOR = "-";
const SIZE_SEPARATOR = "x";
const ALL = "all";
const FLAG_PREFIX = "--";
const EACH_AUGMENT = "each";
const ALWAYS_PREFIX = `${AugmentPolicyKind.Always}:`;
const SCREEN_UNIT_HEIGHT_PER_ROW = 2;
const SPARE_CORES = 1;
const FIRST_SEED = 1;
const DEFAULTS: Readonly<Record<string, string>> = {
    "seeds": "100", "ship": "INTERCEPTOR", "difficulty": "NORMAL", "augments": "random", "skill": "mid",
    "max-wave": "30", "arena": "160x90", "set": "", "max-minutes": "30", "workers": String(Math.max(1, availableParallelism() - SPARE_CORES)),
};

function configNames(): ConfigNames {
    const fields = (JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as {fields: {shipModels: {name: string}[], difficulties: {name: string}[], augments: {list: {name: string}[]}}}).fields;
    return {ships: fields.shipModels.map(model => model.name), difficulties: fields.difficulties.map(difficulty => difficulty.name), augments: fields.augments.list.map(augment => augment.name)};
}

function flagValues(argv: readonly string[]): Map<string, string> {
    const values = new Map(Object.entries(DEFAULTS));
    for (let i = 0; i < argv.length; i++) {
        if (!argv[i].startsWith(FLAG_PREFIX)) throw new Error(`unexpected argument "${argv[i]}"`);
        const name = argv[i].slice(FLAG_PREFIX.length), next = argv[i + 1];
        if (next === undefined || next.startsWith(FLAG_PREFIX)) values.set(name, "");
        else values.set(name, argv[++i]);
    }
    return values;
}

function seedsOf(text: string): number[] {
    return text.split(LIST_SEPARATOR).flatMap(part => {
        const [from, to] = part.split(RANGE_SEPARATOR).map(Number);
        if (to !== undefined) return Array.from({length: to - from + 1}, (_, i) => from + i);
        return part.includes(RANGE_SEPARATOR) ? [] : Array.from({length: from}, (_, i) => FIRST_SEED + i);
    });
}

function indicesOf(text: string, names: readonly string[], what: string): number[] {
    if (text === ALL) return names.map((_, index) => index);
    return text.split(LIST_SEPARATOR).map(part => {
        const index = names.indexOf(part.toUpperCase());
        if (index >= 0) return index;
        if (/^\d+$/.test(part) && Number(part) < names.length) return Number(part);
        throw new Error(`unknown ${what} "${part}": use one of ${names.join(", ")} or all`);
    });
}

function policiesOf(text: string, augments: readonly string[]): AugmentPolicy[] {
    return text.split(LIST_SEPARATOR).flatMap(part => {
        if (part === `${ALWAYS_PREFIX}${EACH_AUGMENT}`) return augments.map(augment => ({kind: AugmentPolicyKind.Always, augment}));
        if (part.startsWith(ALWAYS_PREFIX)) {
            const augment = part.slice(ALWAYS_PREFIX.length).toUpperCase();
            if (!augments.includes(augment)) throw new Error(`unknown augment "${augment}": use one of ${augments.join(", ")}`);
            return [{kind: AugmentPolicyKind.Always, augment}];
        }
        const kind = Object.values(AugmentPolicyKind).find(candidate => candidate === part && candidate !== AugmentPolicyKind.Always);
        if (kind === undefined) throw new Error(`unknown augment policy "${part}": use random, greedy, skip, always:<NAME> or always:each`);
        return [{kind, augment: ""}];
    });
}

function skillLevelOf(text: string): number {
    const level = SKILL_LEVELS[text] ?? Number(text);
    if (!Number.isFinite(level)) throw new Error(`unknown skill "${text}": use low, mid, high or a number from 0 to 1`);
    return level;
}

function policyLabel(policy: AugmentPolicy): string {
    return policy.kind === AugmentPolicyKind.Always ? `${ALWAYS_PREFIX}${policy.augment}` : policy.kind;
}

export function parseCli(argv: readonly string[]): CliOptions {
    const values = flagValues(argv), names = configNames(), value = (name: string) => values.get(name)!;
    const [arenaWidth, arenaHeight] = value("arena").split(SIZE_SEPARATOR).map(Number);
    const seeds = seedsOf(value("seeds")), jobs: RunJob[] = [], labels: string[] = [], overrides = parseOverrides(value("set"));
    const overrideLabel = overrides.length === 0 ? "" : ` [${value("set")}]`;
    for (const ship of indicesOf(value("ship"), names.ships, "ship")) {
        for (const difficulty of indicesOf(value("difficulty"), names.difficulties, "difficulty")) {
            for (const policy of policiesOf(value("augments"), names.augments)) {
                for (const skillText of value("skill").split(LIST_SEPARATOR)) {
                    const skillLevel = skillLevelOf(skillText), skill = skillAt(skillLevel);
                    const reactionMs = values.has("reaction-ms") ? Number(value("reaction-ms")) : skill.reactionMs;
                    const aimErrorDegrees = values.has("aim-error") ? Number(value("aim-error")) : skill.aimErrorDegrees;
                    const label = `${names.ships[ship]} ${names.difficulties[difficulty]} ${policyLabel(policy)} skill ${skillText} (${reactionMs.toFixed(0)} ms, ${aimErrorDegrees.toFixed(1)} deg)${overrideLabel}`;
                    labels.push(label);
                    for (const seed of seeds) {
                        jobs.push({label, settings: {
                            seed, ship, difficulty, policy, skillLevel, reactionMs, aimErrorDegrees, maxWave: Number(value("max-wave")),
                            arenaColumns: arenaWidth, arenaRows: arenaHeight / SCREEN_UNIT_HEIGHT_PER_ROW, maxMinutes: Number(value("max-minutes")), overrides,
                        }});
                    }
                }
            }
        }
    }
    return {jobs, labels, names, workers: Number(value("workers")), quiet: values.has("quiet"), jsonPath: values.get("json") || undefined};
}
