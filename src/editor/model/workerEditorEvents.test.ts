import {describe, expect, test} from "../../engine/testing/harness";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEvent} from "../editorProtocol";
import {WorkerEditorEvents} from "./workerEditorEvents";

describe("WorkerEditorEvents", () => {
    test("editor events are buffered until the first listener subscribes", () => {
        let deliver: (event: {readonly data: unknown}) => void = () => undefined;
        const events = new WorkerEditorEvents({addEventListener: (_type, listener) => deliver = listener});
        const first: EditorEvent = {kind: "worldStopped", error: "boom"};
        deliver({data: {type: EDITOR_MESSAGE_TYPE, event: first}});
        deliver({data: {type: "status", text: "not an editor event"}});
        const received: EditorEvent[] = [];
        events.onEvent(event => received.push(event));
        const second: EditorEvent = {kind: "modeChanged", mode: "play", gameplayTicks: 1};
        deliver({data: {type: EDITOR_MESSAGE_TYPE, event: second}});
        expect(received).toEqual([first, second]);
    });
});
