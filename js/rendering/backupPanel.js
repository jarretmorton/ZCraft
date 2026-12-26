// The Backup screen. Unlike the other menus it is real HTML, not canvas: the
// game acts on a press a frame later, and browsers open a file picker or share
// sheet only from the press itself.
import { makeBackup, planRestore, savedGames, lastBackup, noteBackup } from '../systems/backup.js';

const el = (tag, props = {}, kids = []) => {
    const n = document.createElement(tag);
    Object.assign(n, props);
    n.append(...kids);
    return n;
};
const button = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });
const row = (...kids) => el('div', { className: 'backup-row' }, kids);

let dialog = null;
let refresh, ask, onClose;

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

function build() {
    const message = el('p', { className: 'backup-message', role: 'status' });
    const games = el('p');
    const last = el('p', { className: 'backup-hint' });
    const question = el('div');
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    let plan = null;

    const say = (text) => { message.textContent = text; };

    const backUp = button('Back up', async () => {
        ask(null);
        try {
            const { name, text } = makeBackup();
            if (!await handOver(text, name)) { say('No backup saved.'); return; }
            noteBackup();
            say(`Backup made: ${name}. Keep it somewhere other than this device.`);
        } catch (err) {
            say(err.message);
        }
        refresh();
    });
    const restore = button('Restore from backup', () => {
        ask(null);
        say('');
        file.value = '';
        file.click();
    });
    file.onchange = async () => {
        const picked = file.files?.[0];
        if (!picked) return;
        try {
            const p = planRestore(await picked.text());
            if (p.changes.length) ask(p);
            else say('Your saved games already match that backup.');
        } catch (err) {
            say(err.message);
        }
    };

    const yes = button('Restore', () => {
        try {
            plan.run();
            say(`Restored ${plan.holds}. Go back and load a game to play it.`);
        } catch (err) {
            say(err.message);
        }
        ask(null);
        refresh();
        restore.focus();
    });
    yes.className = 'backup-danger';
    const no = button('Cancel', () => { ask(null); say('Nothing was changed.'); restore.focus(); });
    const confirm = el('div', { className: 'backup-confirm' }, [question, row(yes, no)]);
    const main = row(backUp, restore);
    const back = button('Back to game', () => dialog.close());

    ask = (p) => {
        plan = p;
        confirm.hidden = !p;
        main.hidden = !!p;
        if (!p) return;
        say('');
        question.replaceChildren(
            el('p', { textContent: `${p.from} holds ${p.holds}. Restoring makes all three slots match it:` }),
            el('ul', {}, p.changes.map((textContent) => el('li', { textContent }))),
            ...(p.loses ? [el('p', { textContent: 'To keep what is here now, cancel and back up first.' })] : []),
        );
        no.focus();
    };
    refresh = () => {
        games.textContent = `Saved games: ${savedGames()}`;
        last.textContent = `Last backup on this device: ${lastBackup()}`;
    };

    // tabIndex keeps focus, and so the keys, in here after a tap on plain text.
    const panel = el('div', { className: 'backup-panel', tabIndex: -1 }, [
        el('h2', { textContent: 'Backup', id: 'backup-title' }),
        el('p', { textContent: 'One file with all three save slots. A game you haven’t saved isn’t in it.' }),
        games, main, file, confirm, message, last, row(back),
    ]);
    dialog = el('dialog', { id: 'backup' }, [panel]);
    dialog.setAttribute('aria-labelledby', 'backup-title');

    // Keys belong to this screen while it's open, with the game's own
    // Z / X / arrows working on its buttons.
    dialog.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.repeat && ['Enter', 'Space', 'KeyZ'].includes(e.code)) { e.preventDefault(); return; }
        const buttons = [...dialog.querySelectorAll('button')].filter((b) => b.offsetParent);
        const at = buttons.indexOf(document.activeElement);
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
        if (step) {
            e.preventDefault();
            const next = at < 0 ? (step > 0 ? 0 : -1) : (at + step + buttons.length) % buttons.length;
            buttons.at(next).focus();
        } else if (e.code === 'KeyZ' && at >= 0) {
            buttons[at].click();
        } else if (e.code === 'KeyX' || e.code === 'KeyB') {
            if (plan) no.click(); else dialog.close();
        }
    });
    dialog.addEventListener('keyup', (e) => e.stopPropagation());
    dialog.addEventListener('close', () => { ask(null); say(''); onClose(); });
    document.body.append(dialog);
    ask(null);
}

export function openBackupPanel(whenClosed) {
    if (!dialog) build();
    onClose = whenClosed;
    refresh();
    dialog.showModal();
    dialog.firstChild.focus();
}
