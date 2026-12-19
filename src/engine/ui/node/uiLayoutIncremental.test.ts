import {beforeEach, describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {FAKE_TEXT_METRICS, RescalableFakeTextMetrics} from "../../testing/fakeTextMetrics";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {UiFullLayoutCheckSystem} from "../../testing/uiFullLayoutCheck";
import {World} from "../../core";
import type {Component, ComponentCtor, Entity, EntityManager} from "../../core";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UI_ALIGNS, UI_BORDER_STYLES, UI_DIRECTIONS, UI_JUSTIFIES, UI_SCROLLBAR_MODES, UI_SIZE_MODES, UI_TEXT_WRAPS} from "../layout/flexStyle";
import type {UiBorderStyle, UiSizeMode} from "../layout/flexStyle";
import {UiTextField} from "../textField/uiTextField";
import {UiBox} from "./uiBox";
import {DEFAULT_UI_SCALE, UiDisplaySettings} from "./uiDisplaySettings";
import {UiImage} from "./uiImage";
import {UiLayout} from "./uiLayout";
import {UiLayoutHooks} from "./uiLayoutHooks";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiScale} from "./uiScale";
import {UiScroll} from "./uiScroll";
import {UiScrollLayoutSystem} from "./uiScrollLayoutSystem";
import {UiSize} from "./uiSize";
import {UiSortOrder} from "./uiSortOrder";
import {UiText} from "./uiText";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const WIDE_SCREEN_WIDTH = 97;
const SHORT_SCREEN_HEIGHT = 11;
const ENABLED = true;
const DISABLED = false;
const LIST_ROWS = 12;
const GRAPH_NODES = 4;
const SIDEBAR_WIDTH = 16;
const INSPECTOR_WIDTH = 20;
const ROW_LEADING_COLUMNS = 2;
const GRAPH_SCALE = 0.5;
const ZOOMED_GRAPH_SCALE = 0.75;
const DOUBLE_DISPLAY_SCALE = 2;
const NODE_SPACING = 9;
const NODE_DRAG_STEP = 3;
const PAN_STEP = 2;
const PAN_FRAMES = 4;
const TYPED_TEXT = "speed * 2";
const SCROLLED_ROWS = 3;
const FAR_SCROLL = 500;
const WIDE_GAP = 2;
const PADDING = 1;
const MIN_WIDTH = 6;
const MAX_WIDTH = 9;
const POPUP_ORDER = 10;
const BELOW_ORDER = -1;
const MOVED_ROW = 4;
const REMOVED_ROW = 7;
const TEXT_SCALE = 1.5;
const LAST_PLACE = Number.MAX_SAFE_INTEGER;

