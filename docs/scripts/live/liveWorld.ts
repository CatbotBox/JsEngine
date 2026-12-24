import type {World} from "@jsengine/engine/core";
import {InputMap} from "@jsengine/engine/input";
import type {Key} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {BUTTON_INK, RAISED_BUTTON_INK} from "../look/uiNodes";
import {readerLookOf} from "../look/readerLook";
import {writeInto} from "../look/writeInto";
import type {PageForm} from "../page/pageForm";
import type {PageWorld} from "../page/pageWorlds";
import {setShown} from "../shell/shellSize";
import type {LiveName} from "../text/exampleMarker";
import type {ValueScope} from "../text/valueScope";
import {ONE_BAND} from "./bandEdges";
import type {BandEdges} from "./bandEdges";
import {drawingsSideBySide} from "./drawings";
import type {FrameTime} from "./frameTime";
import {LiveValue, liveValueKey} from "./liveValue";
import {SceneRun} from "./sceneRun";
import type {ScenePlan} from "./sceneRun";
import {SideBySide} from "./sideBySide";
import {Slowness} from "./slowness";
import {DIRECTIONS} from "./worldPlace";
import type {DividerNodes, WorldPlace} from "./worldPlace";

export interface WorldSight {
    readonly screensAway: number;
    readonly isSeen: boolean;
    readonly mayStart: boolean;
    readonly movesLess: boolean;
}

const START_SCREENS_AWAY = 1;
const END_SCREENS_AWAY = 3;

const SCENES_FOLDER = "scenes/";
const SCENE_SUFFIX = ".scene.json";
const STOPPED = "The example has stopped";
const REASON_SEPARATOR = ": ";
const TOO_SLOW = "it got too slow for this page";

function scenePlanOf(world: World, {marker: {folder, scene: boxedScene, drawings, pageScene}, belongsToPage}: PageWorld): ScenePlan {
    const scene = belongsToPage ? pageScene : boxedScene;
    return {project: folder, startScene: scene === undefined ? undefined : SCENES_FOLDER + scene + SCENE_SUFFIX, drawings: drawingsSideBySide(world, drawings)};
}

function firstCauseOf(problem: unknown): unknown {
    return problem instanceof Error && problem.cause !== undefined ? firstCauseOf(problem.cause) : problem;
}

function stoppedText(problem: unknown): string {
    const cause = firstCauseOf(problem);
    return cause === undefined ? STOPPED : STOPPED + REASON_SEPARATOR + (cause instanceof Error ? cause.message : String(cause));
}

export class LiveWorld {
    public readonly sides: SideBySide | undefined;
    public readonly belongsToPage: boolean;
    public hasKeys = false;
    public isPaused = false;
    public isFolded = false;
    private readonly _plan: ScenePlan;
    private readonly _values = new Map<string, LiveValue>();
    private readonly _valueList: LiveValue[] = [];
    private readonly _pressedActions: string[] = [];
    private readonly _conditions = {isSeen: false, isHeld: false};
    private readonly _knownWords = new Set<string>();
    private _place: WorldPlace | undefined;
    private _run: SceneRun | undefined;
    private _replaced: SceneRun | undefined;
    private _shownEdges: BandEdges | undefined;
    private _heldKey: Key | undefined;
    private _isTouched = false;
    private _isAwake = false;
    private _slowness = new Slowness();
    private _problem: string | undefined;
    private _stoppedRevision = 0;
    private _takesDirections = false;

    public constructor(private readonly world: World, page: PageWorld, private readonly time: FrameTime) {
        this._plan = scenePlanOf(world, page);
        this.belongsToPage = page.belongsToPage;
        this.isPaused = page.belongsToPage && readerLookOf(world).movesLess;
        this.sides = this._plan.drawings.length === 0 ? undefined : new SideBySide(this._plan.drawings.length);
    }

    public get place(): WorldPlace | undefined {
        return this._place;
    }

    public get form(): PageForm {
        return this._place?.form ?? "box";
    }

    public get run(): SceneRun | undefined {
        return this._run;
    }

    public get problem(): string | undefined {
        return this._problem;
    }

    public get isStarting(): boolean {
        return this._run?.isStarting === true;
    }

    public get takesDirections(): boolean {
        return this._takesDirections;
    }

    public get canBeReset(): boolean {
        return this._isTouched || this._problem !== undefined || this._valueList.some(({isChanged}) => isChanged);
    }

    public get drawings(): ScenePlan["drawings"] {
        return this._plan.drawings;
    }

    public valueFor(name: LiveName, scope: ValueScope, writtenText?: string): LiveValue {
        const key = liveValueKey(name, scope);
        let value = this._values.get(key);
        if (value === undefined) {
            this._values.set(key, value = new LiveValue(name, scope, writtenText));
            this._valueList.push(value);
            if (this._run?.isReady === true) this._run.main.readStart(value);
        }
        return value;
    }

    public get values(): readonly LiveValue[] {
        return this._valueList;
    }

    public knowsComponent(name: string): boolean {
        if (this._knownWords.has(name)) return true;
        const isKnown = this._run?.isReady === true && this._run.main.hasComponent(name);
        if (isKnown) this._knownWords.add(name);
        return isKnown;
    }

