import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {FAKE_TEXT_METRICS} from "../../testing/fakeTextMetrics";
import {UiLayoutInputs} from "../node/uiLayoutInputs";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {NO_PREVIOUS_NODE} from "./flexAxis";
import {FLEX_MEASURE_CHANGE, FLEX_NO_CHANGE, FlexLayout} from "./flexLayout";
import type {FlexLayoutTree} from "./flexLayout";
import {FlexScrollCaps} from "./flexScrollCaps";
import {UI_ALIGNS, UI_BORDER_STYLES, UI_DIRECTIONS, UI_JUSTIFIES, UI_SCROLLBAR_MODES, UI_SIZE_MODES, UI_TEXT_WRAPS} from "./flexStyle";
import type {FlexBoxStyle, FlexContainerStyle, FlexFieldContent, FlexImageContent, FlexOffsetStyle, FlexScrollStyle, FlexSizeStyle, FlexTextContent} from "./flexStyle";

const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
const STEPS = 70;
const BIG_TREE_SEED = 144;
const BIG_TREE_STEPS = 25;
const BIG_TREE_DEPTH = 5;
const BIG_TREE_FANOUT = 5;
const NODE_LIMIT = 90;
const INITIAL_DEPTH = 3;
const SHALLOWER_DEPTH = 2;
const ONE_LEVEL = 1;
const REORDERABLE_CHILDREN = 2;
const IMAGE_PIXELS_MIN = 1;
const AS_ROOT = true;
const AS_CHILD = false;
const CHILDREN_MAX = 4;
const ROOTS_MAX = 3;
const CHANGES_PER_STEP_MAX = 3;
const PADDING_MAX = 2;
const GAP_MAX = 2;
const COLUMNS_MAX = 2;
const WIDTH_MAX = 14;
const HEIGHT_MAX = 6;
const MIN_MAX = 4;
const LIMIT_MIN = 3;
const LIMIT_SPREAD = 20;
const OFFSET_MAX = 8;
const SCROLL_MAX = 6;
const IMAGE_PIXELS_MAX = 16;
const WORDS_MAX = 4;
const SCREEN_WIDTH_MIN = 20;
const SCREEN_WIDTH_SPREAD = 80;
const SCREEN_HEIGHT_MIN = 8;
const SCREEN_HEIGHT_SPREAD = 32;
const BIG_SCREEN_WIDTH = 160;
const BIG_SCREEN_HEIGHT = 50;
const UNSCALED = 1;
const NO_UNITS = 0;
const NO_LIMIT = Infinity;
const OFTEN = 0.5;
const SOMETIMES = 0.25;
const RARELY = 0.1;
const MOSTLY = 0.8;
const SCALES = [0.5, 2, 1.5, 0.75];
const ANCHORS = [0, 0.5, 1];
const WORDS = ["a", "iW", "wide", "W", "ii", "longer words here", "x\ny", "", "Wi iW"];
const DIRECTIONS = Object.values(UI_DIRECTIONS);
const JUSTIFIES = Object.values(UI_JUSTIFIES);
const ALIGNS = Object.values(UI_ALIGNS);
const SIZE_MODES = Object.values(UI_SIZE_MODES);
const SCROLLBAR_MODES = Object.values(UI_SCROLLBAR_MODES);
const BORDER_STYLES = Object.values(UI_BORDER_STYLES);
const METRICS: readonly UiTextMetrics[] = [COLUMN_METRICS, FAKE_TEXT_METRICS];

const RESTYLE = 0;
const RESIZE = 1;
const RETEXT = 2;
const REWORD = 3;
const REFIELD = 4;
const REIMAGE = 5;
const RESCROLL = 6;
const SCROLL = 7;
const BORDER = 8;
const RESCALE = 9;
const REOFFSET = 10;
const MOVE = 11;
const ADD = 12;
const REMOVE = 13;
const REORDER = 14;
const REPARENT = 15;
const HIDE = 16;
const RESIZE_SCREEN = 17;
const RESCALE_ROOT = 18;
const REMEASURE_TEXT = 19;
const ROOTS = 20;
const CHANGE_KINDS = 21;