const SEEDS = [3, 7, 11, 19, 42, 77];
const STEPS = 60;
const INITIAL_DEPTH = 3;
const SHALLOWER_DEPTH = 2;
const ONE_LEVEL = 1;
const REORDERABLE_CHILDREN = 2;
const FIRST_PLACE = 0;
const INK = 0;
const CHILDREN_MAX = 4;
const NODE_LIMIT = 70;
const CHANGES_PER_STEP_MAX = 3;
const PADDING_MAX = 2;
const GAP_MAX = 2;
const WIDTH_MAX = 14;
const HEIGHT_MAX = 6;
const MIN_MAX = 4;
const LIMIT_MIN = 3;
const LIMIT_SPREAD = 20;
const OFFSET_MAX = 8;
const SCROLL_MAX = 6;
const COLUMNS_MAX = 2;
const WORDS_MAX = 4;
const SCREEN_WIDTH_MIN = 20;
const SCREEN_WIDTH_SPREAD = 80;
const SCREEN_HEIGHT_MIN = 8;
const SCREEN_HEIGHT_SPREAD = 32;
const OFTEN = 0.5;
const SOMETIMES = 0.25;
const RARELY = 0.1;
const NO_UNITS = 0;
const NO_LIMIT = Infinity;
const SCALES = [0.5, 2, 1.5, 0.75];
const DISPLAY_SCALES = [DEFAULT_UI_SCALE, DEFAULT_UI_SCALE, 2, 1.5];
const ANCHORS = [0, 0.5, 1];
const WORDS = ["a", "iW", "wide", "W", "ii", "longer words here", "x\ny", "", "Wi iW"];
const DIRECTIONS = Object.values(UI_DIRECTIONS);
const JUSTIFIES = Object.values(UI_JUSTIFIES);
const ALIGNS = Object.values(UI_ALIGNS);
const SIZE_MODES = Object.values(UI_SIZE_MODES);
const TEXT_WRAPS = Object.values(UI_TEXT_WRAPS);
const SCROLLBAR_MODES = Object.values(UI_SCROLLBAR_MODES);
const BORDER_STYLES = Object.values(UI_BORDER_STYLES);
const IMAGES = [SpriteImage.fromPattern(["##", "##"], {"#": INK}), SpriteImage.fromPattern(["###", "###", "###", "###"], {"#": INK})];
const OPTIONAL_COMPONENTS: readonly ComponentCtor<Component>[] = [UiLayout, UiSize, UiOffset, UiText, UiTextField, UiImage, UiScroll, UiScale];

const EDIT_LAYOUT = 0;
const EDIT_SIZE = 1;
const EDIT_TEXT = 2;
const EDIT_FIELD = 3;
const EDIT_IMAGE = 4;
const EDIT_SCROLL = 5;
const SCROLL = 6;
const MOVE = 7;
const EDIT_BOX = 8;
const EDIT_SCALE = 9;
const TOGGLE_COMPONENT = 10;
const ADD_NODE = 11;
const DESTROY_NODE = 12;
const DESTROY_SUBTREE = 13;
const REORDER = 14;
const REPARENT = 15;
const HIDE_OR_SHOW = 16;
const RESIZE_SCREEN = 17;
const DISPLAY_SCALE = 18;
const ROOT_ORDER = 19;
const METRICS = 20;
const CHANGE_KINDS = 21;

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: ComponentCtor<T>): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function childrenOf(entityManager: EntityManager, entity: Entity): readonly Entity[] {
    return entityManager.getComponent<Children>(entity, Children)?.children ?? [];
}

function adopt(entityManager: EntityManager, parent: Entity, child: Entity, place: number): void {
    const children = entityManager.getComponent<Children>(parent, Children);
    if (children === undefined) entityManager.addComponent(parent, new Children(child));
    else children.insertChild(child, place);
    if (entityManager.hasComponent(child, Parent)) entityManager.setComponent(child, new Parent(parent));
    else entityManager.addComponent(child, new Parent(parent));
}

function release(entityManager: EntityManager, child: Entity): void {
    const parent = entityManager.getComponent<Parent>(child, Parent)?.entity;
    if (parent === undefined) return;
    entityManager.getComponent<Children>(parent, Children)?.removeChild(child);
    entityManager.removeComponent(child, Parent);
}

function textOf(value: string, wrap = UI_TEXT_WRAPS.none, leadingColumns = NO_UNITS): UiText {
    return Object.assign(new UiText(), {text: value, wrap, leadingColumns});
}

function sized(widthMode: UiSizeMode, width: number, heightMode: UiSizeMode, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode, width, heightMode, height});
}

function column(gap = NO_UNITS): UiLayout {
    return Object.assign(new UiLayout(), {direction: UI_DIRECTIONS.column, gap});
}

function row(gap = NO_UNITS): UiLayout {
    return Object.assign(new UiLayout(), {direction: UI_DIRECTIONS.row, gap, align: UI_ALIGNS.start});
}

function bordered(border: UiBorderStyle): UiBox {
    return Object.assign(new UiBox(), {border});
}

