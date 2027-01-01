import {EntityQuery} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld} from "../../../src/engine/core";
import {GamepadAxis, GamepadButton, Input, Key, NO_MODIFIERS, TOUCH_CONTROLS_PAD} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {GhostOwner, NO_GHOST_OWNER, PredictionTick} from "../../../src/engine/network";
import type {PlatformMatchHost} from "../../../src/engine/platform";
import {SceneLoader} from "../../../src/engine/scene";
import {LocalPosition} from "../../../src/engine/translation";
import {UiFocus} from "../../../src/engine/ui";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../terminalScreen";
import {pendingWorkSettled} from "../demoFrameHashScripts";
import {TanksConfig, TanksState} from "../../../demo/tanks/generated/resources";
import {DESTROYED, isAlive, NO_PLAYER, Tank} from "../../../demo/tanks/scripts/components";
import {TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import type {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";

const FRAME_MS = 1000 / 60;
const PAD = 0;
const PAD_ID = "scripted pad";
const TOUCH_PAD_ID = "touch controls";
const STANDARD_MAPPING = true;
const PRESSED = true;
const NOT_PRESSED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const NEWLINE = "\n";
const OWNED_BY_PLAYER = "player";
const OWNED_BY_BOTS = "bots";

type TankOwners = typeof OWNED_BY_PLAYER | typeof OWNED_BY_BOTS;

function nothingAfterStep(): void {
}

export interface TankSnapshot {
    readonly player: number;
    readonly x: number;
    readonly y: number;
    readonly kills: number;
    readonly alive: boolean;
    readonly botStyle: number;
    readonly protectedUntilTick: number;
}

export function projectPlatform(matchHost?: PlatformMatchHost): MemoryPlatform {
    return new MemoryPlatform({fileSource: nodePlatform().files, matchHost});
}

export class TanksDriver {
    public readonly input: Input;
    public readonly state: TanksState;
    public readonly config: TanksConfig;
    private held = new Set<Key>();

    public constructor(public readonly world: DebugWorld, private readonly terminal: MemoryTerminal, private readonly screen: TerminalScreen, private readonly afterStep: () => void = nothingAfterStep) {
        this.input = world.resources.getOrCreate(Input);
        this.state = world.resources.get(TanksState);
        this.config = world.resources.get(TanksConfig);
    }

    public async step(frames: number = 1): Promise<void> {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            await pendingWorkSettled();
            this.screen.write(this.terminal.text());
            this.terminal.clear();
            this.afterStep();
        }
    }

    public async runUntil(done: () => boolean, maxFrames: number): Promise<boolean> {
        for (let frame = 0; frame < maxFrames; frame++) {
            if (done()) return true;
            await this.step();
        }
        return done();
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.input.enqueue({type: "keyUp", key, ...modifiers});
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public connectPad(): void {
        this.input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapPad(button: GamepadButton, pad: number = PAD): void {
        this.input.enqueue({type: "gamepadButton", pad, button, pressed: PRESSED, value: FULL_PRESS});
        this.input.enqueue({type: "gamepadButton", pad, button, pressed: NOT_PRESSED, value: NO_PRESS});
    }

    public holdPad(button: GamepadButton, held: boolean): void {
        this.input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: held, value: held ? FULL_PRESS : NO_PRESS});
    }

    public connectTouchControls(): void {
        this.input.enqueue({type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: TOUCH_PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapTouchControl(button: GamepadButton): void {
        this.tapPad(button, TOUCH_CONTROLS_PAD);
    }

    public tiltStick(axis: GamepadAxis, value: number): void {
        this.input.enqueue({type: "gamepadAxis", pad: PAD, axis, value});
    }

    public screenText(): string {
        return this.screen.text();
    }

    public screenRow(row: number): string {
        return this.screen.text().split(NEWLINE)[row] ?? "";
    }

    public activeScene(): string | undefined {
        return this.world.resources.get(SceneLoader).active()?.path;
    }

    public tick(): number {
        return this.world.resources.getOrCreate(PredictionTick).tick;
    }

    public focusedAction(): TanksMenuAction | undefined {
        const focused = this.world.resources.getOrCreate(UiFocus).focused, entities = this.world.entityManager;
        if (!entities.exists(focused)) return undefined;
        return entities.getComponent<TanksMenuButton>(focused, TanksMenuButton)?.action;
    }

    public menuShows(action: TanksMenuAction): boolean {
        let found = false;
        const query = new EntityQuery(this.world, [TanksMenuButton]);
        query.stream({read: {button: TanksMenuButton}}).forEach(({button}) => {
            found ||= button.action === action;
        });
        query.dispose();
        return found;
    }

    public countOf(type: ComponentCtor<Component>): number {
        const query = new EntityQuery(this.world, [type]);
        const count = query.entityCountIncludingDisabled();
        query.dispose();
        return count;
    }

    public tanks(): TankSnapshot[] {
        const tanks: TankSnapshot[] = [];
        const query = new EntityQuery(this.world, [Tank, LocalPosition]);
        query.stream({read: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => tanks.push({
            player: tank.playerNumber, x: position.x, y: position.y, kills: tank.kills, alive: isAlive(tank), botStyle: tank.botStyle, protectedUntilTick: tank.protectedUntilTick,
        }));
        query.dispose();
        return tanks;
    }

    public ownTank(): TankSnapshot | undefined {
        return this.tanks().find(tank => tank.player !== NO_PLAYER);
    }

    public bots(): TankSnapshot[] {
        return this.tanks().filter(tank => tank.player === NO_PLAYER);
    }

    public setPlayerKills(kills: number): void {
        this.setKillsWhere(kills, OWNED_BY_PLAYER);
    }

    public setBotKills(kills: number): void {
        this.setKillsWhere(kills, OWNED_BY_BOTS);
    }

    public destroyOwnTank(): void {
        const respawnTick = this.tick() + Math.round(this.config.tank.respawnDelayMs / FRAME_MS), query = new EntityQuery(this.world, [Tank]);
        query.stream({write: {tank: Tank}}).forEach(({tank}) => {
            if (tank.playerNumber === NO_PLAYER) return;
            tank.hitPoints = DESTROYED;
            tank.respawnTick = respawnTick;
        });
        query.dispose();
    }

    private setKillsWhere(kills: number, owners: TankOwners): void {
        const query = new EntityQuery(this.world, [Tank, GhostOwner]);
        query.stream({read: {owner: GhostOwner}, write: {tank: Tank}}).forEach(({owner, tank}) => {
            const ownedByPlayer = owner.connectionId === NO_GHOST_OWNER && tank.playerNumber !== NO_PLAYER;
            if (ownedByPlayer === (owners === OWNED_BY_PLAYER)) tank.kills = kills;
        });
        query.dispose();
    }
}
