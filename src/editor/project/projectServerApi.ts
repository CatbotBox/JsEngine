import {adoptStackFrames} from "../../engine/debugging/errorStack";
import type {PlatformFeature} from "../../engine/platform/platform";
import type {ProjectManifestValidation} from "../../engine/project/projectManifest";
import {isProjectTarget} from "../../engine/project/projectTargets";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {isGameTarget} from "./editorSettings";
import {isHeldControls} from "./heldControls";
import type {HeldControls} from "./heldControls";
import type {NewProjectTemplate} from "./newProjectTemplates";
import {isFileMoves} from "./projectFileMoves";
import type {FileMove} from "./projectFileMoves";
import type {GameTarget} from "./editorSettings";

export const PROJECT_API_PREFIX = "/__project/";
export const PROJECT_QUERY_PARAMETER = "project";
export const EDITOR_EXTENSIONS_BUNDLE_FILE = "editor-extensions.js";
export const PROJECT_EVENT_FILES_CHANGED = "files-changed";
export const PROJECT_EVENT_REBUILT = "rebuilt";
export const PROJECT_EVENT_BUILD_FAILED = "build-failed";
export const PROJECT_WORKER_FILE = "worker.js";
export const PROJECT_OPEN_EXTERNALLY_ROUTE = "open-external";
export const PROJECT_SHOW_IN_FOLDER_ROUTE = "show-in-folder";
export const PROJECT_EDITOR_SETTINGS_ROUTE = "editor-settings";
export const PROJECT_GENERATE_ROUTE = "generate";
export const PROJECT_TARGET_REPORT_ROUTE = "target-report";
export const PROJECT_PACKAGE_ROUTE = "package";
export const PROJECT_PAIR_ROUTE = "pair";
export const PROJECT_SHARED_ROUTE = "shared";
export const PROJECT_LATEST_BUILD_ROUTE = "latest-build";
export const PROJECT_FILE_USES_ROUTE = "file-uses";
export const SHARE_TOKEN_QUERY_PARAMETER = "token";
export const PAIRING_CODE_PARAMETER = "pairing-code";
export const CONNECT_PARAMETER = "connect";
export const FINGERPRINT_PARAMETER = "fingerprint";
export const NESTED_PROJECT_PARAMETER = "nested-project";
export const AUTHORIZATION_HEADER = "Authorization";
export const BEARER_SCHEME = "Bearer";
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const DEFAULT_SHARE_HOST = "0.0.0.0";
export const DEFAULT_SHARE_PORT = 8090;
export const PACKAGED_TARGET: ProjectTarget = "window";
export const EDITOR_SETTINGS_UPDATE_METHOD = "PATCH";

export interface ProjectCapabilities {
    readonly build: boolean;
    readonly buildUnavailableReason?: string;
    readonly pickFolder: boolean;
    readonly browse: boolean;
    readonly showInFolder: boolean;
    readonly openExternally: boolean;
    readonly sharedProjectOnly?: boolean;
    readonly readOnlyGuest?: boolean;
}

export interface PairRequest {
    readonly code: string;
}

export interface PairResult {
    readonly token: string;
}

export interface PickFolderResult {
    readonly path: string | null;
}

export interface BrowsedDirectory {
    readonly name: string;
    readonly path: string;
}

export interface BrowseResult {
    readonly path: string;
    readonly parent: string | null;
    readonly directories: readonly BrowsedDirectory[];
    readonly roots: readonly BrowsedDirectory[];
}

export interface OpenProjectRequest {
    readonly path: string;
}

export interface CreateProjectRequest {
    readonly path: string;
    readonly name: string;
    readonly template?: NewProjectTemplate;
}

export interface OpenProjectResult {
    readonly id: string;
    readonly path: string;
    readonly validation: ProjectManifestValidation;
    readonly withoutCode?: boolean;
}

export interface BuildProjectRequest {
    readonly gameTarget?: GameTarget;
    readonly orWithoutCode?: boolean;
}

export interface BuiltProject {
    readonly workerUrl: string;
    readonly gameTarget: GameTarget;
    readonly editorExtensionsUrl?: string;
    readonly heldControls?: HeldControls;
    readonly warnings: readonly string[];
    readonly typeDiagnostics?: readonly string[];
    readonly codeErrors?: readonly string[];
}

export type BuildProjectResult = BuiltProject | {readonly errors: readonly string[]};

export interface FileUsesRequest {
    readonly paths: readonly string[];
}

export interface MakeDirectoryRequest {
    readonly path: string;
}

export interface OpenExternallyRequest {
    readonly path: string;
}

export interface ShowInFolderRequest {
    readonly path: string;
}

export interface FilesChangedEvent {
    readonly paths: readonly string[];
    readonly moves?: readonly FileMove[];
}

export type RebuiltEvent = BuiltProject;

export interface BuildFailedEvent {
    readonly errors: readonly string[];
}

export interface ProjectApiError {
    readonly error: string;
    readonly stack?: string;
}

export interface ProjectApiFailure {
    readonly message: string;
    readonly stack?: string;
}

function httpStatusText(status: number): string {
    return `HTTP ${status}`;
}