function scaledBy(scale: number): UiScale {
    return Object.assign(new UiScale(), {scale});
}

function placedAt(x: number, y: number): UiOffset {
    return Object.assign(new UiOffset(), {x, y});
}

class CheckedWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly entityManager = this.world.entityManager;
    public readonly camera: Entity;
    private readonly _check: UiFullLayoutCheckSystem;

    public constructor(screenWidth: number, screenHeight: number) {
        this.world.getOrCreateSystem(UiLayoutSystem);
        this.world.getOrCreateSystem(UiScrollLayoutSystem);
        this._check = this.world.getOrCreateSystem(UiFullLayoutCheckSystem);
        this.camera = this.entityManager.createEntity("camera", [new Camera()]);
        this.resize(screenWidth, screenHeight);
    }

    public resize(screenWidth: number, screenHeight: number): void {
        const screenSize = component(this.entityManager, this.camera, ScreenSize);
        screenSize.x = screenWidth;
        screenSize.y = screenHeight;
    }

    public node(name: string, parent: Entity | undefined, components: readonly Component[]): Entity {
        const entity = this.entityManager.createEntity(name, [...components]);
        if (parent !== undefined) adopt(this.entityManager, parent, entity, LAST_PLACE);
        return entity;
    }

    public steppedLike(step: string): {readonly step: string, readonly mismatches: readonly string[]} {
        this.world.step();
        return {step, mismatches: this._check.mismatches};
    }
}

function expectFullLayoutAfter(checked: CheckedWorld, step: string): void {
    expect(checked.steppedLike(step)).toEqual({step, mismatches: []});
}

