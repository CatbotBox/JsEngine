import {existsSync} from "fs";
import {join} from "path";
import {distSiteResponder, LaterPairingCodes, ProjectSharingControl, shareAndPrint} from "../../editor/desktop";
import type {EditorSharing, ProjectServer, SiteResponder} from "../../editor/desktop";
import {provideProjectWorldHost} from "../../editor/model/providedProjectWorldHost";
import {CONNECT_PARAMETER, FINGERPRINT_PARAMETER, NESTED_PROJECT_PARAMETER} from "../../editor/project/projectServerApi";
import type {LaunchParameters} from "../../engine/project/launchParameters";
import {launchParametersFromArguments} from "../../hosts/terminal/launchParameters";
import {TERMINAL_MAIN_FILE} from "../projectLayout";
import {editorAppFolder} from "../projectSites";
import {WEB_DIST} from "../repoPaths";
import {pinnedServerTls} from "./pinnedServerTls";
import {createTerminalProjectServer, remoteProjectWorldHost, terminalProjectWorldHost} from "./terminalEditorHost";
import {terminalSharingOf} from "./terminalEditorSharing";

const EXIT_EVENT = "exit";
const DATA_EVENT = "data";
const LAUNCH_FAILED_EXIT_CODE = 1;
const HTTP_NOT_FOUND = 404;
const START_PROMPT = "Note the pairing code, then press Enter to open the editor (its screen covers this text).";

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

async function offerSharing(server: ProjectServer, {terms, sharedFolderOrNone}: EditorSharing): Promise<void> {
    const control = new ProjectSharingControl({server, terms, respondToSite: webSiteResponder()});
    server.offerSharing(control);
    if (sharedFolderOrNone === undefined) return;
    try {
        await shareAndPrint(control, sharedFolderOrNone, {print: line => console.log(line), laterCodes: LaterPairingCodes.InNetworkPanel});
    } catch (error) {
        process.stderr.write(`could not share on ${terms.host} port ${terms.port}: ${error instanceof Error ? error.message : String(error)}; free the port or pass --port <n>\n`);
        process.exit(LAUNCH_FAILED_EXIT_CODE);
    }
    await enterPressed();
}

async function provideLocalHost(parameters: LaunchParameters): Promise<void> {
    const server = createTerminalProjectServer({nestedProjectOrNone: parameters.get(NESTED_PROJECT_PARAMETER)});
    process.once(EXIT_EVENT, () => server.close());
    const sharing = terminalSharingOf(parameters, WEB_DIST);
    if (sharing !== undefined) await offerSharing(server, sharing);
    provideProjectWorldHost(terminalProjectWorldHost(server));
}

async function provideRemoteHost(origin: string, fingerprintOrNone: string | undefined): Promise<void> {
    if (fingerprintOrNone === undefined) {
        provideProjectWorldHost(remoteProjectWorldHost(origin));
        return;
    }
    try {
        provideProjectWorldHost(remoteProjectWorldHost(origin, await pinnedServerTls(origin, fingerprintOrNone)));
    } catch (error) {
        process.stderr.write(`could not connect to ${origin}: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(LAUNCH_FAILED_EXIT_CODE);
    }
}

async function startTerminalEditor(): Promise<void> {
    const parameters = launchParametersFromArguments(process.argv);
    const connect = parameters.get(CONNECT_PARAMETER);
    if (connect === undefined || connect.length === 0) await provideLocalHost(parameters);
    else await provideRemoteHost(connect, parameters.get(FINGERPRINT_PARAMETER));
    require(join(editorAppFolder(), TERMINAL_MAIN_FILE));
}

if (require.main === module) void startTerminalEditor();
