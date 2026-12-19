import {describe, expect, test} from "../../engine/testing/harness";
import type {HttpFetch} from "../project/httpFetch";
import type {StreamingFetch} from "../project/serverEvents";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {FakeProjectWorker} from "./fakeProjectWorker";
import type {ProjectWorldHost} from "./projectWorldSession";
import {SCENE_VIEW_MESSAGE_TYPE} from "./sceneViewMessages";
import {wakingProjectWorldHost} from "./wakingProjectWorldHost";

const OK_STATUS = 200;
const BODY_TEXT = "answer";
const STREAMED_BYTE = 7;
const NO_ENTITIES = 0;
const HEARD_MESSAGE = {type: "heard"};
const WAKES_AFTER_ANSWER = 1;
const WAKES_AFTER_TEXT = 2;
const WAKES_AFTER_STREAMED_READ = 4;
const WAKES_AFTER_MESSAGE_AND_ERROR = 2;
const NO_WAKES = 0;
const WAKES_FOR_THE_FIRST_ANSWER = 1;
const WAKES_FOR_TWO_DIFFERENT_INFOS = 2;
const WAKES_FOR_THE_FIRST_FRAME = 1;
const WAKES_FOR_TWO_DIFFERENT_ANSWERS_AND_AN_EVENT = 3;
const FIRST_REQUEST_ID = 1;
const SECOND_REQUEST_ID = 2;
const THIRD_REQUEST_ID = 3;
const FOURTH_REQUEST_ID = 4;
const FIRST_PRESENTED_FRAMES = 10;
const SECOND_PRESENTED_FRAMES = 11;
const MOVED_CAMERA_X = 5;
const LIST_REQUEST = {op: "listEntities"};
const LISTED = {entities: []};
const LISTED_AFTER_SPAWN = {entities: [{entity: 1}]};

function sceneFrameMessage(presentedFrames: number, cameraX: number): unknown {
    return {type: SCENE_VIEW_MESSAGE_TYPE, view: "scene", kind: "pixelFrame", frame: {}, info: {view: "scene", camera: {x: cameraX}, presentedFrames}};
}

function repeatedSceneFrameMessage(presentedFrames: number, cameraX: number): unknown {
    return {type: SCENE_VIEW_MESSAGE_TYPE, view: "scene", kind: "repeatedFrame", info: {view: "scene", camera: {x: cameraX}, presentedFrames}};
}

function editorAnswer(requestId: number, result: unknown): unknown {
    return {type: EDITOR_MESSAGE_TYPE, requestId, ok: true, result};
}

function fetchAnswering(): HttpFetch & StreamingFetch {
    const answer = async () => ({
        ok: true,
        status: OK_STATUS,
        text: async () => BODY_TEXT,
        arrayBuffer: async () => new ArrayBuffer(0),
        body: {getReader: () => ({read: async () => ({done: false, value: new Uint8Array([STREAMED_BYTE])})})},
    });
    return answer as HttpFetch & StreamingFetch;
}

function hostWithWorkers(spawned: FakeProjectWorker[]): ProjectWorldHost {
    return {
        fetch: fetchAnswering(),
        spawnWorker: url => {
            const worker = new FakeProjectWorker(url, NO_ENTITIES);
            spawned.push(worker);
            return worker;
        },
        createCanvas: () => {
            throw new Error("no canvas in this test");
        },
    };
}

