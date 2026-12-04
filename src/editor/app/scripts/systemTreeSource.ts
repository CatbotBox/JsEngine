import type {Entity} from "@jsengine/engine/core";
import type {UiTreeKey, UiTreeSource} from "@jsengine/engine/ui";
import type {EditorSystemNode} from "../../editorProtocol";
import {systemRowLabel} from "../../model/systemTree";

const NO_KEYS: readonly UiTreeKey[] = [];
const NO_VIEWS: ReadonlySet<Entity> = new Set();
const NO_NODES: readonly EditorSystemNode[] = [];
const ROOT_DEPTH = 0;

function shapeKeyOf(nodes: readonly EditorSystemNode[]): string {
    return JSON.stringify(nodes.map(node => [node.name, node.depth, node.rerunOf ?? null]));
}

export class EditorAppSystemTreeSource implements UiTreeSource {
    public views: ReadonlySet<Entity> = NO_VIEWS;
    private _nodes: readonly EditorSystemNode[] = NO_NODES;
    private _byName = new Map<string, EditorSystemNode>();
    private _roots: readonly string[] = [];
    private _children = new Map<string, readonly string[]>();
    private _shapeKey = shapeKeyOf(NO_NODES);
    private _version = 0;

    public sourcesTreeOf(view: Entity): boolean {
        return this.views.has(view);
    }

    public versionOf(): number {
        return this._version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this._roots;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return typeof key === "string" ? this._children.get(key) ?? NO_KEYS : NO_KEYS;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        const node = this.nodeOf(key);
        return node === undefined ? String(key) : systemRowLabel(node);
    }

    public nodeOf(key: UiTreeKey): EditorSystemNode | undefined {
        return typeof key === "string" ? this._byName.get(key) : undefined;
    }

    public show(nodes: readonly EditorSystemNode[] | undefined): void {
        const shown = nodes ?? NO_NODES;
        if (shown === this._nodes) return;
        this._nodes = shown;
        this._byName = new Map(shown.map(node => [node.name, node]));
        const shapeKey = shapeKeyOf(shown);
        if (shapeKey === this._shapeKey) return;
        this._shapeKey = shapeKey;
        this.rebuildShape(shown);
        this._version++;
    }

    private rebuildShape(nodes: readonly EditorSystemNode[]): void {
        const roots: string[] = [];
        const children = new Map<string, string[]>();
        const open: EditorSystemNode[] = [];
        for (const node of nodes) {
            while (open.length > 0 && open[open.length - 1].depth >= node.depth) open.pop();
            const parent = open[open.length - 1];
            if (parent === undefined || node.depth === ROOT_DEPTH) roots.push(node.name);
            else {
                const siblings = children.get(parent.name);
                if (siblings === undefined) children.set(parent.name, [node.name]);
                else siblings.push(node.name);
            }
            open.push(node);
        }
        this._roots = roots;
        this._children = children;
    }
}
