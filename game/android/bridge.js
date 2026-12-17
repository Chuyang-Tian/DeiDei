import {validateInput, validateStored, validateSettings} from './validation.cjs';
import {graphicsForPreset} from './graphics.cjs';
import manual from './catalog.json';

const ok = data => ({ok: true, data});
const fail = error => ({ok: false, error});

function readProfile() {
    let raw;
    try {
        raw = localStorage.getItem('profile');
    } catch {
        return fail('PROFILE_UNREADABLE');
    }
    if (raw === null) return ok(null);
    try {
        return ok(validateStored(JSON.parse(raw)));
    } catch {
        return fail('PROFILE_DAMAGED');
    }
}

async function save(mode, payload) {
    const current = readProfile();
    if (mode === 'recover') {
        if (payload.confirmed !== true) return fail('CONFIRM_REQUIRED');
        if (current.ok) return fail('RECOVERY_NOT_NEEDED');
        if (current.error !== 'PROFILE_DAMAGED') return current;
    } else {
        if (!current.ok) return current;
        if (mode === 'create' && current.data) return fail('PROFILE_EXISTS');
        if (mode !== 'create' && !current.data) return fail('PROFILE_MISSING');
    }
    let identity, settings;
    try {
        identity = validateInput({nickname: payload.nickname, avatar_id: payload.avatar_id});
        settings = mode === 'settings' ? validateSettings(payload.settings) :
            current.data?.settings || {music: 60, effects: 70, fullscreen: true,
                graphics: graphicsForPreset('balanced'), cardStyle: 'illustrated'};
    } catch (e) {
        return fail(e.message);
    }
    try {
        const profile = {profile_version: 3, local_id: current.data?.local_id || crypto.randomUUID(),
            ...identity, settings};
        // The original key remains intact if either storage write fails.
        if (mode === 'recover') localStorage.setItem('profile-damaged-' + profile.local_id, localStorage.getItem('profile'));
        localStorage.setItem('profile', JSON.stringify(profile));
        return ok(profile);
    } catch {
        return fail('SAVE_FAILED');
    }
}

let engine, sequence = 0, active = false;
const pending = new Map();
function stopEngine() {
    engine?.terminate();
    engine = undefined;
    for (const {resolve, timer, starting} of pending.values()) {
        clearTimeout(timer);
        resolve(fail(starting ? 'ENGINE_UNAVAILABLE' : 'MATCH_INTERRUPTED'));
    }
    pending.clear();
    if (active) window.dispatchEvent(new Event('match-lost'));
    active = false;
}

function call(op, payload = {}, soloLevel = 1) {
    const starting = op === 'start_solo' || op === 'start_tutorial';
    if (!engine) {
        if (!starting) return Promise.resolve(op === 'leave' ? ok(null) : fail('SESSION_CLOSED'));
        try {
            engine = new Worker('engine.js');
        } catch {
            return Promise.resolve(fail('ENGINE_UNAVAILABLE'));
        }
        engine.onerror = engine.onmessageerror = stopEngine;
        engine.onmessage = ({data}) => {
            if (data.fatal) return stopEngine();
            const request = pending.get(data.id);
            if (!request) return;
            clearTimeout(request.timer);
            pending.delete(data.id);
            if (data.ok && request.starting) active = true;
            if (request.op === 'leave' || data.data?.phase === 'result') active = false;
            request.resolve(data);
            if (data.error === 'SESSION_CLOSED' && active) stopEngine();
        };
    }
    return new Promise(resolve => {
        const id = String(++sequence);
        // A failed start can be retried explicitly. Never replay a move after a timeout.
        pending.set(id, {resolve, op, starting, timer: setTimeout(stopEngine, starting ? 45000 : 10000)});
        engine.postMessage({v: 1, id, op, payload, soloLevel});
    });
}

async function start(op, profile_id, level) {
    const profile = readProfile();
    if (!profile.ok) return profile;
    if (!profile.data || profile.data.local_id !== profile_id) return fail('INVALID_PROFILE');
    const {nickname, avatar_id} = profile.data;
    return call(op, {profile_id, nickname, avatar_id}, level);
}

window.desktop = {
    profile: {
        read: async () => readProfile(),
        create: p => save('create', p),
        update: p => save('update', p),
        recover: p => save('recover', p)
    },
    settings: {apply: p => save('settings', p)},
    manual: async () => ok(manual),
    quit: async () => { window.Android?.quit(); return ok(null); },
    port: {
        startSolo: (id, level) => start('start_solo', id, level),
        startTutorial: id => start('start_tutorial', id),
        submit: (view_id, entry_id) => call('submit', {view_id, entry_id}),
        tutorialNext: view_id => call('tutorial_next', {view_id}),
        getView: () => call('get_view'),
        leave: () => call('leave')
    }
};

// Use the visible WebView, excluding display cutouts and system bars.
const viewport = document.querySelector('meta[name=viewport]');
function fitViewport() {
    const {width, height} = window.visualViewport;
    if (!width || !height || document.activeElement?.matches('input,textarea')) return;
    const target = Math.max(1100, Math.round(690 * width / height));
    if (Math.abs(target - width) > 3) viewport.content = 'width=' + target + ', user-scalable=no';
}
fitViewport();
window.addEventListener('resize', fitViewport);

window.mobileBack = () => !window.dispatchEvent(new Event('android-back', {cancelable: true}));
