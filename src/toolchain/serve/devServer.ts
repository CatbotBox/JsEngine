import {existsSync} from "fs";
import {contentTypeOf, distFileFor, ISOLATION_HEADERS, ServerSentEventChannel} from "../../hosts/desktop";
import {createProjectServer, LaterPairingCodes, LOOPBACK_HOSTNAMES, locateBun, startProjectSharing} from "../../editor/desktop";
import type {ProjectServer, ProjectSharingSettings, SiteResponder} from "../../editor/desktop";
import {decodeCollabMessage, encodeCollabMessage, MAX_COLLAB_MESSAGE_BYTES} from "../../editor/project/collabProtocol";
import type {CollabMembership, CollabSessionJoin} from "../../editor/project/collabRoom";
import {DEV_EVENTS_PATH} from "../../hosts/web/devReload";
import {CliError} from "../cliArguments";
import {builtProjectSite} from "../projectSites";
import {REPO_ROOT, repoRelative, webDistOf} from "../repoPaths";
import {buildArguments, watchAndRebuild, watchedDirectories, watchedLabel} from "./devRebuild";
import {DevSiteGenerator} from "./devSiteGenerator";

export const SourceChangeHandling = {
    RebuildAndReloadPages: "rebuildAndReloadPages",
    KeepPages: "keepPages",
} as const;

export type SourceChangeHandling = typeof SourceChangeHandling[keyof typeof SourceChangeHandling];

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
    readonly sourceChanges?: SourceChangeHandling;
    readonly share?: ProjectSharingSettings;
    readonly reach?: ServedReach;
}

const DEFAULT_PORT = 8080;
const HTTP_NOT_FOUND = 404;
const HTTP_FOUND = 302;
const LOOPBACK_ADDRESSES: readonly string[] = ["127.0.0.1", "::1"];
const ALL_INTERFACES = "0.0.0.0";
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const PATH_SEPARATOR = "/";
const HTTP_BAD_REQUEST = 400;
const WEBSOCKET_NORMAL_CLOSURE = 1000;
const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";

interface SessionSocket {
    readonly join: CollabSessionJoin;
    membership: CollabMembership | undefined;
}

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

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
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

    const projectServer = dev
        ? createProjectServer({repoRoot: REPO_ROOT, bun: locateBun(), browse: true, allowedHostnames: LOOPBACK_HOSTNAMES})
        : undefined;
    const followsSources = dev && options.sourceChanges !== SourceChangeHandling.KeepPages;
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
    const respondOrUpgrade = async (request: Request, server: Bun.Server): Promise<Response | undefined> => {
        if (projectServer === undefined || !isWebSocketUpgrade(request) || !projectServer.isSessionPath(new URL(request.url))) return await respond(request);
        const join = projectServer.sessionJoin(request);
        if (join instanceof Response) return join;
        const data: SessionSocket = {join, membership: undefined};
        return server.upgrade(request, {data}) ? undefined : new Response("expected a WebSocket upgrade", {status: HTTP_BAD_REQUEST, headers});
    };
    const serveOn = (hostname: string): boolean => {
        try {
            Bun.serve<SessionSocket, {}>({
                port,
                hostname,
                idleTimeout: MAX_IDLE_TIMEOUT_SECONDS,
                fetch: respondOrUpgrade,
                websocket: {
                    maxPayloadLength: MAX_COLLAB_MESSAGE_BYTES,
                    open: socket => {
                        socket.data.membership = socket.data.join.room.join({
                            send: message => void socket.send(encodeCollabMessage(message)),
                            close: reason => socket.close(WEBSOCKET_NORMAL_CLOSURE, reason),
                        }, socket.data.join.options);
                    },
                    message: (socket, message) => socket.data.membership?.receive(decodeCollabMessage(typeof message === "string" ? message : message.toString())),
                    close: socket => socket.data.membership?.leave(),
                },
            });
            return true;
        } catch (error) {
            console.warn(`could not listen on ${hostname} port ${port}: ${describeError(error)}`);
            return false;
        }
    };

    if (options.share !== undefined) await shareSite(options.share, projectServer, respond);
    const servesLocalNetwork = options.reach === ServedReach.LocalNetwork;
    const boundAddresses = (servesLocalNetwork ? [ALL_INTERFACES] : LOOPBACK_ADDRESSES).filter(serveOn);
    if (boundAddresses.length === 0) throw new CliError(`nothing could listen on port ${port}; free it or set PORT to another one`);
    if (followsSources && devEvents !== undefined && siteGenerator !== undefined) watchAndRebuild(devEvents, options.prod, dist, options.project, siteGenerator);
    const siteUrl = `http://localhost:${port}/`;
    console.log(`serving ${repoRelative(dist)} at ${siteUrl} ${options.isolated ? "(cross-origin isolated)" : "(--no-coi: isolated only through the coi-serviceworker, else single-threaded)"}`);
    const sourceWatching = followsSources ? `watching ${watchedDirectories(options.project).map(watchedLabel).join(", ")} to rebuild and reload game pages` : "source changes leave the pages as they are";
    const reach = servesLocalNetwork ? "other devices on the network can open it" : "only this computer can open it (--lan serves the network)";
    console.log(`bound to ${boundAddresses.join(" and ")}: ${reach}`);
    if (dev) console.log(`dev: ${sourceWatching}; editor at ${siteUrl}editor.html`);
    if (options.open !== undefined) Bun.spawn(browserOpenCommand(siteUrl + options.open));
}

async function shareSite(share: ProjectSharingSettings, projectServer: ProjectServer | undefined, respond: SiteResponder): Promise<void> {
    if (projectServer === undefined) throw new CliError("sharing needs the dev server's project server; drop --prod");
    try {
        await startProjectSharing(projectServer, share, respond, {print: line => console.log(line), laterCodes: LaterPairingCodes.Printed});
    } catch (error) {
        projectServer.close();
        throw new CliError(`could not share on ${share.host} port ${share.port}: ${describeError(error)}; free the port or pass --port <n>`);
    }
}
