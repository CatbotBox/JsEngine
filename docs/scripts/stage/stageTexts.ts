export const KEYS_MESSAGE = "The keys go to the example. Escape gives them back to the page.";
export const CLICK_MESSAGE = "Click it to play";
export const TOUCH_MESSAGE = "Touch it to play";
export const LOADING_MESSAGE = "Loading the example";
export const PAUSED_MESSAGE = "Paused";

const PROBLEM = "The example stopped: ";
const MOST_PROBLEM_CHARACTERS = 110;
const CUT = "…";
const WHITE_SPACE = /\s+/g;

export function problemMessage(problem: string): string {
    const message = PROBLEM + problem.replace(WHITE_SPACE, " ").trim();
    return message.length <= MOST_PROBLEM_CHARACTERS ? message : message.slice(0, MOST_PROBLEM_CHARACTERS).trimEnd() + CUT;
}

export function countMessage(count: number, component: string): string {
    if (count === 0) return `No entity has ${component} now`;
    return count === 1 ? `1 entity has ${component}` : `${count} entities have ${component}`;
}
