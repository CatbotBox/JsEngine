export interface PartOutcome {
    readonly output: string;
    readonly exitCode: number | null;
    readonly signal: string | null;
}

export type TestCounts = Readonly<Record<TestCountName, number>>;

export interface Machine {
    readonly cores: number;
    readonly memoryBytes: number;
}

const TEST_COUNT_NAMES = ["tests", "suites", "pass", "fail", "cancelled", "skipped", "todo"] as const;

type TestCountName = typeof TEST_COUNT_NAMES[number];

const FILES_PER_PART = 110;
const MOST_PARTS_AT_ONCE = 4;
const CORES_PER_PART = 2;
const MEMORY_BYTES_PER_PART = 3 * 1024 ** 3;
const ONE_PART = 1;
const NONE = 0;
const LINE_BREAK = "\n";
const SUMMARY_LINE = /^# (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) ([\d.]+)$/;

export function partCountFor(fileCount: number): number {
    return Math.max(ONE_PART, Math.ceil(fileCount / FILES_PER_PART));
}

export function filesOfPart<File>(files: readonly File[], part: number, partCount: number): File[] {
    return files.filter((_, index) => index % partCount === part);
}

export function partsAtOnceOn({cores, memoryBytes}: Machine): number {
    return Math.max(ONE_PART, Math.min(MOST_PARTS_AT_ONCE, Math.floor(cores / CORES_PER_PART), Math.floor(memoryBytes / MEMORY_BYTES_PER_PART)));
}

function summaryIn(output: string): Map<string, number> {
    return new Map(output.split(LINE_BREAK).flatMap(line => {
        const found = SUMMARY_LINE.exec(line.trimEnd());
        return found === null ? [] : [[found[1], Number(found[2])] as const];
    }));
}

export function withoutSummary(output: string): string {
    return output.split(LINE_BREAK).filter(line => !SUMMARY_LINE.test(line.trimEnd())).join(LINE_BREAK);
}

export function countsOf(output: string): TestCounts {
    const summary = summaryIn(output);
    return Object.fromEntries(TEST_COUNT_NAMES.map(name => [name, summary.get(name) ?? NONE])) as Record<TestCountName, number>;
}

export function totalOf(counts: readonly TestCounts[]): TestCounts {
    return Object.fromEntries(TEST_COUNT_NAMES.map(name => [name, counts.reduce((total, each) => total + each[name], NONE)])) as Record<TestCountName, number>;
}

export function summaryLines(counts: TestCounts, durationMs: number): string[] {
    return [...TEST_COUNT_NAMES.map(name => `# ${name} ${counts[name]}`), `# duration_ms ${durationMs}`];
}

export function problemOf({output, exitCode, signal}: PartOutcome): string | undefined {
    const {tests, fail, cancelled} = countsOf(output);
    if (signal !== null) return `was ended by ${signal}`;
    if (tests === NONE) return `reported no tests and ended with exit code ${exitCode}`;
    if (fail + cancelled > NONE) return `has ${fail + cancelled} failed tests`;
    return exitCode === NONE ? undefined : `ended with exit code ${exitCode}`;
}
