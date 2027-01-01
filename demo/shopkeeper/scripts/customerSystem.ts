import {SpriteAnimationSystem, SpriteAnimator} from "@jsengine/engine/animation";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, CustomerMood, ShopDaySummary} from "./components";
import {ShopSystem} from "./shopSystem";
import {CONFIG_FILE} from "./configFile";
import {CustomerClip, isShaking} from "./look/customerClips";
import {requireValidDifficulties} from "./runOptions";
import {requireValidEvents} from "./shopEvents";
import {requireValidGoals} from "./shopGoals";
import {requireValidRegulars} from "./regulars";
import {finishVisit, receiveCustomer, welcomeCustomer} from "./shopRules";
import {playShopSound} from "./shopSounds";
import {requireValidUpgrades} from "./shopUpgrades";
import {requireValidSpecialDays} from "./specialDays";
import {requireValidFair} from "./townFair";
import {visitorOf} from "./visitors";
import {requireValidCustomerKinds, requireValidVisits} from "./visitRolling";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";
import type {StormOutConfig} from "../generated/resources";

const CUSTOMER_PREFAB_FIELD = "customerPrefab";
const DAY_SUMMARY_PREFAB_FIELD = "daySummaryPrefab";
const NONE = 0;
const UNCHANGED_SPEED = 1;
const RADIANS_PER_SHAKE = 2 * Math.PI;
const SUMMARY_PHASES: readonly ShopPhase[] = [ShopPhase.Morning, ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const WALKING_CUSTOMERS = {write: {customer: Customer, position: LocalPosition}};

function shakeUnitsAt(ageMs: number, {shakeUnits, shakesPerSecond}: StormOutConfig): number {
    return shakeUnits * Math.sin(RADIANS_PER_SHAKE * shakesPerSecond * ageMs / MS_PER_SECOND);
}

export class ShopCustomerSystem extends ShopSystem {
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _arrived: Entity[] = [];
    private readonly _departed: Entity[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), SpriteAnimationSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireResourceForUpdate(ShopPeople);
        const config = this.world.resources.get(ShopConfig), people = this.world.resources.get(ShopPeople);
        requireValidCustomerKinds(config);
        requireValidVisits(config, people);
        requireValidRegulars(config, people);
        requireValidUpgrades(config);
        requireValidGoals(config);
        requireValidEvents(config);
        requireValidDifficulties(config);
        requireValidSpecialDays(people);
        requireValidFair(config, people);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Waiting) this.spawnCustomer(state);
        this.walkCustomers();
        for (const _ of this._arrived) welcomeCustomer(this.world);
        for (const customer of this._departed) {
            commandBufferOf(this.world).destroyEntity(customer);
            finishVisit(this.world);
        }
        if (SUMMARY_PHASES.includes(state.phase) && this._summaries.entityCountIncludingDisabled() === NONE) this.showDaySummary();
    }

    private spawnCustomer(state: ShopState): void {
        const config = this.world.resources.get(ShopConfig);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), requirePrefab(config.customerPrefab, CUSTOMER_PREFAB_FIELD, CONFIG_FILE));
        const visit = receiveCustomer(this.world, spawned.rootComponent(Customer)), animator = spawned.rootComponent(SpriteAnimator);
        const {look} = visitorOf(config, this.world.resources.get(ShopPeople), visit);
        if (look !== undefined) animator.animation = look;
        if (state.phase === ShopPhase.Haggling) {
            spawned.rootComponent(LocalPosition).x = config.counterXUnits;
            animator.play(CustomerClip.Idle);
            return;
        }
        spawned.rootComponent(LocalPosition).x = config.doorXUnits;
        playShopSound(this.world, config.sounds.doorBell);
    }

    private walkCustomers(): void {
        const config = this.world.resources.get(ShopConfig);
        const deltaMs = this.world.time.deltaTimeMs, stormOut = config.reactions.stormOut;
        this._arrived.length = 0;
        this._departed.length = 0;
        this._customers.stream(WALKING_CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({entity, customer, position}) => {
            customer.moodMs += deltaMs;
            const storms = customer.leaving && customer.mood === CustomerMood.Stormed;
            if (isShaking(customer, stormOut)) {
                position.x = config.counterXUnits + shakeUnitsAt(customer.moodMs, stormOut);
                return;
            }
            const speedFactor = storms ? stormOut.speedFactor : UNCHANGED_SPEED;
            const stepUnits = config.walkUnitsPerSecond * speedFactor * deltaMs / MS_PER_SECOND;
            const targetUnits = customer.leaving ? config.doorXUnits : config.counterXUnits;
            const remainingUnits = targetUnits - position.x;
            if (remainingUnits === NONE) return;
            if (Math.abs(remainingUnits) > stepUnits) {
                position.x += Math.sign(remainingUnits) * stepUnits;
                return;
            }
            position.x = targetUnits;
            (customer.leaving ? this._departed : this._arrived).push(entity);
        });
    }

    private showDaySummary(): void {
        const config = this.world.resources.get(ShopConfig);
        const summary = requirePrefab(config.daySummaryPrefab, DAY_SUMMARY_PREFAB_FIELD, CONFIG_FILE);
        this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), summary);
    }
}
