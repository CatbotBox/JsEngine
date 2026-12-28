import {describe, expect, test} from "../../engine/testing/harness";
import {FOCUS_GAINED, FOCUS_LOST, keyDown, keyUp, NOT_REPEATED, pointerDown, pointerMove, pointerUp, REPEATED} from "../../engine/testing/inputEvents";
import {Key} from "../../engine/input/key";
import {PointerButton} from "../../engine/input/pointerButton";
import {PointerKind} from "../../engine/input/inputEvent";
import type {InputEvent, Modifiers} from "../../engine/input/inputEvent";
import {installDomInput} from "./domInput";
import type {CellArea} from "./cellArea";
import {FakeDomTarget} from "./testing/fakeDomTarget";

const AREA: CellArea = {left: 10, top: 20, width: 800, height: 400, columns: 80, rows: 20};
const POINTER_ID = 7;
const SECOND_POINTER_ID = 8;
const DOM_DELTA_PIXEL = 0;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
const DOM_BACK_BUTTON = 3;
const NO_BUTTON = -1;
const IME_PROCESS_KEY_CODE = 229;
const PLAIN_TEXT = "text/plain";
const {Left, Middle, Right} = PointerButton;

class FakeDomEvent {
    public prevented = false;
    public stopped = false;
    public readonly ctrlKey = false;
    public readonly altKey = false;
    public readonly shiftKey = false;
    public readonly metaKey = false;

    public preventDefault(): void {
        this.prevented = true;
    }

    public stopPropagation(): void {
        this.stopped = true;
    }

    public get handling(): readonly [prevented: boolean, stopped: boolean] {
        return [this.prevented, this.stopped];
    }
}

const KEPT_FROM_BROWSER = [true, true] as const;
const SHARED_WITH_BROWSER = [false, true] as const;
const LEFT_TO_BROWSER = [false, false] as const;

class InstalledInput {
    public readonly element = Object.assign(new FakeDomTarget(), {setPointerCapture: (pointerId: number) => void this.captures.push(pointerId)});
    public readonly captures: number[] = [];
    public readonly uninstall: () => void;
    private readonly events: InputEvent[] = [];

    public constructor(area: CellArea = AREA, copyText: string = "") {
        this.uninstall = installDomInput(this.element, {sink: {enqueue: event => this.events.push(event)}, cellArea: () => area, copyText: () => copyText});
    }

    public takeEvents(): InputEvent[] {
        return this.events.splice(0);
    }

    public dispatch<Fields extends object>(type: string, fields: Fields = {} as Fields): FakeDomEvent & Fields {
        return this.element.dispatch(type, Object.assign(new FakeDomEvent(), fields));
    }

    public key(type: "keydown" | "keyup", key: string, code: string, fields: object = {}): FakeDomEvent {
        return this.dispatch(type, {key, code, repeat: NOT_REPEATED, ...fields});
    }

    public pointer(type: string, button: number, clientX: number = AREA.left, clientY: number = AREA.top, fields: object = {}): FakeDomEvent {
        return this.dispatch(type, {button, clientX, clientY, pointerId: POINTER_ID, ...fields});
    }
}

function text(typed: string): InputEvent {
    return {type: "text", text: typed};
}

function pressed(key: Key, modifiers: Partial<Modifiers> = {}, repeat: boolean = NOT_REPEATED): InputEvent {
    return keyDown(key, repeat, modifiers);
}

test("installDomInput listens in the capture phase, keeps wheel cancelable, and uninstalls every listener", () => {
    const {element, uninstall} = new InstalledInput();
    expect(element.registrations.every(({options}) => options?.capture === true)).toBe(true);
    expect(element.listenersOf("wheel")[0].options?.passive).toBe(false);
    uninstall();
    expect(element.registrations).toEqual([]);
});