describe("incremental UI layout", () => {
    let checked: CheckedWorld;
    let entityManager: EntityManager;
    let root: Entity, sidebar: Entity, header: Entity, list: Entity, main: Entity, toolbar: Entity, canvas: Entity, graph: Entity, status: Entity, inspector: Entity;
    let rows: Entity[], graphNodes: Entity[], fields: Entity[], buttons: Entity[];

    beforeEach(() => {
        checked = new CheckedWorld(SCREEN_WIDTH, SCREEN_HEIGHT);
        entityManager = checked.entityManager;
        root = checked.node("root", undefined, [row(PADDING)]);
        sidebar = checked.node("sidebar", root, [column(), sized("fixed", SIDEBAR_WIDTH, "fill", NO_UNITS), bordered("single")]);
        header = checked.node("header", sidebar, [textOf("Hierarchy")]);
        list = checked.node("list", sidebar, [new UiScroll(), sized("fill", NO_UNITS, "fill", NO_UNITS)]);
        rows = [];
        for (let i = 0; i < LIST_ROWS; i++) rows.push(checked.node(`row${i}`, list, [textOf(`entity ${i}`, UI_TEXT_WRAPS.none, ROW_LEADING_COLUMNS)]));
        main = checked.node("main", root, [column(), sized("fill", NO_UNITS, "fill", NO_UNITS)]);
        toolbar = checked.node("toolbar", main, [row(PADDING)]);
        buttons = ["Play", "Pause", "Step"].map(label => checked.node(label, toolbar, [textOf(label), bordered("single")]));
        canvas = checked.node("canvas", main, [Object.assign(column(), {clip: true}), sized("fill", NO_UNITS, "fill", NO_UNITS)]);
        graph = checked.node("graph", canvas, [column(), scaledBy(GRAPH_SCALE)]);
        graphNodes = [];
        fields = [];
        for (let i = 0; i < GRAPH_NODES; i++) {
            const graphNode = checked.node(`graphNode${i}`, graph, [column(), placedAt(i * NODE_SPACING, i), bordered("double")]);
            checked.node(`graphNode${i}.title`, graphNode, [textOf(`Node ${i}`)]);
            fields.push(checked.node(`graphNode${i}.field`, graphNode, [Object.assign(new UiTextField(), {placeholder: "value"})]));
            graphNodes.push(graphNode);
        }
        status = checked.node("status", main, [textOf("Ready to play the scene with every system", UI_TEXT_WRAPS.word)]);
        inspector = checked.node("inspector", root, [column(), new UiScroll(), sized("fixed", INSPECTOR_WIDTH, "fill", NO_UNITS)]);
        checked.node("inspector.paragraph", inspector, [textOf("Selecting a node shows its inputs here, and each one can be edited in place", UI_TEXT_WRAPS.word)]);
        checked.node("inspector.image", inspector, [Object.assign(new UiImage(), {image: IMAGES[0]})]);
    });

    test("after each edit an editor-like tree lays out as a full layout of the same tree does", () => {
        expectFullLayoutAfter(checked, "first layout");
        expectFullLayoutAfter(checked, "nothing changed");
        component(entityManager, toolbar, UiLayout).gap = WIDE_GAP;
        component(entityManager, sidebar, UiLayout).paddingLeft = PADDING;
        expectFullLayoutAfter(checked, "style edits");
        component(entityManager, header, UiText).text = "Scene hierarchy";
        component(entityManager, status, UiText).text = "Playing: three systems ran this tick and none of them reported a problem";
        expectFullLayoutAfter(checked, "text edits");
        for (let typed = 1; typed <= TYPED_TEXT.length; typed++) {
            component(entityManager, fields[1], UiTextField).text = TYPED_TEXT.slice(0, typed);
            expectFullLayoutAfter(checked, `typing ${typed}`);
        }
        rows.push(checked.node("addedRow", list, [textOf("new entity", UI_TEXT_WRAPS.none, ROW_LEADING_COLUMNS)]));
        graphNodes.push(checked.node("addedNode", graph, [column(), placedAt(NODE_SPACING, NODE_SPACING), textOf("Added")]));
        expectFullLayoutAfter(checked, "children added");
        release(entityManager, rows[REMOVED_ROW]);
        entityManager.destroyEntity(rows[REMOVED_ROW]);
        expectFullLayoutAfter(checked, "a child removed");
        component(entityManager, toolbar, Children).moveChild(buttons[0], buttons.length - 1);
        expectFullLayoutAfter(checked, "children reordered");
        release(entityManager, rows[MOVED_ROW]);
        adopt(entityManager, inspector, rows[MOVED_ROW], FIRST_PLACE);
        expectFullLayoutAfter(checked, "a child moved to another parent");
        checked.resize(WIDE_SCREEN_WIDTH, SHORT_SCREEN_HEIGHT);
        expectFullLayoutAfter(checked, "the viewport resized");
        checked.world.resources.getOrCreate(UiDisplaySettings).scale = DOUBLE_DISPLAY_SCALE;
        expectFullLayoutAfter(checked, "the display scale doubled");
        checked.world.resources.getOrCreate(UiDisplaySettings).scale = DEFAULT_UI_SCALE;
        expectFullLayoutAfter(checked, "the display scale restored");
        component(entityManager, graph, UiScale).scale = ZOOMED_GRAPH_SCALE;
        expectFullLayoutAfter(checked, "a subtree zoomed");
        entityManager.setEnabledState(sidebar, DISABLED);
        expectFullLayoutAfter(checked, "a panel hidden");
        entityManager.setEnabledState(sidebar, ENABLED);
        expectFullLayoutAfter(checked, "a panel shown");
        component(entityManager, list, UiScroll).scrollY = SCROLLED_ROWS;
        expectFullLayoutAfter(checked, "a list scrolled");
        component(entityManager, list, UiScroll).scrollY = FAR_SCROLL;
        component(entityManager, inspector, UiScroll).scrollY = FAR_SCROLL;
        expectFullLayoutAfter(checked, "lists scrolled past their ends");
        for (let frame = 1; frame <= PAN_FRAMES; frame++) {
            for (const graphNode of graphNodes) {
                const offset = component(entityManager, graphNode, UiOffset);
                offset.x += PAN_STEP;
                offset.y -= PAN_STEP;
            }
            expectFullLayoutAfter(checked, `pan ${frame}`);
        }
        for (let frame = 1; frame <= PAN_FRAMES; frame++) {
            component(entityManager, graphNodes[2], UiOffset).x += NODE_DRAG_STEP;
            expectFullLayoutAfter(checked, `node drag ${frame}`);
        }
        Object.assign(component(entityManager, sidebar, UiSize), {widthMode: "fit", minWidth: MIN_WIDTH, maxWidth: MAX_WIDTH});
        Object.assign(component(entityManager, main, UiSize), {widthMode: "fixed", width: SIDEBAR_WIDTH});
        expectFullLayoutAfter(checked, "panels grow and shrink");
        component(entityManager, status, UiText).wrap = UI_TEXT_WRAPS.none;
        component(entityManager, rows[0], UiText).wrap = UI_TEXT_WRAPS.word;
        expectFullLayoutAfter(checked, "wrapping changed");
        entityManager.addComponent(toolbar, Object.assign(new UiOffset(), {x: PADDING, y: PADDING, anchorX: 1}));
        expectFullLayoutAfter(checked, "a placed child taken out of the flow");
        entityManager.addComponent(header, bordered("thick"));
        entityManager.removeComponent(list, UiSize);
        component(entityManager, buttons[1], UiBox).border = "none";
        expectFullLayoutAfter(checked, "components added and removed");
        component(entityManager, inspector, UiScroll).horizontalScrollEnabled = true;
        component(entityManager, inspector, UiScroll).scrollbar = "always";
        expectFullLayoutAfter(checked, "a scroll axis added");
        const hooks = checked.world.resources.getOrCreate(UiLayoutHooks);
        hooks.text = FAKE_TEXT_METRICS;
        expectFullLayoutAfter(checked, "text measured by advances");
        const rescalable = new RescalableFakeTextMetrics();
        hooks.text = rescalable;
        expectFullLayoutAfter(checked, "text measured by other advances");
        rescalable.rescale(TEXT_SCALE);
        expectFullLayoutAfter(checked, "text advances rescaled");
        const popup = checked.node("popup", undefined, [column(), sized("fit", NO_UNITS, "fit", NO_UNITS), placedAt(PADDING, PADDING), new UiSortOrder()]);
        checked.node("popup.label", popup, [textOf("Delete")]);
        component(entityManager, popup, UiSortOrder).order = POPUP_ORDER;
        expectFullLayoutAfter(checked, "a popup root added");
        component(entityManager, popup, UiSortOrder).order = BELOW_ORDER;
        expectFullLayoutAfter(checked, "the popup root sorted below");
        entityManager.addComponent(root, scaledBy(DOUBLE_DISPLAY_SCALE));
        expectFullLayoutAfter(checked, "a root scaled");
        entityManager.destroyEntity(childrenOf(entityManager, popup)[0]);
        entityManager.destroyEntity(popup);
        expectFullLayoutAfter(checked, "the popup root removed");
        expectFullLayoutAfter(checked, "nothing changed again");
    });
});

