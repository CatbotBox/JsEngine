import {setFlagsFromString} from "v8";
import {runInNewContext} from "vm";

const BLOCKING = true;
const COLLECTIONS = 4;

function garbageCollector(): () => void {
    const {Bun: bun} = globalThis as {Bun?: {gc(blocking: boolean): void}};
    if (bun !== undefined) return () => bun.gc(BLOCKING);
    setFlagsFromString("--expose-gc");
    return runInNewContext("gc") as () => void;
}

const collect = garbageCollector();

export async function collectGarbage(): Promise<void> {
    for (let collection = 0; collection < COLLECTIONS; collection++) {
        await new Promise(done => setTimeout(done));
        collect();
    }
}
