import {describe, expect, test} from "../../testing/harness";
import {Dice} from "../../testing/dice";
import {FAKE_TEXT_METRICS, RescalableFakeTextMetrics} from "../../testing/fakeTextMetrics";
import {UiFullLayoutCheckSystem} from "../../testing/uiFullLayoutCheck";
import {componentOf, createUiTestWorld} from "../../testing/uiTestRig";
import type {UiTestWorld} from "../../testing/uiTestRig";
import type {Component, ComponentCtor, Entity, EntityManager} from "../../core";
import {Color} from "../../rendering/color";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import {coverScreenEdges} from "../../rendering/screenSafeArea";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UI_ALIGNS, UI_BORDER_STYLES, UI_DIRECTIONS, UI_JUSTIFIES, UI_SCROLLBAR_MODES, UI_TEXT_WRAPS} from "../layout/flexStyle";
import type {UiAlign, UiJustify} from "../layout/flexStyle";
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
import {UiWholeScreen} from "./uiWholeScreen";

const SEEDS = [13, 16, 58, 75, 85, 99, 138, 158, 168, 218, 221, 228, 249, 268];
const COVERED_EDGES_SEEDS = [4, 13, 75, 138, 221];
const COVERED_EDGE_SHARES = [0, 0, 0.0625, 0.13, 0.3];
const STEPS = 60;
const DEPTH = 3;
const SHALLOWER_DEPTH = 2;
const REORDERABLE_CHILDREN = 2;
const CHILDREN_MAX = 4;
const NODE_LIMIT = 70;
const CHANGES_PER_STEP_MAX = 3;
const SPACING_MAX = 2;
const WIDTH_MAX = 14;
const HEIGHT_MAX = 6;
const MIN_MAX = 4;
const LIMIT_MIN = 3;
const LIMIT_SPREAD = 20;
const OFFSET_MAX = 8;
const SCROLL_MAX = 6;
const WORDS_MAX = 4;
const SCREEN_MIN = {columns: 20, rows: 8};
const SCREEN_SPREAD = {columns: 80, rows: 32};
const OFTEN = 0.5;
const SOMETIMES = 0.25;
const RARELY = 0.1;
const CROWDINGS = [1, 2];
const SIZE_MODES = ["fit", "fit", "fixed", "fill"] as const;
const INK = Color.BLACK;
const SCALES = [0.5, 2, 1.5, 0.75];
const DISPLAY_SCALES = [DEFAULT_UI_SCALE, DEFAULT_UI_SCALE, 2, 1.5];
const ANCHORS = [0, 0.5, 1];
const WORDS = ["a", "iW", "wide", "W", "ii", "longer words here", "x\ny", "", "Wi iW"];
const IMAGES = [undefined, SpriteImage.fromPattern(["##", "##"], {"#": INK}), SpriteImage.fromPattern(["###", "###", "###", "###"], {"#": INK})];

interface GeneratedPart {
    readonly ctor: ComponentCtor<Component>;
    readonly likelihood: number;
    readonly fields: (dice: Dice) => object;
}

function words(dice: Dice): string {
    return Array.from({length: dice.upTo(WORDS_MAX)}, () => dice.pick(WORDS)).join(" ");
}

function sometimes(dice: Dice, value: number, otherwise: number): number {
    return dice.chance(SOMETIMES) ? value : otherwise;
}

function scrolled(dice: Dice): {readonly scrollX: number, readonly scrollY: number} {
    return {scrollX: dice.upTo(SCROLL_MAX), scrollY: dice.upTo(SCROLL_MAX)};
}

function arranged(dice: Dice): {readonly justify: UiJustify, readonly align: UiAlign, readonly clip: boolean} {
    return {justify: dice.pick(Object.values(UI_JUSTIFIES)), align: dice.pick(Object.values(UI_ALIGNS)), clip: dice.chance(SOMETIMES)};
}

function moved(dice: Dice): {readonly x: number, readonly y: number} {
    return {x: dice.signedUpTo(OFFSET_MAX), y: dice.signedUpTo(OFFSET_MAX)};
}

