import {existsSync} from "fs";
import {distFileFor, ISOLATION_HEADERS, ServerSentEventChannel} from "../../hosts/desktop";
import {createProjectServer, keptOthersWrites, LaterPairingCodes, LOOPBACK_HOSTNAMES, locateBun, ownerSiteResponder, ProjectSharingControl, shareAndPrint} from "../../editor/desktop";
import type {EditorSharing, ProjectServer, SiteResponder} from "../../editor/desktop";
import {DEV_EVENTS_PATH} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {endWithThisProcess} from "../online/matches/endWithProcess";
import {MatchSite} from "../online/matches/matchSite";
import {openWorldControl} from "../online/worlds/worldControl";
import {WorldSite} from "../online/worlds/worldSite";
import {OnlineSite} from "../online/onlineSite";
import {scoresFileIn} from "../online/scoreStore";
import {builtProjectSite} from "../projectSites";
import {REPO_ROOT, repoRelative, webDistOf} from "../repoPaths";
import {builtSiteResponder} from "./builtSiteResponder";
import {buildArguments, watchAndRebuild, watchedDirectories, watchedLabel} from "./devRebuild";
import {DevSiteGenerator} from "./devSiteGenerator";
import {EDITOR_FOLDER_ON_SITE, editorFolderHeaders} from "./editorFolderHeaders";
import {keptOwnerKey} from "./keptOwnerKey";
import {servingProjectSessions} from "./projectSessionServing";
import {answeringPlainPaths, answeringReadableAddresses, PLAIN_FAILURE_ANSWERS} from "./requestFailures";
import {productionSiteResponder, VersionedCaching} from "./siteFiles";
import {errorText} from "../../engine/debugging/errorText";

export const ServedReach = {
    ThisComputer: "thisComputer",
    LocalNetwork: "localNetwork",
} as const;

export type ServedReach = typeof ServedReach[keyof typeof ServedReach];

export const SiteOffer = {
    WholeSite: "wholeSite",
    OnlyTheEditor: "onlyTheEditor",
} as const;

export type SiteOffer = typeof SiteOffer[keyof typeof SiteOffer];

export interface OnlineServing {
    readonly dataFolder: string;
}

export interface DevServerOptions {
    readonly prod: boolean;
    readonly build: boolean;
    readonly isolated: boolean;
    readonly open?: string;
    readonly project?: string;
    readonly editor?: EditorSharing;
    readonly nestedProjectOrNone?: string;
    readonly reach?: ServedReach;
    readonly online?: OnlineServing;
    readonly siteFolder?: string;
    readonly publicAddresses?: readonly string[];
    readonly port?: number;
    readonly offer?: SiteOffer;
}

export const NO_PROJECTS_ON_A_WEBSITE = "a website serves its built files only; it cannot open, build or keep projects";

export const ONLY_THE_EDITOR_IS_PLAIN = "a server for the editor alone is a production server without scores and matches";

const DEFAULT_PORT = 8080;
const LOOPBACK_ADDRESSES: readonly string[] = ["127.0.0.1", "::1"];
const ALL_INTERFACES = "0.0.0.0";
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const PAGE_BASE = "http://localhost/";

function browserOpenCommand(url: string): string[] {
    if (process.platform === "win32") return ["rundll32", "url.dll,FileProtocolHandler", url];
    if (process.platform === "darwin") return ["open", url];
    return ["xdg-open", url];
}

function sitePageFile(dist: string, page: string): string | undefined {
    return distFileFor(dist, new URL(page, PAGE_BASE).pathname);
}

