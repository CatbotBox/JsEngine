import {parseMarkdown} from "../../src/engine/markdown";
import type {MarkdownSpan} from "../../src/engine/markdown";
import {describe, expect, test} from "../../src/engine/testing/harness";
import {codeMarkerOf} from "../../docs/scripts/text/codeMarker";
import {exampleMarkerOf, liveNameOf, liveNameText} from "../../docs/scripts/text/exampleMarker";
import {liveCodeValues, ownersInCode} from "../../docs/scripts/text/liveCode";
import {liveSpansOf} from "../../docs/scripts/text/liveSentence";
import type {LiveSpan} from "../../docs/scripts/text/liveSentence";

const FRICTION = {owner: "PhysicsBody", path: ["friction"]};
const SCRIPT = `const size = 1;

export class Other extends Component {
    public size = 8;
}

export class Flock extends Component {
    public prefab: PrefabAsset | undefined = undefined;
    public size = 24;
    speed: number = -2.5; // fast
    public name = "a = b";
    public isCalm = true;
    public count = START;
    private hidden = 3;

    grow(): void {
        inner = 4;
    }

    public late = 1_000;
}`;

function shownValues(language: string, code: string, ...names: readonly string[]): readonly (readonly [string, string])[] {
    return liveCodeValues(language, code, names.map(liveNameOf)).map(({name, start, end}) => [liveNameText(name), code.slice(start, end)]);
}

function sentence(source: string): readonly LiveSpan[] {
    const [paragraph] = parseMarkdown(source) as readonly {readonly spans: readonly MarkdownSpan[]}[];
    return liveSpansOf(paragraph.spans);
}

describe("example marker", () => {
    test("names a folder, a scene, a shape, drawings and values", () => {
        expect(exampleMarkerOf("example: examples/physics#tower text pixels 3D")).toEqual({folder: "examples/physics", scene: "tower", shape: {width: 5, height: 2}, drawings: ["text", "pixels", "3D"], values: []});
        expect(exampleMarkerOf("example: examples/flock 16:9 Flock.size Afraid.place.1")).toEqual({
            folder: "examples/flock", scene: undefined, shape: {width: 16, height: 9}, drawings: [], values: [{owner: "Flock", path: ["size"]}, {owner: "Afraid", path: ["place", "1"]}],
        });
        expect(exampleMarkerOf("a comment")).toBeUndefined();
        expect(() => exampleMarkerOf("example: examples/flock size")).toThrow("\"size\" is not written Component.field");
    });
});

describe("code marker", () => {
    test("names a file, a part, keys and live values", () => {
        expect(codeMarkerOf("code: a/b.json#/entities/0 keys: PhysicsBody Velocity live: PhysicsBody.friction")).toEqual({
            file: "a/b.json", part: "/entities/0", keys: ["PhysicsBody", "Velocity"], live: [FRICTION],
        });
        expect(codeMarkerOf("code: a.ts#One, Two\nlive: PhysicsBody.friction")).toEqual({file: "a.ts", part: "One, Two", keys: [], live: [FRICTION]});
        expect(codeMarkerOf("code: a.ts")).toEqual({file: "a.ts", part: undefined, keys: [], live: []});
        expect(codeMarkerOf("a note: with a colon")).toBeUndefined();
        expect(() => codeMarkerOf("code: a.ts live: friction")).toThrow("\"friction\" is not written Component.field");
    });
});

describe("live values in code", () => {
    test("JSON values are found under their component, also inside objects and lists", () => {
        const code = JSON.stringify({Name: {text: "friction: {1}, \"2\""}, PhysicsBody: {friction: 0.6, motionType: "Dynamic", canSleep: false, shape: null, point: [1, -9.81, [5]], inner: {friction: 7}}}, null, 2);
        expect(shownValues("json", code, "PhysicsBody.inner.friction", "PhysicsBody.friction", "PhysicsBody.motionType", "PhysicsBody.canSleep", "PhysicsBody.point.1", "PhysicsBody.point.2.0")).toEqual([
            ["PhysicsBody.inner.friction", "7"], ["PhysicsBody.friction", "0.6"], ["PhysicsBody.motionType", "Dynamic"], ["PhysicsBody.canSleep", "false"], ["PhysicsBody.point.1", "-9.81"], ["PhysicsBody.point.2.0", "5"],
        ]);
        expect(shownValues("json", code, "PhysicsBody.shape", "PhysicsBody.point", "PhysicsBody.missing", "Other.friction")).toEqual([]);
        expect(ownersInCode("json", code)).toEqual(["Name", "PhysicsBody"]);
    });

    test("unfinished JSON ends the walk", () => {
        expect(shownValues("json", "{\"PhysicsBody\": {\"friction\": 0.6", "PhysicsBody.friction")).toEqual([["PhysicsBody.friction", "0.6"]]);
        expect([ownersInCode("json", ""), ownersInCode("json", "[1]"), ownersInCode("ts", SCRIPT)]).toEqual([[], [], []]);
    });

    test("TypeScript values are the initial values of the fields of that class", () => {
        expect(shownValues("ts", SCRIPT, "Flock.size", "Flock.speed", "Flock.name", "Flock.isCalm", "Flock.late", "Other.size")).toEqual([
            ["Flock.size", "24"], ["Flock.speed", "-2.5"], ["Flock.name", "a = b"], ["Flock.isCalm", "true"], ["Flock.late", "1_000"], ["Other.size", "8"],
        ]);
        expect(shownValues("ts", SCRIPT, "Flock.prefab", "Flock.count", "Flock.hidden", "Flock.inner", "Other.speed", "Flock.size.1", "Missing.size")).toEqual([]);
        expect(shownValues("sh", SCRIPT, "Flock.size")).toEqual([]);
    });
});

describe("live values in sentences", () => {
    test("a number or code directly before the comment becomes a value", () => {
        expect(sentence("At 0.6<!-- live: PhysicsBody.friction --> they stay<!-- a note -->.")).toEqual([
            {kind: "text", text: "At "}, {kind: "value", text: "0.6", name: FRICTION}, {kind: "text", text: " they stay"}, {kind: "text", text: "."},
        ]);
        expect(sentence("`-9.81`<!-- live: PhysicsBody.friction --> down")).toEqual([{kind: "value", text: "-9.81", name: FRICTION}, {kind: "text", text: " down"}]);
    });

    test("bold words directly before the comment become a press", () => {
        expect(sentence("or **throw a ball**<!-- press: throwBall -->.")).toEqual([
            {kind: "text", text: "or "}, {kind: "press", text: "throw a ball", action: "throwBall"}, {kind: "text", text: "."},
        ]);
    });

    test("anything else before the comment stays as it is", () => {
        expect(sentence("some words<!-- live: PhysicsBody.friction --> v0.6x<!-- press: throwBall -->")).toEqual([{kind: "text", text: "some words"}, {kind: "text", text: " v0.6x"}]);
    });
});
