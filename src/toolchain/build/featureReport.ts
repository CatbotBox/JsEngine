import {missingFeaturesText} from "../../editor/project/projectServerApi";
import type {BundleFeatureResultOf, FeatureProblem, TargetFeatureReportOf} from "../../editor/project/projectServerApi";
import {CliError} from "../cliArguments";
import {TARGET_FEATURES} from "../targets";
import type {CheckedTarget} from "../targets";

export type BundleFeatureResult = BundleFeatureResultOf<CheckedTarget>;
export type TargetFeatureReport = TargetFeatureReportOf<CheckedTarget>;

export const FEATURE_PROBLEM_FIX = "guard the code with the matching JSENGINE_HAS_* constant, move a runtime check into optionalFeature(), or stop importing the module";

const CHAIN_SEPARATOR = " -> ";
const MAX_PROBLEMS_SHOWN_PER_BUNDLE = 10;

export function targetFeatureReport(target: CheckedTarget, bundles: readonly BundleFeatureResult[], errors: readonly string[] = []): TargetFeatureReport {
    return {ok: errors.length === 0 && bundles.every(bundle => bundle.problems.length === 0), target, bundles, errors};
}

export function featureProblemLine(target: CheckedTarget, problem: FeatureProblem): string {
    const importers = problem.chain.slice(0, -1);
    const via = importers.length === 0 ? "" : `, via ${importers.join(CHAIN_SEPARATOR)}`;
    return `${target} lacks ${missingFeaturesText(problem.missing)}: ${problem.file}:${problem.line} uses ${problem.symbol}${via}`;
}

export function featureProblemLines(results: readonly BundleFeatureResult[]): string[] {
    return results.flatMap(result => {
        const shown = result.problems.slice(0, MAX_PROBLEMS_SHOWN_PER_BUNDLE).map(problem => featureProblemLine(result.target, problem));
        const hidden = result.problems.length - shown.length;
        return hidden > 0 ? [...shown, `${hidden} more in ${result.bundle}`] : shown;
    });
}

export function featureProblemCount(results: readonly BundleFeatureResult[]): number {
    return results.reduce((sum, result) => sum + result.problems.length, 0);
}

export function requireTargetFeatures(report: TargetFeatureReport): void {
    if (report.errors.length > 0) throw new CliError(`the ${report.target} build failed:`, report.errors);
    const problems = featureProblemCount(report.bundles);
    if (problems === 0) return;
    throw new CliError(`the ${report.target} build has ${problems} use(s) of features the ${report.target} lacks; ${FEATURE_PROBLEM_FIX}:`, featureProblemLines(report.bundles));
}

export function featureSummary(report: TargetFeatureReport): string {
    const modules = report.bundles.reduce((sum, bundle) => sum + bundle.modules, 0);
    return `features OK: ${report.bundles.length} ${report.target} bundle(s), ${modules} modules, use only what the ${report.target} provides (${TARGET_FEATURES[report.target].join(", ")})`;
}
