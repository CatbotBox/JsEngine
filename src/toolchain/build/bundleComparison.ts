import type {BundleRecord} from "./bundleBaseline";

export interface BundleComparison {
    readonly record: BundleRecord;
    readonly baseline: BundleRecord;
    readonly added: readonly string[];
    readonly removed: readonly string[];
}

export interface BundleReport {
    readonly records: readonly BundleRecord[];
    readonly comparisons: readonly BundleComparison[];
    readonly missingFromBaseline: readonly string[];
    readonly missingFromBuild: readonly string[];
}

export function compareBundles(records: readonly BundleRecord[], baseline: ReadonlyMap<string, BundleRecord>): BundleReport {
    const comparisons: BundleComparison[] = [];
    const missingFromBaseline: string[] = [];
    for (const record of records) {
        const before = baseline.get(record.key);
        if (before === undefined) {
            missingFromBaseline.push(record.key);
            continue;
        }
        const beforeModules = new Set(before.modules);
        const afterModules = new Set(record.modules);
        comparisons.push({
            record,
            baseline: before,
            added: record.modules.filter(module => !beforeModules.has(module)),
            removed: before.modules.filter(module => !afterModules.has(module)),
        });
    }
    const built = new Set(records.map(record => record.key));
    const missingFromBuild = [...baseline.keys()].filter(key => !built.has(key));
    return {records, comparisons, missingFromBaseline, missingFromBuild};
}