class GeneratedScene {
    private readonly _entityManager: EntityManager;
    private readonly _nodes = new Set<Entity>();
    private _named = 0;

    public constructor(private readonly _checked: CheckedWorld, private readonly _dice: Dice) {
        this._entityManager = _checked.entityManager;
    }

    public grow(parent: Entity | undefined, depth: number): Entity {
        const entity = this._checked.node(`n${this._named++}`, parent, this.components());
        this._nodes.add(entity);
        if (depth > 0) {
            const count = this._dice.upTo(CHILDREN_MAX);
            for (let i = 0; i < count; i++) this.grow(entity, depth - ONE_LEVEL);
        }
        return entity;
    }

    public change(): void {
        const dice = this._dice, entityManager = this._entityManager, node = this.anyNode();
        if (node === undefined) {
            this.grow(undefined, INITIAL_DEPTH);
            return;
        }
        switch (dice.below(CHANGE_KINDS)) {
            case EDIT_LAYOUT: this.edit(node, UiLayout, layout => this.restyle(layout)); break;
            case EDIT_SIZE: this.edit(node, UiSize, size => this.resize(size)); break;
            case EDIT_TEXT: this.edit(node, UiText, text => this.retext(text)); break;
            case EDIT_FIELD: this.edit(node, UiTextField, field => Object.assign(field, {text: this.words(), placeholder: this.words()})); break;
            case EDIT_IMAGE: this.edit(node, UiImage, image => {
                image.image = dice.chance(SOMETIMES) ? undefined : dice.pick(IMAGES);
            }); break;
            case EDIT_SCROLL: this.edit(node, UiScroll, scroll => this.rescroll(scroll)); break;
            case SCROLL: this.edit(node, UiScroll, scroll => Object.assign(scroll, {scrollX: dice.upTo(SCROLL_MAX), scrollY: dice.upTo(SCROLL_MAX)})); break;
            case MOVE: this.edit(node, UiOffset, offset => Object.assign(offset, {x: dice.signedUpTo(OFFSET_MAX), y: dice.signedUpTo(OFFSET_MAX)})); break;
            case EDIT_BOX: this.edit(node, UiBox, box => {
                box.border = dice.pick(BORDER_STYLES);
            }); break;
            case EDIT_SCALE: this.edit(node, UiScale, scale => {
                scale.scale = dice.pick(SCALES);
            }); break;
            case TOGGLE_COMPONENT: this.toggleComponent(node); break;
            case ADD_NODE: if (this.nodes().length < NODE_LIMIT) this.addChild(node); break;
            case DESTROY_NODE: this.destroy(node); break;
            case DESTROY_SUBTREE: this.destroySubtree(node); break;
            case REORDER: this.reorder(node); break;
            case REPARENT: this.reparent(node); break;
            case HIDE_OR_SHOW: entityManager.setEnabledState(node, !entityManager.isEnabled(node)); break;
            case RESIZE_SCREEN: this._checked.resize(SCREEN_WIDTH_MIN + dice.upTo(SCREEN_WIDTH_SPREAD), SCREEN_HEIGHT_MIN + dice.upTo(SCREEN_HEIGHT_SPREAD)); break;
            case DISPLAY_SCALE: this._checked.world.resources.getOrCreate(UiDisplaySettings).scale = dice.pick(DISPLAY_SCALES); break;
            case ROOT_ORDER: this.sortRoot(); break;
            case METRICS: this.remeasure(); break;
        }
    }