    public attach(place: WorldPlace | undefined): void {
        this._place = place;
        if (place === undefined) {
            this.end();
            return;
        }
        this._shownEdges = undefined;
        this._replaced?.moveTo(place.surface);
        this._run?.moveTo(place.surface);
        this.showEdges();
    }

    public touch(): void {
        this._isTouched = true;
    }

    public wake(): void {
        this._isAwake = true;
    }

    public pressAction(action: string): void {
        this.touch();
        this._pressedActions.push(action);
    }

    public hold(action: string | undefined): void {
        const key = action === undefined ? undefined : this.keyOf(action), input = this._run?.input;
        if (key === this._heldKey) return;
        if (this._heldKey !== undefined) input?.keyUp(this._heldKey);
        if (key !== undefined) {
            this.touch();
            input?.keyDown(key);
        }
        this._heldKey = key;
    }

    public reset(): void {
        this._isTouched = false;
        this._isAwake = false;
        this._heldKey = undefined;
        this._replaced?.end();
        this._replaced = undefined;
        if (this._run?.isLive === true) {
            this._replaced = this._run;
            this._run.freeze();
        } else {
            this._run?.end();
        }
        this._run = undefined;
        this._problem = undefined;
        this.start();
    }

    public update({screensAway, isSeen, mayStart, movesLess}: WorldSight): void {
        if (this._problem !== undefined && this.valueRevision !== this._stoppedRevision) this.reset();
        if (screensAway > END_SCREENS_AWAY) this.end();
        else if (this._run === undefined && this._problem === undefined && screensAway < START_SCREENS_AWAY && mayStart) this.start();
        this.runOn(isSeen, movesLess);
        this.sides?.advance(this.world.time.deltaTimeMs);
        this.showEdges();
        this.showState();
    }

    public end(): void {
        this._run?.end();
        this._replaced?.end();
        this._run = undefined;
        this._replaced = undefined;
        this._heldKey = undefined;
        this._isTouched = false;
        this.hasKeys = false;
        this._pressedActions.length = 0;
        this._problem = undefined;
    }

    private start(): void {
        if (this._place === undefined) return;
        const {surface, size} = this._place;
        this._shownEdges = undefined;
        this._slowness = new Slowness();
        try {
            this._run = new SceneRun(this.world, surface, this._plan, size, this.time);
        } catch (error) {
            this.stopWith(error);
        }
    }

    private runOn(isSeen: boolean, movesLess: boolean): void {
        const {_run: run} = this;
        if (run === undefined) return;
        this._conditions.isSeen = isSeen && !this.isFolded;
        this._conditions.isHeld = this.form !== "box" ? this.isPaused : movesLess && !this._isAwake && !this.canBeReset;
        run.update(this._conditions, this._valueList);
        if (run.hasStopped) {
            this.stopWith(run.problem);
            return;
        }
        if (!run.isLive) return;
        this._slowness.add(run.frameMs);
        if (this._slowness.isTooMuch && this.canBeReset) {
            this.stopWith(TOO_SLOW);
            return;
        }
        this._replaced?.end();
        this._replaced = undefined;
        for (const action of this._pressedActions) {
            const key = this.keyOf(action);
            if (key !== undefined) run.input.tapKey(key);
        }
        this._pressedActions.length = 0;
    }

    private stopWith(problem: unknown): void {
        this.end();
        this._problem = stoppedText(problem);
        this._stoppedRevision = this.valueRevision;
    }

    public get valueRevision(): number {
        return this._valueList.reduce((total, {revision}) => total + revision, 0);
    }

    private keyOf(name: string): Key | undefined {
        const action = this._run?.main.child.resources.tryGet(InputMap)?.actions.find(known => known.name === name);
        return action?.keys[0] ?? action?.chords[0]?.key;
    }

    private showEdges(): void {
        const edges = this.sides?.edges ?? ONE_BAND, {_place: place} = this;
        if (place === undefined || edges === this._shownEdges) return;
        this._shownEdges = edges;
        this._replaced?.show(place.size, edges);
        this._run?.show(place.size, edges);
        place.dividers.forEach((divider, index) => this.moveDivider(divider, edges[index + 1] * place.size.columns, place.size.columns));
    }

    private moveDivider({entity, line, columns, lineColumns}: DividerNodes, at: number, most: number): void {
        const x = Math.max(0, Math.min(most - columns, at - columns * HALF));
        writeInto(this.world, entity, UiOffset, {x});
        writeInto(this.world, line, UiOffset, {x: at - x - lineColumns * HALF});
    }

    private showState(): void {
        const {world, _place: place} = this;
        if (place === undefined) return;
        const isDrawn = this._run?.isLive === true || this._replaced !== undefined;
        for (const {entity} of place.dividers) setShown(world, entity, isDrawn);
        setShown(world, place.reset, this.canBeReset);
        setShown(world, place.message, this._problem !== undefined);
        writeInto(world, place.reset, Ink, this._problem === undefined && this.form === "box" ? BUTTON_INK : RAISED_BUTTON_INK);
        if (this._problem !== undefined) writeInto(world, place.messageText, UiText, {text: this._problem});
        if (place.directions === undefined || this._takesDirections || this._run?.isReady !== true) return;
        this._takesDirections = DIRECTIONS.every(([action]) => this.keyOf(action) !== undefined);
        setShown(world, place.directions, this._takesDirections);
    }
}
