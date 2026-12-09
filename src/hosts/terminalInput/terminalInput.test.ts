import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform, MemoryTerminal} from "../../engine/testing/memoryPlatform";
import {Input, Key, NO_MODIFIERS, PointerButton} from "../../engine/input";
import type {InputEvent, InputEventSink, KeyDownEvent, KeyUpEvent, Modifiers} from "../../engine/input";
import {TerminalInput} from "./terminalInput";
import type {TerminalInputOptions} from "./terminalInput";

const SHORT_RELEASE_DELAY_MS = 5;
const LONGER_THAN_RELEASE_DELAY_MS = 30;
const LONGER_THAN_TRAILING_ESCAPE_WAIT_MS = 600;
const MOUSE_OFF = false;
const REPEATED = true;
const ENABLE_KEY_REPORTING = "\x1b[>27u\x1b[?9001h\x1b[?1004h\x1b[?2004h\x1b[?u";
const RESTORE_KEY_REPORTING = "\x1b[?2004l\x1b[?1004l\x1b[?9001l\x1b[<u";
const KITTY_FLAGS_WITH_EVENT_TYPES_REPLY = "\x1b[?27u";
const KITTY_FLAGS_WITHOUT_EVENT_TYPES_REPLY = "\x1b[?1u";
const ENABLE_MOUSE = "\x1b[?1003h\x1b[?1006h\x1b[?1016$p\x1b[16t";
const DISABLE_MOUSE = "\x1b[?1003l\x1b[?1006l\x1b[?1016l";

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

class RecordingSink implements InputEventSink {
    public readonly events: InputEvent[] = [];

    public enqueue(event: InputEvent): void {
        this.events.push(event);
    }

    public keyDowns(): KeyDownEvent[] {
        return this.events.filter((event): event is KeyDownEvent => event.type === "keyDown");
    }
}

function terminalInput(options: Partial<TerminalInputOptions> & {readonly terminal: MemoryTerminal}): {input: TerminalInput, sink: RecordingSink, platform: MemoryPlatform} {
    const sink = new RecordingSink();
    const platform = new MemoryPlatform();
    const input = new TerminalInput({platform, sink, keyReleaseDelayMs: SHORT_RELEASE_DELAY_MS, ...options});
    return {input, sink, platform};
}

function keyDown(key: Key, modifiers: Partial<Modifiers> = {}, repeat = false): KeyDownEvent {
    return {type: "keyDown", key, repeat, ...NO_MODIFIERS, ...modifiers};
}

function keyUp(key: Key, modifiers: Partial<Modifiers> = {}): KeyUpEvent {
    return {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers};
}

function text(typed: string): InputEvent {
    return {type: "text", text: typed};
}

const KEY_DOWN = 1;
const KEY_UP = 0;
const NO_CONTROL_KEYS = 0;
const SINGLE_PRESS = 1;
const THREE_PRESSES = 3;
const RIGHT_ALT_PRESSED = 0x1;
const LEFT_ALT_PRESSED = 0x2;
const LEFT_CTRL_PRESSED = 0x8;
const SHIFT_PRESSED = 0x10;
const ENHANCED_KEY = 0x100;
const NO_CHARACTER = 0;

const VK_RETURN = 0x0d;
const SCAN_RETURN = 0x1c;
const CHARACTER_RETURN = 0x0d;
const VK_SHIFT = 0x10;
const SCAN_LEFT_SHIFT = 0x2a;
const VK_CONTROL = 0x11;
const SCAN_LEFT_CTRL = 0x1d;
const VK_MENU = 0x12;
const SCAN_ALT = 0x38;
const VK_SPACE = 0x20;
const SCAN_SPACE = 0x39;
const CHARACTER_SPACE = 0x20;
const VK_UP = 0x26;
const SCAN_UP = 0x48;
const VK_1 = 0x31;
const SCAN_1 = 0x02;
const CHARACTER_EXCLAMATION_MARK = 0x21;
const VK_A = 0x41;
const SCAN_A = 0x1e;
const CHARACTER_A = 0x61;
const VK_C = 0x43;
const SCAN_C = 0x2e;
const CHARACTER_CTRL_C = 0x03;
const VK_Q = 0x51;
const SCAN_Q = 0x10;
const CHARACTER_AT_SIGN = 0x40;
const VK_W = 0x57;
const SCAN_W = 0x11;
const CHARACTER_W = 0x77;
const VK_OEM_2 = 0xbf;
const SCAN_SLASH = 0x35;
const VK_APPS = 0x5d;
const SCAN_APPS = 0x5d;
const CHARACTER_QUESTION_MARK = 0x3f;