interface NodeMix {
    readonly name: string;
    readonly offset: number;
    readonly text: number;
    readonly wordWrap: number;
    readonly field: number;
    readonly image: number;
    readonly scroll: number;
    readonly box: number;
    readonly scale: number;
}

const SCATTERED: NodeMix = {name: "scattered", offset: RARELY, text: SOMETIMES, wordWrap: OFTEN, field: RARELY, image: RARELY, scroll: RARELY, box: RARELY, scale: RARELY};
const PANELS: NodeMix = {name: "panels", offset: SOMETIMES, text: OFTEN, wordWrap: MOSTLY, field: RARELY, image: RARELY, scroll: SOMETIMES, box: SOMETIMES, scale: SOMETIMES};
const MIXES = [SCATTERED, PANELS];

interface GeneratedNode {
    readonly name: string;
    container: FlexContainerStyle | undefined;
    size: FlexSizeStyle | undefined;
    offset: FlexOffsetStyle | undefined;
    text: FlexTextContent | undefined;
    field: FlexFieldContent | undefined;
    image: FlexImageContent | undefined;
    scroll: FlexScrollStyle | undefined;
    box: FlexBoxStyle | undefined;
    scale: number;
    hidden: boolean;
    readonly children: GeneratedNode[];
}

interface FlatTree {
    readonly tree: FlexLayoutTree;
    readonly names: readonly string[];
    readonly roots: readonly number[];
    readonly rootScales: readonly number[];
    readonly childNames: ReadonlyMap<string, readonly string[]>;
}

type LayoutOutput = (layout: FlexLayout) => Float64Array;

const OUTPUTS: readonly (readonly [string, LayoutOutput])[] = [
    ["x", layout => layout.x],
    ["y", layout => layout.y],
    ["width", layout => layout.width],
    ["height", layout => layout.height],
    ["clipLeft", layout => layout.clipLeft],
    ["clipTop", layout => layout.clipTop],
    ["clipRight", layout => layout.clipRight],
    ["clipBottom", layout => layout.clipBottom],
    ["scrollX", layout => layout.scrollX],
    ["scrollY", layout => layout.scrollY],
    ["contentWidth", layout => layout.contentWidth],
    ["contentHeight", layout => layout.contentHeight],
    ["verticalTrackX", layout => layout.scrollbars.verticalTrackX],
    ["verticalTrackY", layout => layout.scrollbars.verticalTrackY],
    ["verticalTrackLength", layout => layout.scrollbars.verticalTrackLength],
    ["verticalThumbStart", layout => layout.scrollbars.verticalThumbStart],
    ["verticalThumbLength", layout => layout.scrollbars.verticalThumbLength],
    ["horizontalTrackX", layout => layout.scrollbars.horizontalTrackX],
    ["horizontalTrackY", layout => layout.scrollbars.horizontalTrackY],
    ["horizontalTrackLength", layout => layout.scrollbars.horizontalTrackLength],
    ["horizontalThumbStart", layout => layout.scrollbars.horizontalThumbStart],
    ["horizontalThumbLength", layout => layout.scrollbars.horizontalThumbLength],
];

function cappedLayout(metrics: UiTextMetrics): FlexLayout {
    const layout = new FlexLayout();
    layout.installCaps(new FlexScrollCaps());
    layout.installTextMetrics(metrics);
    return layout;
}

