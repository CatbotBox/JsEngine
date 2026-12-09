import {SpriteAnimator} from "@jsengine/engine/animation";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MS_PER_SECOND, Random} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, ShopDaySummary} from "./components";
import {ShopSystem} from "./shopSystem";
import {restoreSavedShop, saveShop} from "./shopSave";
import {closeDay} from "./shopRules";
import {playShopSound} from "./shopSounds";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const CONFIG_FILE = "assets/config.asset.json";
const CUSTOMER_PREFAB_FIELD = "customerPrefab";
const DAY_SUMMARY_PREFAB_FIELD = "daySummaryPrefab";
const WALK_CLIP = "walk";
const IDLE_CLIP = "idle";
const NONE = 0;
const ONE = 1;
const LOWEST_OFFER_GOLD = 1;
const FULL_PRICE_FRACTION = 1;
const NO_MARKUP_FRACTION = 0;
const WALKING_CUSTOMERS = {read: {customer: Customer}, write: {position: LocalPosition, animator: SpriteAnimator}};

export class ShopCustomerSystem extends ShopSystem {
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition, SpriteAnimator]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _arrived: Entity[] = [];
    private readonly _departed: Entity[] = [];

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        restoreSavedShop(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Waiting) this.spawnCustomer(state);
        this.walkCustomers();
        if (this._arrived.length !== NONE) state.phase = ShopPhase.Haggling;
        for (const customer of this._departed) this.finishCustomer(customer, state);
        if ((state.phase === ShopPhase.DayOver || state.phase === ShopPhase.Bankrupt) && this._summaries.entityCountIncludingDisabled() === NONE) this.showDaySummary();
    }

    private spawnCustomer(state: ShopState): void {
        const config = this.world.resources.get(ShopConfig), random = this.world.resources.getOrCreate(Random);
        const item = random.indexBelow(config.items.length);
        const price = config.items[item].price, haggle = config.haggle;
        const spawned = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(config.customerPrefab, CUSTOMER_PREFAB_FIELD, CONFIG_FILE));
        const customer = spawned.rootComponent(Customer);
        customer.item = item;
        customer.offer = Math.max(LOWEST_OFFER_GOLD, Math.round(price * random.between(haggle.lowestOfferFraction, haggle.highestOfferFraction)));
        customer.highestPrice = Math.max(customer.offer, Math.round(price * (FULL_PRICE_FRACTION + random.between(NO_MARKUP_FRACTION, haggle.highestMarkupFraction))));
        customer.patience = haggle.fewestPatience + random.indexBelow(haggle.mostPatience - haggle.fewestPatience + ONE);
        spawned.rootComponent(LocalPosition).x = config.doorXUnits;
        if (config.customerLooks.length !== NONE) spawned.rootComponent(SpriteAnimator).animation = config.customerLooks[random.indexBelow(config.customerLooks.length)];
        state.phase = ShopPhase.Arriving;
        playShopSound(this.world, config.sounds.doorBell);
    }

    private walkCustomers(): void {
        const config = this.world.resources.get(ShopConfig);
        const stepUnits = config.walkUnitsPerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._arrived.length = 0;
        this._departed.length = 0;
        this._customers.stream(WALKING_CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({entity, customer, position, animator}) => {
            const targetUnits = customer.leaving ? config.doorXUnits : config.counterXUnits;
            const remainingUnits = targetUnits - position.x;
            if (remainingUnits === NONE) return;
            if (Math.abs(remainingUnits) > stepUnits) {
                position.x += Math.sign(remainingUnits) * stepUnits;
                if (animator.clip !== WALK_CLIP) animator.play(WALK_CLIP);
                return;
            }
            position.x = targetUnits;
            animator.play(IDLE_CLIP);
            (customer.leaving ? this._departed : this._arrived).push(entity);
        });
    }

    private finishCustomer(customer: Entity, state: ShopState): void {
        commandBufferOf(this.world).destroyEntity(customer);
        state.customersServed++;
        if (state.customersServed < this.world.resources.get(ShopConfig).customersPerDay) {
            state.phase = ShopPhase.Waiting;
            saveShop(this.world);
            return;
        }
        closeDay(this.world);
    }

    private showDaySummary(): void {
        const config = this.world.resources.get(ShopConfig);
        const summary = requirePrefab(config.daySummaryPrefab, DAY_SUMMARY_PREFAB_FIELD, CONFIG_FILE);
        this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), summary);
    }
}