function win32Key(virtualKey: number, scanCode: number, character: number, keyDown: number, controlKeyState = NO_CONTROL_KEYS, repeatCount = SINGLE_PRESS): string {
    return `\x1b[${virtualKey};${scanCode};${character};${keyDown};${controlKeyState};${repeatCount}_`;
}

describe("TerminalInput keys", () => {
    test("terminal bytes become key events in a world's Input", () => {
        const terminal = new MemoryTerminal();
        const world = new Input();
        const input = new TerminalInput({terminal, platform: new MemoryPlatform(), sink: world, mouse: MOUSE_OFF}).start();
        try {
            terminal.feed("\x1b[A");
            terminal.feed("W");
            terminal.feed("\x1b[1;5C");
            world.beginFrame();
            expect(world.keyPressed(Key.Up)).toBe(true);
            expect(world.keyHeld(Key.W)).toBe(true);
            expect(world.events.filter(event => event.type === "keyDown")).toEqual([
                keyDown(Key.Up),
                keyDown(Key.W, {shift: true}),
                keyDown(Key.Right, {ctrl: true}),
            ]);
            expect(world.events.filter(event => event.type === "text")).toEqual([{type: "text", text: "W"}]);
        } finally {
            input.stop();
        }
    });

    test("named keys, control letters, alt and punctuation map to Key members", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed("\r\n\t\x7f \x1b[3~\x1b[5~\x1bOP\x1b[24~");
        terminal.feed("\x03\x1bx[]{-=_");
        input.stop();
        expect(sink.keyDowns().map(event => event.key)).toEqual([
            Key.Enter, Key.Enter, Key.Tab, Key.Backspace, Key.Space, Key.Delete, Key.PageUp, Key.F1, Key.F12,
            Key.C, Key.X, Key.BracketLeft, Key.BracketRight, Key.BracketLeft, Key.Minus, Key.Equal, Key.Minus,
        ]);
        const [ctrlC, altX, , , shiftedBracket] = sink.keyDowns().slice(9);
        expect([ctrlC.ctrl, altX.alt, shiftedBracket.shift]).toEqual([true, true, true]);
    });

    test("only printable characters typed without ctrl or alt become text; others are text only", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed("a \r\x03\x1bxé");
        input.stop();
        expect(sink.events.filter(event => event.type === "text")).toEqual([
            {type: "text", text: "a"}, {type: "text", text: " "}, {type: "text", text: "é"},
        ]);
        expect(sink.keyDowns().map(event => event.key)).toEqual([Key.A, Key.Space, Key.Enter, Key.C, Key.X]);
    });

    test("a key arriving again before the release delay repeats; silence releases it", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            terminal.feed("w");
            terminal.feed("w");
            expect(sink.keyDowns().map(event => event.repeat)).toEqual([false, true]);
            await sleep(LONGER_THAN_RELEASE_DELAY_MS);
            expect(sink.events.filter(event => event.type === "keyUp")).toEqual([{type: "keyUp", key: Key.W, ...NO_MODIFIERS}]);
            terminal.feed("w");
            expect(sink.keyDowns()[2].repeat).toBe(false);
            expect(input.keyProtocol).toBe("legacy");
        } finally {
            input.stop();
        }
    });

    test("a lone Escape byte arrives as a plain Escape once nothing follows it; Escape twice is Alt+Escape", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            terminal.feed("\x1b");
            await sleep(LONGER_THAN_TRAILING_ESCAPE_WAIT_MS);
            terminal.feed("\x1b\x1b");
            await sleep(LONGER_THAN_TRAILING_ESCAPE_WAIT_MS);
            expect(sink.keyDowns()).toEqual([keyDown(Key.Escape), keyDown(Key.Escape, {alt: true})]);
        } finally {
            input.stop();
        }
    });

    test("scripted bytes waiting before start reach the sink", () => {
        const terminal = new MemoryTerminal({input: ["\x03"]});
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        input.stop();
        expect(sink.keyDowns()[0]).toEqual(keyDown(Key.C, {ctrl: true}));
    });

    test("a sink that stops input while scripted bytes arrive leaves it stopped", () => {
        const terminal = new MemoryTerminal({input: ["\x03", "x"]});
        const platform = new MemoryPlatform();
        const seen: InputEvent[] = [];
        const input: TerminalInput = new TerminalInput({
            terminal,
            platform,
            sink: {
                enqueue(event: InputEvent): void {
                    seen.push(event);
                    if (event.type === "keyDown" && event.ctrl && event.key === Key.C) input.stop();
                },
            },
        });
        input.start();
        expect(input.running).toBe(false);
        expect(terminal.started).toBe(false);
        expect(seen).toEqual([keyDown(Key.C, {ctrl: true}), {type: "keyUp", key: Key.C, ...NO_MODIFIERS}]);
        expect(terminal.text().includes("\x1b[?1003h")).toBe(false);
        expect(terminal.text().includes(ENABLE_KEY_REPORTING)).toBe(false);
        expect(terminal.text().includes(RESTORE_KEY_REPORTING)).toBe(false);
        platform.exit();
        expect(input.running).toBe(false);
    });

    test("stopping releases every key still waiting for its synthetic release", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF, keyReleaseDelayMs: 60_000});
        input.start();
        terminal.feed("ab");
        input.stop();
        expect(sink.events.filter(event => event.type === "keyUp").map(event => (event as {key: Key}).key)).toEqual([Key.A, Key.B]);
    });
});

