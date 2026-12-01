import {describe, expect, test} from "../../engine/testing/harness";
import {pixelCanvasDisplayOptionsFromQuery} from "./pixelCanvasDisplay";

describe("world worker protocol", () => {
    test("a project's pixel scale applies when ?scale= names none, and ?scale= still wins", () => {
        const projectScale = 3;
        expect(pixelCanvasDisplayOptionsFromQuery("", projectScale).devicePixelsPerFramebufferPixel).toBe(projectScale);
        expect(pixelCanvasDisplayOptionsFromQuery("?scale=big", projectScale).devicePixelsPerFramebufferPixel).toBe(projectScale);
        expect(pixelCanvasDisplayOptionsFromQuery("?scale=2", projectScale).devicePixelsPerFramebufferPixel).toBe(2);
        expect(pixelCanvasDisplayOptionsFromQuery("").devicePixelsPerFramebufferPixel).toBeUndefined();
    });
});
