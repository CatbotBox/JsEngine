import {errorText} from "../../engine/debugging/errorText";
import {GAME_SERVER_PATH, GAME_SERVER_REQUEST_TYPE, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH, gameServerStartRequestOfText, gameServerStopRequestOfText, HOSTED_PORTS_TEXT} from "../../engine/network/gameServerRoutes";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import type {WindowGameServer} from "./windowGameServer";

export type RoutedGameServer = Pick<WindowGameServer, "start" | "stopServer">;

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_SERVER_ERROR = 500;
const GET = "GET";
const POST = "POST";
const CONTENT_TYPE_HEADER = "content-type";
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const ROUTES: readonly string[] = [GAME_SERVER_PATH, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH];

export const NO_GAME_SERVER = "this window has no game server";
export const OWN_PAGE_ONLY = "only this window's own page starts and stops its game server";
export const PORT_NEEDED = `the port must be ${HOSTED_PORTS_TEXT}`;
export const SERVER_ID_NEEDED = "name the server to stop by its id";

function textResponse(status: number, text: string): Response {
    return new Response(text, {status, headers: {...ISOLATION_HEADERS, "Content-Type": TEXT_CONTENT_TYPE}});
}

function emptyResponse(): Response {
    return new Response(null, {status: HTTP_NO_CONTENT, headers: ISOLATION_HEADERS});
}

export function isGameServerRoute(pathname: string): boolean {
    return ROUTES.includes(pathname);
}

async function startedResponse(server: RoutedGameServer, body: string): Promise<Response> {
    const request = gameServerStartRequestOfText(body);
    if (request === undefined) return textResponse(HTTP_BAD_REQUEST, PORT_NEEDED);
    try {
        return new Response(JSON.stringify(await server.start(request.port)), {status: HTTP_OK, headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE}});
    } catch (error) {
        return textResponse(HTTP_SERVER_ERROR, errorText(error));
    }
}

async function stoppedResponse(server: RoutedGameServer, body: string): Promise<Response> {
    const request = gameServerStopRequestOfText(body);
    if (request === undefined) return textResponse(HTTP_BAD_REQUEST, SERVER_ID_NEEDED);
    await server.stopServer(request.id);
    return emptyResponse();
}

export async function respondToGameServer(request: Request, serverOrNone: RoutedGameServer | undefined): Promise<Response> {
    if (serverOrNone === undefined) return textResponse(HTTP_NOT_FOUND, NO_GAME_SERVER);
    const {pathname} = new URL(request.url), asksOnly = pathname === GAME_SERVER_PATH;
    if (request.method !== (asksOnly ? GET : POST)) return textResponse(HTTP_METHOD_NOT_ALLOWED, `${pathname} takes ${asksOnly ? GET : POST}`);
    if (asksOnly) return emptyResponse();
    if (request.headers.get(CONTENT_TYPE_HEADER) !== GAME_SERVER_REQUEST_TYPE) return textResponse(HTTP_FORBIDDEN, OWN_PAGE_ONLY);
    const body = await request.text();
    return pathname === GAME_SERVER_START_PATH ? await startedResponse(serverOrNone, body) : await stoppedResponse(serverOrNone, body);
}
