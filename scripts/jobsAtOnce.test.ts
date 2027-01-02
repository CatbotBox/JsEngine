import {writeFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../src/engine/testing/harness";
import {inTemporaryFolder} from "../tests/support/temporaryFolder";
import {positiveWholeNumberIn} from "./heavyJobQueue";
import {jobsAtOnceOn} from "./jobsAtOnce";

const GIGABYTE = 1024 ** 3;

describe("jobs at once", () => {
    test("are four at most, and fewer with few cores or little memory", () => {
        const atOnce = (cores: number, gigabytes: number): number => jobsAtOnceOn({cores, memoryBytes: gigabytes * GIGABYTE});
        expect([atOnce(32, 64), atOnce(4, 64), atOnce(32, 7), atOnce(1, 2)]).toEqual([4, 2, 2, 1]);
    });

    test("are no more than the machine's own limit", () => {
        const atOnce = (mostJobsOrNone: number): number => jobsAtOnceOn({cores: 32, memoryBytes: 64 * GIGABYTE, mostJobsOrNone});
        expect([atOnce(1), atOnce(3), atOnce(9)]).toEqual([1, 3, 4]);
    });

    test("have no limit of the machine's own without a file that holds a whole number", async () => {
        await inTemporaryFolder("jsengine-jobs-at-once-", async folder => {
            const file = join(folder, "mostJobsAtOnce"), limitWith = (text: string): number | undefined => {
                writeFileSync(file, text);
                return positiveWholeNumberIn(file);
            };
            expect([positiveWholeNumberIn(file), limitWith("1\n"), limitWith("0"), limitWith("many"), limitWith("")]).toEqual([undefined, 1, undefined, undefined, undefined]);
        });
    });
});
