import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PathFollower, PathFollowSystem} from "@jsengine/engine/pathfinding";
import {Camera} from "@jsengine/engine/rendering";
import {loadWorldScene, worldSceneLoading} from "@jsengine/engine/scene";
import {TileMap} from "@jsengine/engine/tileMaps";
import {LocalPosition} from "@jsengine/engine/translation";
import {CaveFriend, CaveGround, CaveRock, CaveWalker} from "./components";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const MAIN_SCENE_FILE = "scenes/main.scene.json";
const CAVE_SCENE_FILE = "scenes/cave.scene.json";
const DIGGABLE = "diggable";
const RUBBLE = "rubble";
const STILL = 0;
const DIAGONAL = Math.SQRT1_2;

export class CaveVisitSystem extends System {
    private readonly _walkers = this.createEntityQuery([CaveWalker]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!this.world.resources.get(Input).actionPressed(this._actions.visitCave) || worldSceneLoading(this.world)) return;
        loadWorldScene(this.world, this._walkers.hasEntity() ? MAIN_SCENE_FILE : CAVE_SCENE_FILE);
    }
}

export class CaveWalkerSystem extends System {
    private readonly _walkers = this.createEntityQuery([CaveWalker, LocalPosition, Velocity]);
    private readonly _rock = this.createEntityQuery([CaveRock, TileMap]);
    private readonly _ground = this.createEntityQuery([CaveGround, TileMap]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._walkers);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const actions = this._actions, x = this.pushOf(actions.movePlayerRight, actions.movePlayerLeft), y = this.pushOf(actions.movePlayerDown, actions.movePlayerUp);
        const digs = this.world.resources.get(Input).actionPressed(actions.dig);
        this._walkers.stream({write: {walker: CaveWalker, velocity: Velocity}, read: {position: LocalPosition}}).consume(({walker, velocity, position}) => {
            const speed = walker.speedUnitsPerSecond * (x !== STILL && y !== STILL ? DIAGONAL : 1);
            velocity.xUnitsPerSecond = x * speed;
            velocity.yUnitsPerSecond = y * speed;
            if (x !== STILL || y !== STILL) {
                walker.facingX = x;
                walker.facingY = y;
            }
            if (digs) this.digAt(position.x + walker.facingX * walker.reachUnits, position.y + walker.facingY * walker.reachUnits);
        });
    }

    private pushOf(forward: InputAction, back: InputAction): number {
        const input = this.world.resources.get(Input);
        return Number(input.actionHeld(forward)) - Number(input.actionHeld(back));
    }

    private digAt(x: number, y: number): void {
        const rock = this._rock.tryGetSingleton({map: TileMap})?.map as TileMap | undefined, ground = this._ground.tryGetSingleton({map: TileMap})?.map as TileMap | undefined;
        const cell = rock?.cellAt(x, y);
        if (rock === undefined || cell === undefined || rock.tileAt(cell)?.numberOf(DIGGABLE) === undefined) return;
        rock.setTile(cell, undefined);
        ground?.setTile(ground.cellAt(x, y), RUBBLE);
    }
}

export class CaveFriendSystem extends System {
    private readonly _friends = this.createEntityQuery([CaveFriend, PathFollower, LocalPosition]);
    private readonly _walkers = this.createEntityQuery([CaveWalker, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PathFollowSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._friends);
    }

    onUpdate(): void {
        const walker = this._walkers.tryGetSingleton({position: LocalPosition})?.position;
        if (walker === undefined) return;
        this._friends.stream({read: {friend: CaveFriend, position: LocalPosition}, write: {follower: PathFollower}}).consume(({friend, position, follower}) => {
            if (Math.hypot(walker.x - position.x, walker.y - position.y) < friend.keepsUnits) follower.stop();
            else follower.goTo(walker.x, walker.y);
        });
    }
}

export class CaveCameraSystem extends System {
    private readonly _walkers = this.createEntityQuery([CaveWalker, LocalPosition]);
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._walkers);
    }

    onUpdate(): void {
        const walker = this._walkers.tryGetSingleton({position: LocalPosition})?.position;
        if (walker === undefined) return;
        this._cameras.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x = walker.x;
            position.y = walker.y;
        });
    }
}
