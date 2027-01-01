import {describe, expect, test} from "../../engine/testing/harness";
import {engineCodeWith} from "./engineParts";
import type {UsedEngineNames} from "./engineParts";
import {enginePartsIn} from "./enginePartsReading";

const BUNDLE = [
    "var fill=(e,t)=>{for(var r in t)Object.defineProperty(e,r,{get:t[r],enumerable:!0})};",
    "var core={};fill(core,{App:()=>a,Size:()=>s,twice:()=>d,late:()=>l});",
    "var ui={};fill(ui,{Button:()=>b,core:()=>core});",
    "var h=2,unused=h*3;",
    "function d(a){return a*h}",
    "class a{static made=d(4);size=s.Large}",
    "var s;((t)=>{t[t.Small=0]=\"Small\";t[t.Large=1]=\"Large\"})(s||={});",
    "class b extends a{text=\"button\"}",
    "var l=1;function grow(){l++}",
    "class c{unusedToo=1}",
    "export{core as $engine$core,ui as $engine$ui};",
].join("\n");
const ENTRY_POINTS: ReadonlyMap<string, string> = new Map([["$engine$core", "engine/core"], ["$engine$ui", "engine/ui"]]);
const engine = enginePartsIn(BUNDLE, ENTRY_POINTS);

function run(used: UsedEngineNames, expression: string): unknown {
    return new Function(`${engineCodeWith(engine, used)} return ${expression};`)();
}

function names(...list: readonly string[]): ReadonlySet<string> {
    return new Set(list);
}

describe("the parts of the prebuilt engine", () => {
    test("a game gets what it names with everything that needs", () => {
        expect(run(new Map([["engine/ui", names("Button")]]), "[new $engine$ui.Button().text, new $engine$ui.Button().size]")).toEqual(["button", 1]);
        expect(run(new Map([["engine/core", names("App", "Size")], ["engine/ui", names("Button")]]), "[$engine$core.App.made, $engine$core.Size[1], new $engine$ui.Button() instanceof $engine$core.App]")).toEqual([8, "Large", true]);
    });

    test("and nothing else", () => {
        const code = engineCodeWith(engine, new Map([["engine/core", names("twice")]]));
        expect(["function d(", "var h=2"].map(text => code.includes(text))).toEqual([true, true]);
        expect(["class a", "class b", "class c", "unused", "Large", "fill"].filter(text => code.includes(text))).toEqual([]);
    });

    test("a namespace comes whole, and a name the engine only has as a type is left out", () => {
        expect(run(new Map([["engine/core", "every" as const]]), "Object.keys($engine$core)")).toEqual(["App", "Size", "twice", "late"]);
        expect(run(new Map([["engine/core", names("twice", "AppOptions")]]), "Object.keys($engine$core)")).toEqual(["twice"]);
        expect(run(new Map([["engine/ui", names("core")]]), "$engine$ui.core.twice(3)")).toBe(6);
    });

    test("names of the engine stay out of the game's own code", () => {
        expect(run(new Map([["engine/core", names("App")]]), "typeof a + typeof s")).toBe("undefinedundefined");
    });

    test("a statement that fills nothing always runs, and one that cannot be taken apart is refused", () => {
        const withStart = enginePartsIn(`globalThis.started=1;${BUNDLE}`, ENTRY_POINTS);
        expect(engineCodeWith(withStart, new Map([["engine/core", names("twice")]])).includes("globalThis.started=1;")).toBe(true);
        expect(() => enginePartsIn("for(;;){}", ENTRY_POINTS)).toThrow("cannot be taken apart");
    });
});
