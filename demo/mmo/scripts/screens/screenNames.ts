export const ScreenName = {
    Bag: "bag",
    Job: "job",
    Talk: "talk",
} as const;

export type ScreenName = typeof ScreenName[keyof typeof ScreenName];
