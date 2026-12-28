import {describe, expect, test} from "../../engine/testing/harness";
import {waitUntil} from "../../engine/testing/promises";
import {streamedFrame} from "./streamedFrames";
import {StreamedSessionTransport} from "./streamedSessionTransport";
import type {SessionFetch} from "./streamedSessionTransport";

const ROUTE = "/session";
const MEMBER_KEY = "ana";
const MESSAGES = [1, 2, 3];

describe("the streamed session", () => {
    test("reads the answer to each message before it sends the next, so no answers pile up in the browser", async () => {
        const log: string[] = [];
        const fetch = (async (_url: string, init?: {readonly method?: string; readonly body?: Uint8Array}) => {
            if (init?.method === undefined) return new Response(new ReadableStream({start: controller => controller.enqueue(streamedFrame(new TextEncoder().encode(MEMBER_KEY)))}));
            const [number] = init.body!, answer = new Response("{}");
            log.push(`sent ${number}`);
            return {ok: answer.ok, status: answer.status, text: async () => {
                const text = await answer.text();
                log.push(`read ${number}`);
                return text;
            }};
        }) as unknown as SessionFetch;
        let opened = false;
        const connection = new StreamedSessionTransport(fetch).connect(ROUTE, {opened: () => opened = true, received: () => undefined, closed: () => undefined});
        expect(await waitUntil(() => opened)).toBe(true);
        for (const number of MESSAGES) connection.send(new Uint8Array([number]));
        expect(await waitUntil(() => log.length === 2 * MESSAGES.length)).toBe(true);
        expect(log).toEqual(MESSAGES.flatMap(number => [`sent ${number}`, `read ${number}`]));
    });
});
