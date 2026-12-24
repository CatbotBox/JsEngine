import {existsSync} from "fs";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS, ServerSentEventChannel} from "../../hosts/desktop";
import {createProjectServer, keptOthersWrites, LaterPairingCodes, LOOPBACK_HOSTNAMES, locateBun, ownerSiteResponder, ProjectSharingControl, shareAndPrint} from "../../editor/desktop";
import type {EditorSharing, ProjectServer, SiteResponder} from "../../editor/desktop";
import {DEV_EVENTS_PATH} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {builtProjectSite} from "../projectSites";
import {REPO_ROOT, repoRelative, webDistOf} from "../repoPaths";
import {buildArguments, watchAndRebuild, watchedDirectories, watchedLabel} from "./devRebuild";
import {DevSiteGenerator} from "./devSiteGenerator";
import {keptOwnerKey} from "./keptOwnerKey";
import {servingProjectSessions} from "./projectSessionServing";
import {errorText} from "../../engine/debugging/errorText";

export const ServedReach = {
    ThisComputer: "thisComputer",
    LocalNetwork: "localNetwork",
} as const;

export type ServedReach = typeof ServedReach[keyof typeof ServedReach];

export interface DevServerOptions {
    readonly prod: boolean;
    readonly build: boolean;
    readonly isolated: boolean;
    readonly open?: string;
    readonly project?: string;
    readonly editor?: EditorSharing;
    readonly nestedProjectOrNone?: string;
    readonly reach?: ServedReach;
}

const DEFAULT_PORT = 8080;
const HTTP_NOT_FOUND = 404;
const HTTP_FOUND = 302;
const LOOPBACK_ADDRESSES: readonly string[] = ["127.0.0.1", "::1"];
const ALL_INTERFACES = "0.0.0.0";
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const PATH_SEPARATOR = "/";
const PAGE_BASE = "http://localhost/";

function browserOpenCommand(url: string): string[] {
    if (process.platform === "win32") return ["rundll32", "url.dll,FileProtocolHandler", url];
    if (process.platform === "darwin") return ["open", url];
    return ["xdg-open", url];
}

function folderPageLocation(dist: string, url: URL): string | undefined {
    if (url.pathname.endsWith(PATH_SEPARATOR)) return undefined;
    const folder = url.pathname + PATH_SEPARATOR;
    return distFileFor(dist, folder) === undefined ? undefined : folder + url.search;
}

function sitePageFile(dist: string, page: string): string | undefined {
    return distFileFor(dist, new URL(page, PAGE_BASE).pathname);
}

export async function serveSite(options: DevServerOptions): Promise<void> {
    const dev = !options.prod;
    const dist = webDistOf(options.prod);
    const port = Number(process.env.PORT ?? DEFAULT_PORT);
    const headers: Readonly<Record<string, string>> = options.isolated ? ISOLATION_HEADERS : {};
    const siteGenerator = dev ? new DevSiteGenerator(options.project) : undefined;
    if (options.build) {
        const regenerated = siteGenerator?.regenerate(true) === true;
        const result = Bun.spawnSync(buildArguments(options.prod, options.project, regenerated), {cwd: REPO_ROOT, stdio: ["inherit", "inherit", "inherit"]});
        if (result.exitCode !== 0) throw new CliError(`the web build failed (exit ${result.exitCode}); fix the errors above`);
    }
    if (!existsSync(dist)) throw new CliError(`${dist} does not exist; build it first (drop --no-build)`);
    if (options.project !== undefined) builtProjectSite(dist, options.project);

    const projectServer = options.editor === undefined
        ? undefined
        : createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: true, allowedHostnames: LOOPBACK_HOSTNAMES, ownerKey: keptOwnerKey(), othersWrites: keptOthersWrites(), nestedProjectOrNone: options.nestedProjectOrNone});
    const followsSources = dev && options.editor === undefined;
    const devEvents = dev ? new ServerSentEventChannel() : undefined;
    const respondToSite = async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        if (devEvents !== undefined && url.pathname === DEV_EVENTS_PATH) return devEvents.respond(request, headers);
        const path = distFileFor(dist, url.pathname);
        if (path === undefined) {
            const folderPage = folderPageLocation(dist, url);
            if (folderPage !== undefined) return new Response(null, {status: HTTP_FOUND, headers: {...headers, Location: folderPage}});
            return new Response("Not found", {status: HTTP_NOT_FOUND, headers});
        }
        return new Response(Bun.file(path), {headers: {...headers, "Content-Type": contentTypeOf(path)}});
    };
    const editorPageFile = options.open === undefined ? undefined : sitePageFile(dist, options.open);
    const isEditorPage = (pathname: string): boolean => editorPageFile !== undefined && distFileFor(dist, pathname) === editorPageFile;
    const respond = projectServer === undefined ? respondToSite : ownerSiteResponder({server: projectServer, respondToSite, isEditorPage});
    const {fetch, websocket} = servingProjectSessions(projectServer, respond);
    const serveOn = (hostname: string): boolean => {
        try {
            Bun.serve({port, hostname, idleTimeout: MAX_IDLE_TIMEOUT_SECONDS, fetch, websocket});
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
