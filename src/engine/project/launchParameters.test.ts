import {expect, test} from "../testing/harness";
import {LaunchParameters} from "./launchParameters";

test("a query gives each named launch parameter its decoded value, the first one when a name repeats", () => {
    const parameters = LaunchParameters.fromQuery("?project=demo%2F2d&backend=pixels&project=demo/3d&empty=");
    expect(["project", "backend", "empty", "missing"].map(name => parameters.get(name))).toEqual(["demo/2d", "pixels", "", undefined]);
    expect([LaunchParameters.fromQuery("").get("project"), new LaunchParameters().get("project")]).toEqual([undefined, undefined]);
});