function sameOutput(a: number, b: number): boolean {
    return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

function sameNumbers(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

function sameNames(a: readonly string[] | undefined, b: readonly string[]): boolean {
    if (a === undefined || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

class GeneratedUi {
    public readonly roots: GeneratedNode[] = [];
    public screenWidth: number;
    public screenHeight: number;
    public metrics: UiTextMetrics = COLUMN_METRICS;
    private _named = 0;

    public constructor(private readonly _dice: Dice, private readonly _mix: NodeMix, screenWidth: number, screenHeight: number) {
        this.screenWidth = screenWidth;
        this.screenHeight = screenHeight;
    }

    public addRoot(depth: number, fanout: number): void {
        const root = this.node();
        root.scale = this._dice.chance(SOMETIMES) ? this._dice.pick(SCALES) : UNSCALED;
        this.grow(root, depth, fanout);
        this.roots.push(root);
    }

    public grow(node: GeneratedNode, depth: number, fanout: number): void {
        if (depth === 0) return;
        const count = this._dice.upTo(fanout);
        for (let i = 0; i < count; i++) {
            const child = this.node();
            node.children.push(child);
            this.grow(child, depth - ONE_LEVEL, fanout);
        }
    }

    public flatten(): FlatTree {
        const names: string[] = [], roots: number[] = [], rootScales: number[] = [], subtreeEnd: number[] = [];
        const childNames = new Map<string, readonly string[]>();
        const tree = {
            containers: [] as (FlexContainerStyle | undefined)[],
            sizes: [] as (FlexSizeStyle | undefined)[],
            offsets: [] as (FlexOffsetStyle | undefined)[],
            texts: [] as (FlexTextContent | undefined)[],
            fields: [] as (FlexFieldContent | undefined)[],
            images: [] as (FlexImageContent | undefined)[],
            scrolls: [] as (FlexScrollStyle | undefined)[],
            boxes: [] as (FlexBoxStyle | undefined)[],
            relativeScales: [] as number[],
        };
        const visit = (node: GeneratedNode, isRoot: boolean): void => {
            const index = names.length;
            names.push(node.name);
            subtreeEnd.push(index + 1);
            tree.containers.push(node.container);
            tree.sizes.push(node.size);
            tree.offsets.push(node.offset);
            tree.texts.push(node.text);
            tree.fields.push(node.field);
            tree.images.push(node.image);
            tree.scrolls.push(node.scroll);
            tree.boxes.push(node.box);
            tree.relativeScales.push(isRoot ? UNSCALED : node.scale);
            const shown = node.children.filter(child => !child.hidden);
            childNames.set(node.name, shown.map(child => child.name));
            for (const child of shown) visit(child, AS_CHILD);
            subtreeEnd[index] = names.length;
        };
        for (const root of this.roots) {
            roots.push(names.length);
            rootScales.push(root.scale);
            visit(root, AS_ROOT);
        }
        return {tree: {count: names.length, subtreeEnd: Int32Array.from(subtreeEnd), ...tree}, names, roots, rootScales, childNames};
    }

    public change(): void {
        const dice = this._dice, node = this.anyNode(), child = this.anyChild();
        switch (dice.below(CHANGE_KINDS)) {
            case RESTYLE: node.container = this.container(); break;
            case RESIZE: node.size = this.size(); break;
            case RETEXT: node.text = this.text(); break;
            case REWORD: if (node.text !== undefined) node.text = {...node.text, text: this.words()}; break;
            case REFIELD: node.field = this.field(); break;
            case REIMAGE: node.image = this.image(); break;
            case RESCROLL: node.scroll = this.scroll(); break;
            case SCROLL: if (node.scroll !== undefined) node.scroll = {...node.scroll, scrollX: dice.upTo(SCROLL_MAX), scrollY: dice.upTo(SCROLL_MAX)}; break;
            case BORDER: node.box = this.box(); break;
            case RESCALE: if (child !== undefined) child.scale = dice.chance(OFTEN) ? UNSCALED : dice.pick(SCALES); break;
            case REOFFSET: if (child !== undefined) child.offset = this.offset(); break;
            case MOVE: if (child?.offset !== undefined) child.offset = {...child.offset, x: dice.signedUpTo(OFFSET_MAX), y: dice.signedUpTo(OFFSET_MAX)}; break;
            case ADD: if (this.nodeCount() < NODE_LIMIT) this.addChildTo(node); break;
            case REMOVE: if (child !== undefined) this.detach(child); break;
            case REORDER: this.reorder(node); break;
            case REPARENT: if (child !== undefined) this.reparent(child); break;
            case HIDE: if (child !== undefined) child.hidden = !child.hidden; break;
            case RESIZE_SCREEN: this.resizeScreen(); break;
            case RESCALE_ROOT: this.roots[dice.below(this.roots.length)].scale = dice.chance(OFTEN) ? UNSCALED : dice.pick(SCALES); break;
            case REMEASURE_TEXT: if (dice.chance(SOMETIMES)) this.metrics = dice.pick(METRICS); break;
            case ROOTS: this.changeRoots(); break;
        }
    }

    public allNodes(): GeneratedNode[] {
        const nodes: GeneratedNode[] = [];
        const visit = (node: GeneratedNode): void => {
            nodes.push(node);
            for (const child of node.children) visit(child);
        };
        for (const root of this.roots) visit(root);
        return nodes;
    }

    private nodeCount(): number {
        return this.allNodes().length;
    }

    private anyNode(): GeneratedNode {
        return this._dice.pick(this.allNodes());
    }

    private anyChild(): GeneratedNode | undefined {
        const children = this.allNodes().filter(node => !this.roots.includes(node));
        return children.length === 0 ? undefined : this._dice.pick(children);
    }

    private parentOf(node: GeneratedNode): GeneratedNode | undefined {
        return this.allNodes().find(candidate => candidate.children.includes(node));
    }

    private detach(node: GeneratedNode): void {
        const parent = this.parentOf(node);
        if (parent !== undefined) parent.children.splice(parent.children.indexOf(node), 1);
    }

    private addChildTo(node: GeneratedNode): void {
        const child = this.node();
        node.children.splice(this._dice.upTo(node.children.length), 0, child);
        this.grow(child, this._dice.upTo(SHALLOWER_DEPTH), CHILDREN_MAX);
    }

    private reorder(node: GeneratedNode): void {
        const children = node.children;
        if (children.length < REORDERABLE_CHILDREN) return;
        const from = this._dice.below(children.length);
        const [moved] = children.splice(from, 1);
        children.splice(this._dice.upTo(children.length), 0, moved);
    }

    private reparent(node: GeneratedNode): void {
        const inside = new Set<GeneratedNode>();
        const collect = (each: GeneratedNode): void => {
            inside.add(each);
            for (const child of each.children) collect(child);
        };
        collect(node);
        const targets = this.allNodes().filter(candidate => !inside.has(candidate));
        if (targets.length === 0) return;
        this.detach(node);
        const target = this._dice.pick(targets);
        target.children.splice(this._dice.upTo(target.children.length), 0, node);
    }

    private resizeScreen(): void {
        this.screenWidth = SCREEN_WIDTH_MIN + this._dice.upTo(SCREEN_WIDTH_SPREAD);
        this.screenHeight = SCREEN_HEIGHT_MIN + this._dice.upTo(SCREEN_HEIGHT_SPREAD);
    }

    private changeRoots(): void {
        if (this.roots.length < ROOTS_MAX && this._dice.chance(OFTEN)) this.addRoot(SHALLOWER_DEPTH, CHILDREN_MAX);
        else if (this.roots.length > 1) this.roots.splice(this._dice.below(this.roots.length), 1);
    }

    private node(): GeneratedNode {
        const dice = this._dice, mix = this._mix;
        return {
            name: `n${this._named++}`,
            container: dice.chance(OFTEN) ? this.container() : undefined,
            size: dice.chance(OFTEN) ? this.size() : undefined,
            offset: dice.chance(mix.offset) ? this.offset() : undefined,
            text: dice.chance(mix.text) ? this.text() : undefined,
            field: dice.chance(mix.field) ? this.field() : undefined,
            image: dice.chance(mix.image) ? this.image() : undefined,
            scroll: dice.chance(mix.scroll) ? this.scroll() : undefined,
            box: dice.chance(mix.box) ? this.box() : undefined,
            scale: dice.chance(mix.scale) ? dice.pick(SCALES) : UNSCALED,
            hidden: false,
            children: [],
        };
    }

    private container(): FlexContainerStyle | undefined {
        const dice = this._dice;
        if (dice.chance(RARELY)) return undefined;
        return {
            direction: dice.pick(DIRECTIONS),
            paddingLeft: this.padding(),
            paddingTop: this.padding(),
            paddingRight: this.padding(),
            paddingBottom: this.padding(),
            gap: dice.chance(OFTEN) ? NO_UNITS : dice.upTo(GAP_MAX),
            justify: dice.pick(JUSTIFIES),
            align: dice.pick(ALIGNS),
            clip: dice.chance(SOMETIMES),
        };
    }

    private padding(): number {
        return this._dice.chance(OFTEN) ? NO_UNITS : this._dice.upTo(PADDING_MAX);
    }

    private size(): FlexSizeStyle | undefined {
        const dice = this._dice;
        if (dice.chance(RARELY)) return undefined;
        return {
            widthMode: dice.pick(SIZE_MODES),
            heightMode: dice.pick(SIZE_MODES),
            width: dice.upTo(WIDTH_MAX),
            height: dice.upTo(HEIGHT_MAX),
            minWidth: dice.chance(SOMETIMES) ? dice.upTo(MIN_MAX) : NO_UNITS,
            maxWidth: dice.chance(SOMETIMES) ? LIMIT_MIN + dice.upTo(LIMIT_SPREAD) : NO_LIMIT,
            minHeight: dice.chance(SOMETIMES) ? dice.upTo(MIN_MAX) : NO_UNITS,
            maxHeight: dice.chance(SOMETIMES) ? LIMIT_MIN + dice.upTo(LIMIT_SPREAD) : NO_LIMIT,
        };
    }

    private offset(): FlexOffsetStyle | undefined {
        const dice = this._dice;
        if (dice.chance(SOMETIMES)) return undefined;
        return {x: dice.signedUpTo(OFFSET_MAX), y: dice.signedUpTo(OFFSET_MAX), anchorX: dice.pick(ANCHORS), anchorY: dice.pick(ANCHORS)};
    }

    private words(): string {
        const count = this._dice.upTo(WORDS_MAX), words: string[] = [];
        for (let i = 0; i < count; i++) words.push(this._dice.pick(WORDS));
        return words.join(" ");
    }

    private text(): FlexTextContent | undefined {
        const dice = this._dice;
        if (dice.chance(SOMETIMES)) return undefined;
        return {
            text: this.words(),
            wrap: dice.chance(this._mix.wordWrap) ? UI_TEXT_WRAPS.word : UI_TEXT_WRAPS.none,
            leadingColumns: dice.chance(SOMETIMES) ? dice.upTo(COLUMNS_MAX) : NO_UNITS,
            trailingColumns: dice.chance(SOMETIMES) ? dice.upTo(COLUMNS_MAX) : NO_UNITS,
        };
    }

    private field(): FlexFieldContent | undefined {
        if (this._dice.chance(SOMETIMES)) return undefined;
        return {text: this.words(), placeholder: this.words()};
    }

    private image(): FlexImageContent | undefined {
        const dice = this._dice;
        if (dice.chance(SOMETIMES)) return undefined;
        return {image: dice.chance(RARELY) ? undefined : {widthUnits: IMAGE_PIXELS_MIN + dice.upTo(IMAGE_PIXELS_MAX), heightUnits: IMAGE_PIXELS_MIN + dice.upTo(IMAGE_PIXELS_MAX)}};
    }

    private scroll(): FlexScrollStyle | undefined {
        const dice = this._dice;
        if (dice.chance(SOMETIMES)) return undefined;
        const horizontalScrollEnabled = dice.chance(OFTEN);
        return {
            scrollX: dice.upTo(SCROLL_MAX),
            scrollY: dice.upTo(SCROLL_MAX),
            horizontalScrollEnabled,
            verticalScrollEnabled: !horizontalScrollEnabled || dice.chance(OFTEN),
            scrollbar: dice.pick(SCROLLBAR_MODES),
        };
    }

    private box(): FlexBoxStyle | undefined {
        return this._dice.chance(SOMETIMES) ? undefined : {border: this._dice.pick(BORDER_STYLES)};
    }
}

class IncrementalLayout {
    public readonly layout = cappedLayout(COLUMN_METRICS);
    private readonly _inputs = new UiLayoutInputs();
    private _previous: FlatTree | undefined;

    public run(ui: GeneratedUi, flat: FlatTree): void {
        const layout = this.layout, inputs = this._inputs, previous = this._previous, tree = flat.tree;
        layout.installTextMetrics(ui.metrics);
        if (previous === undefined || !sameNames(previous.names, flat.names) || !sameNumbers(previous.tree.subtreeEnd, tree.subtreeEnd)) {
            const previousNodeOf = this.previousNodesOf(flat);
            layout.remap(previousNodeOf, tree.count);
            inputs.remap(previousNodeOf, tree.count);
        }
        for (let node = 0; node < tree.count; node++) {
            let change = inputs.changeOf(tree, node);
            if (!sameNames(previous?.childNames.get(flat.names[node]), flat.childNames.get(flat.names[node])!)) change |= FLEX_MEASURE_CHANGE;
            if (change !== FLEX_NO_CHANGE) layout.markChanged(node, change);
        }
        for (let i = 0; i < flat.roots.length; i++) {
            layout.relayout(tree, flat.roots[i], ui.screenWidth / flat.rootScales[i], ui.screenHeight / flat.rootScales[i]);
        }
        this._previous = flat;
    }

    private previousNodesOf(flat: FlatTree): Int32Array {
        const previousIndex = new Map<string, number>();
        this._previous?.names.forEach((name, node) => previousIndex.set(name, node));
        return Int32Array.from(flat.names, name => previousIndex.get(name) ?? NO_PREVIOUS_NODE);
    }
}

function fullLayoutOf(ui: GeneratedUi, flat: FlatTree): FlexLayout {
    const layout = cappedLayout(ui.metrics);
    for (let i = 0; i < flat.roots.length; i++) {
        layout.layout(flat.tree, flat.roots[i], ui.screenWidth / flat.rootScales[i], ui.screenHeight / flat.rootScales[i]);
    }
    return layout;
}

function mismatchesOf(incremental: FlexLayout, full: FlexLayout, flat: FlatTree, step: string): string[] {
    const mismatches: string[] = [];
    for (const [label, output] of OUTPUTS) {
        const actual = output(incremental), expected = output(full);
        for (let node = 0; node < flat.tree.count; node++) {
            if (!sameOutput(actual[node], expected[node])) mismatches.push(`${step} ${flat.names[node]}.${label}: ${actual[node]} instead of ${expected[node]}`);
        }
    }
    return mismatches;
}

function runSequence(ui: GeneratedUi, dice: Dice, steps: number, label: string): void {
    const incremental = new IncrementalLayout();
    for (let step = 0; step <= steps; step++) {
        if (step > 0) {
            const changes = dice.upTo(CHANGES_PER_STEP_MAX);
            for (let i = 0; i < changes; i++) ui.change();
        }
        const flat = ui.flatten();
        incremental.run(ui, flat);
        expect(mismatchesOf(incremental.layout, fullLayoutOf(ui, flat), flat, `${label} step ${step}`)).toEqual([]);
    }
}

describe("incremental flex layout", () => {
    for (const mix of MIXES) {
        for (const seed of SEEDS) {
            test(`after each change in a generated sequence of ${mix.name} nodes (seed ${seed}) every node lays out as a full layout of the same tree does`, () => {
                const dice = new Dice(seed);
                const ui = new GeneratedUi(dice, mix, SCREEN_WIDTH_MIN + dice.upTo(SCREEN_WIDTH_SPREAD), SCREEN_HEIGHT_MIN + dice.upTo(SCREEN_HEIGHT_SPREAD));
                ui.addRoot(INITIAL_DEPTH, CHILDREN_MAX);
                if (dice.chance(OFTEN)) ui.addRoot(SHALLOWER_DEPTH, CHILDREN_MAX);
                runSequence(ui, dice, STEPS, `${mix.name} seed ${seed}`);
            });
        }
    }

    test("small changes to a big generated tree lay it out as a full layout does", () => {
        const dice = new Dice(BIG_TREE_SEED);
        const ui = new GeneratedUi(dice, PANELS, BIG_SCREEN_WIDTH, BIG_SCREEN_HEIGHT);
        ui.addRoot(BIG_TREE_DEPTH, BIG_TREE_FANOUT);
        expect(ui.allNodes().length).toBeGreaterThan(NODE_LIMIT);
        runSequence(ui, dice, BIG_TREE_STEPS, "big tree");
    });
});