describe("installDomInput keys", () => {
    const CASES: [proves: string, key: string, code: string, fields: object, events: InputEvent[], handling: readonly [boolean, boolean]][] = [
        ["a named key", "ArrowUp", "ArrowUp", {}, [pressed(Key.Up)], KEPT_FROM_BROWSER],
        ["a printable key is a key and text", " ", "Space", {}, [pressed(Key.Space), text(" ")], KEPT_FROM_BROWSER],
        ["a shifted letter is its base key", "Q", "KeyQ", {shiftKey: true}, [pressed(Key.Q, {shift: true}), text("Q")], KEPT_FROM_BROWSER],
        ["a shifted punctuation key is its base key, and a repeat says so", "{", "BracketLeft", {shiftKey: true, repeat: true}, [pressed(Key.BracketLeft, {shift: true}, REPEATED), text("{")], KEPT_FROM_BROWSER],
        ["a numpad key", "7", "Numpad7", {}, [pressed(Key.Num7), text("7")], KEPT_FROM_BROWSER],
        ["a bare Shift", "Shift", "ShiftLeft", {shiftKey: true}, [pressed(Key.Shift, {shift: true})], KEPT_FROM_BROWSER],
        ["a bare Ctrl", "Control", "ControlLeft", {ctrlKey: true}, [pressed(Key.Ctrl, {ctrl: true})], SHARED_WITH_BROWSER],
        ["a bare Alt", "Alt", "AltLeft", {altKey: true}, [pressed(Key.Alt, {alt: true})], KEPT_FROM_BROWSER],
        ["a bare Meta", "Meta", "MetaLeft", {metaKey: true}, [pressed(Key.Meta, {meta: true})], SHARED_WITH_BROWSER],
        ["the context menu key", "ContextMenu", "ContextMenu", {}, [pressed(Key.ContextMenu)], KEPT_FROM_BROWSER],
        ["a function key stays with the browser too", "F10", "F10", {shiftKey: true}, [pressed(Key.F10, {shift: true})], SHARED_WITH_BROWSER],
        ["a Ctrl chord has no text and stays with the browser too", "c", "KeyC", {ctrlKey: true}, [pressed(Key.C, {ctrl: true})], SHARED_WITH_BROWSER],
        ["a Cmd chord has no text and stays with the browser too", "v", "KeyV", {metaKey: true}, [pressed(Key.V, {meta: true})], SHARED_WITH_BROWSER],
        ["an Alt chord, such as back, does not", "ArrowLeft", "ArrowLeft", {altKey: true}, [pressed(Key.Left, {alt: true})], KEPT_FROM_BROWSER],
        ["AltGr types, and its key is the pressed one: @ on a German keyboard", "@", "KeyQ", {ctrlKey: true, altKey: true}, [pressed(Key.Q, {ctrl: true, alt: true}), text("@")], KEPT_FROM_BROWSER],
        ["the same with a digit key", "{", "Digit7", {ctrlKey: true, altKey: true}, [pressed(Key.Num7, {ctrl: true, alt: true}), text("{")], KEPT_FROM_BROWSER],
        ["a letter with Alt is that letter wherever the layout has it", "a", "KeyQ", {altKey: true}, [pressed(Key.A, {alt: true})], KEPT_FROM_BROWSER],
        ["a character with no Key falls back to the physical letter key", "å", "KeyA", {altKey: true}, [pressed(Key.A, {alt: true})], KEPT_FROM_BROWSER],
        ["a character with no Key on another key is text only", "é", "Slash", {}, [text("é")], KEPT_FROM_BROWSER],
        ["a dead key off the letters and digits is nothing", "Dead", "Quote", {}, [], LEFT_TO_BROWSER],
        ["a key the IME processes is nothing", "Process", "KeyK", {}, [], LEFT_TO_BROWSER],
        ["a key the IME processes by its key code is nothing", "Enter", "Enter", {keyCode: IME_PROCESS_KEY_CODE}, [], LEFT_TO_BROWSER],
        ["any key while composing is nothing", "a", "KeyA", {isComposing: true}, [], LEFT_TO_BROWSER],
    ];
    for (const [proves, key, code, fields, events, handling] of CASES) {
        test(proves, () => {
            const input = new InstalledInput();
            expect([input.key("keydown", key, code, fields).handling, input.takeEvents()]).toEqual([handling, events]);
        });
    }

    test("a key-up releases the key its key-down pressed, even when the character changed in between, until focus is lost", () => {
        const input = new InstalledInput();
        const released = (between: () => void) => {
            input.key("keydown", "&", "Digit1");
            between();
            input.takeEvents();
            input.key("keyup", "1", "Digit1", {shiftKey: true});
            return input.takeEvents();
        };
        expect(released(() => undefined)).toEqual([keyUp(Key.Num7, {shift: true})]);
        expect(released(() => input.dispatch("focusout"))).toEqual([keyUp(Key.Num1, {shift: true})]);
    });

    test("two physical keys on one Key release it only when the last one goes up", () => {
        const input = new InstalledInput();
        for (const code of ["ShiftLeft", "ShiftRight"]) input.key("keydown", "Shift", code, {shiftKey: true});
        input.takeEvents();
        input.key("keyup", "Shift", "ShiftLeft", {shiftKey: true});
        expect(input.takeEvents()).toEqual([]);
        input.key("keyup", "Shift", "ShiftRight");
        expect(input.takeEvents()).toEqual([keyUp(Key.Shift)]);
    });

    test("a key-up without its key-down maps from its own key; an unknown one is ignored", () => {
        const input = new InstalledInput();
        expect([input.key("keyup", "w", "KeyW").handling, input.key("keyup", "Unidentified", "").handling]).toEqual([KEPT_FROM_BROWSER, LEFT_TO_BROWSER]);
        expect(input.takeEvents()).toEqual([keyUp(Key.W)]);
    });
});

