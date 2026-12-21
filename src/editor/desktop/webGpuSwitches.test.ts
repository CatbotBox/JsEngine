import {describe, expect, test} from "../../engine/testing/harness";
import {webGpuSwitchesFor} from "./webGpuSwitches";

describe("webGpuSwitchesFor", () => {
    test("turns on WebGPU through ANGLE on Vulkan without the Vulkan display surface on Linux", () => {
        expect(webGpuSwitchesFor("linux")).toEqual([
            {name: "enable-unsafe-webgpu"},
            {name: "use-angle", value: "vulkan"},
            {name: "enable-features", value: "Vulkan"},
            {name: "disable-vulkan-surface"},
        ]);
    });

    test("adds nothing on Windows and macOS", () => {
        expect(webGpuSwitchesFor("win32")).toEqual([]);
        expect(webGpuSwitchesFor("darwin")).toEqual([]);
    });
});
