import {existsSync} from "fs";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS, ServerSentEventChannel} from "../../hosts/desktop";
import {createProjectServer, LaterPairingCodes, LOOPBACK_HOSTNAMES, locateBun, startProjectSharing} from "../../editor/desktop";
import type {ProjectServer, ProjectSharingSettings, SiteResponder} from "../../editor/desktop";
import {MAX_COLLAB_MESSAGE_BYTES} from "../../editor/project/collabProtocol";
import {BunWebSocketUpgrades} from "../../hosts/server";
import {DEV_EVENTS_PATH} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {builtProjectSite} from "../projectSites";
import {REPO_ROOT, repoRelative, webDistOf} from "../repoPaths";
import {buildArguments, watchAndRebuild, watchedDirectories, watchedLabel} from "./devRebuild";
import {DevSiteGenerator} from "./devSiteGenerator";
import {errorText} from "../../engine/debugging/errorText";

export const ServedReach = {
    ThisComputer: "thisComputer",
    LocalNetwork: "localNetwork",
} as const;

export type ServedReach = typeof ServedReach[keyof typeof ServedReach];

export interface ServedEditor {
    readonly sharingOrNone: ProjectSharingSettings | undefined;
}

export interface DevServerOptions {
    readonly prod: boolean;
    readonly build: boolean;
    readonly isolated: boolean;
    readonly open?: string;
    readonly project?: string;
    readonly editor?: ServedEditor;
    readonly reach?: ServedReach;
}

const DEFAULT_PORT = 8080;
const HTTP_NOT_FOUND = 404;
const HTTP_FOUND = 302;
const LOOPBACK_ADDRESSES: readonly string[] = ["127.0.0.1", "::1"];
const ALL_INTERFACES = "0.0.0.0";
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const PATH_SEPARATOR = "/";
const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";

function isWebSocketUpgrade(request: Request): boolean {
    return request.headers.get(UPGRADE_HEADER)?.toLowerCase() === WEBSOCKET_UPGRADE;
}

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
        : createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: true, allowedHostnames: LOOPBACK_HOSTNAMES});
    const followsSources = dev && options.editor === undefined;
    const devEvents = dev ? new ServerSentEventChannel() : undefined;
    const respond = async (request: Request): Promise<Response> => {
        const url = new URL(request.url);
        if (projectServer !== undefined && projectServer.handles(url)) return await projectServer.handle(request);
        if (devEvents !== undefined && url.pathname === DEV_EVENTS_PATH) return devEvents.respond(request, headers);
        const path = distFileFor(dist, url.pathname);
        if (path === undefined) {
            const folderPage = folderPageLocation(dist, url);
            if (folderPage !== undefined) return new Response(null, {status: HTTP_FOUND, headers: {...headers, Location: folderPage}});
            return new Response("Not found", {status: HTTP_NOT_FOUND, headers});
        }
        return new Response(Bun.file(path), {headers: {...headers, "Content-Type": contentTypeOf(path)}});
    };
    const upgrades = new BunWebSocketUpgrades({maxMessageBytes: MAX_COLLAB_MESSAGE_BYTES});
    const respondOrUpgrade = async (request: Request, server: Bun.Server): Promise<Response | undefined> => {
        if (projectServer === undefined || !isWebSocketUpgrade(request) || !projectServer.isSessionPath(new URL(request.url))) return await respond(request);
        const accept = projectServer.sessionJoin(request);
        return accept instanceof Response ? accept : upgrades.accept(request, server, accept);
    };
    const serveOn = (hostname: string): boolean => {
        try {
            Bun.serve({
                port,
                hostname,
                idleTimeout: MAX_IDLE_TIMEOUT_SECONDS,
                fetch: respondOrUpgrade,
                websocket: upgrades.handlers,
            });
            return true;
        } catch (error) {
            console.warn(`could not listen on ${hostname} port ${port}: ${errorText(error)}`);
            return false;
        }
    };

    const sharing = options.editor?.sharingOrNone;
    if (projectServer !== undefined && sharing !== undefined) await shareSite(sharing, projectServer, respond);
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
    if (options.open !== undefined) Bun.spawn(browserOpenCommand(siteUrl + options.open));
}

async function shareSite(share: ProjectSharingSettings, projectServer: ProjectServer, respond: SiteResponder): Promise<void> {
    try {
        await startProjectSharing(projectServer, share, respond, {print: line => console.log(line), laterCodes: LaterPairingCodes.Printed});
    } catch (error) {
        projectServer.close();
        throw new CliError(`could not share on ${share.host} port ${share.port}: ${errorText(error)}; free the port or pass --port <n>`);
    }
}
