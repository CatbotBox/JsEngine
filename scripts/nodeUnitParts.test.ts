import {describe, expect, test} from "../src/engine/testing/harness";
import {countsOf, filesOfPart, partCountFor, partsAtOnceOn, problemOf, summaryLines, totalOf, withoutSummary} from "./nodeUnitParts";

const GIGABYTE = 1024 ** 3;
const FILES = Array.from({length: 964}, (_, index) => `file ${index}`);
const REPORT = "ok 1 - a suite\n1..1\n# tests 5\n# suites 1\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 12.5\n";
const ENDED = {exitCode: 0, signal: null};

describe("the parts of the unit tests on node", () => {
    test("hold every file exactly once", () => {
        const count = partCountFor(FILES.length), parts = Array.from({length: count}, (_, part) => filesOfPart(FILES, part, count));
        expect(count > 1).toBe(true);
        expect(parts.flat().sort()).toEqual([...FILES].sort());
    });

    test("run four at once at most, and fewer with few cores or little memory", () => {
        const atOnce = (cores: number, gigabytes: number): number => partsAtOnceOn({cores, memoryBytes: gigabytes * GIGABYTE});
        expect([atOnce(32, 64), atOnce(4, 64), atOnce(32, 7), atOnce(1, 2)]).toEqual([4, 2, 2, 1]);
    });

    test("fail when a test fails, when one crashes and when one reports nothing, whatever its exit code says", () => {
        expect(problemOf({...ENDED, output: REPORT})).toBe(undefined);
        const unfinished = "ok 1 - a suite\n";
        const broken = [{...ENDED, output: REPORT.replace("# fail 0", "# fail 1")}, {...ENDED, output: REPORT.replace("# cancelled 0", "# cancelled 1")}, {output: REPORT, exitCode: 1, signal: null}, {output: REPORT, exitCode: null, signal: "SIGABRT"}, {...ENDED, output: unfinished}];
        expect(broken.filter(outcome => problemOf(outcome) === undefined)).toEqual([]);
    });

    test("are summed up in the lines of a single run", () => {
        expect(summaryLines(totalOf([countsOf(REPORT), countsOf(REPORT)]), 20)).toEqual(["# tests 10", "# suites 2", "# pass 8", "# fail 0", "# cancelled 0", "# skipped 2", "# todo 0", "# duration_ms 20"]);
        expect(withoutSummary(REPORT)).toBe("ok 1 - a suite\n1..1\n");
    });
});
