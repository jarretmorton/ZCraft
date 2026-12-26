// Backup: one file with all three save slots, and the way back.
//
// iOS/iPadOS gives a Home Screen web app its own storage, separate from
// Safari's, and deleting the app deletes it, so the file is also how a game
// moves between them. Restoring makes the slots match the file exactly, empty
// ones included, and changes all three or nothing.
import { saveSystem } from './saveSystem.js';

const APP = 'zcraft';
const BACKUP_VERSION = 1;
const LAST_KEY = 'zcraft.lastBackup';

const pad = (n) => String(n).padStart(2, '0');
const nameOf = (save) => (save.name || '').trim() || 'no name';
const listGames = (slots) => slots
    .map((save, i) => save && `${nameOf(save)} (slot ${i + 1})`)
    .filter(Boolean)
    .join(', ');

// A save that restores is one we can at least place the player with.
function looksLikeSave(data) {
    return !!data
        && typeof data === 'object'
        && typeof data.name === 'string'
        && Number.isFinite(data.x)
        && Number.isFinite(data.y)
        && Number.isFinite(data.health);
}

export function makeBackup(now = new Date()) {
    const slots = saveSystem.getAllSlots();
    if (!slots.some(Boolean)) {
        throw new Error('There are no saved games yet. Go back and choose Save Game first.');
    }
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return {
        name: `${APP}-saves-${day}.json`,
        text: JSON.stringify({ app: APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), slots }, null, 1) + '\n',
    };
}

// What restoring this file would do: { from, holds, changes, loses, run }.
// Throws, in words for the player, if the file can't be used.
export function planRestore(text) {
    let data = null;
    try { data = JSON.parse(text); } catch { /* reported below */ }
    if (data?.app !== APP) throw new Error("That file isn't a ZCraft backup. Nothing was changed.");
    if (!(data.version <= BACKUP_VERSION)) {
        throw new Error('That backup is from a newer ZCraft. Close the game, open it again and retry.');
    }
    const here = saveSystem.getAllSlots();
    const slots = data.slots;
    const readable = Array.isArray(slots) && slots.length === here.length
        && slots.some(Boolean) && slots.every((s) => s === null || looksLikeSave(s));
    if (!readable) throw new Error('That backup is damaged. Nothing was changed.');

    const changes = [];
    let loses = false;
    slots.forEach((save, i) => {
        const now = here[i];
        if (JSON.stringify(save) === JSON.stringify(now)) return;
        if (now) loses = true;
        if (!now) changes.push(`Slot ${i + 1}: ${nameOf(save)} comes back.`);
        else if (!save) changes.push(`Slot ${i + 1}: ${nameOf(now)} is deleted, because the slot is empty in the backup.`);
        else if (nameOf(save) === nameOf(now)) changes.push(`Slot ${i + 1}: ${nameOf(now)} goes back to how it was.`);
        else changes.push(`Slot ${i + 1}: ${nameOf(now)} is replaced by ${nameOf(save)}.`);
    });
    const made = new Date(data.exportedAt);
    return {
        from: Number.isNaN(made.getTime()) ? 'This backup' : `The backup from ${made.toLocaleString()}`,
        holds: listGames(slots),
        changes,
        loses,
        run: () => replaceAll(slots, here),
    };
}

function replaceAll(slots, before) {
    const write = (all) => all.forEach((save, i) => (save ? saveSystem.save(i, save) : saveSystem.clearSlot(i)));
    try {
        write(slots);
    } catch {
        before.forEach((_, i) => saveSystem.clearSlot(i)); // make room for the old saves
        write(before);
        throw new Error("This browser couldn't store the backup. Nothing was changed.");
    }
}

export function savedGames() {
    return listGames(saveSystem.getAllSlots()) || 'none';
}

export function lastBackup() {
    let when = null;
    try { when = localStorage.getItem(LAST_KEY); } catch { /* private mode */ }
    return when ? new Date(when).toLocaleString() : 'never';
}

export function noteBackup(now = new Date()) {
    try { localStorage.setItem(LAST_KEY, now.toISOString()); } catch { /* private mode */ }
}
