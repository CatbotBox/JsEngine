import {describe, expect, test} from "../testing/harness";
import {LaunchParameters} from "./launchParameters";

describe("LaunchParameters", () => {
    test("a query gives each named parameter its decoded value, the first one when a name repeats", () => {
        const parameters = LaunchParameters.fromQuery("?project=demo%2F2d&backend=pixels&project=demo/3d&empty=");
        expect(parameters.get("project")).toBe("demo/2d");
        expect(parameters.get("backend")).toBe("pixels");
        expect(parameters.get("empty")).toBe("");
        expect(parameters.get("missing")).toBe(undefined);
    });

    test("no query and the default constructor have no parameters", () => {
        expect(LaunchParameters.fromQuery("").get("project")).toBe(undefined);
        expect(new LaunchParameters().get("project")).toBe(undefined);
        expect(new LaunchParameters(new Map([["project", "demo/widgets"]])).get("project")).toBe("demo/widgets");
    });
});
