import type {Resource, ResourceCtor} from "./resource";

export interface ResourceAccess {
    readonly reads?: readonly ResourceCtor<Resource>[];
    readonly writes?: readonly ResourceCtor<Resource>[];
    readonly isPartial?: boolean;
}