describe("TerminalInput mouse", () => {
    test("mouse reports are split from key bytes in arrival order, at the centre of their 0-based cells", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal});
        input.start();
        terminal.feed("a\x1b[<0;10;5Mb");
        input.stop();
        expect(sink.events.slice(0, 5)).toEqual([
            keyDown(Key.A),
            {type: "text", text: "a"},
            {type: "pointerDown", button: PointerButton.Left, x: 9.5, y: 4.5, ...NO_MODIFIERS},
            keyDown(Key.B),
            {type: "text", text: "b"},
        ]);
    });

    test("motion, release, wheel and modifier bits", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal});
        input.start();
        terminal.feed("\x1b[<2;1;1M\x1b[<34;3;2M\x1b[<35;4;2M\x1b[<2;4;2m\x1b[<64;5;5M\x1b[<65;5;5M\x1b[<28;2;2M");
        input.stop();
        expect(sink.events).toEqual([
            {type: "pointerDown", button: PointerButton.Right, x: 0.5, y: 0.5, ...NO_MODIFIERS},
            {type: "pointerMove", x: 2.5, y: 1.5, ...NO_MODIFIERS},
            {type: "pointerMove", x: 3.5, y: 1.5, ...NO_MODIFIERS},
            {type: "pointerUp", button: PointerButton.Right, x: 3.5, y: 1.5, ...NO_MODIFIERS},
            {type: "wheel", delta: 1, x: 4.5, y: 4.5, ...NO_MODIFIERS},
            {type: "wheel", delta: -1, x: 4.5, y: 4.5, ...NO_MODIFIERS},
            {type: "pointerDown", button: PointerButton.Left, x: 1.5, y: 1.5, ctrl: true, alt: true, shift: true, meta: false},
            {type: "pointerUp", button: PointerButton.Left, x: 1.5, y: 1.5, ...NO_MODIFIERS},
        ]);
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
const SPELLED_VIRTUAL_KEY = 0;
const SPELLED_SCAN_CODE = 0;

