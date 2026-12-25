import {describe, expect, test} from "../src/engine/testing/harness";
import {jobsAtOnceOn} from "./jobsAtOnce";

const GIGABYTE = 1024 ** 3;

describe("jobs at once", () => {
    test("are four at most, and fewer with few cores or little memory", () => {
        const atOnce = (cores: number, gigabytes: number): number => jobsAtOnceOn({cores, memoryBytes: gigabytes * GIGABYTE});
        expect([atOnce(32, 64), atOnce(4, 64), atOnce(32, 7), atOnce(1, 2)]).toEqual([4, 2, 2, 1]);
    });
});
