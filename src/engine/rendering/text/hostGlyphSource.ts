import {Resource} from "../../core/resource";
import type {GlyphSource} from "./glyphSource";

export class HostGlyphSource extends Resource {
    public constructor(public readonly source: GlyphSource) {
        super();
    }
}