describe("installDomInput pointer", () => {
    test("pixels become fractional 0-based cells of the cell area", () => {
        const input = new InstalledInput();
        expect(input.pointer("pointerdown", Left, 15, 70).handling).toEqual(KEPT_FROM_BROWSER);
        input.pointer("pointermove", NO_BUTTON, 410, 220);
        input.pointer("pointerup", Right, 810, 420);
        expect([input.takeEvents(), input.captures]).toEqual([[pointerDown(Left, 0.5, 2.5), pointerMove(40, 10), pointerUp(Right, 80, 20)], [POINTER_ID]]);
    });

    test("an area with no size puts the pointer at cell 0 instead of dividing by zero", () => {
        const input = new InstalledInput({...AREA, width: 0, height: 0});
        input.pointer("pointermove", NO_BUTTON, 300, 300);
        expect(input.takeEvents()).toEqual([pointerMove(0, 0)]);
    });

    test("the browser's own context menu never opens over the game, whether a right click or a key asked for it", () => {
        const input = new InstalledInput();
        expect([input.dispatch("contextmenu").handling, input.takeEvents()]).toEqual([KEPT_FROM_BROWSER, []]);
    });

    test("buttons other than left, middle and right are left alone", () => {
        const input = new InstalledInput();
        expect([input.pointer("pointerdown", DOM_BACK_BUTTON).handling, input.takeEvents(), input.captures]).toEqual([LEFT_TO_BROWSER, [], []]);
    });

    test("a second finger's touch pointer is ignored, so it neither presses again nor releases the first finger's press", () => {
        const input = new InstalledInput(), first = {pointerType: "touch", isPrimary: true}, second = {pointerType: "touch", isPrimary: false, pointerId: SECOND_POINTER_ID};
        input.pointer("pointerdown", Left, AREA.left, AREA.top, first);
        for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) expect(input.pointer(type, Left, AREA.left, AREA.top, second).handling).toEqual(LEFT_TO_BROWSER);
        input.pointer("pointerup", Left, AREA.left, AREA.top, first);
        expect(input.takeEvents().map(event => event.type)).toEqual(["pointerDown", "pointerUp"]);
        expect(input.captures).toEqual([POINTER_ID]);
    });

    test("the first finger on the game presses, also while another finger holds an on-screen control beside it", () => {
        const input = new InstalledInput(), finger = {pointerType: "touch", isPrimary: false};
        for (const type of ["pointerdown", "pointermove", "pointerup", "pointerdown", "pointercancel"]) input.pointer(type, Left, AREA.left, AREA.top, finger);
        expect(input.takeEvents().map(event => event.type)).toEqual(["pointerDown", "pointerMove", "pointerUp", "pointerDown", "pointerUp"]);
    });

    test("the only finger on the page presses even when an earlier finger's release never arrived", () => {
        const input = new InstalledInput(), lost = {pointerType: "touch", isPrimary: true}, next = {pointerType: "touch", isPrimary: true, pointerId: SECOND_POINTER_ID};
        input.pointer("pointerdown", Left, AREA.left, AREA.top, lost);
        input.takeEvents();
        for (const type of ["pointerdown", "pointerup"]) input.pointer(type, Left, AREA.left, AREA.top, next);
        expect(input.takeEvents().map(event => event.type)).toEqual(["pointerDown", "pointerUp"]);
    });

    test("touch and pen pointers say so on every event; a mouse or an unnamed pointer leaves the kind out", () => {
        for (const [pointerType, kind] of [["touch", {pointerKind: PointerKind.Touch}], ["pen", {pointerKind: PointerKind.Pen}], ["mouse", {}], [undefined, {}]]) {
            const input = new InstalledInput();
            for (const type of ["pointerdown", "pointermove", "pointerup", "pointerdown", "pointercancel"]) input.pointer(type, Left, AREA.left, AREA.top, {pointerType});
            const down = {...pointerDown(Left, 0, 0), ...kind as object}, up = {...pointerUp(Left, 0, 0), ...kind as object};
            expect(input.takeEvents()).toEqual([down, {...pointerMove(0, 0), ...kind as object}, up, down, up]);
        }
    });

    test("a cancelled pointer releases the buttons it held, once", () => {
        const input = new InstalledInput();
        input.pointer("pointerdown", Middle);
        input.takeEvents();
        input.pointer("pointercancel", NO_BUTTON);
        input.pointer("pointercancel", NO_BUTTON);
        expect(input.takeEvents()).toEqual([pointerUp(Middle, 0, 0)]);
    });

    test("wheel deltas become notches, positive away from the user, whatever the delta mode", () => {
        const input = new InstalledInput(), scroll = (deltaY: number, deltaMode: number) => input.dispatch("wheel", {deltaY, deltaMode, clientX: AREA.left, clientY: AREA.top}).handling;
        for (const [deltaY, deltaMode] of [[100, DOM_DELTA_PIXEL], [-50, DOM_DELTA_PIXEL], [3, DOM_DELTA_LINE], [-1, DOM_DELTA_PAGE]]) expect(scroll(deltaY, deltaMode)).toEqual(KEPT_FROM_BROWSER);
        expect(input.takeEvents().map(event => event.type === "wheel" ? event.delta : undefined)).toEqual([-1, 0.5, -1, 1]);
        expect(scroll(0, DOM_DELTA_PIXEL)).toEqual(LEFT_TO_BROWSER);
    });
});

