import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {FOCUS_GAINED, FOCUS_LOST, keyDown as keyDownEvent, keyUp, NOT_REPEATED, pointerDown, pointerMove, pointerUp, REPEATED} from "../../engine/testing/inputEvents";
import {MemoryPlatform, MemoryTerminal} from "../../engine/testing/memoryPlatform";
import {Key, NO_MODIFIERS, PointerButton} from "../../engine/input";
import type {InputEvent, Modifiers} from "../../engine/input";
import {TerminalInput} from "./terminalInput";
import type {TerminalInputOptions} from "./terminalInput";

const SHORT_RELEASE_DELAY_MS = 5;
const LONGER_THAN_RELEASE_DELAY_MS = 30;
const LONGER_THAN_TRAILING_ESCAPE_WAIT_MS = 600;
const ENABLE_KEY_REPORTING = "\x1b[>27u\x1b[?9001h\x1b[?1004h\x1b[?2004h\x1b[?u";
const RESTORE_KEY_REPORTING = "\x1b[?2004l\x1b[?1004l\x1b[?9001l\x1b[<u";
const KITTY_FLAGS_WITH_EVENT_TYPES_REPLY = "\x1b[?27u";
const KITTY_FLAGS_WITHOUT_EVENT_TYPES_REPLY = "\x1b[?1u";
const ENABLE_MOUSE = "\x1b[?1003h\x1b[?1006h\x1b[?1016$p\x1b[16t";
const DISABLE_MOUSE = "\x1b[?1003l\x1b[?1006l\x1b[?1016l";
const HIDE_CURSOR = "\x1b[?25l";
const SHOW_CURSOR = "\x1b[?25h";

interface Session {
    readonly terminal: MemoryTerminal;
    readonly input: TerminalInput;
    readonly platform: MemoryPlatform;
    readonly events: InputEvent[];
}

const sessions: TerminalInput[] = [];

afterEach(() => {
    for (const input of sessions.splice(0)) input.stop();
});

function started(options: Partial<TerminalInputOptions> = {}): Session {
    const terminal = new MemoryTerminal(), platform = new MemoryPlatform(), events: InputEvent[] = [];
    const input = new TerminalInput({terminal, platform, sink: {enqueue: event => events.push(event)}, keyReleaseDelayMs: SHORT_RELEASE_DELAY_MS, ...options}).start();
    sessions.push(input);
    return {terminal, input, platform, events};
}

