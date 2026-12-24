import {afterEach, beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {EntityCommandBuffer} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {ActiveScene, EditorOnly, PrefabInstance, SceneInstance, setSceneRootOrder} from "../../../engine/scene";
import {clearParent, LocalPosition, Parent, setParent} from "../../../engine/translation";
import {Children} from "../../../engine/translation/children";
import type {EditorRequest, ListEntityChangesResult} from "../../editorProtocol";
import {EntityListing} from "../entityListing";
import {entityListAfter} from "../../model/entityListChanges";
import type {KnownEntityList} from "../../model/entityListChanges";
import {ask, disposeEditorWorlds, editorWorld, LEVEL_PATH, LEVEL_TEXT, OTHER_PATH, placed, savedSceneText} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const OTHER_TEXT = savedSceneText(placed("Other", 0), placed("Tree", 1), placed("Rock", 2), placed("Leaf", 0, 2), placed("Twig", 0, 2));
const UNKNOWN_LISTING = 7;
const DISABLED = false;
const FRAMES = 3;
const NEW_RECORD_ID = 40;

describe("the entity list in changes", () => {
    let harnessed: Harnessed;
    let known: KnownEntityList | undefined;

    beforeEach(async () => {
        harnessed = editorWorld(undefined, {drivenFrames: false});
        known = undefined;
        await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
        await ask(harnessed, {op: "loadScene", sceneText: OTHER_TEXT, path: OTHER_PATH, additive: true});
        framesPass();
        await listChanges();
    });

    afterEach(disposeEditorWorlds);

    function framesPass(): void {
        for (let frame = 0; frame < FRAMES; frame++) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
    }

    async function listChanges(): Promise<ListEntityChangesResult> {
        const answer = await ask(harnessed, {op: "listEntityChanges", since: known?.listing ?? null});
        known = entityListAfter(known, answer);
        return answer;
    }

    function named(name: string): Entity {
        return known!.entities.find(summary => summary.name === name)!.entity;
    }

    async function followsTheWorld(): Promise<ListEntityChangesResult> {
        const answer = await listChanges();
        expect(known!.entities).toEqual((await ask(harnessed, {op: "listEntities"})).entities);
        return answer;
    }

    test("nothing is listed again while nothing changed, whatever else the world does", async () => {
        const before = known!;
        harnessed.world.entityManager.setComponent(named("Tree"), new LocalPosition(5, 6, 7));
        await ask(harnessed, {op: "exportSnapshot"});
        framesPass();
        const answer = await followsTheWorld();
        expect([answer.listing === before.listing, answer.complete, answer.changed, answer.removed, known!.entities === before.entities]).toEqual([true, false, [], [], true]);
    });

    test("a listing the world does not know is answered with the complete list", async () => {
        const {complete, changed} = await ask(harnessed, {op: "listEntityChanges", since: UNKNOWN_LISTING});
        expect([complete, changed]).toEqual([true, (await ask(harnessed, {op: "listEntities"})).entities]);
    });

    const REQUESTS: readonly (readonly [string, (entity: (name: string) => Entity) => EditorRequest, readonly string[]])[] = [
        ["a rename", entity => ({op: "renameEntity", entity: entity("Leaf"), name: "Bud"}), ["Bud"]],
        ["an entity switched off", entity => ({op: "setEnabled", entity: entity("Rock"), enabled: false}), ["Rock"]],
        ["a new component", entity => ({op: "addComponent", entity: entity("Rock"), typeName: "Sprite"}), ["Rock"]],
        ["a removed component", entity => ({op: "removeComponent", entity: entity("Rock"), typeName: "LocalPosition"}), ["Rock"]],
        ["a new entity", () => ({op: "createEntity", name: "New"}), ["New"]],
        ["a new record id", entity => ({op: "renumberSubtree", entity: entity("Rock"), recordIds: [NEW_RECORD_ID]}), ["Rock"]],
        ["a child moved before its sibling", entity => ({op: "setParent", entity: entity("Twig"), parent: entity("Tree"), siblingIndex: 0}), ["Leaf", "Twig"]],
        ["a child moved to another parent", entity => ({op: "setParent", entity: entity("Leaf"), parent: entity("Rock")}), ["Leaf", "Rock", "Twig"]],
        ["a deleted subtree", entity => ({op: "destroyEntity", entity: entity("Tree")}), ["Rock"]],
        ["an unloaded scene", () => ({op: "unloadScene", sceneId: known!.entities.find(summary => summary.name === "Level")!.sceneId}), ["Other", "Rock", "Tree"]],
        ["an entity in another scene", entity => ({op: "setParent", entity: entity("Rock"), parent: null, scene: {id: known!.entities.find(summary => summary.name === "Level")!.sceneId, path: LEVEL_PATH}}), ["Rock"]],
    ];

    for (const [what, request, changedNames] of REQUESTS) {
        test(`${what} sends only what it changed`, async () => {
            await ask(harnessed, request(named));
            const answer = await followsTheWorld();
            expect([answer.complete, answer.changed.map(summary => summary.name).sort()]).toEqual([false, changedNames]);
            expect((await followsTheWorld()).changed).toEqual([]);
        });
    }

    const GAME_CHANGES: readonly (readonly [string, (world: Harnessed["world"]) => void])[] = [
        ["renames an entity", world => world.entityManager.setName(named("Leaf"), "Bud")],
        ["switches an entity off", world => world.entityManager.setEnabledState(named("Leaf"), DISABLED)],
        ["adds and removes components", world => {
            world.entityManager.addComponent(named("Leaf"), new PrefabInstance("prefabs/leaf.prefab.json"));
            world.entityManager.removeComponent(named("Twig"), LocalPosition);
        }],
        ["changes the prefab an entity comes from", world => {
            world.entityManager.addComponent(named("Leaf"), new PrefabInstance("prefabs/leaf.prefab.json"));
        }],
        ["creates and destroys entities", world => {
            world.entityManager.destroyEntity(named("Leaf"));
            world.entityManager.createEntity("Spark", [new LocalPosition(0, 0, 0)]);
        }],
        ["moves an entity to another parent and one to the top", world => {
            setParent(world.entityManager, named("Leaf"), named("Rock"));
            clearParent(world.entityManager, named("Twig"));
        }],
        ["moves a child in its parent's list", world => world.entityManager.getComponent<Children>(named("Tree"), Children)!.moveChild(named("Twig"), 0)],
        ["changes a parent link in place", world => {
            world.entityManager.getComponent<Parent>(named("Leaf"), Parent)!.entity = named("Rock");
        }],
        ["orders the roots", world => setSceneRootOrder(world, [named("Rock"), named("Tree"), named("Other"), named("Level")])],
        ["moves a root to another scene", world => {
            const tag = world.entityManager.getComponent<SceneInstance>(named("Rock"), SceneInstance)!;
            tag.sceneId = known!.entities.find(summary => summary.name === "Level")!.sceneId;
        }],
    ];

    for (const [what, change] of GAME_CHANGES) {
        test(`a game that ${what} is followed`, async () => {
            change(harnessed.world);
            const answer = await followsTheWorld();
            expect(answer.changed.length + answer.removed.length > 0).toBe(true);
            framesPass();
            await followsTheWorld();
        });
    }

    test("an entity destroyed with the last use of its component set is followed", async () => {
        const {entityManager, archetypes} = harnessed.world, rock = named("Rock");
        entityManager.addComponent(rock, new PrefabInstance("prefabs/rock.prefab.json"));
        await followsTheWorld();
        entityManager.destroyEntity(rock);
        expect(archetypes.prune() > 0).toBe(true);
        expect((await followsTheWorld()).removed).toEqual([rock]);
    });

    test("entities of no scene follow the active scene of the game", async () => {
        await ask(harnessed, {op: "setMode", mode: "play"});
        harnessed.world.entityManager.createEntity("Spark");
        await followsTheWorld();
        const active = harnessed.world.resources.getOrCreate(ActiveScene), {scenes} = await ask(harnessed, {op: "listEntities"});
        const {id, path} = scenes.find(scene => scene.id !== active.sceneId)!;
        active.sceneId = id;
        active.path = path ?? undefined;
        expect((await followsTheWorld()).changed.map(summary => [summary.name, summary.sceneId])).toEqual([["Spark", id]]);
    });

    test("the editor's own entities cause no new listing", () => {
        let listings = 0;
        const listing = new EntityListing(harnessed.world, {summaries: () => (listings++, []), activeSceneId: () => 1, recordIdsVersion: () => 1});
        const first = listing.changesSince(null).listing;
        harnessed.world.entityManager.createEntity(undefined, [new EditorOnly()]);
        listing.changesSince(first);
        expect(listings).toBe(1);
    });

    test("a prefab path changed in place and a changed parent link are followed", async () => {
        const {entityManager} = harnessed.world, leaf = named("Leaf");
        entityManager.addComponent(leaf, new PrefabInstance("prefabs/leaf.prefab.json"));
        await followsTheWorld();
        entityManager.getComponent<PrefabInstance>(leaf, PrefabInstance)!.sourcePath = "prefabs/bud.prefab.json";
        expect((await followsTheWorld()).changed.map(summary => summary.prefabSourcePath)).toEqual(["prefabs/bud.prefab.json"]);
        entityManager.setComponent(leaf, new Parent(named("Rock")));
        expect((await followsTheWorld()).changed.length > 0).toBe(true);
    });

    test("an entity made earlier than others but added after them brings the complete list, in the right order", async () => {
        const buffer = new EntityCommandBuffer();
        buffer.createEntity("Early");
        harnessed.world.entityManager.createEntity("Late");
        await followsTheWorld();
        buffer.playback(harnessed.world.entityManager);
        expect([(await followsTheWorld()).complete, known!.entities.slice(-2).map(summary => summary.name)]).toEqual([true, ["Early", "Late"]]);
    });

    test("play and stop are followed", async () => {
        await ask(harnessed, {op: "setMode", mode: "play"});
        framesPass();
        harnessed.world.entityManager.destroyEntity(named("Rock"));
        await followsTheWorld();
        await ask(harnessed, {op: "setMode", mode: "edit"});
        await followsTheWorld();
        expect(known!.entities.some(summary => summary.name === "Rock")).toBe(true);
    });
});
