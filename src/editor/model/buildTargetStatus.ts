import type {ProjectTarget} from "../../engine/project/projectTargets";
import {PACKAGED_TARGET} from "../project/projectServerApi";
import {featureProblemText} from "./buildWindowModel";
import type {BuildAction, BuildWindowModel, TargetReportView} from "./buildWindowModel";

export const BUILD_WINDOW_TITLE = "Build";
export const BUILD_LOADING_TEXT = "Reading the project's targets…";
export const BUILD_OUTPUT_HINT = "Output goes to the console panel.";
export const BUILD_ALL_TEXT = "Build all";
export const BUILD_TEXT = "Build";
export const PACKAGE_TEXT = "Package";

const NOT_BUILT_TEXT = "Not built yet";
const BUILDING_TEXT = "Building…";
const PACKAGING_TEXT = "Packaging…";
const WAITING_TEXT = "Waiting…";
const PACKAGED_TEXT = "Packaged";
const PACKAGE_FAILED_TEXT = "Packaging failed; see the console";
const NOTICE_SEPARATOR = " ";

export function runningBuildActionOf(model: BuildWindowModel, target: ProjectTarget): BuildAction | undefined {
    return model.running?.target === target ? model.running.action : undefined;
}

export function buildTargetStatusText(model: BuildWindowModel, target: ProjectTarget): string {
    const running = runningBuildActionOf(model, target);
    if (running === "build") return BUILDING_TEXT;
    if (running === "package") return PACKAGING_TEXT;
    const packaged = target === PACKAGED_TARGET && model.packaged !== undefined ? (model.packaged ? PACKAGED_TEXT : PACKAGE_FAILED_TEXT) : undefined;
    const built = model.reportOf(target)?.summary ?? (model.busy ? WAITING_TEXT : NOT_BUILT_TEXT);
    return packaged === undefined ? built : `${built}; ${packaged}`;
}

export function buildNoticeText(model: BuildWindowModel, unavailableReasonOrNone: string | undefined): string {
    return [unavailableReasonOrNone, model.targetsProblem].filter((text): text is string => text !== undefined).join(NOTICE_SEPARATOR);
}

export function buildActionsBlocked(model: BuildWindowModel, unavailableReasonOrNone: string | undefined): boolean {
    return model.busy || unavailableReasonOrNone !== undefined || !model.loaded;
}

export function buildReportLines(report: TargetReportView): string[] {
    return [...report.errors, ...report.problems.map(problem => featureProblemText(report.target, problem))];
}
