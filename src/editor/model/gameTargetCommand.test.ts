import {describe, expect, test} from "../../engine/testing/harness";
import type {GameTarget} from "../project/editorSettings";
import type {CommandMenuEntry, MenuEntry, SubmenuEntry} from "./commandMenuEntries";
import {filterPaletteEntries, paletteEntries} from "./commandPaletteEntries";
import {CommandRegistry} from "./commandRegistry";
import {registerGameTargetCommand} from "./gameTargetCommand";
import type {GameTargetCommandOptions} from "./gameTargetCommand";

const TERMINAL: GameTarget = {target: "terminal", backend: "cells"};
const WEB_PIXELS: GameTarget = {target: "web", backend: "pixels"};
const WEB_GPU: GameTarget = {target: "web", backend: "gpu"};
const WINDOW_GPU: GameTarget = {target: "window", backend: "gpu"};
const NO_GPU = "WebGPU is not available here";
const NO_SERVER = "needs the dev server";
const NO_PROBLEM = undefined;

interface Menu {
    readonly entries: readonly MenuEntry[];
    readonly chosen: GameTarget[];
    readonly registry: CommandRegistry;
}

function menu(options: Partial<GameTargetCommandOptions> = {}): Menu {
    const chosen: GameTarget[] = [];
    const registry = new CommandRegistry();
    const {menuEntries} = registerGameTargetCommand(registry, {
        current: () => WEB_PIXELS,
        switchProblem: () => NO_PROBLEM,
        targetProblem: () => NO_PROBLEM,
        choose: gameTarget => chosen.push(gameTarget),
        ...options,
    });
    return {entries: menuEntries, chosen, registry};
}

function labelOf(entry: MenuEntry): string {
    if (typeof entry === "string") return entry;
    return entry.kind === "submenu" ? entry.label : entry.label ?? entry.state().label;
}

function named(entries: readonly MenuEntry[], label: string): CommandMenuEntry | SubmenuEntry {
    const found = entries.find(entry => labelOf(entry) === label);
    if (found === undefined || typeof found === "string") throw new Error(`no menu entry ${label}`);
    return found;
}

function item(entries: readonly MenuEntry[], ...path: readonly string[]): CommandMenuEntry {
    let current = named(entries, path[0]);
    for (const label of path.slice(1)) {
        if (current.kind !== "submenu") throw new Error(`${label} is under a command`);
        current = named(current.entries, label);
    }
    if (current.kind === "submenu") throw new Error(`${current.label} is a submenu`);
    return current;
}

function submenu(entries: readonly MenuEntry[], label: string): SubmenuEntry {
    const found = named(entries, label);
    if (found.kind !== "submenu") throw new Error(`${label} is not a submenu`);
    return found;
}

describe("game target command (shared by both editors)", () => {
    test("Terminal is one entry, Web and Window are submenus of their backends, and the current target is checked", () => {
        const {entries} = menu({current: () => WEB_GPU});
        expect(entries.map(labelOf)).toEqual(["Terminal", "Web", "Window"]);
        expect(submenu(entries, "Web").entries.map(labelOf)).toEqual(["Cells", "Pixels", "WebGPU"]);
        expect(submenu(entries, "Window").entries.map(labelOf)).toEqual(["Pixels", "WebGPU"]);
        expect([submenu(entries, "Web").checked?.(), submenu(entries, "Window").checked?.(), item(entries, "Terminal").state().checked]).toEqual([true, false, false]);
        expect([item(entries, "Web", "WebGPU").state().checked, item(entries, "Web", "Pixels").state().checked]).toEqual([true, false]);
    });

    test("each entry carries the index of its target among the command's choices", () => {
        const {entries} = menu();
        expect([item(entries, "Terminal").choiceIndex, item(entries, "Web", "Pixels").choiceIndex, item(entries, "Window", "WebGPU").choiceIndex]).toEqual([0, 2, 5]);
    });

    test("choosing an entry hands its target over", () => {
        const {entries, chosen} = menu();
        item(entries, "Terminal").run();
        item(entries, "Window", "WebGPU").run();
        expect(chosen).toEqual([TERMINAL, WINDOW_GPU]);
    });

    test("a target the host cannot run is disabled with the host's reason; a switch problem disables every other target, never the current one", () => {
        const gpuless = menu({targetProblem: gameTarget => gameTarget.backend === "gpu" ? NO_GPU : NO_PROBLEM});
        expect([item(gpuless.entries, "Web", "WebGPU").state().enabled, item(gpuless.entries, "Web", "WebGPU").state().reason]).toEqual([false, NO_GPU]);
        expect(item(gpuless.entries, "Web", "Cells").state().enabled).toBe(true);
        const serverless = menu({switchProblem: () => NO_SERVER});
        expect([item(serverless.entries, "Terminal").state().enabled, item(serverless.entries, "Terminal").state().reason]).toEqual([false, NO_SERVER]);
        expect(item(serverless.entries, "Web", "Pixels").state().enabled).toBe(true);
    });

    test("with no current target nothing is checked and every target carries the switch problem", () => {
        const {entries} = menu({current: () => undefined, switchProblem: () => NO_SERVER});
        expect([submenu(entries, "Web").checked?.(), item(entries, "Web", "Pixels").state().checked, item(entries, "Web", "Pixels").state().reason]).toEqual([false, false, NO_SERVER]);
    });

    test("the palette lists every target by name under Target, with the unavailable ones disabled", () => {
        const {registry} = menu({targetProblem: gameTarget => gameTarget.backend === "gpu" ? NO_GPU : NO_PROBLEM});
        const palette = paletteEntries(registry.all());
        expect(palette.map(entry => `${entry.category}: ${entry.label}`)).toEqual([
            "Target: Terminal", "Target: Web (Cells)", "Target: Web (Pixels)", "Target: Web (WebGPU)", "Target: Window (Pixels)", "Target: Window (WebGPU)",
        ]);
        expect(filterPaletteEntries(palette, "webgpu").map(entry => [entry.label, entry.enabled])).toEqual([["Web (WebGPU)", false], ["Window (WebGPU)", false]]);
    });

    test("the entries read the current target when they are shown, so a switch shows on the next open", () => {
        let current = WEB_PIXELS;
        const {entries} = menu({current: () => current});
        current = TERMINAL;
        expect([item(entries, "Terminal").state().checked, item(entries, "Web", "Pixels").state().checked, submenu(entries, "Web").checked?.()]).toEqual([true, false, false]);
    });
});
