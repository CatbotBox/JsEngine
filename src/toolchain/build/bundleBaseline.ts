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
const MODULE_LINE = /^ {2}(\S+): ([\d,-]+)$/;
const MODULE_INDENT = "  ";
const BUN_VERSION_PREFIX = "recorded with bun ";
const BUNDLE_RANGE_SEPARATOR = ",";
const BUNDLE_RANGE_DASH = "-";
const LINE_BREAK = "\n";
const LINE_SPLIT = /\r?\n/;

export function bundleRecordHeader(record: BundleRecord): string {
    return `${record.key}: ${record.modules.length} modules, ${record.minifiedBytes} bytes minified`;
}

function bundleRangesText(numbers: readonly number[]): string {
    const starts = numbers.filter((number, index) => numbers[index - 1] !== number - 1);
    const ends = numbers.filter((number, index) => numbers[index + 1] !== number + 1);
    return starts.map((start, index) => start === ends[index] ? `${start}` : `${start}${BUNDLE_RANGE_DASH}${ends[index]}`).join(BUNDLE_RANGE_SEPARATOR);
}

function bundleNumbersOf(rangesText: string): number[] {
    return rangesText.split(BUNDLE_RANGE_SEPARATOR).flatMap(range => {
        const [start, end = start] = range.split(BUNDLE_RANGE_DASH).map(Number);
        return Array.from({length: end - start + 1}, (_, index) => start + index);
    });
}

export function bundleBaselineText(records: readonly BundleRecord[], bunVersion: string): string {
    const bundlesByModule = new Map<string, number[]>();
    records.forEach((record, index) => {
        for (const module of record.modules) bundlesByModule.set(module, [...bundlesByModule.get(module) ?? [], index + 1]);
    });
    const moduleLines = [...bundlesByModule.keys()].sort().map(module => `${MODULE_INDENT}${module}: ${bundleRangesText(bundlesByModule.get(module)!)}`);
    return [BUN_VERSION_PREFIX + bunVersion, ...records.map(bundleRecordHeader), ...moduleLines].join(LINE_BREAK) + LINE_BREAK;
}

export function parseBundleBaseline(text: string): BundleBaseline {
    const records: {key: string; modules: string[]; minifiedBytes: number}[] = [];
    let bunVersion: string | undefined;
    for (const line of text.split(LINE_SPLIT)) {
        if (line.startsWith(BUN_VERSION_PREFIX)) bunVersion = line.slice(BUN_VERSION_PREFIX.length);
        const header = RECORD_HEADER.exec(line);
        if (header !== null) records.push({key: header[1], modules: [], minifiedBytes: Number(header[3])});
        const moduleLine = MODULE_LINE.exec(line);
        if (moduleLine !== null) for (const number of bundleNumbersOf(moduleLine[2])) records[number - 1].modules.push(moduleLine[1]);
    }
    return {bunVersion, records: new Map(records.map(record => [record.key, record]))};
}

export function readBundleBaseline(path = BUNDLE_BASELINE_FILE): BundleBaseline {
    return existsSync(path) ? parseBundleBaseline(readFileSync(path, "utf8")) : {bunVersion: undefined, records: new Map()};
}

export function writeBundleBaseline(records: readonly BundleRecord[], path = BUNDLE_BASELINE_FILE): void {
    writeFileSync(path, bundleBaselineText(records, Bun.version));
}