    private nodes(): Entity[] {
        return [...this._nodes];
    }

    private anyNode(): Entity | undefined {
        const nodes = this.nodes();
        return nodes.length === 0 ? undefined : this._dice.pick(nodes);
    }

    private roots(): Entity[] {
        return this.nodes().filter(node => !this._entityManager.hasComponent(node, Parent));
    }

    private edit<T extends Component>(node: Entity, ctor: ComponentCtor<T>, change: (edited: T) => void): void {
        const found = this._entityManager.getComponent<T>(node, ctor);
        if (found === undefined) this.toggleComponent(node);
        else change(found);
    }

    private toggleComponent(node: Entity): void {
        const ctor = this._dice.pick(OPTIONAL_COMPONENTS);
        if (this._entityManager.hasComponent(node, ctor)) this._entityManager.removeComponent(node, ctor);
        else this._entityManager.addComponent(node, this.componentOf(ctor));
    }

    private addChild(node: Entity): void {
        const child = this.grow(undefined, this._dice.upTo(SHALLOWER_DEPTH));
        adopt(this._entityManager, node, child, this._dice.upTo(childrenOf(this._entityManager, node).length));
    }

    private destroy(node: Entity): void {
        release(this._entityManager, node);
        for (const child of [...childrenOf(this._entityManager, node)]) release(this._entityManager, child);
        this._entityManager.destroyEntity(node);
        this._nodes.delete(node);
    }

