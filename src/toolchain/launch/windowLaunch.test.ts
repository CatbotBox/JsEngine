import {describe, expect, test} from "../../engine/testing/harness";
import {EXIT_USAGE, parseOptions} from "../cliArguments";
import {cliErrorOf} from "../testing/cliFailures";
import {DEVICE_PIXEL_RATIO_OPTION, devicePixelRatioOf} from "./windowLaunch";

const OPTIONS = {"device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION} as const;

function ratioOf(args: readonly string[]): string | undefined {
    return devicePixelRatioOf(parseOptions("run", args, OPTIONS));
}

describe("--device-pixel-ratio", () => {
    test("passes a ratio above 0 through as written and is absent when not given", () => {
        expect(ratioOf(["--device-pixel-ratio", "2.5"])).toBe("2.5");
        expect(ratioOf(["--device-pixel-ratio=1"])).toBe("1");
        expect(ratioOf([])).toBeUndefined();
    });

    test("refuses zero, negatives and text", () => {
        for (const ratio of ["0", "-1", "big"]) {
            const {exitCode, message} = cliErrorOf(() => ratioOf([`--device-pixel-ratio=${ratio}`]));
            expect(exitCode).toBe(EXIT_USAGE);
            expect(message).toBe(`--device-pixel-ratio must be a number above 0; got "${ratio}"`);
        }
    });
});
