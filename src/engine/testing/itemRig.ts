import {createSystems, NetworkRoles} from "../core";
import type {Entity} from "../core";
import {ItemContainer} from "../items/itemContainer";
import {openItems} from "../items/items";
import type {Items} from "../items/items";
import {ITEM_SYSTEMS} from "../items/itemSystems";
import {ShownItem} from "../items/shownItem";
import {NetworkId} from "../network/networkId";
import {ownedGhostsIn} from "./inputCommandRig";
import {itemKindsForTests} from "./itemKindsForTests";
import {PlayerRig} from "./playerRig";
import type {RigPlayer} from "./playerRig";
import {DRONE_PREFAB_PATH} from "./replicationPrefabs";
import {spawnPrefab} from "./replicationRig";

const JOIN_TICKS = 40;
const ANSWER_TICKS = 20;

export class ItemRig {
    public readonly rig = new PlayerRig(settings => settings.mostRejoinTries = 2);
    public readonly items: Items;
    public readonly chest: Entity;

    public constructor() {
        const {world} = this.rig.server;
        world.resources.insert(itemKindsForTests());
        this.items = openItems(world);
        createSystems(world, ITEM_SYSTEMS, NetworkRoles.Server);
        this.chest = this.spawnContainer("chest", 2);
    }

    public async player(): Promise<RigPlayer> {
        const player = await this.rig.player();
        player.world.resources.insert(itemKindsForTests());
        createSystems(player.world, ITEM_SYSTEMS, NetworkRoles.Client);
        await this.rig.run(JOIN_TICKS);
        const id = player.client.connectionId, ship = this.shipOf(id), bag = this.rig.server.world.entityManager.addComponent(ship, Object.assign(new ItemContainer(), {size: 3})) as ItemContainer;
        this.items.open(this.bagOf(id) ?? bag, `bag/${id}`);
        await this.rig.run(ANSWER_TICKS);
        return player;
    }

    public shipOf(connectionId: number): Entity {
        return ownedGhostsIn(this.rig.server.world).find(({ownerId}) => ownerId === connectionId)!.entity;
    }

    public bagOf(connectionId: number): ItemContainer {
        return this.containerOn(this.shipOf(connectionId));
    }

    public containerOn(entity: Entity): ItemContainer {
        return this.rig.server.world.entityManager.getComponent<ItemContainer>(entity, ItemContainer)!;
    }

    public spawnContainer(key: string, size: number): Entity {
        const {world} = this.rig.server, {root} = spawnPrefab(world, DRONE_PREFAB_PATH);
        world.step();
        world.entityManager.addComponents(root, [Object.assign(new ItemContainer(), {size}), new ShownItem()]);
        this.items.open(this.containerOn(root), key);
        return root;
    }
}

export function seen({world}: RigPlayer, entityOnServer: Entity, {rig}: ItemRig): Entity {
    const id = rig.server.world.entityManager.getComponent<NetworkId>(entityOnServer, NetworkId)!.id;
    return [...world.entities()].find(entity => world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id === id)!;
}

export function ownShip({world, client}: RigPlayer): Entity {
    return ownedGhostsIn(world).find(({ownerId}) => ownerId === client.connectionId)!.entity;
}
