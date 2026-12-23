import {describe, expect, test} from "../../engine/testing/harness";
import {ServerSentEventChannel, serverSentEventText} from "./serverSentEvents";

const EVENT = "files";
const UNREAD_LIMIT_BYTES = 1000;
const EVENTS_ABOVE_THE_LIMIT = 100;
const PAGE = "http://localhost/events";

async function textOf(response: Response, reads: number): Promise<string> {
    const reader = response.body!.getReader();
    let text = "";
    for (let read = 0; read < reads; read++) text += new TextDecoder().decode((await reader.read()).value);
    return text;
}

describe("a channel of server-sent events", () => {
    test("a subscriber that stops reading is dropped once more than the limit waits for it, and the others hear on", async () => {
        const counts: number[] = [];
        const channel = new ServerSentEventChannel({maxUnreadBytes: UNREAD_LIMIT_BYTES, onSubscriberCountChanged: count => counts.push(count)});
        const slow = channel.respond(new Request(PAGE), {});
        for (let index = 0; index < EVENTS_ABOVE_THE_LIMIT; index++) channel.send(EVENT, index);
        expect([channel.subscriberCount, counts]).toEqual([0, [1, 0]]);
        expect(await textOf(slow, 1).then(() => "read", () => "broke off")).toBe("broke off");
        const reading = channel.respond(new Request(PAGE), {});
        channel.send(EVENT, "saved");
        expect((await textOf(reading, 2)).endsWith(serverSentEventText(EVENT, "saved"))).toBe(true);
        channel.close();
        expect(channel.subscriberCount).toBe(0);
    });
});
