import {NO_SCENE_ID} from "../../engine/scene/sceneInstance";
import type {EditorSceneRef} from "../editorProtocol";
import type {EntityTreeNode} from "./entityTree";
import {normalizeProjectPath} from "./projectFiles";
import {sceneEntryName, TAB_DIRTY_MARKER} from "./sceneTabs";
import type {SceneEntry} from "./sceneTabs";

export interface WorldScenes {
    readonly scenes: readonly EditorSceneRef[];
    readonly activeSceneId: number;
}

export interface SceneGroup {
    readonly key: string;
    readonly entry: SceneEntry | undefined;
    readonly sceneId: number | null;
    readonly label: string;
    readonly loaded: boolean;
    readonly dirty: boolean;
    readonly start: boolean;
    readonly roots: readonly EntityTreeNode[];
}

export const NO_WORLD_SCENES: WorldScenes = {scenes: [], activeSceneId: NO_SCENE_ID};

export function sameWorldScenes(a: WorldScenes, b: WorldScenes): boolean {
    return a.activeSceneId === b.activeSceneId && a.scenes.length === b.scenes.length && a.scenes.every((scene, index) => scene.id === b.scenes[index].id && scene.path === b.scenes[index].path);
}

const UNLOADED_SUFFIX = " (not loaded)";
const NO_SUFFIX = "";
const NO_ROOTS: readonly EntityTreeNode[] = [];

function isStartScene(path: string | null, startScene: string | null): boolean {
    return path !== null && startScene !== null && normalizeProjectPath(path) === normalizeProjectPath(startScene);
}

function takeRoots(byScene: Map<number, EntityTreeNode[]>, sceneId: number): readonly EntityTreeNode[] {
    const roots = byScene.get(sceneId);
    byScene.delete(sceneId);
    return roots ?? NO_ROOTS;
}

export function sceneGroupText(group: SceneGroup): string {
    return `${group.label}${group.dirty ? TAB_DIRTY_MARKER : NO_SUFFIX}${group.loaded ? NO_SUFFIX : UNLOADED_SUFFIX}`;
}

export function sceneGroupKey(entry: SceneEntry): string {
    return `entry:${entry.key}`;
}

export function sceneGroups(entries: readonly SceneEntry[], world: WorldScenes, roots: readonly EntityTreeNode[], startScene: string | null): SceneGroup[] {
    const byScene = new Map<number, EntityTreeNode[]>();
    for (const root of roots) {
        let group = byScene.get(root.item.sceneId);
        if (group === undefined) byScene.set(root.item.sceneId, group = []);
        group.push(root);
    }
    const groups: SceneGroup[] = entries.map(entry => ({
        key: sceneGroupKey(entry),
        entry,
        sceneId: entry.sceneId,
        label: sceneEntryName(entry),
        loaded: entry.loaded,
        dirty: entry.dirty,
        start: isStartScene(entry.path, startScene),
        roots: entry.loaded ? takeRoots(byScene, entry.sceneId ?? NO_SCENE_ID) : NO_ROOTS,
    }));
    for (const [sceneId, sceneRoots] of byScene) {
        const path = world.scenes.find(scene => scene.id === sceneId)?.path ?? null;
        groups.push({
            key: `world:${sceneId}`,
            entry: undefined,
            sceneId,
            label: sceneEntryName({path}),
            loaded: true,
            dirty: false,
            start: isStartScene(path, startScene),
            roots: sceneRoots,
        });
    }
    return groups;
}
