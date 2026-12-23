import {describe, expect, test} from "../../testing/harness";
import {FAKE_CARET_UNITS, FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {DEFAULT_FLEX_CONTAINER, DEFAULT_FLEX_SIZE, FlexLayout} from "./flexLayout";
import type {FlexLayoutTree} from "./flexLayout";
import {FlexScrollCaps} from "./flexScrollCaps";
import type {FlexContainerStyle, FlexFieldContent, FlexImageSize, FlexOffsetStyle, FlexScrollStyle, FlexSizeStyle, UiBorderStyle, UiTextWrap} from "./flexStyle";

const SCREEN_WIDTH = 80;
const SCREEN_HEIGHT = 24;

interface NodeSpec {
    readonly name: string;
    readonly container?: Partial<FlexContainerStyle>;
    readonly size?: Partial<FlexSizeStyle>;
    readonly offset?: Partial<FlexOffsetStyle>;
    readonly text?: string;
    readonly wrap?: UiTextWrap;
    readonly leadingColumns?: number;
    readonly trailingColumns?: number;
    readonly field?: FlexFieldContent;
    readonly image?: FlexImageSize;
    readonly scroll?: Partial<FlexScrollStyle>;
    readonly border?: UiBorderStyle;
    readonly scale?: number;
    readonly children?: readonly NodeSpec[];
}

type Numbers = readonly number[];

interface LaidOutTree {
    rects(...names: readonly string[]): Numbers[];
    clip(name: string): Numbers;
    scroll(name: string): Numbers;
    verticalBar(name: string): Numbers;
    horizontalBar(name: string): Numbers;
}

const X = 0, Y = 1, WIDTH = 2, HEIGHT = 3;
const BAR_LENGTH = 2;
const NO_OFFSET: FlexOffsetStyle = {x: 0, y: 0, anchorX: 0, anchorY: 0};
const NO_SCROLL: FlexScrollStyle = {scrollX: 0, scrollY: 0, horizontalScrollEnabled: false, verticalScrollEnabled: true, scrollbar: "never"};
const HIDDEN_BAR: Numbers = [0, 0, 0, 0, 0];
const LEADING_COLUMNS = 4;
const TRAILING_COLUMNS = 2;
const HORIZONTAL_ONLY: Partial<FlexScrollStyle> = {horizontalScrollEnabled: true, verticalScrollEnabled: false};
const BOTH_AXES: Partial<FlexScrollStyle> = {horizontalScrollEnabled: true, verticalScrollEnabled: true};
const FILL_WIDTH: Partial<FlexSizeStyle> = {widthMode: "fill"};
const FILL_HEIGHT: Partial<FlexSizeStyle> = {heightMode: "fill"};
const MANY_ROWS = 100;
const GALLERY_ROWS = 10_000;
const DOUBLE_SCALE = 2;
const HALF_SCALE = 0.5;

function treeOf(root: NodeSpec): {readonly tree: FlexLayoutTree, readonly names: readonly string[]} {
    const specs: NodeSpec[] = [], subtreeEnd: number[] = [];
    const visit = (spec: NodeSpec): void => {
        const index = specs.push(spec) - 1;
        for (const child of spec.children ?? []) visit(child);
        subtreeEnd[index] = specs.length;
    };
    visit(root);
    return {
        names: specs.map(spec => spec.name),
        tree: {
            count: specs.length,
            subtreeEnd: Int32Array.from(subtreeEnd),
            containers: specs.map(({container}) => container && {...DEFAULT_FLEX_CONTAINER, ...container}),
            sizes: specs.map(({size}) => size && {...DEFAULT_FLEX_SIZE, ...size}),
            offsets: specs.map(({offset}) => offset && {...NO_OFFSET, ...offset}),
            texts: specs.map(({text, wrap = "none", leadingColumns = 0, trailingColumns = 0}) => text === undefined ? undefined : {text, wrap, leadingColumns, trailingColumns}),
            fields: specs.map(({field}) => field),
            images: specs.map(({image}) => image && {image}),
            scrolls: specs.map(({scroll}) => scroll && {...NO_SCROLL, ...scroll}),
            boxes: specs.map(({border}) => border && {border}),
            relativeScales: specs.map(({scale = 1}) => scale),
        },
    };
}

function cappedLayout(): FlexLayout {
    const layout = new FlexLayout();
    layout.installCaps(new FlexScrollCaps());
    return layout;
}

function layOut(root: NodeSpec, width: number = SCREEN_WIDTH, height: number = SCREEN_HEIGHT, layout: FlexLayout = cappedLayout()): LaidOutTree {
    const {tree, names} = treeOf(root), bars = layout.scrollbars;
    layout.layout(tree, 0, width, height);
    const read = (name: string, columns: () => readonly Float64Array[]): Numbers => {
        const node = names.indexOf(name);
        if (node < 0) throw new Error(`no node named ${name}`);
        return columns().map(column => column[node]);
    };
    return {
        rects: (...wanted) => wanted.map(name => read(name, () => [layout.x, layout.y, layout.width, layout.height])),
        clip: name => read(name, () => [layout.clipLeft, layout.clipTop, layout.clipRight, layout.clipBottom]),
        scroll: name => read(name, () => [layout.scrollX, layout.scrollY, layout.contentWidth, layout.contentHeight]),
        verticalBar: name => read(name, () => [bars.verticalTrackX, bars.verticalTrackY, bars.verticalTrackLength, bars.verticalThumbStart, bars.verticalThumbLength]),
        horizontalBar: name => read(name, () => [bars.horizontalTrackX, bars.horizontalTrackY, bars.horizontalTrackLength, bars.horizontalThumbStart, bars.horizontalThumbLength]),
    };
}

function column(...children: readonly NodeSpec[]): NodeSpec {
    return {name: "root", container: {align: "start"}, children};
}

function stretched(...children: readonly NodeSpec[]): NodeSpec {
    return {name: "root", children};
}

function row(container: Partial<FlexContainerStyle>, ...children: readonly NodeSpec[]): NodeSpec {
    return {name: "root", container: {direction: "row", ...container}, children};
}

function fixed(width: number, height: number): Partial<FlexSizeStyle> {
    return {widthMode: "fixed", heightMode: "fixed", width, height};
}

function box(name: string, width: number, height: number): NodeSpec {
    return {name, size: fixed(width, height)};
}

function textRows(count: number): NodeSpec[] {
    return Array.from({length: count}, (_, index) => ({name: `row${index}`, text: `item ${index}`}));
}

function scrollRegion(name: string, contentWidth: number, contentHeight: number, scroll: Partial<FlexScrollStyle> = {}, size?: Partial<FlexSizeStyle>): NodeSpec {
    return {name, scroll, size, children: [box(`${name}.content`, contentWidth, contentHeight)]};
}

function horizontalRegion(name: string, contentWidth: number, scroll: Partial<FlexScrollStyle> = {}): NodeSpec {
    return {name, container: {direction: "row"}, scroll: {...HORIZONTAL_ONLY, ...scroll}, children: [box(`${name}.content`, contentWidth, 1)]};
}

function scrollList(scroll: Partial<FlexScrollStyle>, children: readonly NodeSpec[], size: Partial<FlexSizeStyle> = fixed(10, 4)): LaidOutTree {
    return layOut(column({name: "list", size, scroll, children}), 20, 20);
}

function pick(rects: readonly Numbers[], side: number): number[] {
    return rects.map(rect => rect[side]);
}

describe("flex layout", () => {
    test("the root covers and clips to the size it is given, and a column stacks children top to bottom and stretches them across by default", () => {
        const laidOut = layOut(stretched({name: "a", text: "abc"}, {name: "b", text: "x\ny"}, {name: "c", text: "z"}));
        expect(laidOut.rects("root", "a", "b", "c")).toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT], [0, 0, SCREEN_WIDTH, 1], [0, 1, SCREEN_WIDTH, 2], [0, 3, SCREEN_WIDTH, 1]]);
        expect(laidOut.clip("root")).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });

    test("a row stacks children left to right with padding and gaps", () => {
        const container = {paddingLeft: 2, paddingTop: 1, paddingRight: 3, paddingBottom: 4, gap: 1, align: "start"} as const;
        expect(layOut(row(container, box("a", 5, 2), box("b", 3, 4), box("c", 1, 1))).rects("a", "b", "c")).toEqual([[2, 1, 5, 2], [8, 1, 3, 4], [12, 1, 1, 1]]);
    });

    test("a fit container measures padding plus its in-flow children and gaps along the main axis and the largest child across", () => {
        const panel: NodeSpec = {
            name: "panel",
            container: {direction: "row", gap: 2, paddingLeft: 1, paddingRight: 1, paddingTop: 1, paddingBottom: 2},
            children: [box("a", 4, 1), box("b", 6, 3), {name: "overlay", size: fixed(30, 30), offset: {}}],
        };
        expect(layOut(column(panel)).rects("panel")).toEqual([[0, 0, 1 + 4 + 2 + 6 + 1, 1 + 3 + 2]]);
    });

    test("text measures its longest line by its line count, and min/max clamp the measure", () => {
        const laidOut = layOut(column({name: "text", text: "ab\nabcdef\nabc"}, {name: "clamped", text: "abcdefghij", size: {minHeight: 3, maxWidth: 4}}));
        expect(laidOut.rects("text", "clamped")).toEqual([[0, 0, 6, 3], [0, 3, 4, 3]]);
    });

    test("fill children share what fixed and fit children leave by weight", () => {
        const laidOut = layOut(row({gap: 1}, box("fixed", 10, 1), {name: "fit", text: "abcd"}, {name: "one", size: {...FILL_WIDTH, width: 1}}, {name: "three", size: {...FILL_WIDTH, width: 3}}), 100, 10);
        const remainder = 100 - 10 - 4 - 3;
        expect(laidOut.rects("fixed", "fit", "one", "three")).toEqual([[0, 0, 10, 1], [11, 0, 4, 10], [16, 0, remainder / 4, 10], [16 + remainder / 4 + 1, 0, remainder * 3 / 4, 10]]);
    });

    test("a fill child outside its min or max is frozen there and the others share the rest, until none is", () => {
        const filled = (width: number, ...limits: readonly Partial<FlexSizeStyle>[]) =>
            layOut(row({}, ...limits.map((limit, index) => ({name: `${index}`, size: {...FILL_WIDTH, ...limit}}))), width, 1).rects("0", "1", "2");
        expect(filled(30, {minWidth: 20}, {}, {})).toEqual([[0, 0, 20, 1], [20, 0, 5, 1], [25, 0, 5, 1]]);
        expect(pick(filled(90, {maxWidth: 10}, {maxWidth: 35}, {}), WIDTH)).toEqual([10, 35, 45]);
    });

    test("when children overflow, fixed and fit children keep their size and fill children get their minimum", () => {
        const laidOut = layOut(row({}, box("big", 8, 1), {name: "fill", size: {...FILL_WIDTH, minWidth: 1}}, {name: "text", text: "abcd"}), 10, 1);
        expect(laidOut.rects("big", "fill", "text")).toEqual([[0, 0, 8, 1], [8, 0, 1, 1], [9, 0, 4, 1]]);
    });

    test("justify places leftover space at the start, centre or end, or between children, and a fill child leaves none", () => {
        const xsOf = (justify: FlexContainerStyle["justify"], ...children: readonly NodeSpec[]) => pick(layOut(row({justify, gap: 1}, ...children), 20, 1).rects(...children.map(child => child.name)), X);
        const a = box("a", 2, 1), b = box("b", 4, 1);
        expect([xsOf("start", a, b), xsOf("center", a, b), xsOf("end", a, b), xsOf("spaceBetween", a, b)]).toEqual([[0, 3], [6.5, 9.5], [13, 16], [0, 16]]);
        expect([xsOf("spaceBetween", a), xsOf("end", a, {name: "fill", size: FILL_WIDTH})]).toEqual([[0], [0, 3]]);
    });

    test("align places fit children across the main axis, stretch fills it, and fixed children keep their size under stretch", () => {
        const rectOf = (align: FlexContainerStyle["align"], child: NodeSpec): Numbers =>
            layOut({name: "root", container: {align, paddingLeft: 1, paddingRight: 1}, children: [child]}, 12, 10).rects(child.name)[0];
        const text: NodeSpec = {name: "text", text: "abcd"};
        expect([rectOf("start", text), rectOf("center", text), rectOf("end", text), rectOf("stretch", text)]).toEqual([[1, 0, 4, 1], [4, 0, 4, 1], [7, 0, 4, 1], [1, 0, 10, 1]]);
        expect([rectOf("stretch", box("fixed", 3, 1)), rectOf("stretch", {name: "capped", text: "ab", size: {maxWidth: 6}})]).toEqual([[1, 0, 3, 1], [1, 0, 6, 1]]);
    });

    test("a fill child across the main axis takes the inner size whatever the align", () => {
        const laidOut = layOut(row({align: "center", paddingTop: 2, paddingBottom: 1}, {name: "fill", size: FILL_HEIGHT}, box("small", 1, 1)), 10, 10);
        expect(laidOut.rects("fill", "small")).toEqual([[0, 2, 0, 7], [0, 5, 1, 1]]);
    });

    test("offset children skip the stack and sit at their anchor inside the parent's content box", () => {
        const laidOut = layOut({
            name: "root",
            container: {paddingLeft: 2, paddingTop: 1, paddingRight: 2, paddingBottom: 1},
            children: [
                box("first", 4, 2),
                {name: "badge", size: fixed(3, 1), offset: {anchorX: 1, anchorY: 0, x: -1, y: 1}},
                {name: "centred", text: "ab", offset: {anchorX: 0.5, anchorY: 0.5}},
                box("second", 4, 2),
            ],
        }, 20, 10);
        expect(laidOut.rects("first", "second", "badge", "centred")).toEqual([[2, 1, 4, 2], [2, 3, 4, 2], [2 + (16 - 3) - 1, 1 + 1, 3, 1], [2 + 7, 1 + 3.5, 2, 1]]);
    });

    test("word-wrapped text re-measures its height at its laid-out width and its siblings move down once; text without wrap keeps its height", () => {
        const text = "aaaa bbbb cccc dd";
        const laidOut = layOut({name: "root", container: {paddingLeft: 1, paddingRight: 1}, children: [{name: "wrapped", text, wrap: "word"}, {name: "plain", text}, box("after", 2, 1)]}, 12, 20);
        expect(laidOut.rects("wrapped", "plain", "after")).toEqual([[1, 0, 10, 2], [1, 2, 10, 1], [1, 3, 2, 1]]);
    });

    test("fixed-width word-wrapped text measures its wrapped lines, so a parent that fits its children holds them all", () => {
        const text: NodeSpec = {name: "text", text: "aaaa bbbb cccc dd", wrap: "word", size: {widthMode: "fixed", width: 10}};
        const laidOut = layOut({name: "root", container: {align: "center", justify: "center"}, children: [{name: "dialog", container: {paddingTop: 1, paddingBottom: 1}, children: [text, box("buttons", 4, 3)]}]}, 20, 20);
        const [wrapped, dialog, buttons] = laidOut.rects("text", "dialog", "buttons");
        expect([wrapped[HEIGHT], dialog[HEIGHT], buttons[Y] + buttons[HEIGHT]]).toEqual([2, 1 + 2 + 3 + 1, dialog[Y] + dialog[HEIGHT] - 1]);
    });

    test("word wrap leaves out the text node's own padding, border and adornment columns, and a fit width adds them", () => {
        const wrapped = (spec: Partial<NodeSpec>, text: string, width: number): NodeSpec => ({name: "text", text, wrap: "word", size: {widthMode: "fixed", width}, ...spec});
        const heightOf = (spec: NodeSpec) => layOut(column(spec)).rects("text")[0][HEIGHT];
        const filled = row({align: "start"}, box("left", 5, 1), wrapped({size: FILL_WIDTH, container: {paddingLeft: 1, paddingRight: 1, paddingTop: 1}}, "one two three", 0));
        expect(layOut(filled, 12, 20).rects("text")).toEqual([[5, 0, 7, 1 + 3]]);
        expect([heightOf(wrapped({border: "double"}, "aa bb", 4)), heightOf(wrapped({leadingColumns: LEADING_COLUMNS}, "one two", LEADING_COLUMNS + 3))]).toEqual([2 + 2, 2]);
        const fit = layOut(column({name: "both", text: "abc", leadingColumns: LEADING_COLUMNS, trailingColumns: TRAILING_COLUMNS, container: {paddingLeft: 1}}, {name: "empty", text: "", leadingColumns: LEADING_COLUMNS}));
        expect(fit.rects("both", "empty")).toEqual([[0, 0, 1 + LEADING_COLUMNS + 3 + TRAILING_COLUMNS, 1], [0, 1, LEADING_COLUMNS, 1]]);
    });

    test("installed text metrics size text and fields by their advances and wrap words by them", () => {
        const layout = cappedLayout();
        layout.installTextMetrics(FAKE_TEXT_METRICS);
        const wrapped = (width: number): NodeSpec => ({name: `wrapped${width}`, text: "iiii WW iiii", wrap: "word", size: {widthMode: "fixed", width}});
        const laidOut = layOut(column({name: "fit", text: "iW\nWW", leadingColumns: LEADING_COLUMNS}, {name: "field", field: {text: "iii", placeholder: "W"}}, wrapped(6), wrapped(5.9)), SCREEN_WIDTH, SCREEN_HEIGHT, layout);
        expect(pick(laidOut.rects("fit", "field"), WIDTH)).toEqual([LEADING_COLUMNS + "WW".length * WIDE_ADVANCE, "iii".length * NARROW_ADVANCE + FAKE_CARET_UNITS]);
        expect(pick(laidOut.rects("wrapped6", "wrapped5.9"), HEIGHT)).toEqual([2, 3]);
    });

    test("a scroll node lays its children out unbounded on its axis, records the content size, clamps the offset and shifts everything below it", () => {
        const group: NodeSpec = {name: "group", children: [{name: "inner", text: "inner"}]};
        const scrolled = (scrollY: number) => layOut(column({name: "list", size: fixed(10, 4), container: {paddingTop: 1, paddingBottom: 1}, scroll: {scrollY, scrollX: 3}, children: [...textRows(9), group]}), 20, 20);
        const top = scrolled(0), middle = scrolled(3), past = scrolled(50);
        expect([top.scroll("list"), top.rects("row0", "inner")]).toEqual([[0, 0, 10, 12], [[0, 1, 10, 1], [0, 10, 10, 1]]]);
        expect([middle.scroll("list")[Y], pick(middle.rects("row0", "row3"), Y)]).toEqual([3, [-2, 1]]);
        expect([past.scroll("list")[Y], pick(past.rects("group", "inner"), Y)]).toEqual([12 - 4, [10 - 8, 10 - 8]]);
        expect(scrolled(-5).scroll("list")[Y]).toBe(0);
    });

    test("fill children inside a scroll node grow to the viewport when the content is smaller", () => {
        const laidOut = layOut(stretched({name: "list", size: {heightMode: "fixed", height: 6}, scroll: {}, children: [box("a", 1, 2), {name: "fill", size: FILL_HEIGHT}]}), 10, 20);
        expect([...laidOut.rects("fill"), laidOut.scroll("list")]).toEqual([[0, 2, 10, 4], [0, 0, 10, 6]]);
    });

    test("a horizontal scroll node scrolls along x and clamps y to zero", () => {
        const laidOut = layOut(column({name: "strip", size: fixed(5, 1), container: {direction: "row"}, scroll: {...HORIZONTAL_ONLY, scrollX: 4, scrollY: 9}, children: [{name: "wide", text: "abcdefghijkl"}]}), 20, 20);
        expect([laidOut.scroll("strip"), ...laidOut.rects("wide")]).toEqual([[4, 0, 12, 1], [-4, 0, 12, 1]]);
    });

    test("clip rects intersect every clipping ancestor, and non-clipping containers pass theirs on", () => {
        const inner: NodeSpec = {name: "inner", size: fixed(40, 20), scroll: {horizontalScrollEnabled: true}, children: [box("leaf", 1, 1)]};
        const outer: NodeSpec = {name: "outer", size: fixed(30, 10), container: {clip: true, paddingLeft: 20, paddingTop: 2}, children: [{name: "plain", container: {align: "start"}, children: [inner]}]};
        const laidOut = layOut({name: "root", container: {paddingLeft: 10, paddingTop: 5, align: "start"}, children: [outer]}, 100, 50);
        expect(["outer", "plain", "inner", "leaf"].map(laidOut.clip)).toEqual([[0, 0, 100, 50], [10, 5, 40, 15], [10, 5, 40, 15], [30, 7, 40, 15]]);
        expect(laidOut.rects("inner")).toEqual([[30, 7, 40, 20]]);
    });

    test("a clip that does not overlap its ancestors' collapses to an empty rect", () => {
        const away: NodeSpec = {name: "away", size: fixed(2, 2), offset: {x: 10, y: 10}, container: {clip: true}, children: [box("leaf", 1, 1)]};
        const [left, top, right, bottom] = layOut(column({name: "box", size: fixed(4, 4), container: {clip: true}, children: [away]}), 20, 20).clip("leaf");
        expect([right - left, bottom - top]).toEqual([0, 0]);
    });

    test("a border takes one unit on each side, in the fit size, in front of the padding and out of the clip, and no border takes none", () => {
        const panel = (border: UiBorderStyle) => layOut(column({name: "panel", border, container: {direction: "row", paddingLeft: 2, paddingTop: 1, gap: 1, clip: true}, children: [box("a", 3, 2), box("b", 4, 1)]}));
        for (const border of ["single", "double", "thick"] as const) {
            expect(panel(border).rects("panel", "a", "b")).toEqual([[0, 0, 1 + 2 + 3 + 1 + 4 + 1, 1 + 1 + 2 + 1], [3, 2, 3, 2], [7, 2, 4, 1]]);
            expect(panel(border).clip("a")).toEqual([1, 1, 11, 4]);
        }
        expect(panel("none").rects("panel", "a")).toEqual([[0, 0, 2 + 3 + 1 + 4, 1 + 2], [2, 1, 3, 2]]);
    });

    test("auto reserves a scrollbar column only when the content overflows, and the children and their clip give it up", () => {
        const fits = scrollList({scrollbar: "auto"}, textRows(2)), overflows = scrollList({scrollbar: "auto"}, textRows(10));
        expect([...fits.rects("row0"), fits.clip("row0"), fits.verticalBar("list")]).toEqual([[0, 0, 10, 1], [0, 0, 10, 4], HIDDEN_BAR]);
        expect([...overflows.rects("row0"), overflows.clip("row0"), overflows.scroll("list")]).toEqual([[0, 0, 9, 1], [0, 0, 9, 4], [0, 0, 10, 10]]);
        expect([overflows.verticalBar("list"), overflows.horizontalBar("list")]).toEqual([[9, 0, 4, 0, 2], HIDDEN_BAR]);
        expect(scrollList({scrollbar: "auto", scrollY: 3}, textRows(10)).verticalBar("list")).toEqual([9, 0, 4, 1, 2]);
    });

    test("always reserves the column without overflow, and a fit scroll node grows by it like a border", () => {
        const fixedList = scrollList({scrollbar: "always"}, textRows(2)), fitList = scrollList({scrollbar: "always"}, [{name: "a", text: "abc"}, {name: "b", text: "de"}], {});
        expect([...fixedList.rects("row0"), fixedList.verticalBar("list")]).toEqual([[0, 0, 9, 1], [9, 0, 4, 0, 4]]);
        expect([...fitList.rects("list", "a"), fitList.verticalBar("list")]).toEqual([[0, 0, 4, 2], [0, 0, 3, 1], [3, 0, 2, 0, 2]]);
    });

    test("an overflowing auto scroll node arranges its children once more at the narrower width, so wrapped text rewraps", () => {
        const laidOut = scrollList({scrollbar: "auto"}, [{name: "wrapped", text: "aaaaa bbbb", wrap: "word"}, ...textRows(3)], fixed(10, 3));
        expect(laidOut.rects("wrapped", "row0")).toEqual([[0, 0, 9, 2], [0, 2, 9, 1]]);
        expect([laidOut.scroll("list")[HEIGHT], laidOut.verticalBar("list")[BAR_LENGTH]]).toEqual([5, 3]);
    });

    test("a bordered scroll node keeps its tracks inside the border, and with both axes the corner unit stays empty", () => {
        const laidOut = layOut(column({name: "list", size: fixed(10, 6), border: "single", scroll: {...BOTH_AXES, scrollbar: "auto"}, children: [box("wide", 20, 10)]}), 30, 30);
        expect([laidOut.verticalBar("list"), laidOut.horizontalBar("list")]).toEqual([[8, 1, 3, 1, 1], [1, 4, 7, 1, 3]]);
        expect([laidOut.scroll("list"), laidOut.clip("wide")]).toEqual([[0, 0, 23, 13], [1, 1, 8, 4]]);
    });

    test("an enabled axis caps a fit size at what the in-flow siblings and gaps leave on the main axis, and the node scrolls over the rest", () => {
        const down = layOut({name: "root", container: {gap: 1}, children: [box("header", 5, 2), scrollRegion("list", 3, MANY_ROWS, {scrollY: MANY_ROWS})]}, 20, 10);
        expect(down.rects("list", "list.content")).toEqual([[0, 3, 20, 7], [0, 3 - (MANY_ROWS - 7), 3, MANY_ROWS]]);
        expect(down.scroll("list")).toEqual([0, MANY_ROWS - 7, 3, MANY_ROWS]);
        const across = layOut(row({gap: 1, align: "start"}, box("label", 4, 1), horizontalRegion("strip", 50, {scrollX: 50})), 20, 10);
        expect([...across.rects("strip"), across.scroll("strip")[X]]).toEqual([[5, 0, 15, 1], 50 - 15]);
    });

    test("an enabled axis caps a fit size at the parent's inner extent across its main axis", () => {
        const tall: NodeSpec = {name: "tall", container: {direction: "row", align: "start"}, size: fixed(20, 6), children: [scrollRegion("list", 1, MANY_ROWS)]};
        const laidOut = layOut({name: "root", container: {align: "start", paddingLeft: 2, paddingRight: 2}, children: [horizontalRegion("strip", 50, {scrollX: 50}), tall]}, 20, 10);
        expect([...laidOut.rects("strip"), laidOut.scroll("strip")[X], laidOut.rects("list")[0][HEIGHT]]).toEqual([[2, 0, 16, 1], 50 - 16, 6]);
    });

    test("the cap holds through fit ancestors: a 10 000-row list under a header in a fit column in a 10-row panel gets 9 rows and scrolls to its last", () => {
        const lastRow: NodeSpec = {name: "lastRow", size: fixed(10, 1), offset: {y: GALLERY_ROWS - 1}};
        const list: NodeSpec = {name: "list", scroll: {scrollY: GALLERY_ROWS, scrollbar: "auto"}, children: [box("spacer", 0, GALLERY_ROWS), lastRow]};
        const laidOut = layOut(column({name: "panel", size: fixed(20, 10), children: [{name: "column", children: [box("header", 5, 1), list]}]}), 30, 30);
        expect(laidOut.rects("column", "list")).toEqual([[0, 0, 20, 10], [0, 1, 20, 9]]);
        expect([laidOut.scroll("list")[Y], laidOut.rects("lastRow")[0][Y], laidOut.verticalBar("list")[BAR_LENGTH]]).toEqual([GALLERY_ROWS - 9, 1 + 9 - 1, 9]);
    });

    test("the screen bounds a fit root the same way, in flow or placed by an offset", () => {
        const inFlow = layOut({name: "column", size: {}, children: [box("header", 5, 1), scrollRegion("list", 1, MANY_ROWS)]}, 20, 10);
        const placed = layOut({...scrollRegion("popup", 1, MANY_ROWS), offset: {}}, 20, 10);
        expect(pick([...inFlow.rects("column", "list"), ...placed.rects("popup")], HEIGHT)).toEqual([10, 9, 10]);
    });

    test("inside a parent that scrolls on the capped axis each capped child may take the whole viewport, and the parent scrolls over the rest", () => {
        const page = (...children: readonly NodeSpec[]): LaidOutTree => layOut(column({name: "page", size: fixed(20, 10), scroll: {}, children}), 30, 30);
        const form = page(box("form", 20, 30), scrollRegion("list", 1, GALLERY_ROWS));
        expect([form.rects("list")[0][HEIGHT], form.scroll("page")[HEIGHT]]).toEqual([10, 30 + 10]);
        expect(pick(page(scrollRegion("a", 1, MANY_ROWS), scrollRegion("b", 1, 2), scrollRegion("c", 1, MANY_ROWS)).rects("a", "b", "c"), HEIGHT)).toEqual([10, 2, 10]);
        const withFill = page({name: "fill", size: FILL_HEIGHT, children: [box("fill.content", 1, 3)]}, scrollRegion("list", 1, MANY_ROWS));
        expect([...pick(withFill.rects("fill", "list"), HEIGHT), withFill.scroll("page")[HEIGHT]]).toEqual([3, 10, 13]);
        const across = layOut(column({name: "outer", size: fixed(10, 10), container: {align: "start"}, scroll: BOTH_AXES, children: [box("wide", 30, 3), horizontalRegion("strip", 50)]}), 20, 20);
        expect([across.rects("strip")[0][WIDTH], across.scroll("outer")[WIDTH]]).toEqual([10, 30]);
    });

    test("a scrolling parent's viewport reaches capped nodes through fit and fill ancestors, and a fixed ancestor bounds them itself", () => {
        const laidOut = layOut(column({
            name: "page",
            size: fixed(20, 10),
            scroll: BOTH_AXES,
            children: [
                {name: "section", children: [box("form", 5, 30), scrollRegion("list", 1, GALLERY_ROWS)]},
                {name: "wrapper", size: FILL_HEIGHT, children: [scrollRegion("wrapped", 1, MANY_ROWS)]},
                {name: "wideSection", children: [box("wide", 30, 1), horizontalRegion("strip", 50)]},
                {name: "panel", size: fixed(20, 20), children: [box("panelForm", 5, 5), scrollRegion("panelList", 1, MANY_ROWS)]},
            ],
        }), 30, 30);
        expect(pick(laidOut.rects("section", "list", "wrapper", "wrapped", "panelList"), HEIGHT)).toEqual([30 + 10, 10, 10, 10, 20 - 5]);
        expect(pick(laidOut.rects("wideSection", "strip"), WIDTH)).toEqual([30, 20]);
    });

    test("in a parent that does not scroll, a fit ancestor keeps its rigid content and a capped list after it gets what is left", () => {
        const laidOut = layOut(column({name: "panel", size: fixed(20, 10), children: [{name: "column", children: [box("tall", 5, 12), scrollRegion("list", 1, MANY_ROWS)]}]}), 30, 30);
        expect(pick(laidOut.rects("column", "list"), HEIGHT)).toEqual([12, 0]);
    });

    test("a capped node never goes above its max nor below its min, its border, its padding and its always-shown scrollbar", () => {
        const heightOf = (headerRows: number, list: NodeSpec) => layOut(stretched(box("header", 5, headerRows), list), 20, 10).rects("list")[0][HEIGHT];
        expect([heightOf(2, scrollRegion("list", 1, MANY_ROWS, {}, {minHeight: 12})), heightOf(2, scrollRegion("list", 1, MANY_ROWS, {}, {maxHeight: 4}))]).toEqual([12, 4]);
        const framed: NodeSpec = {name: "list", border: "single", container: {paddingTop: 1}, scroll: {horizontalScrollEnabled: true, scrollbar: "always"}, children: [box("list.content", 1, MANY_ROWS)]};
        const borderRows = 2, paddingRows = 1, barRows = 1;
        expect([heightOf(10, framed), heightOf(10, {...framed, size: {minHeight: 6}})]).toEqual([borderRows + paddingRows + barRows, 6]);
    });

    test("with both axes and auto scrollbars, a capped width counts the horizontal bar in the fit height and a capped height counts the vertical bar in the fit width", () => {
        const auto: Partial<FlexScrollStyle> = {...BOTH_AXES, scrollbar: "auto", scrollX: MANY_ROWS, scrollY: MANY_ROWS};
        for (const direction of ["column", "row"] as const) {
            const grid = (width: number, height: number) => layOut({name: "root", container: {direction, align: "start"}, children: [scrollRegion("grid", width, height, auto)]}, 20, 10);
            const wide = grid(50, 5), tall = grid(10, 50);
            expect([...wide.rects("grid"), wide.scroll("grid").slice(X, WIDTH), wide.horizontalBar("grid")[BAR_LENGTH], wide.verticalBar("grid")]).toEqual([[0, 0, 20, 5 + 1], [50 - 20, 0], 20, HIDDEN_BAR]);
            expect([...tall.rects("grid"), tall.scroll("grid").slice(X, WIDTH), tall.verticalBar("grid")[BAR_LENGTH], tall.horizontalBar("grid")]).toEqual([[0, 0, 10 + 1, 10], [0, 50 - 10], 10, HIDDEN_BAR]);
        }
    });

    test("capped siblings share the space equally, one whose content fits keeps its size, and fill siblings keep their min", () => {
        const laidOut = layOut(stretched(scrollRegion("a", 1, MANY_ROWS), scrollRegion("b", 1, 2), scrollRegion("c", 1, MANY_ROWS), {name: "fill", size: {...FILL_HEIGHT, minHeight: 2}}), 20, 12);
        expect(pick(laidOut.rects("a", "b", "c", "fill"), HEIGHT)).toEqual([4, 2, 4, 2]);
    });

    test("fixed and fill sizes, and fit sizes on an axis that is not enabled, are not capped", () => {
        const laidOut = layOut(column(scrollRegion("fixed", 1, MANY_ROWS, {}, {heightMode: "fixed", height: 20}), scrollRegion("wide", 50, 1)), 20, 10);
        const filled = layOut(stretched(box("header", 5, 2), scrollRegion("list", 1, MANY_ROWS, {}, FILL_HEIGHT)), 20, 10);
        expect([laidOut.rects("fixed")[0][HEIGHT], laidOut.rects("wide")[0][WIDTH], filled.rects("list")[0][HEIGHT]]).toEqual([20, 50, 8]);
    });

    test("a text field is one line tall and fits the longer of its text and placeholder plus the caret column", () => {
        const laidOut = layOut(column(
            {name: "short", field: {text: "ab", placeholder: "name"}},
            {name: "long", field: {text: "longer", placeholder: "x"}, border: "single"},
            {name: "fixed", field: {text: "far too long for it", placeholder: ""}, size: {widthMode: "fixed", width: 6}},
        ));
        expect(laidOut.rects("short", "long", "fixed")).toEqual([[0, 0, 5, 1], [0, 1, 9, 3], [0, 4, 6, 1]]);
    });

    test("an image fits one unit per sprite column and one unit per two sprite rows, inside its padding and border, whatever text shares its node", () => {
        const laidOut = layOut(column(
            {name: "cross", image: {widthUnits: 3, heightUnits: 3}, text: "a much longer label\nover two lines"},
            {name: "framed", image: {widthUnits: 4, heightUnits: 6}, border: "single", container: {paddingLeft: 1}},
            {name: "wrapped", image: {widthUnits: 2, heightUnits: 2}, text: "words that would wrap", wrap: "word"},
        ));
        expect(laidOut.rects("cross", "framed", "wrapped")).toEqual([[0, 0, 3, 1.5], [0, 1.5, 7, 5], [0, 6.5, 2, 1]]);
    });

    test("a scaled node takes its content's size times its scale in its parent and lays its children out in its own units", () => {
        const zoomed: NodeSpec = {name: "zoomed", scale: DOUBLE_SCALE, container: {direction: "row", gap: 1}, children: [box("a", 3, 1), box("b", 2, 2)]};
        expect(layOut(column(zoomed, box("after", 1, 1))).rects("zoomed", "a", "b", "after")).toEqual([[0, 0, 6, 2], [0, 0, 3, 1], [4, 0, 2, 2], [0, 4, 1, 1]]);
    });

    test("a scaled node's padding, fill children, clip and word wrap are in its own units", () => {
        const half: NodeSpec = {name: "half", scale: HALF_SCALE, size: fixed(10, 4), container: {clip: true, paddingLeft: 1}, children: [{name: "fill", size: {...FILL_WIDTH, ...FILL_HEIGHT}}]};
        const laidOut = layOut(column(half, {name: "wrapped", scale: HALF_SCALE, size: {widthMode: "fixed", width: 4}, text: "aaa bbb ccc", wrap: "word"}));
        expect(laidOut.rects("half", "fill", "wrapped")).toEqual([[0, 0, 20, 8], [1, 0, 19, 8], [0, 8, 8, 2]]);
        expect(laidOut.clip("fill")).toEqual([0, 0, 20, 8]);
    });
});
