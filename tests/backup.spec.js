// ─────────────────────────────────────────────────────────────────────────────
// Backup screen: one file with all three save slots, and the way back.
// ─────────────────────────────────────────────────────────────────────────────
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { bootDebug, readState, tap, reachVillage } from './helpers.js';

const state = (page) => expect.poll(() => readState(page).then(s => s.gameState));
const readSlots = (page) => page.evaluate(() => [0, 1, 2].map(i => localStorage.getItem('zcraft_save_' + i)));
const writeSlots = (page, slots) => page.evaluate((all) => all.forEach((s, i) => (
    s === null ? localStorage.removeItem('zcraft_save_' + i) : localStorage.setItem('zcraft_save_' + i, s)
)), slots);
const asFile = (text) => ({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();

/** Pause and pick an option of the save menu. Must start from PLAYING. */
async function saveMenu(page, optionIndex) {
    await state(page).toBe('PLAYING');
    await tap(page, 'Enter');
    await state(page).toBe('SAVE_MENU');
    for (let i = 0; i < optionIndex; i++) await tap(page, 'ArrowDown');
    await tap(page, 'Enter');
}

async function saveToSlot(page, slot) {
    await saveMenu(page, 0);
    await state(page).toBe('SAVE_SLOTS');
    for (let i = 0; i < slot; i++) await tap(page, 'ArrowDown');
    await tap(page, 'Enter');
    await state(page).toBe('PLAYING');
}

async function backUp(page) {
    const [download] = await Promise.all([page.waitForEvent('download'), click(page, 'Back up')]);
    expect(download.suggestedFilename()).toMatch(/^zcraft-saves-\d{4}-\d\d-\d\d\.json$/);
    return readFile(await download.path(), 'utf8');
}

async function pick(page, text) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click(page, 'Restore from backup')]);
    await chooser.setFiles(asFile(text));
}

test.describe('backup', () => {
    test.beforeEach(async ({ page }) => {
        await bootDebug(page);
        await reachVillage(page);
    });

    test('puts all three slots back as they were, and the game loads', async ({ page }) => {
        await tap(page, 'ArrowRight', 20);
        const moved = await readState(page);
        await saveToSlot(page, 0);
        await saveToSlot(page, 2);
        const original = await readSlots(page);
        expect(original[1]).toBeNull();

        await saveMenu(page, 2);
        await state(page).toBe('BACKUP');
        const file = await backUp(page);

        // One slot lost, one filled since, one changed since.
        const changed = JSON.stringify({ ...JSON.parse(original[2]), emeralds: 999 });
        await writeSlots(page, [null, changed, changed]);

        await pick(page, file);
        await expect(page.locator('#backup li')).toHaveCount(3);
        await click(page, 'Cancel');
        expect(await readSlots(page)).toEqual([null, changed, changed]);

        await pick(page, file);
        await click(page, 'Restore');
        expect(await readSlots(page)).toEqual(original);

        await click(page, 'Back to game');
        await state(page).toBe('SAVE_MENU');
        await tap(page, 'KeyX');
        await tap(page, 'ArrowRight', 20);
        await saveMenu(page, 1);
        await state(page).toBe('RESTORE_SLOTS');
        await tap(page, 'Enter');
        await state(page).toBe('PLAYING');
        const loaded = await readState(page);
        expect(Math.round(loaded.player.x)).toBe(Math.round(moved.player.x));
        expect(Math.round(loaded.player.y)).toBe(Math.round(moved.player.y));
    });

    test('restores from the slot screen when every game is gone', async ({ page }) => {
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        await saveMenu(page, 2);
        const file = await backUp(page);

        await writeSlots(page, [null, null, null]);
        await bootDebug(page);
        await tap(page, 'Enter');
        await state(page).toBe('NAME_ENTRY');
        await tap(page, 'ArrowUp'); // wraps to Backup
        await tap(page, 'Enter');
        await state(page).toBe('BACKUP');
        await pick(page, file);
        await click(page, 'Restore');
        expect(await readSlots(page)).toEqual(original);
        await click(page, 'Back to game');
        await state(page).toBe('NAME_ENTRY');
    });

    test('refuses other files, and a failed write changes nothing', async ({ page }) => {
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        await saveMenu(page, 2);
        const good = JSON.parse(await backUp(page));
        const message = page.locator('.backup-message');

        for (const bad of ['nonsense', 'null', '{"app":"rockid","version":1}']) {
            await pick(page, bad);
            await expect(message).toContainText("isn't a ZCraft backup");
        }
        for (const slots of [undefined, [null, null, null], [{ name: 'A' }, null, null], [good.slots[0]]]) {
            await pick(page, JSON.stringify({ ...good, slots }));
            await expect(message).toContainText('damaged');
        }
        expect(await readSlots(page)).toEqual(original);

        // The second write runs out of space.
        await page.evaluate(() => {
            const real = Storage.prototype.setItem;
            let left = 1;
            Storage.prototype.setItem = function (...args) {
                if (left-- === 0) throw new DOMException('full', 'QuotaExceededError');
                return real.apply(this, args);
            };
        });
        await pick(page, JSON.stringify({ ...good, slots: [null, good.slots[0], good.slots[0]] }));
        await click(page, 'Restore');
        await expect(message).toContainText("couldn't store");
        expect(await readSlots(page)).toEqual(original);
    });

    test('works from the keyboard with the game keys', async ({ page }) => {
        await saveToSlot(page, 0);
        await saveMenu(page, 2);
        await state(page).toBe('BACKUP');
        await page.keyboard.press('ArrowDown');
        const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyZ')]);
        expect(download.suggestedFilename()).toContain('zcraft-saves-');
        await page.keyboard.press('KeyX');
        await state(page).toBe('SAVE_MENU');
        await page.waitForTimeout(100);
        await state(page).toBe('SAVE_MENU'); // the same X doesn't close the menu too
    });
});
