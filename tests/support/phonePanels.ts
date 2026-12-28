import type {DebugWorld} from "../../src/engine/core";
import {expect} from "./integrationReport";
import type {PhoneScreen} from "./phoneScreens";
import {cutTexts, panelArea, problemsBesideCoveredEdges, uncoveredArea} from "./uiPanels";
import type {ScreenUnits} from "./uiPanels";
import {wrongButtonsUnderFinger} from "./uiPointer";

const BOTH_SIDES = 2;
const FRAME_TOLERANCE_UNITS = 0.01;
const NO_PROBLEMS = "";
const NO_RIM: ScreenUnits = {columns: 0, rows: 0};

export interface PhonePanel {
    readonly world: DebugWorld;
    readonly panel: string;
    readonly phone: PhoneScreen;
    readonly screen: ScreenUnits;
    readonly rim?: ScreenUnits;
    readonly step: () => unknown;
}

export async function expectClearOnPhone({world, panel, phone, screen, rim = NO_RIM, step}: PhonePanel, what: string): Promise<void> {
    const area = panelArea(world, panel), free = uncoveredArea(world, screen), rowPx = phone.heightPx / screen.rows, height = area.height + rim.rows * BOTH_SIDES, top = area.y - rim.rows;
    const spare = Math.min(top - free.y, free.y + free.height - top - height, area.x - rim.columns - free.x, free.x + free.width - area.x - area.width - rim.columns);
    const problems = problemsBesideCoveredEdges(world, panel, screen), cut = cutTexts(world, panel), rows = `${(height * rowPx).toFixed()} of ${(free.height * rowPx).toFixed()} px, from ${(top * rowPx).toFixed(1)} to ${((top + height) * rowPx).toFixed(1)}`;
    expect(problems === NO_PROBLEMS && spare >= -FRAME_TOLERANCE_UNITS, `${what} and its frame stay clear of the covered edges (${rows}; ${problems})`);
    expect(cut.length === 0, `${what} shows every text whole (${cut.join("; ")})`);
    const wrong = await wrongButtonsUnderFinger(world, panel, step);
    expect(wrong.length === 0, `a finger presses the button it is on in ${what} (${wrong.join("; ")})`);
}
