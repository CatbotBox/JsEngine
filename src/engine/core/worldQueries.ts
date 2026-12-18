import type {TokenOrCtor} from "../util/tokenUtils";
import {EntityQuery} from "./entityQuery";
import type {World} from "./world";

export class WorldQueries<IncSpec extends readonly TokenOrCtor[], ExcSpec extends readonly TokenOrCtor[] = []> {
    private readonly _byWorld = new WeakMap<World, EntityQuery<IncSpec, ExcSpec>>();

    public constructor(private readonly _include: IncSpec, private readonly _exclude?: ExcSpec) {
    }

    public of(world: World): EntityQuery<IncSpec, ExcSpec> {
        let query = this._byWorld.get(world);
        if (query === undefined) this._byWorld.set(world, query = new EntityQuery(world, this._include, this._exclude));
        return query;
    }
}
