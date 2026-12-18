import {CONTACT_EVENTS, READONLY_CONTACT_LIST_TYPE} from "../blueprintEngineNames";
import {upperFirst} from "../blueprintNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {EventNodeDefinition} from "../blueprintNodeDefinition";
import {dataOutput, execOutput} from "../blueprintPins";

type ContactPhase = "entered" | "stayed" | "exited";

export const PHYSICS_CATEGORY = "Physics";
const OTHER_PIN = "other";
const CONTACTS_HINT = "contacts";
const CONTACT_HINT = "contact";
const NO_CONTACTS_HINT = "NO_CONTACTS";
const FIRST_CONTACT_HINT = "FIRST_CONTACT";
const NO_CONTACTS_VALUE = "0";
const FIRST_CONTACT_VALUE = "0";

function contactNode(phase: ContactPhase, title: string): EventNodeDefinition {
    return {
        type: `physics.contact${upperFirst(phase)}`,
        title,
        category: PHYSICS_CATEGORY,
        kind: "event",
        pass: "update",
        settings: NO_SETTINGS,
        frameOnly: "contacts",
        pins: () => [execOutput(), dataOutput(OTHER_PIN, "entity")],
        emit: context => {
            const contacts = context.systemMember(CONTACTS_HINT, `new ${context.value(CONTACT_EVENTS)}(this, [${context.ownComponent()}])`);
            const list = context.frameValue(`${phase}Contacts`, context.type(READONLY_CONTACT_LIST_TYPE), `${contacts}.update().${phase}`);
            const none = context.constant(NO_CONTACTS_HINT, NO_CONTACTS_VALUE), first = context.constant(FIRST_CONTACT_HINT, FIRST_CONTACT_VALUE);
            const contact = context.local(CONTACT_HINT);
            return {
                kind: "each",
                idle: `${list}.count === ${none}`,
                head: `for (let ${contact} = ${first}; ${contact} < ${list}.count; ${contact}++) {`,
                skip: `${list}.subjectAt(${contact}) !== ${context.rowEntity()}`,
                gives: [{pin: OTHER_PIN, expression: atomic(`${list}.otherAt(${contact})`)}],
            };
        },
    };
}

export const CONTACT_ENTERED_NODE = contactNode("entered", "Contact Entered");
export const CONTACT_STAYED_NODE = contactNode("stayed", "Contact Stayed");
export const CONTACT_EXITED_NODE = contactNode("exited", "Contact Exited");

export const CONTACT_NODES: readonly EventNodeDefinition[] = [CONTACT_ENTERED_NODE, CONTACT_STAYED_NODE, CONTACT_EXITED_NODE];