function pressed(x: number, y: number): InputEvent {
    return {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function released(x: number, y: number): InputEvent {
    return {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function spelledByConpty(sequence: string): string {
    return [...sequence].map(character => win32Key(SPELLED_VIRTUAL_KEY, SPELLED_SCAN_CODE, character.charCodeAt(0), KEY_DOWN)).join("");
}

describe("TerminalInput pixel mouse coordinates", () => {
    test("a terminal that recognises SGR-Pixels is switched to it once the cell size is known, then reports 1-based pixels that become fractional cells", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, keyReporting: "legacy"});
        input.start();
        terminal.clear();
        terminal.feed("\x1b[<0;3;2M");
        terminal.feed(PIXEL_COORDINATES_RESET_REPLY);
        const writtenBeforeCellSize = terminal.text();
        terminal.feed(CELL_SIZE_8_BY_16_REPLY);
        const writtenAfterCellSize = terminal.text();
        terminal.feed("\x1b[<0;3;2m");
        const beforeConfirmation = input.pixelCoordinates;
        terminal.feed(PIXEL_COORDINATES_SET_REPLY);
        terminal.feed("\x1b[<0;45;41M\x1b[<32;1;1M\x1b[<64;81;17M\x1b[<0;1;1m");
        const detected = input.pixelCoordinates;
        input.stop();
        expect([writtenBeforeCellSize, writtenAfterCellSize, beforeConfirmation, detected]).toEqual(["", ENABLE_PIXEL_COORDINATES, "requested", "on"]);
        expect(sink.events).toEqual([
            pressed(2.5, 1.5), released(2.5, 1.5),
            pressed(5.5, 2.5),
            {type: "pointerMove", x: 0, y: 0, ...NO_MODIFIERS},
            {type: "wheel", delta: 1, x: 10, y: 1, ...NO_MODIFIERS},
            released(0, 0),
        ]);
    });

    test("the mode and cell size replies split across chunks are held until they complete", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, keyReporting: "legacy"});
        input.start();
        terminal.clear();
        terminal.feed("\x1b[6;1");
        terminal.feed("6;8t\x1b[?1016;");
        terminal.feed("2$");
        terminal.feed("y");
        const written = terminal.text();
        const events = [...sink.events];
        input.stop();
        expect([written, events]).toEqual([ENABLE_PIXEL_COORDINATES, []]);
    });

    test("a terminal that does not recognise SGR-Pixels, or never answers the query, keeps whole cells and is never asked to switch", () => {
        const unrecognising = new MemoryTerminal();
        const first = terminalInput({terminal: unrecognising, keyReporting: "legacy"});
        first.input.start();
        unrecognising.clear();
        unrecognising.feed(`${PIXEL_COORDINATES_UNRECOGNIZED_REPLY}${CELL_SIZE_8_BY_16_REPLY}\x1b[<0;45;41M`);
        const unrecognised = first.input.pixelCoordinates;
        first.input.stop();
        const silent = new MemoryTerminal();
        const second = terminalInput({terminal: silent, keyReporting: "legacy"});
        second.input.start();
        silent.clear();
        silent.feed(`${CELL_SIZE_8_BY_16_REPLY}\x1b[<0;45;41M`);
        const unanswered = second.input.pixelCoordinates;
        second.input.stop();
        expect([unrecognised, unanswered]).toEqual(["unsupported", "unanswered"]);
        expect([unrecognising.text(), silent.text()]).toEqual([DISABLE_MOUSE, DISABLE_MOUSE]);
        expect([first.sink.events[0], second.sink.events[0]]).toEqual([pressed(44.5, 40.5), pressed(44.5, 40.5)]);
    });

    test("a terminal that leaves SGR-Pixels reset after being asked is not asked again, nor for the cell size on a resize", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, keyReporting: "legacy"});
        input.start();
        terminal.clear();
        terminal.feed(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_16_BY_32_REPLY}`);
        terminal.resize(RESIZED_COLUMNS, RESIZED_ROWS);
        terminal.feed("\x1b[<0;3;2M");
        const written = terminal.text();
        const refused = input.pixelCoordinates;
        input.stop();
        expect([written, refused, sink.events[0]]).toEqual([ENABLE_PIXEL_COORDINATES, "unsupported", pressed(2.5, 1.5)]);
    });

    test("a resize asks for the cell size again and later reports use the new size; stopping stops watching and forgets what was detected", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, keyReporting: "legacy"});
        input.start();
        terminal.feed(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}${PIXEL_COORDINATES_SET_REPLY}`);
        terminal.clear();
        terminal.resize(RESIZED_COLUMNS, RESIZED_ROWS);
        const asked = terminal.text();
        terminal.feed(`${CELL_SIZE_16_BY_32_REPLY}\x1b[<0;17;33M\x1b[<0;17;33m`);
        input.stop();
        const watchedAfterStop = terminal.resizeListenerCount;
        input.start();
        terminal.feed("\x1b[<0;17;33M");
        const restarted = input.pixelCoordinates;
        input.stop();
        expect([asked, watchedAfterStop, restarted]).toEqual([QUERY_CELL_SIZE, 0, "unanswered"]);
        expect(sink.events.slice(0, 3)).toEqual([pressed(1, 1), released(1, 1), pressed(16.5, 32.5)]);
    });

    test("in win32-input-mode, replies that ConPTY spells as virtual-key-0 records are read as replies, while other spelled sequences are still typed", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, keyReporting: "legacy"});
        input.start();
        terminal.clear();
        terminal.feed(spelledByConpty(`${PIXEL_COORDINATES_RESET_REPLY}${CELL_SIZE_8_BY_16_REPLY}`));
        const written = terminal.text();
        terminal.feed(spelledByConpty("\x1b[?5x"));
        const events = [...sink.events];
        input.stop();
        expect(written).toBe(ENABLE_PIXEL_COORDINATES);
        expect(events).toEqual([text("["), text("?"), text("5"), text("x")]);
    });
});

