export const NOTE_COLORS = ["sun", "peach", "rose", "lilac", "sky", "mint", "lime", "sand", "slate", "coral"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];
export const colorClass = (c: string) => `nc nc-${NOTE_COLORS.includes(c as NoteColor) ? c : "sun"}`;