const PARTS: readonly GeneratedPart[] = [
    {ctor: UiLayout, likelihood: OFTEN, fields: dice => ({
        ...arranged(dice), direction: dice.pick(Object.values(UI_DIRECTIONS)),
        paddingLeft: dice.upTo(SPACING_MAX), paddingTop: dice.upTo(SPACING_MAX), paddingRight: dice.upTo(SPACING_MAX), paddingBottom: dice.upTo(SPACING_MAX), gap: dice.upTo(SPACING_MAX),
    })},
    {ctor: UiSize, likelihood: SOMETIMES, fields: dice => ({
        widthMode: dice.pick(SIZE_MODES), heightMode: dice.pick(SIZE_MODES), width: dice.upTo(WIDTH_MAX), height: dice.upTo(HEIGHT_MAX),
        minWidth: sometimes(dice, dice.upTo(MIN_MAX), 0), maxWidth: sometimes(dice, LIMIT_MIN + dice.upTo(LIMIT_SPREAD), Infinity),
        minHeight: sometimes(dice, dice.upTo(MIN_MAX), 0), maxHeight: sometimes(dice, LIMIT_MIN + dice.upTo(LIMIT_SPREAD), Infinity),
    })},
    {ctor: UiText, likelihood: SOMETIMES, fields: dice => ({
        text: words(dice), wrap: dice.pick(Object.values(UI_TEXT_WRAPS)), leadingColumns: sometimes(dice, dice.upTo(SPACING_MAX), 0), trailingColumns: sometimes(dice, dice.upTo(SPACING_MAX), 0),
    })},
    {ctor: UiScroll, likelihood: SOMETIMES, fields: dice => {
        const horizontalScrollEnabled = dice.chance(OFTEN);
        return {...scrolled(dice), horizontalScrollEnabled, verticalScrollEnabled: !horizontalScrollEnabled || dice.chance(OFTEN), scrollbar: dice.pick(Object.values(UI_SCROLLBAR_MODES))};
    }},
    {ctor: UiOffset, likelihood: RARELY, fields: dice => ({...moved(dice), anchorX: dice.pick(ANCHORS), anchorY: dice.pick(ANCHORS)})},
    {ctor: UiTextField, likelihood: RARELY, fields: dice => ({text: words(dice), placeholder: words(dice)})},
    {ctor: UiImage, likelihood: RARELY, fields: dice => ({image: dice.pick(IMAGES)})},
    {ctor: UiBox, likelihood: RARELY, fields: dice => ({border: dice.pick(Object.values(UI_BORDER_STYLES))})},
    {ctor: UiScale, likelihood: RARELY, fields: dice => ({scale: dice.pick(SCALES)})},
];

class GeneratedScene {
    private readonly _ui: UiTestWorld;
    private readonly _entityManager: EntityManager;
    private readonly _check: UiFullLayoutCheckSystem;
    private readonly _nodes = new Set<Entity>();
    private readonly _crowding: number;
    private _named = 0;

    public constructor(private readonly _dice: Dice) {
        this._ui = createUiTestWorld([UiLayoutSystem, UiScrollLayoutSystem], SCREEN_MIN.columns, SCREEN_MIN.rows);
        this._entityManager = this._ui.entityManager;
        this._check = this._ui.world.getOrCreateSystem(UiFullLayoutCheckSystem);
        this._crowding = _dice.pick(CROWDINGS);
        this.resizeScreen();
        this.grow(DEPTH);
        if (_dice.chance(OFTEN)) this.grow(SHALLOWER_DEPTH);
    }

    public mismatchesAfterStep(): readonly string[] {
        this._ui.world.step();
        return this._check.mismatches;
    }

    public change(): void {
        const dice = this._dice, entityManager = this._entityManager, resources = this._ui.world.resources;
        if (this._nodes.size === 0) this.grow(DEPTH);
        const node = dice.pick([...this._nodes]);
        const edit = (): void => this.edit(node, dice.pick(PARTS));
        dice.pick<() => void>([
            edit, edit, edit, edit, edit, edit,
            () => this.assign(node, UiLayout, arranged(dice)),
            () => this.assign(node, UiScroll, scrolled(dice)),
            () => this.assign(node, UiOffset, moved(dice)),
            () => this.toggle(node, dice.pick(PARTS)),
            () => this.addChild(node),
            () => this.destroy(node),
            () => this.reorder(node),
            () => this.reparent(node),
            () => entityManager.setEnabledState(node, !entityManager.isEnabled(node)),
            () => this.resizeScreen(),
            () => Object.assign(resources.getOrCreate(UiDisplaySettings), {scale: dice.pick(DISPLAY_SCALES)}),
            () => this.sortRoot(),
            () => this.remeasure(resources.getOrCreate(UiLayoutHooks)),
        ])();
    }

    public changeCoveredEdges(dice: Dice): void {
        const share = (): number => dice.pick(COVERED_EDGE_SHARES);
        coverScreenEdges(this._ui.world, dice.chance(SOMETIMES) ? NO_COVERED_SCREEN_EDGES : {left: share(), top: share(), right: share(), bottom: share()});
    }

    public toggleWholeScreen(dice: Dice): void {
        if (this._nodes.size > 0) this.toggle(dice.pick([...this._nodes]), {ctor: UiWholeScreen, likelihood: SOMETIMES, fields: () => ({})});
    }

    private grow(depth: number): Entity {
        const dice = this._dice;
        const parts = PARTS.filter(({ctor, likelihood}) => ctor === UiBox || dice.chance(likelihood * this._crowding)).map(({ctor, fields}) => Object.assign(new ctor(), fields(dice)));
        const node = this._entityManager.createEntity(`n${this._named++}`, parts);
        this._nodes.add(node);
        if (depth > 0) for (let i = dice.upTo(CHILDREN_MAX); i > 0; i--) this.adopt(node, this.grow(depth - 1), 0);
        return node;
    }