    private destroySubtree(node: Entity): void {
        for (const child of [...childrenOf(this._entityManager, node)]) this.destroySubtree(child);
        release(this._entityManager, node);
        this._entityManager.destroyEntity(node);
        this._nodes.delete(node);
    }

    private reorder(node: Entity): void {
        const children = childrenOf(this._entityManager, node);
        if (children.length < REORDERABLE_CHILDREN) return;
        component(this._entityManager, node, Children).moveChild(this._dice.pick(children), this._dice.below(children.length));
    }

    private reparent(node: Entity): void {
        const inside = new Set<Entity>();
        const collect = (each: Entity): void => {
            inside.add(each);
            for (const child of childrenOf(this._entityManager, each)) collect(child);
        };
        collect(node);
        const targets = this.nodes().filter(candidate => !inside.has(candidate));
        release(this._entityManager, node);
        if (targets.length === 0 || this._dice.chance(RARELY)) return;
        const target = this._dice.pick(targets);
        adopt(this._entityManager, target, node, this._dice.upTo(childrenOf(this._entityManager, target).length));
    }

    private sortRoot(): void {
        const roots = this.roots();
        if (roots.length === 0) return;
        const root = this._dice.pick(roots), order = this._dice.signedUpTo(CHILDREN_MAX);
        const sorted = this._entityManager.getComponent<UiSortOrder>(root, UiSortOrder);
        if (sorted === undefined) this._entityManager.addComponent(root, Object.assign(new UiSortOrder(), {order}));
        else sorted.order = order;
    }

    private remeasure(): void {
        const hooks = this._checked.world.resources.getOrCreate(UiLayoutHooks);
        if (hooks.text instanceof RescalableFakeTextMetrics) hooks.text.rescale(this._dice.pick(SCALES));
        else hooks.text = this._dice.pick([undefined, FAKE_TEXT_METRICS, new RescalableFakeTextMetrics()]);
    }

    private components(): Component[] {
        const dice = this._dice;
        const components: Component[] = [Object.assign(new UiBox(), {border: dice.chance(RARELY) ? dice.pick(BORDER_STYLES) : UI_BORDER_STYLES.none})];
        if (dice.chance(OFTEN)) components.push(this.componentOf(UiLayout));
        if (dice.chance(OFTEN)) components.push(this.componentOf(UiSize));
        if (dice.chance(RARELY)) components.push(this.componentOf(UiOffset));
        if (dice.chance(SOMETIMES)) components.push(this.componentOf(UiText));
        if (dice.chance(RARELY)) components.push(this.componentOf(UiTextField));
        if (dice.chance(RARELY)) components.push(this.componentOf(UiImage));
        if (dice.chance(RARELY)) components.push(this.componentOf(UiScroll));
        if (dice.chance(RARELY)) components.push(this.componentOf(UiScale));
        return components;
    }

    private componentOf(ctor: ComponentCtor<Component>): Component {
        const dice = this._dice;
        switch (ctor) {
            case UiLayout: return this.restyle(new UiLayout());
            case UiSize: return this.resize(new UiSize());
            case UiOffset: return Object.assign(new UiOffset(), {x: dice.signedUpTo(OFFSET_MAX), y: dice.signedUpTo(OFFSET_MAX), anchorX: dice.pick(ANCHORS), anchorY: dice.pick(ANCHORS)});
            case UiText: return this.retext(new UiText());
            case UiTextField: return Object.assign(new UiTextField(), {text: this.words(), placeholder: this.words()});
            case UiImage: return Object.assign(new UiImage(), {image: dice.pick(IMAGES)});
            case UiScroll: return this.rescroll(new UiScroll());
            default: return scaledBy(dice.pick(SCALES));
        }
    }

