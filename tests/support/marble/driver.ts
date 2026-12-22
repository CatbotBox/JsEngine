import {EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadAxis, Input, Key, NO_MODIFIERS, PointerButton, PointerKind, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import type {GamepadButton} from "../../../src/engine/input";
import {MS_PER_SECOND, Vec} from "../../../src/engine/math";
import type {ReadonlyVec} from "../../../src/engine/math";
import {AngularVelocity, Velocity} from "../../../src/engine/motion";
import {RenderMesh} from "../../../src/engine/rendering/3d";
import {LocalPosition, LocalRotation} from "../../../src/engine/translation";
import {SceneLoader} from "../../../src/engine/scene";
import {NOT_IN_TREE, UiFocus, UiInteractable, UiRect, UiText, UiTreeIndex} from "../../../src/engine/ui";
import {BannerText, CheckpointMarker, Marble, MovingPlatform} from "../../../demo/marble/scripts/components";
import {LevelSelect, LevelSetHeading, MarathonCell, MarathonColumn, MarbleMenuAction, MarbleMenuButton, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {SweeperArm} from "../../../demo/marble/scripts/pieceComponents";
import {marbleSceneLoading} from "../../../demo/marble/scripts/sceneFlow";
import {MarbleConfig, MarbleMarathon, MarblePhase, MarbleState, TitlePanel} from "../../../demo/marble/generated/config";
import type {MarbleHostCommandLog} from "./hostCommandLog";

export const TICKS_PER_SECOND = 60;
export const FRAME_MS = MS_PER_SECOND / TICKS_PER_SECOND;
const MAX_LEG_FRAMES = 20 * TICKS_PER_SECOND;
const MAX_LOAD_WAITS = 20;
const STEER_GAIN = 1.2;
const STEER_DAMPING = 1;
const STEER_DEAD_ZONE = 0.2;
export const REACHED_UNITS = 0.5;
const POSITION_TOLERANCE = 0.05;
const NO_KEYS: readonly Key[] = [];
const WITH_ENTITIES = {includeEntity: true} as const;
const UNNAMED = "";
const NEXT_TASK_DELAY_MS = 0;
const MENU_SETTLE_FRAMES = 5;
export const HUD_SETTLE_FRAMES = 3;
const ANY_LEVEL = -1;
const HALF = 0.5;
const HALF_ANGLES_PER_TURN_ANGLE = 2;
const FIRST_PAGE = 0;
const RESTING_HEIGHT_UNITS = 0.4;
const STILL = 0;
export const CENTRE_COLUMN = -1;
const PAD = 0;
const PAD_ID = "scripted pad";
const TOUCH_PAD_ID = "touch controls";
const STANDARD_MAPPING = true;
const PRESSED = true;
const NOT_PRESSED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const STICK_FULL_PUSH = 0.5;
const STICK_LIMIT = 1;
const STICK_AT_REST = 0;
const BELOW_ANY_LEVEL_UNITS = -100;
const CELEBRATION_OVER_MS = 0;
const NO_TITLE_PAGE: TitlePage | undefined = undefined;

export const SteerInput = {
    Keys: "keys",
    PadStick: "padStick",
} as const;

export type SteerInput = typeof SteerInput[keyof typeof SteerInput];

function stickValueOf(push: number): number {
    return Math.max(-STICK_LIMIT, Math.min(STICK_LIMIT, push / STICK_FULL_PUSH));
}

export function steeringPush(targetUnits: number, marbleUnits: number, marbleUnitsPerSecond: number): number {
    return STEER_GAIN * (targetUnits - marbleUnits) - STEER_DAMPING * marbleUnitsPerSecond;
}

export function steeringKeys(pushX: number, pushZ: number): Key[] {
    const keys: Key[] = [];
    if (pushX > STEER_DEAD_ZONE) keys.push(Key.D);
    else if (pushX < -STEER_DEAD_ZONE) keys.push(Key.A);
    if (pushZ > STEER_DEAD_ZONE) keys.push(Key.W);
    else if (pushZ < -STEER_DEAD_ZONE) keys.push(Key.S);
    return keys;
}

function pendingWorkSettled(): Promise<void> {
    return new Promise(done => setTimeout(done, NEXT_TASK_DELAY_MS));
}

export type Waypoint = readonly [x: number, z: number];

export interface MarbleSample {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly vx: number;
    readonly vz: number;
}

export interface PlatformSample {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly vx: number;
    readonly vz: number;
    readonly pauseRemainingMs: number;
}

export interface PlatformTravel {
    readonly lowest: [x: number, y: number, z: number];
    readonly highest: [x: number, y: number, z: number];
}

interface GroundVelocity {
    readonly vx: number;
    readonly vz: number;
}

const NO_STOP = () => false;
const NO_OBSERVER = () => undefined;
const NO_MARBLE: MarbleSample = {x: Number.NaN, y: Number.NaN, z: Number.NaN, vx: Number.NaN, vz: Number.NaN};
const NO_PLATFORM: PlatformSample = {x: Number.NaN, y: Number.NaN, z: Number.NaN, vx: Number.NaN, vz: Number.NaN, pauseRemainingMs: Number.NaN};
const STILL_GROUND: GroundVelocity = {vx: 0, vz: 0};
const ON_PLATFORM_CENTRE: Waypoint = [0, 0];
const STANDING_STILL = () => STILL_GROUND;

export class MarbleDriver {
    public readonly travels = new Map<string, PlatformTravel>();
    private readonly input: Input;
    private readonly marbles: EntityQuery<[typeof Marble, typeof LocalPosition, typeof Velocity]>;
    private readonly platforms: EntityQuery<[typeof MovingPlatform, typeof LocalPosition, typeof Velocity]>;
    private held = new Set<Key>();
    private stickX = STICK_AT_REST;
    private stickY = STICK_AT_REST;
    public steerInput: SteerInput = SteerInput.Keys;
    private stepObserver: () => void = NO_OBSERVER;
    private stepTimesMs: number[] | undefined;

    public constructor(private readonly world: DebugWorld, private readonly hostCommands: MarbleHostCommandLog) {
        this.input = world.resources.getOrCreate(Input);
        this.marbles = new EntityQuery(world, [Marble, LocalPosition, Velocity]);
        this.platforms = new EntityQuery(world, [MovingPlatform, LocalPosition, Velocity]);
    }

    public get state(): MarbleState {
        return this.world.resources.get(MarbleState);
    }

    public get config(): MarbleConfig {
        return this.world.resources.get(MarbleConfig);
    }

    public get won(): boolean {
        return this.state.phase === MarblePhase.Won;
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            const started = performance.now();
            this.world.step(FRAME_MS);
            this.stepTimesMs?.push(performance.now() - started);
            this.hostCommands.drain();
            this.recordPlatformTravel();
            this.stepObserver();
        }
    }

    public observeSteps(observer: () => void): void {
        this.stepObserver = observer;
    }

    public stopObservingSteps(): void {
        this.stepObserver = NO_OBSERVER;
    }

    public startTimingSteps(): void {
        this.stepTimesMs = [];
    }

    public takeStepTimesMs(): number[] {
        const times = this.stepTimesMs ?? [];
        this.stepTimesMs = undefined;
        return times;
    }

    public get onTitle(): boolean {
        const state = this.state;
        return state.phase === MarblePhase.Title && !marbleSceneLoading(this.world) && this.world.resources.get(SceneLoader).active()?.path === this.config.titleScenePath;
    }

    public async titleSceneShown(): Promise<boolean> {
        for (let wait = 0; wait < MAX_LOAD_WAITS && !this.onTitle; wait++) {
            await pendingWorkSettled();
            this.step();
        }
        return this.onTitle;
    }

    public async titleLoaded(): Promise<boolean> {
        for (let wait = 0; wait < MAX_LOAD_WAITS && !(this.onTitle && this.titleFocusPlaced()); wait++) {
            await pendingWorkSettled();
            this.step();
        }
        this.step(MENU_SETTLE_FRAMES);
        return this.onTitle && this.titleFocusPlaced();
    }

    public async startLevelFromTitle(levelIndex: number): Promise<boolean> {
        if (!await this.titleLoaded() || !this.showLevelRow(levelIndex)) return false;
        this.world.resources.get(UiFocus).focus(this.button(MarbleMenuAction.StartLevel, levelIndex));
        this.step();
        this.tap(Key.Enter);
        this.step();
        return this.levelLoaded();
    }

    public titlePage(): TitlePage | undefined {
        let page = NO_TITLE_PAGE;
        new EntityQuery(this.world, [LevelSelect]).stream({read: {select: LevelSelect}}).consume(row => {
            page = row.select.page;
        });
        return page;
    }

    public focusButton(action: MarbleMenuAction): void {
        this.world.resources.get(UiFocus).focus(this.button(action));
        this.step();
    }

    public openLevelsPage(): boolean {
        if (this.titlePage() === TitlePage.Levels) return true;
        this.focusButton(MarbleMenuAction.OpenLevels);
        this.press(Key.Enter);
        return this.titlePage() === TitlePage.Levels;
    }

    public openFrontPage(): boolean {
        if (this.titlePage() === TitlePage.Front) return true;
        this.press(Key.Escape);
        return this.titlePage() === TitlePage.Front;
    }

    public showLevelRow(levelIndex: number): boolean {
        if (!this.openLevelsPage()) return false;
        for (let page = FIRST_PAGE; page < this.config.levelSets.length && this.button(MarbleMenuAction.StartLevel, levelIndex) === NULL_ENTITY; page++) this.press(Key.Right);
        return this.button(MarbleMenuAction.StartLevel, levelIndex) !== NULL_ENTITY;
    }

    public levelLockedOnTitle(levelIndex: number): boolean {
        return this.showLevelRow(levelIndex) && this.isDisabled(this.button(MarbleMenuAction.StartLevel, levelIndex));
    }

    public button(action: MarbleMenuAction, levelIndex: number = ANY_LEVEL): Entity {
        let found: Entity = NULL_ENTITY;
        new EntityQuery(this.world, [MarbleMenuButton]).stream({read: {button: MarbleMenuButton}}, WITH_ENTITIES).consume(row => {
            if (row.button.action === action && (levelIndex === ANY_LEVEL || row.button.levelIndex === levelIndex)) found = row.entity;
        });
        return found;
    }

    public marathonRow(setIndex: number): Entity {
        let found: Entity = NULL_ENTITY;
        new EntityQuery(this.world, [MarathonCell]).stream({read: {cell: MarathonCell}}, WITH_ENTITIES).consume(row => {
            if (row.cell.setIndex === setIndex && row.cell.column === MarathonColumn.Name) found = row.entity;
        });
        return found;
    }

    public openMarathonChoice(): boolean {
        this.focusButton(MarbleMenuAction.OpenMarathons);
        this.press(Key.Enter);
        this.settleMenu();
        return this.state.titlePanel === TitlePanel.Marathons;
    }

    public async startMarathonFromTitle(setIndex: number): Promise<boolean> {
        if (!await this.titleLoaded() || !this.openMarathonChoice()) return false;
        const row = this.marathonRow(setIndex);
        if (row === NULL_ENTITY) return false;
        this.world.resources.get(UiFocus).focus(row);
        this.step();
        this.press(Key.Enter);
        return await this.levelLoaded() && this.world.resources.get(MarbleMarathon).active;
    }

    public levelSetHeading(): Entity {
        let found: Entity = NULL_ENTITY;
        new EntityQuery(this.world, [LevelSetHeading]).stream({read: {heading: LevelSetHeading}}, WITH_ENTITIES).consume(row => {
            found = row.entity;
        });
        return found;
    }

    public focusedEntity(): Entity {
        return this.world.resources.get(UiFocus).focused;
    }

    public focusedButton(): MarbleMenuButton | undefined {
        const focused = this.world.resources.get(UiFocus).focused;
        if (focused === NULL_ENTITY || !this.world.entityManager.exists(focused)) return undefined;
        return this.world.entityManager.getComponent<MarbleMenuButton>(focused, MarbleMenuButton);
    }

    public isDisabled(button: Entity): boolean {
        return this.world.entityManager.getComponent<UiInteractable>(button, UiInteractable)?.disabled === true;
    }

    public click(button: Entity, pointerKind: PointerKind = PointerKind.Mouse): boolean {
        return this.clickAt(button, CENTRE_COLUMN, pointerKind);
    }

    public clickAt(button: Entity, columnOrCentre: number, pointerKind: PointerKind = PointerKind.Mouse): boolean {
        const entityManager = this.world.entityManager, tree = this.world.resources.get(UiTreeIndex);
        const rect = button === NULL_ENTITY ? undefined : entityManager.getComponent<UiRect>(button, UiRect);
        const node = button === NULL_ENTITY ? NOT_IN_TREE : tree.indexOf(button);
        if (rect === undefined || node === NOT_IN_TREE) return false;
        const column = columnOrCentre === CENTRE_COLUMN ? rect.width * HALF : columnOrCentre + HALF;
        const scale = tree.scaleOf(node), x = (rect.x + column) * scale, y = (rect.y + rect.height * HALF) * scale;
        this.input.enqueue({type: "pointerMove", x, y, pointerKind, ...NO_MODIFIERS});
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, pointerKind, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, pointerKind, ...NO_MODIFIERS});
        this.step();
        return true;
    }

    public connectPad(): void {
        this.input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
        this.step();
    }

    public connectTouchControls(): void {
        this.input.enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_PAD_ID, standardMapping: STANDARD_MAPPING});
        this.step();
    }

    public tapPad(button: GamepadButton, pad: number = PAD): void {
        this.pressPad(button, pad);
        this.releasePad(button, pad);
    }

    public pressPad(button: GamepadButton, pad: number = PAD): void {
        this.input.enqueue({type: "gamepadButton", pad, button, pressed: PRESSED, value: FULL_PRESS});
        this.step();
    }

    public releasePad(button: GamepadButton, pad: number = PAD): void {
        this.input.enqueue({type: "gamepadButton", pad, button, pressed: NOT_PRESSED, value: NO_PRESS});
        this.step();
    }

    public tiltStick(axis: GamepadAxis, value: number, pad: number = PAD): void {
        this.input.enqueue({type: "gamepadAxis", pad, axis, value});
        this.step();
    }

    public touchAt(x: number, y: number): void {
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS});
        this.step();
    }

    public press(key: Key): void {
        this.tap(key);
        this.step();
    }

    public settleMenu(): void {
        this.step(MENU_SETTLE_FRAMES);
    }

    public awaitResults(): boolean {
        const shown = this.stepUntil(() => this.state.phase !== MarblePhase.Won || this.state.celebrationRemainingMs <= CELEBRATION_OVER_MS);
        this.settleMenu();
        return shown;
    }

    private titleFocusPlaced(): boolean {
        let placed = false;
        new EntityQuery(this.world, [LevelSelect]).stream({read: {select: LevelSelect}}).consume(row => {
            placed = row.select.focusPlaced;
        });
        return placed;
    }

    public async levelLoaded(): Promise<boolean> {
        for (let wait = 0; wait < MAX_LOAD_WAITS && this.state.phase !== MarblePhase.Playing; wait++) {
            await pendingWorkSettled();
            this.step();
        }
        return this.state.phase === MarblePhase.Playing;
    }

    public marble(): MarbleSample {
        let found = NO_MARBLE;
        this.marbles.stream({read: {position: LocalPosition, velocity: Velocity}}).consume(row => {
            found = {x: row.position.x, y: row.position.y, z: row.position.z, vx: row.velocity.xUnitsPerSecond, vz: row.velocity.zUnitsPerSecond};
        });
        return found;
    }

    public marbleAt(point: ReadonlyVec<3>): boolean {
        const marble = this.marble();
        return Math.abs(marble.x - Vec.x(point)) < POSITION_TOLERANCE && Math.abs(marble.z - Vec.z(point)) < POSITION_TOLERANCE;
    }

    public platform(name: string): PlatformSample {
        let found = NO_PLATFORM;
        this.platforms.stream({read: {platform: MovingPlatform, position: LocalPosition, velocity: Velocity}}, WITH_ENTITIES).consume(row => {
            if (this.world.entityManager.nameOf(row.entity) !== name) return;
            found = {x: row.position.x, y: row.position.y, z: row.position.z, vx: row.velocity.xUnitsPerSecond, vz: row.velocity.zUnitsPerSecond, pauseRemainingMs: row.platform.pauseRemainingMs};
        });
        return found;
    }

    public sweeperAngleRad(name: string): number {
        let angle = Number.NaN;
        new EntityQuery(this.world, [SweeperArm, LocalRotation]).stream({read: {rotation: LocalRotation}}, WITH_ENTITIES).consume(row => {
            if (this.world.entityManager.nameOf(row.entity) !== name) return;
            angle = HALF_ANGLES_PER_TURN_ANGLE * Math.atan2(Vec.y(row.rotation.xyzw), Vec.w(row.rotation.xyzw));
        });
        return angle;
    }

    public forgetPlatformTravel(): void {
        this.travels.clear();
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public stepUntil(done: () => boolean): boolean {
        for (let frame = 0; frame < MAX_LEG_FRAMES && !done(); frame++) this.step();
        return done();
    }

    public release(): void {
        this.hold(NO_KEYS);
        this.holdStick(STICK_AT_REST, STICK_AT_REST);
    }

    public holdStick(x: number, y: number): void {
        if (x !== this.stickX) this.input.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value: x});
        if (y !== this.stickY) this.input.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftY, value: y});
        this.stickX = x;
        this.stickY = y;
    }

    public placeMarble([x, z]: Waypoint, [vx, vz]: Waypoint): void {
        new EntityQuery(this.world, [Marble, LocalPosition, Velocity, AngularVelocity]).stream({write: {position: LocalPosition, velocity: Velocity, spin: AngularVelocity}}).consume(row => {
            row.position.x = x;
            row.position.y = RESTING_HEIGHT_UNITS;
            row.position.z = z;
            row.velocity.xUnitsPerSecond = vx;
            row.velocity.yUnitsPerSecond = STILL;
            row.velocity.zUnitsPerSecond = vz;
            row.spin.xRadiansPerSecond = row.spin.yRadiansPerSecond = row.spin.zRadiansPerSecond = STILL;
        });
    }

    public dropMarble(): void {
        this.marbles.stream({write: {position: LocalPosition}}).consume(row => {
            row.position.y = BELOW_ANY_LEVEL_UNITS;
        });
    }

    public follow(route: readonly Waypoint[], stop: () => boolean = NO_STOP): boolean {
        for (const [x, z] of route) {
            if (!this.steerUntil(() => x, () => z, () => this.near(x, z) || stop())) return false;
            if (stop()) return true;
        }
        return true;
    }

    public steerUntil(targetX: () => number, targetZ: () => number, done: () => boolean): boolean {
        return this.steerAlongUntil(targetX, targetZ, STANDING_STILL, done);
    }

    public rideUntil(platformName: string, done: () => boolean): boolean {
        return this.rideOffsetUntil(platformName, ON_PLATFORM_CENTRE, done);
    }

    public rideOffsetUntil(platformName: string, [offsetX, offsetZ]: Waypoint, done: () => boolean): boolean {
        return this.steerAlongUntil(() => this.platform(platformName).x + offsetX, () => this.platform(platformName).z + offsetZ, () => this.platform(platformName), done);
    }

    private steerAlongUntil(targetX: () => number, targetZ: () => number, groundVelocity: () => GroundVelocity, done: () => boolean): boolean {
        for (let frame = 0; frame < MAX_LEG_FRAMES; frame++) {
            if (done()) return true;
            const marble = this.marble(), ground = groundVelocity();
            const pushX = steeringPush(targetX(), marble.x, marble.vx - ground.vx);
            const pushZ = steeringPush(targetZ(), marble.z, marble.vz - ground.vz);
            if (this.steerInput === SteerInput.PadStick) this.holdStick(stickValueOf(pushX), -stickValueOf(pushZ));
            else this.hold(steeringKeys(pushX, pushZ));
            this.step();
        }
        return done();
    }

    public litMarkerCount(): number {
        let lit = 0;
        const idleColor = this.config.checkpointIdleColor;
        new EntityQuery(this.world, [CheckpointMarker, RenderMesh]).stream({read: {mesh: RenderMesh}}).consume(row => {
            if (row.mesh.color !== idleColor) lit++;
        });
        return lit;
    }

    public bannerShown(): string {
        let shown = "";
        new EntityQuery(this.world, [BannerText, UiText]).stream({read: {label: UiText}}).consume(row => {
            shown = row.label.text;
        });
        return shown;
    }

    private near(x: number, z: number): boolean {
        const marble = this.marble();
        return Math.hypot(x - marble.x, z - marble.z) < REACHED_UNITS;
    }

    private recordPlatformTravel(): void {
        this.platforms.stream({read: {position: LocalPosition}}, WITH_ENTITIES).consume(row => {
            const name = this.world.entityManager.nameOf(row.entity) ?? UNNAMED;
            const position: [number, number, number] = [row.position.x, row.position.y, row.position.z];
            const travel = this.travels.get(name);
            if (travel === undefined) {
                this.travels.set(name, {lowest: [...position], highest: [...position]});
                return;
            }
            for (let axis = 0; axis < position.length; axis++) {
                travel.lowest[axis] = Math.min(travel.lowest[axis], position[axis]);
                travel.highest[axis] = Math.max(travel.highest[axis], position[axis]);
            }
        });
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }
}
