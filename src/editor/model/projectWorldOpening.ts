import type {ProjectTargets} from "../../engine/project/projectTargets";
import {CollabRole} from "../project/collabProtocol";
import {sameGameTarget} from "../project/editorSettings";
import type {EditorSettings, GameTarget} from "../project/editorSettings";
import type {HeldControls} from "../project/heldControls";
import type {HttpFetch} from "../project/httpFetch";
import {NO_OWNER_RIGHTS} from "../project/ownerRights";
import type {OwnerRights} from "../project/ownerRights";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {isBuildSuccess, PROJECT_EVENT_FILES_CHANGED} from "../project/projectServerApi";
import type {BuildProjectResult} from "../project/projectServerApi";
import {ProjectServerClient} from "../project/projectServerClient";
import type {ServerEventStream, StreamingFetch} from "../project/serverEvents";
import type {EditorNoticeLevel} from "./editorSession";
import type {GameCodeBuild} from "./gameCodeReport";
import type {ControlsAccess} from "./ownControls";
import {projectServerServicesOf} from "./projectServerServices";
import type {ProjectServerServices} from "./projectServerServices";
import {projectSharingAccessOf, VISITOR} from "./projectSharingAccess";
import {errorText} from "../../engine/debugging/errorText";

export type ProjectWorldReport = (level: EditorNoticeLevel, text: string) => void;

export type ProjectWorldTargetChoice = (rememberedOrNone: GameTarget | undefined) => GameTarget;

export interface ProjectServerReach {
    readonly fetch: HttpFetch & StreamingFetch;
    readonly ownerRights?: OwnerRights;
}

export interface OpenedProjectWorld extends GameCodeBuild {
    readonly id: string;
    readonly name: string;
    readonly startScene: string | null;
    readonly targets?: ProjectTargets;
    readonly gameTarget: GameTarget;
    readonly workerUrl: string;
    readonly editorExtensionsUrl?: string;
    readonly heldControls?: HeldControls;
    readonly controls: ControlsAccess;
    readonly events: ServerEventStream;
    readonly files: ProjectFileSystem;
    readonly services: ProjectServerServices;
    readonly role: CollabRole;
    readonly withoutCode: boolean;
    readonly codeErrors: readonly string[] | undefined;

    build(gameTarget: GameTarget): Promise<BuildProjectResult>;

    openAgain(): Promise<void>;

    currentBuildOrNone(gameTarget: GameTarget): Promise<BuildProjectResult | undefined>;

    announceMissedChanges(): Promise<void>;
}

export const NO_PROJECT_SERVER = "No project server answers here: start jsengine edit and open the localhost address it prints";

const PROBLEM_SEPARATOR = "; ";
const LINE_BREAK = "\n";
const NO_SETTINGS: EditorSettings = {};

async function attempt<T>(report: ProjectWorldReport, failure: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
        return await work();
    } catch (error) {
        report("error", `${failure}: ${errorText(error)}`);
        return undefined;
    }
}

function controlsAccessOf(server: ProjectServerClient, projectId: string, rights: OwnerRights): ControlsAccess {
    if (server.sharedProjectOnly) return {kind: "visitor"};
    return rights.kind === "refused" ? {kind: "refused"} : {kind: "owner", allow: revision => server.allowControls(projectId, revision)};
}

export async function openProjectWorld({fetch, ownerRights = NO_OWNER_RIGHTS}: ProjectServerReach, projectPath: string, chooseTarget: ProjectWorldTargetChoice, report: ProjectWorldReport): Promise<OpenedProjectWorld | undefined> {
    report("info", `Project: ${projectPath}`);
    report("info", "Connecting to the project server...");
    const server = await ProjectServerClient.connect(fetch, ownerRights);
    if (server === undefined) {
        report("error", NO_PROJECT_SERVER);
        return undefined;
    }
    const opened = await attempt(report, `Could not open ${projectPath}`, () => server.openOrShared(projectPath));
    if (opened === undefined) return undefined;
    const validation = opened.validation;
    if (!validation.ok) {
        report("error", `${opened.path} is not a JsEngine project: ${validation.problems.join(PROBLEM_SEPARATOR)}`);
        return undefined;
    }
    const name = validation.manifest.name;
    const settings = await server.editorSettings(opened.id).catch(() => NO_SETTINGS);
    const gameTarget = chooseTarget(settings.gameTarget);
    report("info", server.sharedProjectOnly && !server.capabilities.build ? `Loading the sharing editor's last build of ${name}...` : `Building ${name}...`);
    const built = await attempt(report, `Could not build ${name}`, () => server.buildOrLatest(opened.id, gameTarget));
    if (built === undefined) return undefined;
    if (!isBuildSuccess(built)) {
        report("error", `Could not build ${name}:${LINE_BREAK}${built.errors.join(LINE_BREAK)}`);
        return undefined;
    }
    const events = server.events(opened.id);
    const files = server.files(opened.id, name, events);
    const sharing = server.sharedProjectOnly ? VISITOR : projectSharingAccessOf({fetch, events, projectId: opened.id}, ownerRights);
    const services = projectServerServicesOf(server, {id: opened.id, path: opened.path, name}, sharing);
    return {
        id: opened.id, name, startScene: validation.manifest.startScene ?? null, targets: validation.manifest.targets, gameTarget: built.gameTarget, workerUrl: built.workerUrl, events, files, services,
        role: opened.withoutCode === true || built.codeErrors !== undefined ? CollabRole.Guest : server.role, withoutCode: opened.withoutCode === true, codeErrors: built.codeErrors, warnings: built.warnings, typeDiagnostics: built.typeDiagnostics,
        ...(built.editorExtensionsUrl === undefined ? {} : {editorExtensionsUrl: built.editorExtensionsUrl}),
        ...(built.heldControls === undefined ? {} : {heldControls: built.heldControls}),
        controls: controlsAccessOf(server, opened.id, ownerRights),
        build: target => server.build(opened.id, target),
        openAgain: async () => {
            await server.openOrShared(projectPath);
        },
        currentBuildOrNone: async target => {
            const latest = await server.latestBuild(opened.id).catch(() => undefined);
            if (latest !== undefined && isBuildSuccess(latest) && sameGameTarget(latest.gameTarget, target)) return latest;
            return server.capabilities.build ? await server.build(opened.id, target) : undefined;
        },
        announceMissedChanges: async () => {
            const paths = await files.changedSinceListed();
            if (paths.length > 0) events.deliver(PROJECT_EVENT_FILES_CHANGED, {paths});
        },
    };
}