    private restyle(layout: UiLayout): UiLayout {
        const dice = this._dice;
        return Object.assign(layout, {
            direction: dice.pick(DIRECTIONS),
            paddingLeft: dice.upTo(PADDING_MAX),
            paddingTop: dice.upTo(PADDING_MAX),
            paddingRight: dice.upTo(PADDING_MAX),
            paddingBottom: dice.upTo(PADDING_MAX),
            gap: dice.upTo(GAP_MAX),
            justify: dice.pick(JUSTIFIES),
            align: dice.pick(ALIGNS),
            clip: dice.chance(SOMETIMES),
        });
    }

    private resize(size: UiSize): UiSize {
        const dice = this._dice;
        return Object.assign(size, {
            widthMode: dice.pick(SIZE_MODES),
            heightMode: dice.pick(SIZE_MODES),
            width: dice.upTo(WIDTH_MAX),
            height: dice.upTo(HEIGHT_MAX),
            minWidth: dice.chance(SOMETIMES) ? dice.upTo(MIN_MAX) : NO_UNITS,
            maxWidth: dice.chance(SOMETIMES) ? LIMIT_MIN + dice.upTo(LIMIT_SPREAD) : NO_LIMIT,
            minHeight: dice.chance(SOMETIMES) ? dice.upTo(MIN_MAX) : NO_UNITS,
            maxHeight: dice.chance(SOMETIMES) ? LIMIT_MIN + dice.upTo(LIMIT_SPREAD) : NO_LIMIT,
        });
    }

    private retext(text: UiText): UiText {
        const dice = this._dice;
        return Object.assign(text, {
            text: this.words(),
            wrap: dice.pick(TEXT_WRAPS),
            leadingColumns: dice.chance(SOMETIMES) ? dice.upTo(COLUMNS_MAX) : NO_UNITS,
            trailingColumns: dice.chance(SOMETIMES) ? dice.upTo(COLUMNS_MAX) : NO_UNITS,
        });
    }

    private rescroll(scroll: UiScroll): UiScroll {
        const dice = this._dice, horizontalScrollEnabled = dice.chance(OFTEN);
        return Object.assign(scroll, {
            scrollX: dice.upTo(SCROLL_MAX),
            scrollY: dice.upTo(SCROLL_MAX),
            horizontalScrollEnabled,
            verticalScrollEnabled: !horizontalScrollEnabled || dice.chance(OFTEN),
            scrollbar: dice.pick(SCROLLBAR_MODES),
        });
    }

    private words(): string {
        const count = this._dice.upTo(WORDS_MAX), words: string[] = [];
        for (let i = 0; i < count; i++) words.push(this._dice.pick(WORDS));
        return words.join(" ");
    }
}

describe("incremental UI layout of generated scenes", () => {
    for (const seed of SEEDS) {
        test(`after each change to a generated scene (seed ${seed}) every node lays out as a full layout of the same tree does`, () => {
            const dice = new Dice(seed);
            const checked = new CheckedWorld(SCREEN_WIDTH_MIN + dice.upTo(SCREEN_WIDTH_SPREAD), SCREEN_HEIGHT_MIN + dice.upTo(SCREEN_HEIGHT_SPREAD));
            const scene = new GeneratedScene(checked, dice);
            scene.grow(undefined, INITIAL_DEPTH);
            if (dice.chance(OFTEN)) scene.grow(undefined, SHALLOWER_DEPTH);
            for (let step = 0; step <= STEPS; step++) {
                if (step > 0) {
                    const changes = dice.upTo(CHANGES_PER_STEP_MAX);
                    for (let i = 0; i < changes; i++) scene.change();
                }
                expectFullLayoutAfter(checked, `seed ${seed} step ${step}`);
            }
        });
    }
});
