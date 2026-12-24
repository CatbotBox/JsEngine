import {Resource} from "../../core/resource";
import type {GlyphCanvasFactory} from "./glyphCanvas";
import type {GlyphSource} from "./glyphSource";

export class HostGlyphSource extends Resource {
    public familySource: GlyphSource | undefined;

    public constructor(public readonly source: GlyphSource, public readonly canvas?: GlyphCanvasFactory) {
        super();
    }
}
