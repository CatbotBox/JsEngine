import {ENTITIES_INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery} from "@jsengine/engine/core";
import {Customer} from "./components";

const CUSTOMERS = {read: {customer: Customer}};

export function hagglingCustomerIn(customers: EntityQuery<(typeof Customer)[], []>): Entity {
    let found: Entity = NULL_ENTITY;
    customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({entity, customer}) => {
        if (!customer.leaving) found = entity;
    });
    return found;
}
