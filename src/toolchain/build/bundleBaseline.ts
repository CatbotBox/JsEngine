import {existsSync, readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {REPO_ROOT} from "../repoPaths";

export const BUNDLE_BASELINE_FILE = join(REPO_ROOT, "tests", "baselines", "bundles.baseline.txt");

export interface BundleRecord {
    readonly key: string;
    readonly modules: readonly string[];
    readonly minifiedBytes: number;
}

export interface BundleBaseline {
    readonly bunVersion: string | undefined;
    readonly records: ReadonlyMap<string, BundleRecord>;
}

const RECORD_HEADER = /^(\S+ \S+ \S+ \S+): (\d+) modules, (\d+) bytes minified$/;
const MODULE_INDENT = "  ";
const BUN_VERSION_PREFIX = "recorded with bun ";
const LINE_BREAK = "\n";
const LINE_SPLIT = /\r?\n/;

export function bundleRecordHeader(record: BundleRecord): string {
    return `${record.key}: ${record.modules.length} modules, ${record.minifiedBytes} bytes minified`;
}

export function bundleBaselineText(records: readonly BundleRecord[], bunVersion: string): string {
    const recordLines = records.flatMap(record => [bundleRecordHeader(record), ...record.modules.map(module => MODULE_INDENT + module)]);
    return [BUN_VERSION_PREFIX + bunVersion, ...recordLines].join(LINE_BREAK) + LINE_BREAK;
}

export function parseBundleBaseline(text: string): BundleBaseline {
    const records = new Map<string, BundleRecord>();
    let bunVersion: string | undefined;
    let current: {key: string; modules: string[]; minifiedBytes: number} | undefined;
    const finish = () => {
        if (current !== undefined) records.set(current.key, current);
    };
    for (const line of text.split(LINE_SPLIT)) {
        if (line.startsWith(BUN_VERSION_PREFIX)) {
            bunVersion = line.slice(BUN_VERSION_PREFIX.length);
            continue;
        }
        if (line.startsWith(MODULE_INDENT)) {
            current?.modules.push(line.slice(MODULE_INDENT.length));
            continue;
        }
        const header = RECORD_HEADER.exec(line);
        if (header === null) continue;
        finish();
        current = {key: header[1], modules: [], minifiedBytes: Number(header[3])};
    }
    finish();
    return {bunVersion, records};
}

export function readBundleBaseline(path = BUNDLE_BASELINE_FILE): BundleBaseline {
    return existsSync(path) ? parseBundleBaseline(readFileSync(path, "utf8")) : {bunVersion: undefined, records: new Map()};
}

export function writeBundleBaseline(records: readonly BundleRecord[], path = BUNDLE_BASELINE_FILE): void {
    writeFileSync(path, bundleBaselineText(records, Bun.version));
}