    private childrenOf(node: Entity): readonly Entity[] {
        return this._entityManager.getComponent<Children>(node, Children)?.children ?? [];
    }

    private adopt(parent: Entity, child: Entity, place: number): void {
        const children = this._entityManager.getComponent<Children>(parent, Children);
        if (children === undefined) this._entityManager.addComponent(parent, new Children(child));
        else children.insertChild(child, place);
        this._entityManager.addComponent(child, new Parent(parent));
    }

    private release(child: Entity): void {
        const parent = this._entityManager.getComponent<Parent>(child, Parent)?.entity;
        if (parent === undefined) return;
        this._entityManager.getComponent<Children>(parent, Children)?.removeChild(child);
        this._entityManager.removeComponent(child, Parent);
    }

    private assign<T extends Component>(node: Entity, ctor: ComponentCtor<T>, fields: object): void {
        const found = this._entityManager.getComponent<T>(node, ctor);
        if (found === undefined) this._entityManager.addComponent(node, Object.assign(new ctor(), fields));
        else Object.assign(found, fields);
    }

    private edit(node: Entity, {ctor, fields}: GeneratedPart): void {
        this.assign(node, ctor, fields(this._dice));
    }

    private toggle(node: Entity, part: GeneratedPart): void {
        if (this._entityManager.hasComponent(node, part.ctor)) this._entityManager.removeComponent(node, part.ctor);
        else this.edit(node, part);
    }

    private addChild(node: Entity): void {
        if (this._nodes.size < NODE_LIMIT) this.adopt(node, this.grow(this._dice.upTo(SHALLOWER_DEPTH)), this._dice.upTo(this.childrenOf(node).length));
    }

    private destroy(node: Entity): void {
        const keepsChildren = this._dice.chance(OFTEN);
        this.release(node);
        for (const child of [...this.childrenOf(node)]) keepsChildren ? this.release(child) : this.destroy(child);
        this._entityManager.destroyEntity(node);
        this._nodes.delete(node);
    }

    private reorder(node: Entity): void {
        const children = this.childrenOf(node);
        if (children.length >= REORDERABLE_CHILDREN) componentOf(this._entityManager, node, Children).moveChild(this._dice.pick(children), this._dice.below(children.length));
    }

    private subtreeOf(node: Entity): Entity[] {
        return [node, ...this.childrenOf(node).flatMap(child => this.subtreeOf(child))];
    }

    private reparent(node: Entity): void {
        const inside = new Set(this.subtreeOf(node)), targets = [...this._nodes].filter(candidate => !inside.has(candidate));
        this.release(node);
        if (targets.length === 0 || this._dice.chance(RARELY)) return;
        const target = this._dice.pick(targets);
        this.adopt(target, node, this._dice.upTo(this.childrenOf(target).length));
    }

    private resizeScreen(): void {
        this._ui.screenSize.x = SCREEN_MIN.columns + this._dice.upTo(SCREEN_SPREAD.columns);
        this._ui.screenSize.y = SCREEN_MIN.rows + this._dice.upTo(SCREEN_SPREAD.rows);
    }

    private sortRoot(): void {
        const root = this._dice.pick([...this._nodes].filter(node => !this._entityManager.hasComponent(node, Parent)));
        this.assign(root, UiSortOrder, {order: this._dice.signedUpTo(CHILDREN_MAX)});
    }

    private remeasure(hooks: UiLayoutHooks): void {
        if (hooks.text instanceof RescalableFakeTextMetrics) hooks.text.rescale(this._dice.pick(SCALES));
        else hooks.text = this._dice.pick([undefined, FAKE_TEXT_METRICS, new RescalableFakeTextMetrics()]);
    }
}

describe("incremental UI layout of generated scenes", () => {
    for (const seed of SEEDS) {
        test(`after each change to a generated scene (seed ${seed}) every node lays out as a full layout of the same tree does`, () => {
            const dice = new Dice(seed), scene = new GeneratedScene(dice);
            for (let step = 0; step <= STEPS; step++) {
                expect({step, mismatches: scene.mismatchesAfterStep()}).toEqual({step, mismatches: []});
                for (let i = dice.upTo(CHANGES_PER_STEP_MAX); i > 0; i--) scene.change();
            }
        });
    }

    for (const seed of COVERED_EDGES_SEEDS) {
        test(`with screen edges that get covered and uncovered (seed ${seed}) every node lays out as a full layout of the same tree does`, () => {
            const dice = new Dice(seed), coverDice = new Dice(seed), scene = new GeneratedScene(dice);
            for (let step = 0; step <= STEPS; step++) {
                if (coverDice.chance(OFTEN)) scene.changeCoveredEdges(coverDice);
                if (coverDice.chance(SOMETIMES)) scene.toggleWholeScreen(coverDice);
                expect({step, mismatches: scene.mismatchesAfterStep()}).toEqual({step, mismatches: []});
                for (let i = dice.upTo(CHANGES_PER_STEP_MAX); i > 0; i--) scene.change();
            }
        });
    }
});
