import {Entity} from "../src/engine/core/entity";
import {bench} from "./microBench";

const MIN_CHILD_ITERS = 20_000;
const CHILD_VISITS_PER_SAMPLE = 2_000_000;

class ArrayChildren {
    private readonly _children: Entity[] = [];
    public get children(): readonly Entity[] { return this._children; }
    public add(e: Entity): void { if (this._children.indexOf(e) < 0) this._children.push(e); }
    public has(e: Entity): boolean { return this._children.indexOf(e) >= 0; }
    public remove(e: Entity): void {
        const i = this._children.indexOf(e);
        if (i < 0) return;
        const last = this._children.length - 1;
        this._children[i] = this._children[last];
        this._children.length = last;
    }
}

let sink = 0;

function childrenBench() {
    console.log("\nA. Children: Set<Entity> vs dense array");
    console.log("   workload per iter = iterate every child (both sync systems do this each");
    console.log("   frame) + one membership test per child (HierarchySyncSystem does this).\n");

    for (const n of [2, 4, 8, 32, 128]) {
        const ents: Entity[] = [];
        for (let i = 0; i < n; i++) ents.push((i + 1) as unknown as Entity);

        const asSet = new Set(ents);
        const asArr = new ArrayChildren();
        for (const e of ents) asArr.add(e);

        const iters = Math.max(MIN_CHILD_ITERS, CHILD_VISITS_PER_SAMPLE / n | 0);
        console.log(` n=${n}`);
        const s = bench("Set: forEach + has", iters, () => {
            asSet.forEach(c => { if (asSet.has(c)) sink++; });
        });
        const a = bench("array: for + indexOf", iters, () => {
            const cs = asArr.children;
            for (let i = 0; i < cs.length; i++) { if (asArr.has(cs[i])) sink++; }
        });
        const aIter = bench("array: for, no membership", iters, () => {
            const cs = asArr.children;
            for (let i = 0; i < cs.length; i++) sink += cs[i] === undefined ? 1 : 0;
        });
        const sIter = bench("Set: forEach, no membership", iters, () => {
            asSet.forEach(c => { sink += c === undefined ? 1 : 0; });
        });
        console.log("   -> with membership: " + (s / a).toFixed(2) + "x  |  iterate only: " +
            (sIter / aIter).toFixed(2) + "x  (>1 means array wins)\n");
    }
}

childrenBench();
console.log("sink=" + sink);