describe("TerminalInput on a terminal input source", () => {
    test("terminal modes are written on start and undone on stop", () => {
        const terminal = new MemoryTerminal();
        const {input} = terminalInput({terminal, mouse: true, hideCursor: true});
        input.start();
        expect(terminal.started).toBe(true);
        expect(terminal.text()).toBe(`${ENABLE_MOUSE}\x1b[?25l${ENABLE_KEY_REPORTING}`);
        input.stop();
        expect(terminal.started).toBe(false);
        expect(terminal.text()).toBe(`${ENABLE_MOUSE}\x1b[?25l${ENABLE_KEY_REPORTING}${RESTORE_KEY_REPORTING}${DISABLE_MOUSE}\x1b[?25h`);
    });

    test("legacy key reporting writes only the mouse and cursor modes", () => {
        const terminal = new MemoryTerminal();
        const {input} = terminalInput({terminal, mouse: true, hideCursor: true, keyReporting: "legacy"});
        input.start();
        expect(terminal.text()).toBe(`${ENABLE_MOUSE}\x1b[?25l`);
        input.stop();
        expect(terminal.text()).toBe(`${ENABLE_MOUSE}\x1b[?25l${DISABLE_MOUSE}\x1b[?25h`);
    });

    test("host exit restores the terminal through the platform's exit hook, once", () => {
        const terminal = new MemoryTerminal();
        const {input, platform} = terminalInput({terminal});
        input.start();
        platform.exit();
        expect(input.running).toBe(false);
        expect(terminal.started).toBe(false);
        expect(terminal.text().endsWith(`${RESTORE_KEY_REPORTING}${DISABLE_MOUSE}`)).toBe(true);
        input.stop();
        platform.exit();
        expect(terminal.text().split(RESTORE_KEY_REPORTING).length).toBe(2);
    });

    test("a non-interactive terminal leaves input stopped", () => {
        const terminal = new MemoryTerminal({interactive: false});
        const {input} = terminalInput({terminal, noTTY: "silent"});
        input.start();
        expect(input.running).toBe(false);
        expect(terminal.started).toBe(false);
        expect(terminal.text()).toBe("");
        const {input: strict} = terminalInput({terminal, noTTY: "throw"});
        expect(() => strict.start()).toThrow("not a TTY");
    });

    test("start and stop are idempotent and input can restart", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start().start();
        input.stop().stop();
        input.start();
        terminal.feed("q");
        input.stop();
        expect(sink.keyDowns()).toEqual([keyDown(Key.Q)]);
    });

    test("stopping forgets the detected protocol and every reported key, so a restart detects again", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        terminal.feed("\x1b[119u");
        input.stop();
        expect(input.keyProtocol).toBe("legacy");
        expect(sink.events).toEqual([keyDown(Key.W), text("w"), keyUp(Key.W)]);
        input.start();
        terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN));
        expect(input.keyProtocol).toBe("win32InputMode");
        input.stop();
    });
});

