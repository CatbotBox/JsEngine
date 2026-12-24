import {expect, test} from "../testing/harness";
import {LaunchParameters} from "./launchParameters";

test("a query gives each named launch parameter its decoded value, the first one when a name repeats", () => {
    const parameters = LaunchParameters.fromQuery("?project=demo%2F2d&backend=pixels&project=demo/3d&empty=");
    expect(["project", "backend", "empty", "missing"].map(name => parameters.get(name))).toEqual(["demo/2d", "pixels", "", undefined]);
    expect([LaunchParameters.fromQuery("").get("project"), new LaunchParameters().get("project")]).toEqual([undefined, undefined]);
});

test("a taken launch parameter is handed out once, and the host is told to forget it", () => {
    const forgotten: string[] = [];
    const parameters = LaunchParameters.fromQuery("?code=AB2C&project=demo", name => forgotten.push(name));
    expect([parameters.take("missing"), parameters.take("code"), parameters.take("code"), parameters.get("code"), parameters.get("project")]).toEqual([undefined, "AB2C", undefined, undefined, "demo"]);
    expect(forgotten).toEqual(["code"]);
});
