import {randomBytes, timingSafeEqual} from "crypto";
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join} from "path";
import {errorText} from "../../../engine/debugging/errorText";
import {jsonRecordOf} from "../../../engine/online/jsonRecord";
import {CliError} from "../../cliArguments";
import {PRIVATE_FILE_MODE, PRIVATE_FOLDER_MODE} from "../../userStateFolder";
import type {LastingWorldStatus} from "./lastingWorld";
import type {WorldSite} from "./worldSite";

export const WorldOrder = {
    Status: "status",
    Restart: "restart",
    Stop: "stop",
} as const;

export type WorldOrder = typeof WorldOrder[keyof typeof WorldOrder];

export const MAX_NOTICE_SECONDS = 3600;

const CONTROL_FILE = "site-control.json";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const KEY_BYTES = 32;
const KEY_TEXT = "hex";
const KEY_HEADER = "x-jsengine-control-key";
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const ANSWER_SLACK_MS = 120_000;
const MS_PER_SECOND = 1000;
const FORBIDDEN_STATUS = 403;
const FAILED_STATUS = 500;
const KEEP_ALIVE_MS = 10_000;
const PUT_BACK_INTERVAL_MS = 2000;
const BLANK = " ";

interface ControlFile {
    readonly port: number;
    readonly key: string;
}

export interface WorldRequest {
    readonly order: WorldOrder;
    readonly gameOrNull: string | null;
    readonly inSeconds: number;
}

interface WorldReply {
    readonly worlds?: readonly LastingWorldStatus[];
    readonly problem?: string;
}

function controlFileIn(dataFolder: string): string {
    return join(dataFolder, CONTROL_FILE);
}

function isKey(given: string | null, key: string): boolean {
    const givenBytes = Buffer.from(given ?? ""), keyBytes = Buffer.from(key);
    return givenBytes.length === keyBytes.length && timingSafeEqual(givenBytes, keyBytes);
}

function worldRequestFrom(data: unknown): WorldRequest {
    const request = jsonRecordOf(data), order = Object.values(WorldOrder).find(each => each === request?.order), game = request?.gameOrNull, inSeconds = request?.inSeconds;
    if (order === undefined || (game !== null && typeof game !== "string") || typeof inSeconds !== "number" || !Number.isSafeInteger(inSeconds) || inSeconds < 0 || inSeconds > MAX_NOTICE_SECONDS) throw new Error("this is not an order for a world");
    return {order, gameOrNull: game, inSeconds};
}

async function carryOut(worlds: WorldSite, {order, gameOrNull, inSeconds}: WorldRequest): Promise<WorldReply> {
    const chosen = worlds.worldsFor(gameOrNull ?? undefined);
    if (order === WorldOrder.Restart) await Promise.all(chosen.map(world => world.restart(inSeconds)));
    if (order === WorldOrder.Stop) await Promise.all(chosen.map(world => world.stop(inSeconds)));
    return {worlds: chosen.map(({status}) => status)};
}

function slowAnswer(work: Promise<WorldReply>): Response {
    const encoder = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
        start: async stream => {
            const keepAlive = setInterval(() => stream.enqueue(encoder.encode(BLANK)), KEEP_ALIVE_MS);
            const reply = await work.catch((error): WorldReply => ({problem: errorText(error)}));
            clearInterval(keepAlive);
            stream.enqueue(encoder.encode(JSON.stringify(reply)));
            stream.close();
        },
    }));
}

export function openWorldControl(dataFolder: string, worlds: WorldSite): () => void {
    const key = randomBytes(KEY_BYTES).toString(KEY_TEXT), path = controlFileIn(dataFolder);
    const server = Bun.serve({
        hostname: LOOPBACK,
        port: ANY_FREE_PORT,
        idleTimeout: MAX_IDLE_TIMEOUT_SECONDS,
        fetch: async request => {
            if (!isKey(request.headers.get(KEY_HEADER), key)) return new Response(null, {status: FORBIDDEN_STATUS});
            try {
                return slowAnswer(carryOut(worlds, worldRequestFrom(await request.json())));
            } catch (error) {
                return Response.json({problem: errorText(error)} satisfies WorldReply, {status: FAILED_STATUS});
            }
        },
    });
    const text = JSON.stringify({port: server.port!, key} satisfies ControlFile), write = (): void => {
        mkdirSync(dataFolder, {recursive: true, mode: PRIVATE_FOLDER_MODE});
        writeFileSync(path, text, {mode: PRIVATE_FILE_MODE});
    };
    rmSync(path, {force: true});
    write();
    const putBackTimer = setInterval(() => {
        try {
            if (!existsSync(path)) write();
        } catch (error) {
            console.error(`${path} can't be written, and jsengine online needs it: ${errorText(error)}`);
        }
    }, PUT_BACK_INTERVAL_MS);
    putBackTimer.unref();
    return () => {
        clearInterval(putBackTimer);
        void server.stop(true);
        if (writtenTextOf(path) === text) rmSync(path, {force: true});
    };
}

function writtenTextOf(path: string): string | undefined {
    try {
        return readFileSync(path, "utf8");
    } catch {
        return undefined;
    }
}

export async function askRunningSite(dataFolder: string, request: WorldRequest): Promise<readonly LastingWorldStatus[]> {
    const text = writtenTextOf(controlFileIn(dataFolder)), notRunning = `no site with a lasting world runs with the data in ${dataFolder}; name its folder with --online-data`;
    if (text === undefined) throw new CliError(notRunning);
    const {port, key} = JSON.parse(text) as ControlFile;
    let reply: WorldReply;
    try {
        const response = await fetch(`http://${LOOPBACK}:${port}/`, {method: "POST", headers: {[KEY_HEADER]: key}, body: JSON.stringify(request), signal: AbortSignal.timeout(request.inSeconds * MS_PER_SECOND + ANSWER_SLACK_MS)});
        if (response.status === FORBIDDEN_STATUS) throw new Error("another program answered");
        reply = await response.json() as WorldReply;
    } catch (error) {
        throw new CliError(`${notRunning} (${errorText(error)})`);
    }
    if (reply.worlds === undefined) throw new CliError(reply.problem ?? "the site gave no answer");
    return reply.worlds;
}