test("focus leaving the target or arriving from outside is a focus event; moving between elements inside it is not and keeps held keys", () => {
    const input = new InstalledInput(), textArea = {};
    input.element.descendants.add(textArea);
    input.key("keydown", "&", "Digit1");
    input.takeEvents();
    input.dispatch("focusout", {relatedTarget: textArea});
    input.dispatch("focusin", {relatedTarget: input.element});
    input.key("keyup", "1", "Digit1");
    input.dispatch("focusout", {relatedTarget: null});
    input.dispatch("focusin", {relatedTarget: {}});
    expect(input.takeEvents()).toEqual([keyUp(Key.Num7), FOCUS_LOST, FOCUS_GAINED]);
});

describe("installDomInput clipboard", () => {
    function clipboardWith(data: string): {readonly written: string[], getData(format: string): string, setData(format: string, data: string): void} {
        const written: string[] = [];
        return {written, getData: format => format === PLAIN_TEXT ? data : "", setData: (format, copied) => void written.push(format, copied)};
    }

    test("copy and cut are answered with the copy text the world pushed, enabled without a DOM selection; cut also asks the world to delete the selection", () => {
        const input = new InstalledInput(AREA, "sel");
        for (const type of ["copy", "cut"]) {
            expect(input.dispatch(`before${type}`).prevented).toBe(true);
            const answered = input.dispatch(type, {clipboardData: clipboardWith("")});
            expect([answered.clipboardData.written, answered.handling]).toEqual([[PLAIN_TEXT, "sel"], KEPT_FROM_BROWSER]);
        }
        expect(input.takeEvents()).toEqual([{type: "clipboard", command: "cut"}]);
    });

    test("with no copy text, copy and cut are left to the browser and the world is told nothing", () => {
        const input = new InstalledInput();
        for (const type of ["beforecopy", "copy", "beforecut", "cut"]) {
            const event = input.dispatch(type, {clipboardData: clipboardWith("")});
            expect([event.handling, event.clipboardData.written]).toEqual([LEFT_TO_BROWSER, []]);
        }
        expect(input.takeEvents()).toEqual([]);
    });

    test("paste sends the clipboard's plain text, and is always kept from the browser", () => {
        const input = new InstalledInput();
        for (const pasted of ["two\nlines", ""]) expect(input.dispatch("paste", {clipboardData: clipboardWith(pasted)}).handling).toEqual(KEPT_FROM_BROWSER);
        expect(input.takeEvents()).toEqual([{type: "paste", text: "two\nlines"}]);
    });
});

test("a composition is a preedit with the caret at its end, counted in code points; its end clears it, then types what was committed, if anything", () => {
    const input = new InstalledInput(), cleared: InputEvent = {type: "composition", text: "", caret: 0};
    expect(input.dispatch("compositionupdate", {data: "😀a"}).stopped).toBe(true);
    input.dispatch("compositionend", {data: "仮名"});
    input.dispatch("compositionend", {data: ""});
    expect(input.takeEvents()).toEqual([{type: "composition", text: "😀a", caret: 2}, cleared, text("仮名"), cleared]);
});

test("text the browser inserts with no key press of its own is typed; a composition's, a deletion's or an empty one's is not", () => {
    const input = new InstalledInput(), inserted = {inputType: "insertText", data: "é", isComposing: false};
    input.dispatch("input", inserted);
    for (const other of [{isComposing: true}, {inputType: "insertCompositionText"}, {inputType: "deleteContentBackward", data: null}, {data: ""}]) input.dispatch("input", {...inserted, ...other});
    expect(input.takeEvents()).toEqual([text("é")]);
});
