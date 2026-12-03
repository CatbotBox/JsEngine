import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {EditorPlaySessions, EditorSession} from "./editorSession";
import {FAKE_SERVER_STATS, FakePlaySessions} from "./fakePlaySessions";
import {networkSessionLine} from "./networkSessionLines";
import {NetworkSessionsWatch} from "./networkSessionsWatch";
import type {NetworkSessionsSource} from "./networkSessionsWatch";

const SHOWN = true;
const HIDDEN = false;

class FakeSource implements NetworkSessionsSource {
    public session: Pick<EditorSession, "playSessions"> = {};
    public closed = false;
    private readonly listeners = new Set<() => void>();

    public on(_topic: "state", listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public replaceSession(playSessions: EditorPlaySessions | undefined): void {
        this.session = {playSessions};
        for (const listener of [...this.listeners]) listener();
    }
}

const watches: NetworkSessionsWatch[] = [];

afterEach(() => {
    for (const watch of watches.splice(0)) watch.dispose();
});

function watched(source: FakeSource): NetworkSessionsWatch {
    const watch = new NetworkSessionsWatch(source);
    watches.push(watch);
    return watch;
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("the network sessions watch", () => {
    test("shows nothing without play sessions, and a line per session once a visible multiplayer Play runs", async () => {
        const source = new FakeSource();
        const watch = watched(source);
        expect([watch.running, watch.lines]).toEqual([false, []]);
        const play = new FakePlaySessions();
        source.replaceSession(play);
        watch.setVisible(SHOWN);
        play.start();
        await settled();
        expect(watch.running).toBe(true);
        expect(watch.lines).toEqual([networkSessionLine(play.sessions[0], FAKE_SERVER_STATS), networkSessionLine(play.sessions[1], null)]);
        play.stop();
        expect([watch.running, watch.lines]).toEqual([false, []]);
    });

    test("asks for stats only while shown and the workspace is open, and tells listeners when lines change", async () => {
        const source = new FakeSource();
        const play = new FakePlaySessions();
        source.replaceSession(play);
        const watch = watched(source);
        let changes = 0;
        watch.onChange(() => changes++);
        play.start();
        await settled();
        expect(play.statsRequests).toBe(0);
        source.closed = true;
        watch.setVisible(SHOWN);
        await settled();
        expect(play.statsRequests).toBe(0);
        source.closed = false;
        watch.setVisible(SHOWN);
        await settled();
        expect([play.statsRequests, watch.lines.length]).toEqual([play.sessions.length, play.sessions.length]);
        expect(changes).toBeGreaterThan(0);
        watch.setVisible(HIDDEN);
        const requests = play.statsRequests;
        await settled();
        expect(play.statsRequests).toBe(requests);
    });

    test("follows the play sessions of a replaced session and stops following after dispose", async () => {
        const source = new FakeSource();
        const first = new FakePlaySessions();
        source.replaceSession(first);
        const watch = watched(source);
        watch.setVisible(SHOWN);
        const second = new FakePlaySessions();
        source.replaceSession(second);
        first.start();
        await settled();
        expect(watch.running).toBe(false);
        second.start();
        await settled();
        expect(watch.lines.map(line => line.role)).toEqual(["server", "client"]);
        const shownLines = watch.lines;
        watch.dispose();
        second.stop();
        expect(watch.lines).toBe(shownLines);
    });
});