describe("TerminalInput kitty keyboard protocol", () => {
    test("a flags reply with event types switches to reported releases: press, repeat and release of a letter", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            expect(input.keyProtocol).toBe("legacy");
            terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
            expect(input.keyProtocol).toBe("kitty");
            terminal.feed("\x1b[119;;119u");
            terminal.feed("\x1b[119;1:2;119u");
            await sleep(LONGER_THAN_RELEASE_DELAY_MS);
            expect(sink.events).toEqual([keyDown(Key.W), text("w"), keyDown(Key.W, {}, REPEATED), text("w")]);
            terminal.feed("\x1b[119;1:3u");
            expect(sink.events.slice(4)).toEqual([keyUp(Key.W)]);
        } finally {
            input.stop();
        }
    });

    test("arrows in legacy and event-type forms, function keys, modified keys, keypad and shifted text", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        terminal.feed("\x1b[A\x1b[1;1:3A");
        terminal.feed("\x1b[1;5:1C\x1b[1;5:3C");
        terminal.feed("\x1b[13~\x1b[13;1:3~");
        terminal.feed("\x1b[97;6u\x1b[97;6:3u");
        terminal.feed("\x1b[57441;2u\x1b[49;2;33u\x1b[49;2:3u\x1b[57441;1:3u");
        terminal.feed("\x1b[57399;;48u\x1b[57399;1:3u");
        terminal.feed("\x1b[99;5u\x1b[99;5:3u\x1b[27u\x1b[27;1:3u");
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.Up), keyUp(Key.Up),
            keyDown(Key.Right, {ctrl: true}), keyUp(Key.Right, {ctrl: true}),
            keyDown(Key.F3), keyUp(Key.F3),
            keyDown(Key.A, {ctrl: true, shift: true}), keyUp(Key.A, {ctrl: true, shift: true}),
            keyDown(Key.Num1, {shift: true}), text("!"), keyUp(Key.Num1, {shift: true}),
            keyDown(Key.Num0), text("0"), keyUp(Key.Num0),
            keyDown(Key.C, {ctrl: true}), keyUp(Key.C, {ctrl: true}),
            keyDown(Key.Escape), keyUp(Key.Escape),
        ]);
    });

    test("the menu key and Shift+F10 arrive as the keys that ask for a context menu", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        terminal.feed("\x1b[57363u\x1b[57363;1:3u\x1b[21;2~\x1b[21;2:3~");
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([keyDown(Key.ContextMenu), keyUp(Key.ContextMenu), keyDown(Key.F10, {shift: true}), keyUp(Key.F10, {shift: true})]);
    });

    test("a lone press and release of either Alt key arrives as the Alt keyDown and keyUp an Alt tap is made of", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        terminal.feed("\x1b[57443;3u\x1b[57443;1:3u\x1b[57449;3u\x1b[57449;3:2u\x1b[57449;1:3u");
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.Alt, {alt: true}), keyUp(Key.Alt),
            keyDown(Key.Alt, {alt: true}), keyDown(Key.Alt, {alt: true}, true), keyUp(Key.Alt),
        ]);
    });

    test("an event type proves reported releases without a flags reply; a press before it is still released", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            terminal.feed("\x1b[97u");
            expect(input.keyProtocol).toBe("legacy");
            terminal.feed("\x1b[97;1:3u");
            expect(input.keyProtocol).toBe("kitty");
            await sleep(LONGER_THAN_RELEASE_DELAY_MS);
            expect(sink.events).toEqual([keyDown(Key.A), text("a"), keyUp(Key.A)]);
        } finally {
            input.stop();
        }
    });

    test("a flags reply without event types keeps synthesizing releases", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            terminal.feed(KITTY_FLAGS_WITHOUT_EVENT_TYPES_REPLY);
            terminal.feed("\x1b[97;5u");
            terminal.feed("\x1b[A");
            expect(input.keyProtocol).toBe("legacy");
            await sleep(LONGER_THAN_RELEASE_DELAY_MS);
            expect(sink.events).toEqual([keyDown(Key.A, {ctrl: true}), keyDown(Key.Up), keyUp(Key.A), keyUp(Key.Up)]);
        } finally {
            input.stop();
        }
    });
});