describe("wakingProjectWorldHost (wakes the editor app's world for project server and worker traffic)", () => {
    test("a fetch answer, its text and each streamed read wake the world, and the answer is passed on unchanged", async () => {
        let wakes = 0;
        const host = wakingProjectWorldHost(hostWithWorkers([]), () => wakes++);
        const response = await host.fetch("/api");
        const wokenByAnswer = wakes;
        const text = await response.text();
        const wokenByText = wakes;
        const read = await (host.fetch as StreamingFetch)("/events", {}).then(streamed => streamed.body!.getReader().read());
        expect([wokenByAnswer, text, wokenByText, Array.from(read.value!), response.status]).toEqual([WAKES_AFTER_ANSWER, BODY_TEXT, WAKES_AFTER_TEXT, [STREAMED_BYTE], OK_STATUS]);
        expect(wakes).toBe(WAKES_AFTER_STREAMED_READ);
    });

    test("a spawned worker's messages and errors wake the world, and its listeners hear them", () => {
        let wakes = 0;
        const spawned: FakeProjectWorker[] = [];
        const worker = wakingProjectWorldHost(hostWithWorkers(spawned), () => wakes++).spawnWorker("worker.js");
        const heard: unknown[] = [];
        worker.addEventListener("message", event => heard.push(event.data));
        worker.addEventListener("error", event => heard.push(event.message));
        spawned[0].send(HEARD_MESSAGE);
        spawned[0].fail("broken");
        worker.postMessage(HEARD_MESSAGE);
        expect([heard, wakes, spawned[0].posted]).toEqual([[HEARD_MESSAGE, "broken"], WAKES_AFTER_MESSAGE_AND_ERROR, [HEARD_MESSAGE]]);
    });

    test("frames do not wake the world, and a scene view frame wakes it only when its info changed apart from the presented frame count", () => {
        let wakes = 0;
        const spawned: FakeProjectWorker[] = [];
        wakingProjectWorldHost(hostWithWorkers(spawned), () => wakes++).spawnWorker("worker.js");
        spawned[0].send({type: "pixelFrame", frame: {}});
        const wokenByGameFrame = wakes;
        spawned[0].send(sceneFrameMessage(FIRST_PRESENTED_FRAMES, 0));
        spawned[0].send(sceneFrameMessage(SECOND_PRESENTED_FRAMES, 0));
        spawned[0].send(sceneFrameMessage(SECOND_PRESENTED_FRAMES, MOVED_CAMERA_X));
        expect([wokenByGameFrame, wakes]).toEqual([NO_WAKES, WAKES_FOR_TWO_DIFFERENT_INFOS]);
    });

    test("a repeated scene view frame wakes the world only when the view info it carries changed", () => {
        let wakes = 0;
        const spawned: FakeProjectWorker[] = [];
        wakingProjectWorldHost(hostWithWorkers(spawned), () => wakes++).spawnWorker("worker.js");
        spawned[0].send(sceneFrameMessage(FIRST_PRESENTED_FRAMES, 0));
        spawned[0].send(repeatedSceneFrameMessage(FIRST_PRESENTED_FRAMES, 0));
        const wokenBySameInfo = wakes;
        spawned[0].send(repeatedSceneFrameMessage(FIRST_PRESENTED_FRAMES, MOVED_CAMERA_X));
        expect([wokenBySameInfo, wakes]).toEqual([WAKES_FOR_THE_FIRST_FRAME, WAKES_FOR_TWO_DIFFERENT_INFOS]);
    });

    test("an editor answer that repeats the last answer to the same request does not wake the world, while a changed answer and an event do", () => {
        let wakes = 0;
        const spawned: FakeProjectWorker[] = [];
        const worker = wakingProjectWorldHost(hostWithWorkers(spawned), () => wakes++).spawnWorker("worker.js");
        const answer = (requestId: number, result: unknown): void => {
            worker.postMessage({type: EDITOR_MESSAGE_TYPE, requestId, request: LIST_REQUEST});
            spawned[0].send(editorAnswer(requestId, result));
        };
        answer(FIRST_REQUEST_ID, LISTED);
        answer(SECOND_REQUEST_ID, LISTED);
        const wokenByRepeat = wakes;
        answer(THIRD_REQUEST_ID, LISTED_AFTER_SPAWN);
        answer(FOURTH_REQUEST_ID, LISTED_AFTER_SPAWN);
        spawned[0].send({type: EDITOR_MESSAGE_TYPE, event: {kind: "modeChanged", mode: "play"}});
        expect([wokenByRepeat, wakes]).toEqual([WAKES_FOR_THE_FIRST_ANSWER, WAKES_FOR_TWO_DIFFERENT_ANSWERS_AND_AN_EVENT]);
    });
});
