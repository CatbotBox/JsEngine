import type {GameTarget} from "../project/editorSettings";
import type {HttpFetch} from "../project/httpFetch";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {isBuildSuccess} from "../project/projectServerApi";
import {ProjectServerClient} from "../project/projectServerClient";
import type {ServerEventStream, StreamingFetch} from "../project/serverEvents";
import type {EditorNoticeLevel} from "./editorSession";
import {errorText} from "./errorText";
import {projectServerServicesOf} from "./projectServerServices";
import type {ProjectServerServices} from "./projectServerServices";

export type ProjectWorldReport = (level: EditorNoticeLevel, text: string) => void;

export interface OpenedProjectWorld {
    readonly name: string;
    readonly startScene: string | null;
    readonly workerUrl: string;
    readonly events: ServerEventStream;
    readonly files: ProjectFileSystem;
    readonly services: ProjectServerServices;
}

export const NO_PROJECT_SERVER = "No project server answers here: the editor app opens projects under jsengine edit --app";

const PROBLEM_SEPARATOR = "; ";
const LINE_BREAK = "\n";

async function attempt<T>(report: ProjectWorldReport, failure: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
        return await work();
    } catch (error) {
        report("error", `${failure}: ${errorText(error)}`);
        return undefined;
    }
}

export async function openProjectWorld(fetch: HttpFetch & StreamingFetch, projectPath: string, gameTarget: GameTarget, report: ProjectWorldReport): Promise<OpenedProjectWorld | undefined> {
    report("info", `Project: ${projectPath}`);
    report("info", "Connecting to the project server...");
    const server = await ProjectServerClient.connect(fetch);
    if (server === undefined) {
        report("error", NO_PROJECT_SERVER);
        return undefined;
    }
    const opened = await attempt(report, `Could not open ${projectPath}`, () => server.open(projectPath));
    if (opened === undefined) return undefined;
    const validation = opened.validation;
    if (!validation.ok) {
        report("error", `${opened.path} is not a JsEngine project: ${validation.problems.join(PROBLEM_SEPARATOR)}`);
        return undefined;
    }
    const name = validation.manifest.name;
    report("info", `Building ${name}...`);
    const built = await attempt(report, `Could not build ${name}`, () => server.build(opened.id, gameTarget));
    if (built === undefined) return undefined;
    if (!isBuildSuccess(built)) {
        report("error", `Could not build ${name}:${LINE_BREAK}${built.errors.join(LINE_BREAK)}`);
        return undefined;
    }
    const events = server.events(opened.id);
    const services = projectServerServicesOf(server, opened.id, opened.path, name);
    return {name, startScene: validation.manifest.startScene ?? null, workerUrl: built.workerUrl, events, files: server.files(opened.id, name, events), services};
}
