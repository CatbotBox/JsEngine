import * as fs from "fs";
import {join} from "path";
import {desktopSaveDataRouteOf, FileSaveDataStore} from "../../engine/saveData";
import type {DesktopSaveDataListing, SaveDataFileSystem} from "../../engine/saveData";
import {ISOLATION_HEADERS} from "./webDistFiles";

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_SERVER_ERROR = 500;
const GET = "GET";
const PUT = "PUT";
const DELETE = "DELETE";
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";

function textResponse(status: number, text: string): Response {
    return new Response(text, {status, headers: {...ISOLATION_HEADERS, "Content-Type": TEXT_CONTENT_TYPE}});
}

async function listingOf(store: FileSaveDataStore): Promise<Response> {
    const listing: DesktopSaveDataListing = {directory: store.location, documents: Object.fromEntries(await store.readAll())};
    return new Response(JSON.stringify(listing), {headers: {...ISOLATION_HEADERS, "Content-Type": JSON_CONTENT_TYPE}});
}

async function answer(request: Request, store: FileSaveDataStore, key: string | undefined): Promise<Response> {
    if (key === undefined) return request.method === GET ? await listingOf(store) : textResponse(HTTP_METHOD_NOT_ALLOWED, "Only GET lists a save folder");
    if (request.method === PUT) await store.write(key, await request.text());
    else if (request.method === DELETE) await store.remove(key);
    else return textResponse(HTTP_METHOD_NOT_ALLOWED, "PUT writes a save document and DELETE removes it");
    return new Response(null, {status: HTTP_NO_CONTENT, headers: ISOLATION_HEADERS});
}

export async function respondToSaveData(request: Request, savesDirectory: string, files: SaveDataFileSystem = fs): Promise<Response> {
    const route = desktopSaveDataRouteOf(new URL(request.url).pathname);
    if (route === undefined) return textResponse(HTTP_BAD_REQUEST, "Ask for /__save/<game folder>/ or /__save/<game folder>/<key>");
    try {
        return await answer(request, new FileSaveDataStore(files, join(savesDirectory, route.gameFolder)), route.key);
    } catch (error) {
        return textResponse(HTTP_SERVER_ERROR, error instanceof Error ? error.message : String(error));
    }
}
