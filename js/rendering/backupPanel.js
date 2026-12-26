// Back up and Restore from backup, the two rows below the save slots. What they
// say and ask is a real HTML dialog, because it's too long for the canvas.
import { makeBackup, planRestore, noteBackup } from '../systems/backup.js';

const el = (tag, props = {}, kids = []) => {
    const n = document.createElement(tag);
    Object.assign(n, props);
    n.append(...kids);
    return n;
};
const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });

let dialog, title, body, buttons, file;
let onOpen, onClose;

// Hands the file over; false if the share sheet was closed. A Home Screen app
// on an iPhone or iPad has no downloads, so there it goes through the share
// sheet (Save to Files).
async function handOver(text, name) {
    if (navigator.standalone === true && navigator.canShare) {
        const file = new File([text], name, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
            try {
                await navigator.share({ files: [file] });
                return true;
            } catch (err) {
                if (err?.name === 'AbortError') return false;
                // Refused for another reason: try a plain download.
            }
        }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
}

// Shows text with a row of buttons. The last button is the safe one: it starts
// focused, and the game's X and B keys press it.
function show(heading, content, actions) {
    title.textContent = heading;
    body.replaceChildren(...content.map((c) => (typeof c === 'string' ? el('p', { textContent: c }) : c)));
    buttons.replaceChildren(...actions);
    if (!dialog.open) {
        onOpen();
        dialog.showModal();
    }
    actions.at(-1).focus();
}
const tell = (heading, ...content) => show(heading, content, [button('OK', () => dialog.close())]);

export async function backUp() {
    try {
        const { name, text, holds } = makeBackup();
        if (!await handOver(text, name)) return;
        noteBackup();
        tell('Backup made', `${name} holds ${holds}. Keep it somewhere other than this device.`, 'A game you haven’t saved isn’t in it.');
    } catch (err) {
        tell('No backup made', err.message);
    }
}

export function restoreFromBackup() {
    file.value = '';
    file.click();
}

function askToRestore(plan) {
    const restore = button('Restore', () => {
        try {
            plan.run();
            tell('Restored', `Your slots now hold ${plan.holds}. Load a game to play it.`);
        } catch (err) {
            tell('Not restored', err.message);
        }
    });
    restore.className = 'backup-danger';
    show('Restore from backup', [
        `${plan.from} holds ${plan.holds}. Restoring makes all three slots match it:`,
        el('ul', {}, plan.changes.map((textContent) => el('li', { textContent }))),
        ...(plan.loses ? ['To keep what is here now, cancel and back up first.'] : []),
    ], [restore, button('Cancel', () => dialog.close())]);
}

// opened and closed are called as the dialog takes the screen and gives it back.
export function initBackup({ opened, closed }) {
    onOpen = opened;
    onClose = closed;
    file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    file.onchange = async () => {
        const picked = file.files?.[0];
        if (!picked) return;
        try {
            const plan = planRestore(await picked.text());
            if (plan.changes.length) askToRestore(plan);
            else tell('Nothing to restore', 'Your saved games already match that backup.');
        } catch (err) {
            tell('Not restored', err.message);
        }
    };

    title = el('h2', { id: 'backup-title' });
    body = el('div');
    buttons = el('div', { className: 'backup-row' });
    // tabIndex keeps focus, and so the keys, in here after a tap on plain text.
    dialog = el('dialog', { id: 'backup' }, [
        el('div', { className: 'backup-panel', tabIndex: -1 }, [title, body, buttons]),
    ]);
    dialog.setAttribute('aria-labelledby', 'backup-title');

    // Keys belong to the dialog while it's open, with the game's own Z / X /
    // arrows working on its buttons.
    dialog.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.repeat && ['Enter', 'Space', 'KeyZ'].includes(e.code)) { e.preventDefault(); return; }
        const all = [...buttons.children];
        const at = all.indexOf(document.activeElement);
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
        if (step) {
            e.preventDefault();
            all.at((at + step) % all.length).focus();
        } else if (e.code === 'KeyZ') {
            all[at]?.click();
        } else if (e.code === 'KeyX' || e.code === 'KeyB') {
            all.at(-1).click();
        }
    });
    dialog.addEventListener('keyup', (e) => e.stopPropagation());
    dialog.addEventListener('close', () => onClose());
    document.body.append(file, dialog);
}
