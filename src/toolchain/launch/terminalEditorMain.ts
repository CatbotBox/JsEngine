import {existsSync} from "fs";
import {join} from "path";
import {DEFAULT_SHARE_HOST, distSiteResponder, LaterPairingCodes, SHARE_BUILDS_FLAG, SHARE_HOST_FLAG, SHARE_PORT_FLAG, SharedBuilds, startProjectSharing} from "../../editor/desktop";
import type {ProjectServer, ProjectSharingSettings, SiteResponder} from "../../editor/desktop";
import {provideProjectWorldHost} from "../../editor/model/providedProjectWorldHost";
import {CONNECT_PARAMETER, PROJECT_QUERY_PARAMETER} from "../../editor/project/projectServerApi";
import type {LaunchParameters} from "../../engine/project/launchParameters";
import {launchParametersFromArguments} from "../../hosts/terminal/launchParameters";
import {EDITOR_PAGE} from "../build/webDistFiles";
import {TERMINAL_MAIN_FILE} from "../projectLayout";
import {editorAppFolder} from "../projectSites";
import {WEB_DIST} from "../repoPaths";
import {createTerminalProjectServer, remoteProjectWorldHost, terminalProjectWorldHost} from "./terminalEditorHost";

const EXIT_EVENT = "exit";
const DATA_EVENT = "data";
const LAUNCH_FAILED_EXIT_CODE = 1;
const HTTP_NOT_FOUND = 404;
const START_PROMPT = "Note the pairing code, then press Enter to open the editor (its screen covers this text).";

function sharingOf(parameters: LaunchParameters): ProjectSharingSettings | undefined {
    const port = parameters.get(SHARE_PORT_FLAG);
    const projectFolder = parameters.get(PROJECT_QUERY_PARAMETER);
    if (port === undefined || projectFolder === undefined) return undefined;
    const webEditorServed = existsSync(join(WEB_DIST, EDITOR_PAGE));
    return {
        host: parameters.get(SHARE_HOST_FLAG) ?? DEFAULT_SHARE_HOST,
        port: Number(port),
        builds: parameters.get(SHARE_BUILDS_FLAG) === undefined ? SharedBuilds.Refused : SharedBuilds.Allowed,
        projectFolder,
        ...(webEditorServed ? {pagePathOrNone: EDITOR_PAGE} : {}),
    };
}

function webSiteResponder(): SiteResponder {
    if (existsSync(WEB_DIST)) return distSiteResponder(WEB_DIST);
    return async () => new Response("Not found", {status: HTTP_NOT_FOUND});
}

function enterPressed(): Promise<void> {
    if (process.stdin.isTTY !== true) return Promise.resolve();
    console.log(START_PROMPT);
    return new Promise(resume => {
        process.stdin.once(DATA_EVENT, () => {
            process.stdin.pause();
            resume();
        });
        process.stdin.resume();
    });
}

async function shareFromTerminal(server: ProjectServer, sharing: ProjectSharingSettings): Promise<void> {
    try {
        await startProjectSharing(server, sharing, webSiteResponder(), {print: line => console.log(line), laterCodes: LaterPairingCodes.OnRestart});
    } catch (error) {
        process.stderr.write(`could not share on ${sharing.host} port ${sharing.port}: ${error instanceof Error ? error.message : String(error)}; free the port or pass --port <n>\n`);
        process.exit(LAUNCH_FAILED_EXIT_CODE);
    }
    await enterPressed();
}

async function provideLocalHost(parameters: LaunchParameters): Promise<void> {
    const server = createTerminalProjectServer();
    process.once(EXIT_EVENT, () => server.close());
    const sharing = sharingOf(parameters);
    if (sharing !== undefined) await shareFromTerminal(server, sharing);
    provideProjectWorldHost(terminalProjectWorldHost(server));
}

async function startTerminalEditor(): Promise<void> {
    const parameters = launchParametersFromArguments(process.argv);
    const connect = parameters.get(CONNECT_PARAMETER);
    if (connect === undefined || connect.length === 0) await provideLocalHost(parameters);
    else provideProjectWorldHost(remoteProjectWorldHost(connect));
    require(join(editorAppFolder(), TERMINAL_MAIN_FILE));
}

if (require.main === module) void startTerminalEditor();