describe("TerminalInput win32-input-mode", () => {
    test("a letter goes down, repeats while held and goes up only when reported", async () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        try {
            terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN));
            expect(input.keyProtocol).toBe("win32InputMode");
            terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN));
            await sleep(LONGER_THAN_RELEASE_DELAY_MS);
            expect(sink.events).toEqual([keyDown(Key.W), text("w"), keyDown(Key.W, {}, REPEATED), text("w")]);
            terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_UP));
            expect(sink.events.slice(4)).toEqual([keyUp(Key.W)]);
        } finally {
            input.stop();
        }
    });

    test("arrows, space, Ctrl+C and a shifted punctuation key; bare modifier keys are ignored", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(win32Key(VK_UP, SCAN_UP, NO_CHARACTER, KEY_DOWN, ENHANCED_KEY));
        terminal.feed(win32Key(VK_UP, SCAN_UP, NO_CHARACTER, KEY_UP, ENHANCED_KEY));
        terminal.feed(win32Key(VK_SPACE, SCAN_SPACE, CHARACTER_SPACE, KEY_DOWN));
        terminal.feed(win32Key(VK_SPACE, SCAN_SPACE, CHARACTER_SPACE, KEY_UP));
        terminal.feed(win32Key(VK_CONTROL, SCAN_LEFT_CTRL, NO_CHARACTER, KEY_DOWN, LEFT_CTRL_PRESSED));
        terminal.feed(win32Key(VK_C, SCAN_C, CHARACTER_CTRL_C, KEY_DOWN, LEFT_CTRL_PRESSED));
        terminal.feed(win32Key(VK_C, SCAN_C, CHARACTER_CTRL_C, KEY_UP, LEFT_CTRL_PRESSED));
        terminal.feed(win32Key(VK_CONTROL, SCAN_LEFT_CTRL, NO_CHARACTER, KEY_UP));
        terminal.feed(win32Key(VK_SHIFT, SCAN_LEFT_SHIFT, NO_CHARACTER, KEY_DOWN, SHIFT_PRESSED));
        terminal.feed(win32Key(VK_OEM_2, SCAN_SLASH, CHARACTER_QUESTION_MARK, KEY_DOWN, SHIFT_PRESSED));
        terminal.feed(win32Key(VK_OEM_2, SCAN_SLASH, CHARACTER_QUESTION_MARK, KEY_UP, SHIFT_PRESSED));
        terminal.feed(win32Key(VK_1, SCAN_1, CHARACTER_EXCLAMATION_MARK, KEY_DOWN, SHIFT_PRESSED));
        terminal.feed(win32Key(VK_1, SCAN_1, CHARACTER_EXCLAMATION_MARK, KEY_UP, SHIFT_PRESSED));
        terminal.feed(win32Key(VK_SHIFT, SCAN_LEFT_SHIFT, NO_CHARACTER, KEY_UP));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.Up), keyUp(Key.Up),
            keyDown(Key.Space), text(" "), keyUp(Key.Space),
            keyDown(Key.C, {ctrl: true}), keyUp(Key.C, {ctrl: true}),
            keyDown(Key.Slash, {shift: true}), text("?"), keyUp(Key.Slash, {shift: true}),
            keyDown(Key.Num1, {shift: true}), text("!"), keyUp(Key.Num1, {shift: true}),
        ]);
    });

    test("the menu key arrives as the context menu key", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(win32Key(VK_APPS, SCAN_APPS, NO_CHARACTER, KEY_DOWN, ENHANCED_KEY));
        terminal.feed(win32Key(VK_APPS, SCAN_APPS, NO_CHARACTER, KEY_UP, ENHANCED_KEY));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([keyDown(Key.ContextMenu), keyUp(Key.ContextMenu)]);
    });

    test("a lone Alt press and release arrives as the Alt keyDown and keyUp an Alt tap is made of", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(win32Key(VK_MENU, SCAN_ALT, NO_CHARACTER, KEY_DOWN, LEFT_ALT_PRESSED));
        terminal.feed(win32Key(VK_MENU, SCAN_ALT, NO_CHARACTER, KEY_UP));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([keyDown(Key.Alt, {alt: true}), keyUp(Key.Alt)]);
    });

    test("Ctrl+C reaches a world's Input as the ctrl keyDown of C that quits the demos", () => {
        const terminal = new MemoryTerminal();
        const world = new Input();
        const input = new TerminalInput({terminal, platform: new MemoryPlatform(), sink: world, mouse: MOUSE_OFF}).start();
        try {
            terminal.feed(win32Key(VK_CONTROL, SCAN_LEFT_CTRL, NO_CHARACTER, KEY_DOWN, LEFT_CTRL_PRESSED));
            terminal.feed(win32Key(VK_C, SCAN_C, CHARACTER_CTRL_C, KEY_DOWN, LEFT_CTRL_PRESSED));
            world.beginFrame();
            expect(world.keyPressed(Key.C)).toBe(true);
            expect(world.events).toEqual([keyDown(Key.C, {ctrl: true})]);
        } finally {
            input.stop();
        }
    });

    test("AltGr text, a repeat count, and a key-up for a key pressed before start", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(win32Key(VK_RETURN, SCAN_RETURN, CHARACTER_RETURN, KEY_UP));
        terminal.feed(win32Key(VK_Q, SCAN_Q, CHARACTER_AT_SIGN, KEY_DOWN, RIGHT_ALT_PRESSED | LEFT_CTRL_PRESSED));
        terminal.feed(win32Key(VK_A, SCAN_A, CHARACTER_A, KEY_DOWN, NO_CONTROL_KEYS, THREE_PRESSES));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.Q, {ctrl: true, alt: true}), text("@"),
            keyDown(Key.A), text("aaa"),
        ]);
    });
});

describe("TerminalInput report parsing", () => {
    test("key reports, mouse reports and plain key bytes in one chunk keep their order", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal});
        input.start();
        terminal.feed(`${win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN)}\x1b[<0;10;5Mq\x1b[<0;10;5m${win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_UP)}`);
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.W), text("w"),
            {type: "pointerDown", button: PointerButton.Left, x: 9.5, y: 4.5, ...NO_MODIFIERS},
            keyDown(Key.Q), text("q"),
            {type: "pointerUp", button: PointerButton.Left, x: 9.5, y: 4.5, ...NO_MODIFIERS},
            keyUp(Key.W),
        ]);
    });

    test("a report split across chunks is held until it completes", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed("\x1b[?2");
        terminal.feed("7u\x1b[87;17;1");
        terminal.feed("19;1;0;1_\x1b");
        terminal.feed("[87;17;119;0;0;1_");
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([keyDown(Key.W), text("w"), keyUp(Key.W)]);
    });

    test("focus loss releases held keys; focus reports become focus events", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN));
        terminal.feed("\x1b[O");
        terminal.feed("\x1b[I");
        terminal.feed(win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_UP));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([
            keyDown(Key.W), text("w"), keyUp(Key.W),
            {type: "focus", focused: false}, {type: "focus", focused: true},
        ]);
    });
});

