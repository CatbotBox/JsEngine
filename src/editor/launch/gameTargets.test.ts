import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import {menuItemsOf} from "../page/commandMenus";
import {CommandRegistry} from "../model/commandRegistry";
import {registerGameTargetCommand} from "../model/gameTargetCommand";
import {PREFERRED_GAME_TARGET, projectGameTarget} from "../model/gameTargetNames";
import type {MenuAction, MenuItem, MenuSubmenu} from "../page/popupMenu";
import {addressKeepingBackendOverride, backendOverrideFromQuery, chooseGameTarget, webGpuAvailability, webGpuTargetProblem} from "./gameTargets";

const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WEB_CELLS: GameTarget = {target: "web", backend: "cells"};
const WEB_PIXELS: GameTarget = {target: "web", backend: "pixels"};
const WINDOW_PIXELS: GameTarget = {target: "window", backend: "pixels"};
const WINDOW_GPU: GameTarget = {target: "window", backend: "gpu"};
const USABLE = webGpuAvailability(true);
const UNUSABLE = webGpuAvailability(false);
const NO_QUERY = "";

function named(items: readonly MenuItem[], label: string): MenuAction | MenuSubmenu {
    const found = items.find(item => typeof item !== "string" && item.label === label);
    if (found === undefined || typeof found === "string") throw new Error(`no menu item ${label}`);
    return found;
}

function action(items: readonly MenuItem[], ...path: readonly string[]): MenuAction {
    let current = named(items, path[0]);
    for (const label of path.slice(1)) {
        if (!("items" in current)) throw new Error(`${current.label} is not a submenu`);
        current = named(current.items, label);
    }
    if ("items" in current) throw new Error(`${current.label} is a submenu`);
    return current;
}

describe("game target choice", () => {
    test("with nothing remembered the editor prefers WebGPU on the web target and falls back to pixels quietly", () => {
        expect(chooseGameTarget(undefined, NO_QUERY, USABLE)).toEqual({gameTarget: PREFERRED_GAME_TARGET});
        expect(chooseGameTarget(undefined, NO_QUERY, UNUSABLE)).toEqual({gameTarget: WEB_PIXELS});
    });

    test("the remembered target wins; a remembered WebGPU target that is unusable keeps its target on pixels and says why", () => {
        expect(chooseGameTarget(TERMINAL, NO_QUERY, USABLE)).toEqual({gameTarget: TERMINAL});
        const fallback = chooseGameTarget(WINDOW_GPU, NO_QUERY, UNUSABLE);
        expect(fallback.gameTarget).toEqual(WINDOW_PIXELS);
        expect(fallback.fallbackReason).toBe(UNUSABLE.unusableReason);
        expect(UNUSABLE.unusableReason.includes("WebGPU")).toBe(true);
    });

    test("a project's preferred target is used when nothing is remembered", () => {
        expect(chooseGameTarget(undefined, NO_QUERY, USABLE, projectGameTarget({terminal: {}}))).toEqual({gameTarget: TERMINAL});
        expect(chooseGameTarget(WEB_PIXELS, NO_QUERY, USABLE, TERMINAL)).toEqual({gameTarget: WEB_PIXELS});
        expect(chooseGameTarget(undefined, NO_QUERY, UNUSABLE, WINDOW_GPU)).toEqual({gameTarget: WINDOW_PIXELS});
    });

    test("?backend= overrides the remembered target with that backend on the web target; an unknown value is ignored", () => {
        expect(backendOverrideFromQuery("?backend=cells")).toBe("cells");
        expect(backendOverrideFromQuery("?backend=vulkan")).toBeUndefined();
        expect(chooseGameTarget(TERMINAL, "?backend=cells", USABLE)).toEqual({gameTarget: WEB_CELLS});
        expect(chooseGameTarget(TERMINAL, "?backend=vulkan", USABLE)).toEqual({gameTarget: TERMINAL});
        expect(chooseGameTarget(TERMINAL, "?backend=gpu", UNUSABLE)).toEqual({gameTarget: WEB_PIXELS, fallbackReason: UNUSABLE.unusableReason});
    });

    test("closing a project returns to the start screen with the ?backend= override kept and every other parameter dropped", () => {
        expect(addressKeepingBackendOverride("/editor/", "?project=demo%2F3d&backend=cells")).toBe("/editor/?backend=cells");
        expect(addressKeepingBackendOverride("/editor/", "?project=demo%2F3d&backend=vulkan")).toBe("/editor/");
        expect(addressKeepingBackendOverride("/editor/", NO_QUERY)).toBe("/editor/");
    });
});

describe("the DOM editor's game target menu", () => {
    test("WebGPU items are disabled with the reason WebGPU is unusable, the others stay enabled", () => {
        const registry = new CommandRegistry();
        const {menuEntries} = registerGameTargetCommand(registry, {current: () => WEB_PIXELS, switchProblem: () => undefined, targetProblem: webGpuTargetProblem(UNUSABLE), choose: () => undefined});
        const items = menuItemsOf(menuEntries);
        for (const path of [["Web", "WebGPU"], ["Window", "WebGPU"]]) {
            const item = action(items, ...path);
            expect([item.disabled, item.title]).toEqual([true, UNUSABLE.unusableReason]);
        }
        expect([action(items, "Web", "Cells").disabled, action(items, "Terminal").disabled]).toEqual([false, false]);
    });
});
