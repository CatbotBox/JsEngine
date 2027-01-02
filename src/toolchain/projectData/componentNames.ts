import {PARENT_COMPONENT_NAME} from "../../engine/scene";
import type {OutputExtent} from "../output/inspectionOutput";
import {textNode} from "./textTree";
import type {TextNode} from "./textTree";

const STRUCTURE_COMPONENTS: readonly string[] = [PARENT_COMPONENT_NAME, "Children"];
const COMPUTED_COMPONENTS: readonly string[] = ["LocalToWorld", "RenderBounds"];
const NAME_SEPARATOR = ", ";
const MIN_CHARACTERS_TO_REFER = 24;
export const TOP_DEPTH = 0;

interface ListedEntity {
    readonly id: number;
    readonly depth: number;
}

export class ComponentNameTexts {
    private readonly listed = new Map<string, ListedEntity>();
    private readonly leftOut = new Set<string>();

    public constructor(private readonly extent: OutputExtent) {
    }

    public textOf(id: number, componentNames: readonly string[], depth: number): string {
        const names = componentNames.filter(name => !STRUCTURE_COMPONENTS.includes(name)).filter(name => !this.isLeftOut(name)).join(NAME_SEPARATOR);
        if (names.length === 0) return "";
        const same = this.listed.get(names);
        if (this.extent === "limited" && same !== undefined && same.depth <= depth) return `: like ${same.id}`;
        if (names.length >= MIN_CHARACTERS_TO_REFER) this.listed.set(names, {id, depth});
        return `: ${names}`;
    }

    public noteNodes(): TextNode[] {
        return this.leftOut.size === 0 ? [] : [textNode(`(computed, not listed: ${[...this.leftOut].join(NAME_SEPARATOR)})`)];
    }

    private isLeftOut(name: string): boolean {
        if (this.extent === "full" || !COMPUTED_COMPONENTS.includes(name)) return false;
        this.leftOut.add(name);
        return true;
    }
}
