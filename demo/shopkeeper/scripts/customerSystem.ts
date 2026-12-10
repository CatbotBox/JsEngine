import {SpriteAnimator} from "@jsengine/engine/animation";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MS_PER_SECOND, Random} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, ShopDaySummary} from "./components";
import {orderMenuChildren} from "./menuButtons";
import {ShopSystem} from "./shopSystem";
import {saveShop} from "./shopSave";
import {CONFIG_FILE} from "./configFile";
import {difficultyOf, requireValidDifficulties} from "./runOptions";
import {closeDay, requireValidCustomerKinds, rollCustomer} from "./shopRules";
import {playShopSound} from "./shopSounds";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const CUSTOMER_PREFAB_FIELD = "customerPrefab";
const DAY_SUMMARY_PREFAB_FIELD = "daySummaryPrefab";
const WALK_CLIP = "walk";
const IDLE_CLIP = "idle";
const NONE = 0;
const SUMMARY_PHASES: readonly ShopPhase[] = [ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const WALKING_CUSTOMERS = {read: {customer: Customer}, write: {position: LocalPosition, animator: SpriteAnimator}};
const NO_SUMMARY_ENTITIES: readonly Entity[] = [];

export class ShopCustomerSystem extends ShopSystem {
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition, SpriteAnimator]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _arrived: Entity[] = [];
    private readonly _departed: Entity[] = [];
    private _unorderedSummary: readonly Entity[] = NO_SUMMARY_ENTITIES;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        requireValidCustomerKinds(this.world.resources.get(ShopConfig));
        requireValidDifficulties(this.world.resources.get(ShopConfig));
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Waiting) this.spawnCustomer(state);
        this.walkCustomers();
        if (this._arrived.length !== NONE) state.phase = ShopPhase.Haggling;
        for (const customer of this._departed) this.finishCustomer(customer, state);
        if (SUMMARY_PHASES.includes(state.phase) && this._summaries.entityCountIncludingDisabled() === NONE) this.showDaySummary();
        this.orderSummaryChildren(state);
    }

    private orderSummaryChildren(state: ShopState): void {
        if (this._unorderedSummary.length === NONE) return;
        if (!SUMMARY_PHASES.includes(state.phase) || orderMenuChildren(this.world, this._unorderedSummary)) this._unorderedSummary = NO_SUMMARY_ENTITIES;
    }

    private spawnCustomer(state: ShopState): void {
        const config = this.world.resources.get(ShopConfig), random = this.world.resources.getOrCreate(Random);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(config.customerPrefab, CUSTOMER_PREFAB_FIELD, CONFIG_FILE));
        const kind = rollCustomer(config, random, spawned.rootComponent(Customer));
        spawned.rootComponent(LocalPosition).x = config.doorXUnits;
        if (kind.look !== undefined) spawned.rootComponent(SpriteAnimator).animation = kind.look;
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
        if (state.customersServed < difficultyOf(this.world).customersPerDay) {
            state.phase = ShopPhase.Waiting;
            saveShop(this.world);
            return;
        }
        closeDay(this.world);
    }

    private showDaySummary(): void {
        const config = this.world.resources.get(ShopConfig);
        const summary = requirePrefab(config.daySummaryPrefab, DAY_SUMMARY_PREFAB_FIELD, CONFIG_FILE);
        this._unorderedSummary = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), summary).entities;
    }
}
