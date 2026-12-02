import {describe, expect, test} from "../../engine/testing/harness";
import {CliError, EXIT_USAGE, parseOptions} from "../cliArguments";
import {DEVICE_PIXEL_RATIO_OPTION, devicePixelRatioOf} from "./windowLaunch";

const OPTIONS = {"device-pixel-ratio": DEVICE_PIXEL_RATIO_OPTION} as const;

function ratioOf(args: readonly string[]): string | undefined {
    return devicePixelRatioOf(parseOptions("run", args, OPTIONS));
}

function usageErrorOf(args: readonly string[]): string {
    try {
        ratioOf(args);
    } catch (error) {
        if (error instanceof CliError && error.exitCode === EXIT_USAGE) return error.message;
        throw error;
    }
    throw new Error(`${args.join(" ")} did not fail`);
}

describe("--device-pixel-ratio", () => {
    test("passes a ratio above 0 through as written and is absent when not given", () => {
        expect(ratioOf(["--device-pixel-ratio", "2.5"])).toBe("2.5");
        expect(ratioOf(["--device-pixel-ratio=1"])).toBe("1");
        expect(ratioOf([])).toBeUndefined();
    });

    test("refuses zero, negatives and text", () => {
        for (const ratio of ["0", "-1", "big"]) {
            expect(usageErrorOf([`--device-pixel-ratio=${ratio}`])).toBe(`--device-pixel-ratio must be a number above 0; got "${ratio}"`);
        }
    });
});