function paste(pasted: string): InputEvent {
    return {type: "paste", text: pasted};
}

const VK_ESCAPE = 0x1b;
const SCAN_ESCAPE = 0x01;
const CHARACTER_ESCAPE = 0x1b;
const CONPTY_WIN32_PASTE_OF_A_RETURN_AND_AN_EMOJI = [
    "\x1b[0;0;27;1;0;1_", "\x1b[0;0;91;1;0;1_", "\x1b[0;0;50;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;126;1;0;1_",
    "\x1b[65;30;97;1;0;1_", "\x1b[65;30;97;0;0;1_", "\x1b[13;28;13;1;0;1_", "\x1b[13;28;13;0;0;1_",
    "\x1b[18;56;0;1;2;1_", "\x1b[102;77;0;1;2;1_", "\x1b[102;77;0;0;2;1_", "\x1b[99;81;0;1;2;1_", "\x1b[99;81;0;0;2;1_", "\x1b[18;56;55357;0;0;1_",
    "\x1b[18;56;0;1;2;1_", "\x1b[102;77;0;1;2;1_", "\x1b[102;77;0;0;2;1_", "\x1b[99;81;0;1;2;1_", "\x1b[99;81;0;0;2;1_", "\x1b[18;56;56832;0;0;1_",
    "\x1b[0;0;27;1;0;1_", "\x1b[0;0;91;1;0;1_", "\x1b[0;0;50;1;0;1_", "\x1b[0;0;48;1;0;1_", "\x1b[0;0;49;1;0;1_", "\x1b[0;0;126;1;0;1_",
];

describe("TerminalInput bracketed paste", () => {
    test("everything between the paste markers is one paste event with no key or text events, even split across chunks", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed("x\x1b[20");
        terminal.feed("0~he\x1b[Allo\r\x1b[2");
        terminal.feed("01~y");
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([keyDown(Key.X), text("x"), paste("he\x1b[Allo\r"), keyDown(Key.Y), text("y")]);
    });

    test("the markers win over kitty key reports, an empty paste sends nothing, and stopping forgets a paste in progress", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(KITTY_FLAGS_WITH_EVENT_TYPES_REPLY);
        terminal.feed("\x1b[200~\x1b[201~\x1b[200~kitty\x1b[201~\x1b[200~lost");
        input.stop();
        input.start();
        terminal.feed("\x1b[201~");
        input.stop();
        expect(sink.events).toEqual([paste("kitty")]);
    });

    test("a paste ConPTY sends in win32-input-mode (markers as virtual-key-0 key-downs, text as key records, an emoji by Alt+Numpad) is one paste event", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(CONPTY_WIN32_PASTE_OF_A_RETURN_AND_AN_EMOJI.join(""));
        for (const record of CONPTY_WIN32_PASTE_OF_A_RETURN_AND_AN_EMOJI) terminal.feed(record);
        const events = [...sink.events];
        const protocol = input.keyProtocol;
        input.stop();
        expect(events).toEqual([paste("a\r😀"), paste("a\r😀")]);
        expect(protocol).toBe("win32InputMode");
    });

    test("virtual-key-0 records that only begin a marker are replayed as ordinary records, and a real Escape key is never held back", () => {
        const terminal = new MemoryTerminal();
        const {input, sink} = terminalInput({terminal, mouse: MOUSE_OFF});
        input.start();
        terminal.feed(`\x1b[0;0;27;1;0;1_\x1b[0;0;91;1;0;1_${win32Key(VK_W, SCAN_W, CHARACTER_W, KEY_DOWN)}`);
        terminal.feed(win32Key(VK_ESCAPE, SCAN_ESCAPE, CHARACTER_ESCAPE, KEY_DOWN));
        const events = [...sink.events];
        input.stop();
        expect(events).toEqual([text("["), keyDown(Key.W), text("w"), keyDown(Key.Escape)]);
    });
});
