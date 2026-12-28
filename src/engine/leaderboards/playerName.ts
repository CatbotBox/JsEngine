export const PLAYER_NAME_MAX_CHARACTERS = 12;

const LATIN_LETTERS = "A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF";
const REFUSED_CHARACTERS = new RegExp(`[^${LATIN_LETTERS}0-9 _.!'-]`, "gu");
const LETTER_OR_DIGIT = new RegExp(`[${LATIN_LETTERS}0-9]`, "u");
const SPACES = /\s+/gu;
const SPACE = " ";
const NOTHING = "";
const FIRST_CHARACTER = 0;

export function typedPlayerName(text: string): string {
    const characters = text.normalize("NFKC").replace(SPACES, SPACE).replace(REFUSED_CHARACTERS, NOTHING).replace(SPACES, SPACE).trimStart();
    return [...characters].slice(FIRST_CHARACTER, PLAYER_NAME_MAX_CHARACTERS).join(NOTHING);
}

export function playerNameOf(text: string): string | undefined {
    const name = typedPlayerName(text).trimEnd();
    return LETTER_OR_DIGIT.test(name) ? name : undefined;
}

export function playerKeyOf(name: string): string {
    return name.toLowerCase();
}

export function isSamePlayer(name: string, other: string): boolean {
    return playerKeyOf(name) === playerKeyOf(other);
}