export async function serveSite(options: DevServerOptions): Promise<void> {
    if (options.prod && options.editor !== undefined) throw new CliError(NO_PROJECTS_ON_A_WEBSITE);
    const servesOnlyTheEditor = options.offer === SiteOffer.OnlyTheEditor, publicAddresses = options.publicAddresses ?? [];
    if (servesOnlyTheEditor && (!options.prod || options.online !== undefined)) throw new CliError(ONLY_THE_EDITOR_IS_PLAIN);
    const dev = !options.prod;
    const dist = options.siteFolder ?? webDistOf(options.prod);
    const port = options.port ?? Number(process.env.PORT ?? DEFAULT_PORT);
    const headers: Readonly<Record<string, string>> = options.isolated ? ISOLATION_HEADERS : {};
    const siteGenerator = dev ? new DevSiteGenerator(options.project) : undefined;
    if (options.build) {
        const regenerated = siteGenerator?.regenerate(true) === true;
        const result = Bun.spawnSync(buildArguments(options.prod, options.project, regenerated), {cwd: REPO_ROOT, stdio: ["inherit", "inherit", "inherit"]});
        if (result.exitCode !== 0) throw new CliError(`the web build failed (exit ${result.exitCode}); fix the errors above`);
    }
    if (!existsSync(dist)) throw new CliError(`${dist} does not exist; build it first (drop --no-build)`);
    if (options.project !== undefined) builtProjectSite(dist, options.project);
    if (publicAddresses.length > 0) console.log(`visitors open it at ${publicAddresses.join(" or ")}`);

    const projectServer = options.editor === undefined
        ? undefined
        : createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: true, allowedHostnames: LOOPBACK_HOSTNAMES, ownerKey: keptOwnerKey(), othersWrites: keptOthersWrites(), nestedProjectOrNone: options.nestedProjectOrNone});
    const followsSources = dev && options.editor === undefined;
    const devEvents = dev ? new ServerSentEventChannel() : undefined;
    const versionedCaching = options.isolated ? VersionedCaching.Forever : VersionedCaching.AskedAgain;
    const respondToBuiltSite = options.prod ? productionSiteResponder(dist, {headers, versionedCaching}, {setHeaders: editorFolderHeaders(publicAddresses), onlyFolder: servesOnlyTheEditor ? EDITOR_FOLDER_ON_SITE : undefined}) : builtSiteResponder(dist, headers);
    const respondToSite: SiteResponder = async request => {
        if (devEvents !== undefined && new URL(request.url).pathname === DEV_EVENTS_PATH) return devEvents.respond(request, headers);
        return await respondToBuiltSite(request);
    };
    const editorPageFile = options.open === undefined ? undefined : sitePageFile(dist, options.open);
    const isEditorPage = (pathname: string): boolean => editorPageFile !== undefined && distFileFor(dist, pathname) === editorPageFile;
    const respond = projectServer === undefined ? respondToSite : ownerSiteResponder({server: projectServer, respondToSite, isEditorPage});
    const sessions = servingProjectSessions(projectServer, respond), {websocket} = sessions;
    const onlineSite = options.online === undefined ? undefined : new OnlineSite({siteFolder: dist, dataFolder: options.online.dataFolder, headers});
    const worldSite = options.online === undefined ? undefined : new WorldSite({siteFolder: dist, dataFolder: options.online.dataFolder, headers, publicAddresses});
    const matchSite = onlineSite === undefined || worldSite === undefined ? undefined : new MatchSite({hasLastingWorld: game => worldSite.hasLastingWorld(game), siteFolder: dist, headers, publicAddresses, keepTeamScore: (game, report, playerNames) => onlineSite.keepTeamScore(game, report, playerNames)});
    if (matchSite !== undefined && worldSite !== undefined) {
        endWithThisProcess({
            close: async () => void await Promise.all([matchSite.close(), worldSite.close()]),
            kill: () => {
                matchSite.kill();
                worldSite.kill();
            },
        });
    }
    const fetch: typeof sessions.fetch = async (request, server) => {
        const peerAddress = server.requestIP(request)?.address;
        if (worldSite?.takes(request) === true) return worldSite.answer(request, {peerAddress, upgrade: accept => sessions.accept(request, server, accept)});
        if (matchSite?.takes(request) === true) return await matchSite.answer(request, {peerAddress, upgrade: accept => sessions.accept(request, server, accept)});
        return await onlineSite?.answer(request, peerAddress) ?? await sessions.fetch(request, server);
    };
    const serveOn = (hostname: string): boolean => {
        try {
            Bun.serve({...PLAIN_FAILURE_ANSWERS, port, hostname, idleTimeout: MAX_IDLE_TIMEOUT_SECONDS, fetch: answeringReadableAddresses(projectServer === undefined ? answeringPlainPaths(fetch) : fetch), websocket});
            return true;
        } catch (error) {
            console.warn(`could not listen on ${hostname} port ${port}: ${errorText(error)}`);
            return false;
        }
    };

    if (projectServer !== undefined && options.editor !== undefined) await offerSharing(options.editor, projectServer, respondToSite);
    const servesLocalNetwork = options.reach === ServedReach.LocalNetwork;
    const boundAddresses = (servesLocalNetwork ? [ALL_INTERFACES] : LOOPBACK_ADDRESSES).filter(serveOn);
    if (boundAddresses.length === 0) throw new CliError(`nothing could listen on port ${port}; free it or set PORT to another one`);
    if (followsSources && devEvents !== undefined && siteGenerator !== undefined) watchAndRebuild(devEvents, options.prod, dist, options.project, siteGenerator);
    const siteUrl = `http://localhost:${port}/`;
    console.log(`serving ${repoRelative(dist)} at ${siteUrl} ${options.isolated ? "(cross-origin isolated)" : "(--no-coi: isolated only through the coi-serviceworker, else single-threaded)"}`);
    const sourceWatching = followsSources ? `watching ${watchedDirectories(options.project).map(watchedLabel).join(", ")} to rebuild and reload game pages` : "source changes leave the pages as they are";
    const reach = servesLocalNetwork ? "other devices on the network can open it" : "only this computer can open it (--lan serves the network)";
    console.log(`bound to ${boundAddresses.join(" and ")}: ${reach}`);
    if (dev) console.log(`dev: ${sourceWatching}`);
    if (options.online !== undefined) console.log(`online scores are on, kept in ${scoresFileIn(options.online.dataFolder)} (${dev ? "leave out --online to turn them off" : "--no-online turns them off"})`);
    if (matchSite !== undefined && matchSite.games().length > 0) console.log(`players of ${matchSite.games().join(", ")} can find each other: every match runs as a process on this computer`);
    if (worldSite !== undefined && options.online !== undefined) {
        worldSite.start();
        if (worldSite.statuses.length > 0) {
            const closeControl = openWorldControl(options.online.dataFolder, worldSite);
            process.on("exit", closeControl);
            console.log(`${worldSite.statuses.map(({game}) => game).join(", ")} ${worldSite.statuses.length === 1 ? "has a world that is" : "have worlds that are"} always there (jsengine online shows how ${worldSite.statuses.length === 1 ? "it does" : "they do"})`);
        }
    }
    if (options.open !== undefined) openInBrowser(siteUrl + options.open);
}

function openInBrowser(url: string): void {
    const command = browserOpenCommand(url);
    if (Bun.which(command[0]) === null) console.log(`open ${url} in a browser`);
    else Bun.spawn(command);
}

async function offerSharing({terms, sharedFolderOrNone}: EditorSharing, server: ProjectServer, respondToSite: SiteResponder): Promise<void> {
    const control = new ProjectSharingControl({server, terms, respondToSite});
    server.offerSharing(control);
    if (sharedFolderOrNone === undefined) return;
    try {
        await shareAndPrint(control, sharedFolderOrNone, {print: line => console.log(line), laterCodes: LaterPairingCodes.Printed});
    } catch (error) {
        server.close();
        throw new CliError(`could not share on ${terms.host} port ${terms.port}: ${errorText(error)}; free the port or pass --port <n>`);
    }
}
