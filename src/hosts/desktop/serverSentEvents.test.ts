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

    test("a group hears an event of its own and is closed after it, while the others hear on", async () => {
        const channel = new ServerSentEventChannel();
        const own = channel.respond(new Request(PAGE), {}), visiting = channel.respond(new Request(PAGE), {}, "visitors");
        channel.send(EVENT, "closing", "visitors");
        channel.close("visitors");
        channel.send(EVENT, "saved");
        expect((await visiting.text()).endsWith(serverSentEventText(EVENT, "closing"))).toBe(true);
        expect([channel.subscriberCount, (await textOf(own, 2)).endsWith(serverSentEventText(EVENT, "saved"))]).toEqual([1, true]);
        channel.close();
    });
});
