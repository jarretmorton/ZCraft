// ─────────────────────────────────────────────────────────────────────────────
// Back up and Restore from backup, the rows below the save slots: one file with
// all three slots, and the way back.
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
/** Close the dialog, and wait for the game to have the keys again. */
async function dismiss(page, name = 'OK') {
    await click(page, name);
    await expect.poll(() => readState(page).then(s => s.gameState)).not.toBe('BACKUP');
}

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

/** From PLAYING, open Load Game's slot screen: the slots, then the two backup rows. */
async function slotScreen(page) {
    await saveMenu(page, 1);
    await state(page).toBe('RESTORE_SLOTS');
}

const BACK_UP = 3, RESTORE = 4;
/** Move the cursor from the first slot to a row. */
async function toRow(page, row) {
    for (let i = 0; i < row; i++) await tap(page, 'ArrowDown');
}

/** The cursor must be on Back up. */
async function backUp(page) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyZ')]);
    expect(download.suggestedFilename()).toMatch(/^zcraft-saves-\d{4}-\d\d-\d\d\.json$/);
    await state(page).toBe('BACKUP');
    await dismiss(page);
    return readFile(await download.path(), 'utf8');
}

/** The cursor must be on Restore from backup. */
async function pick(page, text) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await chooser.setFiles(asFile(text));
    await state(page).toBe('BACKUP');
}

// Playwright catches file pickers only while something listens, and turning that
// on races the key press, so keep it on.
test.beforeEach(({ page }) => { page.on('filechooser', () => {}); });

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

        await slotScreen(page);
        await toRow(page, BACK_UP);
        const file = await backUp(page);
        await tap(page, 'ArrowDown');

        // One slot lost, one filled since, one changed since.
        const changed = JSON.stringify({ ...JSON.parse(original[2]), emeralds: 999 });
        await writeSlots(page, [null, changed, changed]);

        await pick(page, file);
        await expect(page.locator('#backup li')).toHaveCount(3);
        await dismiss(page, 'Cancel');
        expect(await readSlots(page)).toEqual([null, changed, changed]);

        await pick(page, file);
        await click(page, 'Restore');
        expect(await readSlots(page)).toEqual(original);

        await dismiss(page);
        await state(page).toBe('RESTORE_SLOTS');
        await tap(page, 'ArrowDown'); // wraps to slot 1
        await tap(page, 'Enter');
        await state(page).toBe('PLAYING');
        const loaded = await readState(page);
        expect(Math.round(loaded.player.x)).toBe(Math.round(moved.player.x));
        expect(Math.round(loaded.player.y)).toBe(Math.round(moved.player.y));
    });

    test('restores from the slot screen when every game is gone', async ({ page }) => {
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        await slotScreen(page);
        await toRow(page, BACK_UP);
        const file = await backUp(page);

        await writeSlots(page, [null, null, null]);
        await bootDebug(page);
        await tap(page, 'Enter');
        await state(page).toBe('NAME_ENTRY');
        await toRow(page, RESTORE);
        await pick(page, file);
        await click(page, 'Restore');
        expect(await readSlots(page)).toEqual(original);
        await dismiss(page);
        await state(page).toBe('NAME_ENTRY');
    });

    test('refuses other files, and a failed write changes nothing', async ({ page }) => {
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        await slotScreen(page);
        await toRow(page, BACK_UP);
        const good = JSON.parse(await backUp(page));
        await tap(page, 'ArrowDown');
        const message = page.locator('#backup');

        for (const bad of ['nonsense', 'null', '{"app":"rockid","version":1}']) {
            await pick(page, bad);
            await expect(message).toContainText("isn't a ZCraft backup");
            await dismiss(page);
        }
        for (const slots of [undefined, [null, null, null], [{ name: 'A' }, null, null], [good.slots[0]]]) {
            await pick(page, JSON.stringify({ ...good, slots }));
            await expect(message).toContainText('damaged');
            await dismiss(page);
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

    test('the game keys work the dialog, and the backup rows never save or load', async ({ page }) => {
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        await saveMenu(page, 0);
        await state(page).toBe('SAVE_SLOTS');
        await toRow(page, BACK_UP);
        await page.waitForTimeout(50);
        const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
        expect(download.suggestedFilename()).toContain('zcraft-saves-');
        await state(page).toBe('BACKUP');
        await page.keyboard.press('KeyX');
        await state(page).toBe('SAVE_SLOTS');
        await page.waitForTimeout(100);
        await state(page).toBe('SAVE_SLOTS'); // the same X doesn't close the slots too
        expect(await readSlots(page)).toEqual(original);
    });
});

test.describe('backup on a touch screen', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });

    test('the on-screen A button opens the download and the file picker', async ({ page }) => {
        await bootDebug(page);
        await reachVillage(page);
        await saveToSlot(page, 0);
        const original = await readSlots(page);
        const press = async (id) => { await page.tap(id); await page.waitForTimeout(60); };

        await press('#btn-start');
        await press('#btn-down');
        await press('#btn-action');
        await state(page).toBe('RESTORE_SLOTS');
        for (let i = 0; i < BACK_UP; i++) await press('#btn-down');
        const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#btn-action')]);
        const file = await readFile(await download.path(), 'utf8');
        await page.tap('#backup button');

        await writeSlots(page, [null, null, null]);
        await press('#btn-down');
        await page.waitForTimeout(6000); // no leftover activation from the earlier taps
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#btn-action')]);
        await chooser.setFiles(asFile(file));
        await page.tap('.backup-danger');
        expect(await readSlots(page)).toEqual(original);
    });
});
