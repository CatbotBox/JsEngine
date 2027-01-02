import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {Items} from "@jsengine/engine/items";
import {GhostOwner, NetworkServer} from "@jsengine/engine/network";
import {PlayerRecord} from "../belongings/belongingsComponents";
import {tellRefusal} from "../belongings/notices";
import {belongingsOf} from "../belongings/ownBelongings";
import {THROW_AWAY} from "./throwAway";

const PERSON_ROWS = {read: {owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;
const ONE = 1;

export class ThrowAwaySystem extends System {
    private readonly _people = this.createEntityQuery([PlayerRecord, GhostOwner]);
    private _listensTo: NetworkServer | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const server = this.world.resources.get(NetworkServer);
        if (server === this._listensTo) return;
        this._listensTo = server;
        server.receive(THROW_AWAY, ({place}, {id}) => this.throwAway(id, place));
    }

    public throwAway(connectionId: number, place: number): void {
        const items = this.world.resources.tryGet(Items);
        this._people.stream(PERSON_ROWS, WITH_ENTITIES).consume(({entity, owner}) => {
            const bag = owner.connectionId === connectionId ? belongingsOf(this.world, entity)?.bag : undefined;
            if (items === undefined || bag === undefined || !items.isOpen(bag)) return;
            tellRefusal(this.world, connectionId, items.useUpAt(bag, place, bag.at(place).count || ONE));
        });
    }
}
