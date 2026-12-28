import {describe, expect, test} from "../../engine/testing/harness";
import {UI_POINTER_SHAPES} from "../../engine/ui/input/uiPointerShape";
import type {CellArea} from "./cellArea";
import {caretClientRect, CSS_CURSOR_OF_SHAPE, DomUiHost} from "./domUiHost";
import {FakeDomTarget} from "./testing/fakeDomTarget";

const AREA: CellArea = {left: 10, top: 20, width: 800, height: 400, columns: 80, rows: 20};
const CARET = {x: 4, y: 2, width: 1, height: 1};

class FakePage extends FakeDomTarget {
    public activeElement: unknown = undefined;
    public readonly events: string[] = [];
    public readonly textArea = {value: "", style: {}, ownerDocument: this, setAttribute: () => undefined, remove: () => undefined, focus: () => this.focus(this.textArea)};
    public readonly container = Object.assign(new FakeDomTarget(), {ownerDocument: this, append: () => undefined});
    public readonly canvas = {focus: () => this.focus(this.canvas)};
    public readonly host = new DomUiHost(this.container as never, {cellArea: () => AREA, focus: this.canvas.focus, setCursor: () => undefined});
    private composed = "";

    public constructor() {
        super();
        this.container.descendants.add(this.canvas).add(this.textArea);
        this.container.addEventListener("compositionend", ({data}: {data: string}) => void this.events.push(`composed ${data}`));
        this.activeElement = this.canvas;
        this.host.setTextInput(CARET);
    }

    public createElement(): object {
        return this.textArea;
    }

    public compose(text: string): void {
        this.composed = text;
        this.textArea.value = text;
        this.container.dispatch("compositionstart");
    }

    public press(): void {
        this.dispatch("pointerdown");
        this.events.push("pressed");
    }

    private focus(element: unknown): void {
        const committed = this.activeElement === this.textArea ? this.composed : "";
        this.activeElement = element;
        this.composed = "";
        if (committed !== "") this.container.dispatch("compositionend", {data: committed});
        this.container.dispatch("focusin", {target: element});
    }
}

test("a press ends a composition before the press arrives, and typing goes on in the text area; with none under way it changes nothing", () => {
    const page = new FakePage();
    page.press();
    page.compose("Zoë");
    page.press();
    page.press();
    expect(page.events).toEqual(["pressed", "composed Zoë", "pressed", "pressed"]);
    expect(page.activeElement === page.textArea && page.textArea.value === "").toBe(true);
    page.host.dispose();
    expect([page.registrations.length, page.container.registrations.length]).toEqual([0, 1]);
});

test("a copy event finds the text to write, and the selection's copy text is back after it, also when the browser refuses", async () => {
    const page = new FakePage(), supplied: string[] = [], answers = [true, false];
    const execCommand = (): boolean => {
        supplied.push(page.host.copyText);
        return answers[supplied.length - 1];
    };
    Object.assign(page, {defaultView: {navigator: {}}, execCommand});
    page.host.setCopyText("selected");
    for (const answer of answers) expect([await page.host.writeClipboardText("link"), page.host.copyText]).toEqual([answer, "selected"]);
    expect(supplied).toEqual(["link", "link"]);
});

describe("DomUiHost caret placement", () => {
    test("a caret rect in screen units maps to client pixels of the cell area", () => {
        expect(caretClientRect({x: 2.5, y: 3, width: 1, height: 1}, AREA)).toEqual({left: 35, top: 80, width: 10, height: 20});
    });

    test("an area with no screen units yet places the caret at its corner with no size", () => {
        expect(caretClientRect({x: 4, y: 2, width: 1, height: 1}, {...AREA, columns: 0, rows: 0})).toEqual({left: AREA.left, top: AREA.top, width: 0, height: 0});
    });

    test("every pointer shape has a CSS cursor", () => {
        expect(UI_POINTER_SHAPES.map(shape => CSS_CURSOR_OF_SHAPE[shape])).toEqual(["default", "text", "pointer", "nwse-resize", "col-resize", "row-resize"]);
    });
});