function eventsOf(...chunks: string[]): InputEvent[] {
    const {terminal, events} = started();
    for (const chunk of chunks) terminal.feed(chunk);
    return [...events];
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

function keyDown(key: Key, modifiers: Partial<Modifiers> = {}, repeat: boolean = NOT_REPEATED): InputEvent {
    return keyDownEvent(key, repeat, modifiers);
}

function text(typed: string): InputEvent {
    return {type: "text", text: typed};
}

function paste(pasted: string): InputEvent {
    return {type: "paste", text: pasted};
}

function wheel(delta: number, x: number, y: number): InputEvent {
    return {type: "wheel", delta, x, y, ...NO_MODIFIERS};
}

type DecodingCase = readonly [proves: string, bytes: string, events: readonly InputEvent[]];

function decodes(cases: readonly DecodingCase[], detectProtocol: string = ""): void {
    for (const [proves, bytes, events] of cases) test(proves, () => expect(eventsOf(detectProtocol + bytes)).toEqual(events));
}

describe("TerminalInput legacy keys", () => {
    decodes([
        ["named keys", "\r\n\t\x7f\x1b[3~\x1b[5~\x1bOP\x1b[24~\x1b[A",
            [keyDown(Key.Enter), keyDown(Key.Enter, {}, REPEATED), ...[Key.Tab, Key.Backspace, Key.Delete, Key.PageUp, Key.F1, Key.F12, Key.Up].map(key => keyDown(key))]],
        ["control letters, alt and modified arrows have modifiers and no text", "\x03\x1bx\x1b[1;5C", [keyDown(Key.C, {ctrl: true}), keyDown(Key.X, {alt: true}), keyDown(Key.Right, {ctrl: true})]],
        ["printable characters are keys and text, a capital or shifted character with shift, one without a key text only", "a W{-é",
            [keyDown(Key.A), text("a"), keyDown(Key.Space), text(" "), keyDown(Key.W, {shift: true}), text("W"), keyDown(Key.BracketLeft, {shift: true}), text("{"), keyDown(Key.Minus), text("-"), text("é")]],
    ]);

    test("a key arriving again before the release delay repeats; silence releases it", async () => {
        const {terminal, input, events} = started();
        terminal.feed("w");
        terminal.feed("w");
        await sleep(LONGER_THAN_RELEASE_DELAY_MS);
        terminal.feed("w");
        expect(events).toEqual([keyDown(Key.W), text("w"), keyDown(Key.W, {}, REPEATED), text("w"), keyUp(Key.W), keyDown(Key.W), text("w")]);
        expect(input.keyProtocol).toBe("legacy");
    });

    test("a lone Escape byte arrives as a plain Escape once nothing follows it; Escape twice is Alt+Escape", async () => {
        const once = started({keyReleaseDelayMs: 60_000}), twice = started({keyReleaseDelayMs: 60_000});
        once.terminal.feed("\x1b");
        twice.terminal.feed("\x1b\x1b");
        await sleep(LONGER_THAN_TRAILING_ESCAPE_WAIT_MS);
        expect([once.events, twice.events]).toEqual([[keyDown(Key.Escape)], [keyDown(Key.Escape, {alt: true})]]);
    });

    test("a sink that stops input while scripted bytes arrive leaves it stopped", () => {
        const terminal = new MemoryTerminal({input: ["\x03", "x"]}), seen: InputEvent[] = [];
        const input: TerminalInput = new TerminalInput({
            terminal,
            platform: new MemoryPlatform(),
            sink: {
                enqueue(event: InputEvent): void {
                    seen.push(event);
                    if (event.type === "keyDown") input.stop();
                },
            },
        });
        input.start();
        expect([input.running, terminal.started]).toEqual([false, false]);
        expect(seen).toEqual([keyDown(Key.C, {ctrl: true}), keyUp(Key.C)]);
        expect(terminal.text()).toBe(DISABLE_MOUSE);
    });
});

const PIXEL_COORDINATES_RESET_REPLY = "\x1b[?1016;2$y";
const PIXEL_COORDINATES_SET_REPLY = "\x1b[?1016;1$y";
const PIXEL_COORDINATES_UNRECOGNIZED_REPLY = "\x1b[?1016;0$y";
const CELL_SIZE_8_BY_16_REPLY = "\x1b[6;16;8t";
const CELL_SIZE_16_BY_32_REPLY = "\x1b[6;32;16t";
const ENABLE_PIXEL_COORDINATES = "\x1b[?1016h\x1b[?1016$p";
const QUERY_CELL_SIZE = "\x1b[16t";
const RESIZED_COLUMNS = 100;
const RESIZED_ROWS = 30;

function pressed(x: number, y: number): InputEvent {
    return pointerDown(PointerButton.Left, x, y);
}

function released(x: number, y: number): InputEvent {
    return pointerUp(PointerButton.Left, x, y);
}

describe("TerminalInput mouse", () => {
    test("motion, release, wheel and modifier bits arrive at the centre of their 0-based cells, and stopping releases a held button", () => {
        const {terminal, input, events} = started();
        terminal.feed("\x1b[<2;1;1M\x1b[<34;3;2M\x1b[<35;4;2M\x1b[<2;4;2m\x1b[<64;5;5M\x1b[<65;5;5M\x1b[<28;2;2M");
        input.stop();
        expect(events).toEqual([
            pointerDown(PointerButton.Right, 0.5, 0.5), pointerMove(2.5, 1.5), pointerMove(3.5, 1.5), pointerUp(PointerButton.Right, 3.5, 1.5),
            wheel(1, 4.5, 4.5), wheel(-1, 4.5, 4.5),
            {...pressed(1.5, 1.5), ctrl: true, alt: true, shift: true}, released(1.5, 1.5),
        ]);
    });

    function startedMouse(): Session {
        const session = started({keyReporting: "legacy"});
        session.terminal.clear();
        return session;
    }

    test("a terminal that recognises SGR-Pixels is switched to it once the cell size is known, also from split replies, then reports 1-based pixels that become fractional cells", () => {
        const {terminal, input, events} = startedMouse();
        for (const chunk of ["\x1b[<0;3;2M", "\x1b[?1016;", "2$", "y"]) terminal.feed(chunk);
        const writtenBeforeCellSize = terminal.text();
        for (const chunk of ["\x1b[6;1", "6;8t"]) terminal.feed(chunk);
        const writtenAfterCellSize = terminal.text();
        terminal.feed("\x1b[<0;3;2m");
        const beforeConfirmation = input.pixelCoordinates;
        terminal.feed(PIXEL_COORDINATES_SET_REPLY);
        terminal.feed("\x1b[<0;45;41M\x1b[<32;1;1M\x1b[<64;81;17M\x1b[<0;1;1m");
        expect([writtenBeforeCellSize, writtenAfterCellSize, beforeConfirmation, input.pixelCoordinates]).toEqual(["", ENABLE_PIXEL_COORDINATES, "requested", "on"]);
        expect(events).toEqual([pressed(2.5, 1.5), released(2.5, 1.5), pressed(5.5, 2.5), pointerMove(0, 0), wheel(1, 10, 1), released(0, 0)]);
    });

    test("a terminal that does not recognise SGR-Pixels, or never answers the query, keeps whole cells and is never asked to switch", () => {
        for (const [reply, detected] of [[PIXEL_COORDINATES_UNRECOGNIZED_REPLY, "unsupported"], ["", "unanswered"]]) {
            const {terminal, input, events} = startedMouse();
            terminal.feed(`${reply}${CELL_SIZE_8_BY_16_REPLY}\x1b[<0;45;41M`);
            expect([input.pixelCoordinates, terminal.text(), events]).toEqual([detected, "", [pressed(44.5, 40.5)]]);
        }
    });

    test("a terminal that leaves SGR-Pixels reset after being asked is not asked again, nor for the cell size on a resize", () => {
        const {terminal, input, events} = startedMouse();
        terminal.feed(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_16_BY_32_REPLY}`);
        terminal.resize(RESIZED_COLUMNS, RESIZED_ROWS);
        terminal.feed("\x1b[<0;3;2M");
        expect([terminal.text(), input.pixelCoordinates, events]).toEqual([ENABLE_PIXEL_COORDINATES, "unsupported", [pressed(2.5, 1.5)]]);
    });

    test("a resize asks for the cell size again and later reports use the new size; stopping stops watching and forgets what was detected", () => {
        const {terminal, input, events} = startedMouse();
        terminal.feed(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}${PIXEL_COORDINATES_SET_REPLY}`);
        terminal.clear();
        terminal.resize(RESIZED_COLUMNS, RESIZED_ROWS);
        const asked = terminal.text();
        terminal.feed(`${CELL_SIZE_16_BY_32_REPLY}\x1b[<0;17;33M\x1b[<0;17;33m`);
        input.stop();
        const watchedAfterStop = terminal.resizeListenerCount;
        input.start();
        terminal.feed("\x1b[<0;17;33M");
        expect([asked, watchedAfterStop, input.pixelCoordinates]).toEqual([QUERY_CELL_SIZE, 0, "unanswered"]);
        expect(events).toEqual([pressed(1, 1), released(1, 1), pressed(16.5, 32.5)]);
    });

    test("in win32-input-mode, replies that ConPTY spells as virtual-key-0 records are read as replies, while other spelled sequences are still typed", () => {
        const {terminal, events} = startedMouse();
        const spelledByConpty = (sequence: string) => [...sequence].map(character => `\x1b[0;0;${character.charCodeAt(0)};1;0;1_`).join("");
        terminal.feed(spelledByConpty(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}`));
        const written = terminal.text();
        terminal.feed(spelledByConpty("\x1b[?5x"));
        expect([written, events]).toEqual([ENABLE_PIXEL_COORDINATES, [text("["), text("?"), text("5"), text("x")]]);
    });
});

describe("TerminalInput on a terminal input source", () => {
    test("terminal modes are written once on start and undone once on stop, however often either is asked for", () => {
        const cases: [options: Partial<TerminalInputOptions>, enabled: string, restored: string][] = [
            [{}, ENABLE_MOUSE + HIDE_CURSOR + ENABLE_KEY_REPORTING, RESTORE_KEY_REPORTING + DISABLE_MOUSE + SHOW_CURSOR],
            [{keyReporting: "legacy"}, ENABLE_MOUSE + HIDE_CURSOR, DISABLE_MOUSE + SHOW_CURSOR],
            [{keyReporting: "legacy", mouse: false}, HIDE_CURSOR, SHOW_CURSOR],
        ];
        for (const [options, enabled, restored] of cases) {
            const {terminal, input} = started({hideCursor: true, ...options});
            input.start();
            expect([terminal.started, terminal.text()]).toEqual([true, enabled]);
            terminal.clear();
            input.stop().stop();
            expect([terminal.started, terminal.text()]).toEqual([false, restored]);
        }
    });

    test("host exit restores the terminal through the platform's exit hook, once", () => {
        const {terminal, input, platform} = started();
        terminal.clear();
        platform.exit();
        expect([input.running, terminal.started]).toEqual([false, false]);
        input.stop();
        platform.exit();
        expect(terminal.text()).toBe(`${RESTORE_KEY_REPORTING}${DISABLE_MOUSE}`);
    });

    test("a non-interactive terminal leaves input stopped", () => {
        const terminal = new MemoryTerminal({interactive: false});
        const {input} = started({terminal, noTTY: "silent"});
        expect([input.running, terminal.started, terminal.text()]).toEqual([false, false, ""]);
        expect(() => started({terminal, noTTY: "throw"})).toThrow("not a TTY");
    });

    test("stopping forgets the detected protocol and every reported key, so a restart detects again", () => {
        const {terminal, input, events} = started();
        terminal.feed(`${KITTY_FLAGS_WITH_EVENT_TYPES_REPLY}\x1b[119u`);
        input.stop();
        expect(input.keyProtocol).toBe("legacy");
        expect(events).toEqual([keyDown(Key.W), text("w"), keyUp(Key.W)]);
        input.start();
        terminal.feed(win32Down(W));
        expect(input.keyProtocol).toBe("win32InputMode");
    });
});

describe("TerminalInput kitty keyboard protocol", () => {
    test("a flags reply with event types switches to reported releases: press, repeat and release of a letter", async () => {
        const {terminal, input, events} = started();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        expect(input.keyProtocol).toBe("kitty");
        terminal.feed("\x1b[119;;119u\x1b[119;1:2;119u");
        await sleep(LONGER_THAN_RELEASE_DELAY_MS);
        expect(events).toEqual([keyDown(Key.W), text("w"), keyDown(Key.W, {}, REPEATED), text("w")]);
        terminal.feed("\x1b[119;1:3u");
        expect(events.slice(4)).toEqual([keyUp(Key.W)]);
    });

    decodes([
        ["arrows in legacy and event-type forms", "\x1b[A\x1b[1;1:3A\x1b[1;5:1C\x1b[1;5:3C", [keyDown(Key.Up), keyUp(Key.Up), keyDown(Key.Right, {ctrl: true}), keyUp(Key.Right, {ctrl: true})]],
        ["function keys", "\x1b[13~\x1b[13;1:3~", [keyDown(Key.F3), keyUp(Key.F3)]],
        ["modified keys have no text", "\x1b[97;6u\x1b[97;6:3u\x1b[99;5u\x1b[99;5:3u\x1b[27u\x1b[27;1:3u",
            [keyDown(Key.A, {ctrl: true, shift: true}), keyUp(Key.A, {ctrl: true, shift: true}), keyDown(Key.C, {ctrl: true}), keyUp(Key.C, {ctrl: true}), keyDown(Key.Escape), keyUp(Key.Escape)]],
        ["shifted and keypad text, with the bare Shift key ignored", "\x1b[57441;2u\x1b[49;2;33u\x1b[49;2:3u\x1b[57441;1:3u\x1b[57399;;48u\x1b[57399;1:3u",
            [keyDown(Key.Num1, {shift: true}), text("!"), keyUp(Key.Num1, {shift: true}), keyDown(Key.Num0), text("0"), keyUp(Key.Num0)]],
        ["the menu key and Shift+F10, the keys that ask for a context menu", "\x1b[57363u\x1b[57363;1:3u\x1b[21;2~\x1b[21;2:3~",
            [keyDown(Key.ContextMenu), keyUp(Key.ContextMenu), keyDown(Key.F10, {shift: true}), keyUp(Key.F10, {shift: true})]],
        ["a lone press and release of either Alt key, which an Alt tap is made of", "\x1b[57443;3u\x1b[57443;1:3u\x1b[57449;3u\x1b[57449;3:2u\x1b[57449;1:3u",
            [keyDown(Key.Alt, {alt: true}), keyUp(Key.Alt), keyDown(Key.Alt, {alt: true}), keyDown(Key.Alt, {alt: true}, REPEATED), keyUp(Key.Alt)]],
    ], KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);

    test("an event type proves reported releases without a flags reply; a press before it is still released", async () => {
        const {terminal, input, events} = started();
        terminal.feed("\x1b[97u");
        expect(input.keyProtocol).toBe("legacy");
        terminal.feed("\x1b[97;1:3u");
        expect(input.keyProtocol).toBe("kitty");
        await sleep(LONGER_THAN_RELEASE_DELAY_MS);
        expect(events).toEqual([keyDown(Key.A), text("a"), keyUp(Key.A)]);
    });

    test("a flags reply without event types keeps synthesizing releases", async () => {
        const {terminal, input, events} = started();
        terminal.feed(`${KITTY_FLAGS_WITHOUT_EVENT_TYPES_REPLY}\x1b[97;5u\x1b[A`);
        expect(input.keyProtocol).toBe("legacy");
        await sleep(LONGER_THAN_RELEASE_DELAY_MS);
        expect(events).toEqual([keyDown(Key.A, {ctrl: true}), keyDown(Key.Up), keyUp(Key.A), keyUp(Key.Up)]);
    });
});

type Win32Key = readonly [virtualKey: number, scanCode: number, character: number];

const RIGHT_ALT_PRESSED = 0x1;
const LEFT_ALT_PRESSED = 0x2;
const LEFT_CTRL_PRESSED = 0x8;
const SHIFT_PRESSED = 0x10;
const ENHANCED_KEY = 0x100;
const NO_CONTROL_KEYS = 0;
const NO_CHARACTER = 0;
const SINGLE_PRESS = 1;
const THREE_PRESSES = 3;
const RETURN: Win32Key = [0x0d, 0x1c, 0x0d];
const SHIFT: Win32Key = [0x10, 0x2a, NO_CHARACTER];
const CONTROL: Win32Key = [0x11, 0x1d, NO_CHARACTER];
const MENU: Win32Key = [0x12, 0x38, NO_CHARACTER];
const ESCAPE: Win32Key = [0x1b, 0x01, 0x1b];
const SPACE: Win32Key = [0x20, 0x39, 0x20];
const UP: Win32Key = [0x26, 0x48, NO_CHARACTER];
const EXCLAMATION_MARK: Win32Key = [0x31, 0x02, 0x21];
const A: Win32Key = [0x41, 0x1e, 0x61];
const CTRL_C: Win32Key = [0x43, 0x2e, 0x03];
const AT_SIGN: Win32Key = [0x51, 0x10, 0x40];
const W: Win32Key = [0x57, 0x11, 0x77];
const APPS: Win32Key = [0x5d, 0x5d, NO_CHARACTER];
const QUESTION_MARK: Win32Key = [0xbf, 0x35, 0x3f];

function win32Down(key: Win32Key, controlKeyState = NO_CONTROL_KEYS, repeatCount = SINGLE_PRESS): string {
    return `\x1b[${key.join(";")};1;${controlKeyState};${repeatCount}_`;
}

function win32Up(key: Win32Key, controlKeyState = NO_CONTROL_KEYS): string {
    return `\x1b[${key.join(";")};0;${controlKeyState};1_`;
}

function win32Tap(key: Win32Key, controlKeyState = NO_CONTROL_KEYS): string {
    return win32Down(key, controlKeyState) + win32Up(key, controlKeyState);
}

describe("TerminalInput win32-input-mode", () => {
    test("a letter goes down, repeats while held and goes up only when reported", async () => {
        const {terminal, input, events} = started();
        terminal.feed(win32Down(W) + win32Down(W));
        expect(input.keyProtocol).toBe("win32InputMode");
        await sleep(LONGER_THAN_RELEASE_DELAY_MS);
        expect(events).toEqual([keyDown(Key.W), text("w"), keyDown(Key.W, {}, REPEATED), text("w")]);
        terminal.feed(win32Up(W));
        expect(events.slice(4)).toEqual([keyUp(Key.W)]);
    });

    decodes([
        ["arrows and space", win32Tap(UP, ENHANCED_KEY) + win32Tap(SPACE), [keyDown(Key.Up), keyUp(Key.Up), keyDown(Key.Space), text(" "), keyUp(Key.Space)]],
        ["Ctrl+C, with the bare Ctrl key ignored", win32Down(CONTROL, LEFT_CTRL_PRESSED) + win32Tap(CTRL_C, LEFT_CTRL_PRESSED) + win32Up(CONTROL), [keyDown(Key.C, {ctrl: true}), keyUp(Key.C, {ctrl: true})]],
        ["shifted punctuation and digits, with the bare Shift key ignored",
            win32Down(SHIFT, SHIFT_PRESSED) + win32Tap(QUESTION_MARK, SHIFT_PRESSED) + win32Tap(EXCLAMATION_MARK, SHIFT_PRESSED) + win32Up(SHIFT),
            [keyDown(Key.Slash, {shift: true}), text("?"), keyUp(Key.Slash, {shift: true}), keyDown(Key.Num1, {shift: true}), text("!"), keyUp(Key.Num1, {shift: true})]],
        ["the menu key", win32Tap(APPS, ENHANCED_KEY), [keyDown(Key.ContextMenu), keyUp(Key.ContextMenu)]],
        ["a lone Alt press and release, which an Alt tap is made of", win32Down(MENU, LEFT_ALT_PRESSED) + win32Up(MENU), [keyDown(Key.Alt, {alt: true}), keyUp(Key.Alt)]],
        ["AltGr text, a repeat count, and nothing for a key-up of a key pressed before start",
            win32Up(RETURN) + win32Down(AT_SIGN, RIGHT_ALT_PRESSED | LEFT_CTRL_PRESSED) + win32Down(A, NO_CONTROL_KEYS, THREE_PRESSES),
            [keyDown(Key.Q, {ctrl: true, alt: true}), text("@"), keyDown(Key.A), text("aaa")]],
    ]);
});

describe("TerminalInput report parsing", () => {
    test("key reports, mouse reports and plain key bytes in one chunk keep their order", () => {
        expect(eventsOf(`${win32Down(W)}\x1b[<0;10;5Mq\x1b[<0;10;5m${win32Up(W)}`)).toEqual([
            keyDown(Key.W), text("w"), pressed(9.5, 4.5), keyDown(Key.Q), text("q"), released(9.5, 4.5), keyUp(Key.W),
        ]);
    });

    test("a report split across chunks is held until it completes", () => {
        expect(eventsOf("\x1b[?2", "7u\x1b[87;17;1", "19;1;0;1_\x1b", "[87;17;119;0;0;1_")).toEqual([keyDown(Key.W), text("w"), keyUp(Key.W)]);
    });

    test("focus loss releases held keys; focus reports become focus events", () => {
        expect(eventsOf(win32Down(W), "\x1b[O", "\x1b[I", win32Up(W))).toEqual([keyDown(Key.W), text("w"), keyUp(Key.W), FOCUS_LOST, FOCUS_GAINED]);
    });
});

const CONPTY_WIN32_PASTE_OF_A_RETURN_AND_AN_EMOJI = [
    "\x1b[0;0;27;1;0;1_", "\x1b[0;0;91;1;0;1_", "\x1b[0;0;50;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;126;1;0;1_",
    "\x1b[65;30;97;1;0;1_", "\x1b[65;30;97;0;0;1_", "\x1b[13;28;13;1;0;1_", "\x1b[13;28;13;0;0;1_",
    "\x1b[18;56;0;1;2;1_", "\x1b[102;77;0;1;2;1_", "\x1b[102;77;0;0;2;1_", "\x1b[99;81;0;1;2;1_", "\x1b[99;81;0;0;2;1_", "\x1b[18;56;55357;0;0;1_",
    "\x1b[18;56;0;1;2;1_", "\x1b[102;77;0;1;2;1_", "\x1b[102;77;0;0;2;1_", "\x1b[99;81;0;1;2;1_", "\x1b[99;81;0;0;2;1_", "\x1b[18;56;56832;0;0;1_",
    "\x1b[0;0;27;1;0;1_", "\x1b[0;0;91;1;0;1_", "\x1b[0;0;50;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;49;1;0;1_", "\x1b[0;0;126;1;0;1_",
];

describe("TerminalInput bracketed paste", () => {
    test("everything between the paste markers is one paste event with no key or text events, even split across chunks", () => {
        expect(eventsOf("x\x1b[20", "0~he\x1b[Allo\r\x1b[2", "01~y")).toEqual([keyDown(Key.X), text("x"), paste("he\x1b[Allo\r"), keyDown(Key.Y), text("y")]);
    });

    test("the markers win over kitty key reports, an empty paste sends nothing, and stopping forgets a paste in progress", () => {
        const {terminal, input, events} = started();
        terminal.feed(`${KITTY_FLAGS_WITH_EVENT_TYPES_REPLY}\x1b[200~\x1b[201~\x1b[200~kitty\x1b[201~\x1b[200~lost`);
        input.stop();
        input.start();
        terminal.feed("\x1b[201~");
        expect(events).toEqual([paste("kitty")]);
    });

    test("a paste ConPTY sends in win32-input-mode (markers as virtual-key-0 key-downs, text as key records, an emoji by Alt+Numpad) is one paste event", () => {
        const pasted = CONPTY_WIN32_PASTE_OF_A_RETURN_AND_AN_EMOJI;
        expect(eventsOf(pasted.join(""), ...pasted)).toEqual([paste("a\r😀"), paste("a\r😀")]);
    });

    test("virtual-key-0 records that only begin a marker are replayed as ordinary records, and a real Escape key is never held back", () => {
        expect(eventsOf(`\x1b[0;0;27;1;0;1_\x1b[0;0;91;1;0;1_${win32Down(W)}${win32Down(ESCAPE)}`)).toEqual([text("["), keyDown(Key.W), text("w"), keyDown(Key.Escape)]);
    });
});
