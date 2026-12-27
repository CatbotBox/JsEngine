import {Resource} from "../core/resource";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";

export class NetworkSchemas extends Resource {
    public constructor(public readonly registry: ComponentSchemaRegistry) {
        super();
    }
}