export function projectApiFailureOf(body: string, status: number): ProjectApiFailure {
    let parsed: Partial<ProjectApiError>;
    try {
        parsed = JSON.parse(body) as Partial<ProjectApiError>;
    } catch {
        return {message: body.length > 0 ? body : httpStatusText(status)};
    }
    if (typeof parsed?.error !== "string") return {message: httpStatusText(status)};
    return typeof parsed.stack === "string" ? {message: parsed.error, stack: parsed.stack} : {message: parsed.error};
}

export function projectApiError(message: string, failure: ProjectApiFailure): Error {
    return adoptStackFrames(new Error(message), failure.stack);
}

export type GenerateProjectReport =
    | {readonly ok: true; readonly written: readonly string[]; readonly unchanged: readonly string[]; readonly warnings: readonly string[]}
    | {readonly ok: false; readonly errors: readonly string[]};

export interface TargetReportRequest {
    readonly target: ProjectTarget;
}

export interface MissingFeatures {
    readonly anyOf: readonly PlatformFeature[];
    readonly allOf: readonly PlatformFeature[];
}

export interface FeatureProblem {
    readonly symbol: string;
    readonly file: string;
    readonly line: number;
    readonly column: number;
    readonly missing: MissingFeatures;
    readonly chain: readonly string[];
}

export interface BundleFeatureResultOf<Target> {
    readonly bundle: string;
    readonly target: Target;
    readonly modules: number;
    readonly problems: readonly FeatureProblem[];
}

export interface TargetFeatureReportOf<Target> {
    readonly ok: boolean;
    readonly target: Target;
    readonly bundles: readonly BundleFeatureResultOf<Target>[];
    readonly errors: readonly string[];
}

export type TargetFeatureReport = TargetFeatureReportOf<ProjectTarget>;

export interface TargetReportResult {
    readonly report: TargetFeatureReport;
    readonly output: readonly string[];
}

export interface PackageResult {
    readonly ok: boolean;
    readonly output: readonly string[];
}

export function projectApiUrl(route: string): string {
    return PROJECT_API_PREFIX + route;
}

export function projectFileRoute(path: string): string {
    return path.split("/").map(encodeURIComponent).join("/");
}

export function isBuildSuccess(result: BuildProjectResult): result is BuiltProject {
    return "workerUrl" in result;
}

function isRecord(value: unknown): value is {readonly [key: string]: unknown} {
    return typeof value === "object" && value !== null;
}

function isStringList(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

export function isPairResult(value: unknown): value is PairResult {
    return isRecord(value) && typeof value.token === "string" && value.token.length > 0;
}

export function isFilesChangedEvent(value: unknown): value is FilesChangedEvent {
    return isRecord(value) && isStringList(value.paths) && (value.moves === undefined || isFileMoves(value.moves));
}

export function isRebuiltEvent(value: unknown): value is RebuiltEvent {
    if (!isRecord(value)) return false;
    const editorExtensionsUrl = value.editorExtensionsUrl;
    return typeof value.workerUrl === "string" && isGameTarget(value.gameTarget) && isStringList(value.warnings)
        && (editorExtensionsUrl === undefined || typeof editorExtensionsUrl === "string")
        && (value.heldControls === undefined || isHeldControls(value.heldControls))
        && (value.typeDiagnostics === undefined || isStringList(value.typeDiagnostics));
}

export function isBuildFailedEvent(value: unknown): value is BuildFailedEvent {
    return isRecord(value) && isStringList(value.errors);
}

export function isGenerateProjectReport(value: unknown): value is GenerateProjectReport {
    if (!isRecord(value)) return false;
    if (value.ok === false) return isStringList(value.errors);
    return value.ok === true && isStringList(value.written) && isStringList(value.unchanged) && isStringList(value.warnings);
}

export function missingFeaturesText(missing: MissingFeatures): string {
    const alternatives = missing.anyOf.length === 0 ? [] : [missing.anyOf.length === 1 ? missing.anyOf[0] : `one of ${missing.anyOf.join(", ")}`];
    return [...missing.allOf, ...alternatives].join(" and ");
}

function isMissingFeatures(value: unknown): value is MissingFeatures {
    return isRecord(value) && isStringList(value.anyOf) && isStringList(value.allOf);
}

function isFeatureProblem(value: unknown): value is FeatureProblem {
    return isRecord(value) && typeof value.symbol === "string" && typeof value.file === "string" && typeof value.line === "number"
        && typeof value.column === "number" && isMissingFeatures(value.missing) && isStringList(value.chain);
}

function isBundleFeatureResult(value: unknown): value is BundleFeatureResultOf<ProjectTarget> {
    return isRecord(value) && typeof value.bundle === "string" && isProjectTarget(value.target) && typeof value.modules === "number"
        && Array.isArray(value.problems) && value.problems.every(isFeatureProblem);
}

export function isTargetFeatureReport(value: unknown): value is TargetFeatureReport {
    return isRecord(value) && typeof value.ok === "boolean" && isProjectTarget(value.target)
        && Array.isArray(value.bundles) && value.bundles.every(isBundleFeatureResult) && isStringList(value.errors);
}

export function isTargetReportResult(value: unknown): value is TargetReportResult {
    return isRecord(value) && isTargetFeatureReport(value.report) && isStringList(value.output);
}

export function isPackageResult(value: unknown): value is PackageResult {
    return isRecord(value) && typeof value.ok === "boolean" && isStringList(value.output);
}
