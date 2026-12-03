import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { getConfigSubfolders, getFolderState, getFolderView } from '../backend/config-api.js';
import { writeConfigFile } from './write-config.js';

test('getFolderState includes issue file names in file-specific alerts', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-'));

    try {
        fs.writeFileSync(path.join(folderPath, '01 Audio.mp3'), '');
        fs.writeFileSync(path.join(folderPath, '02 Video.mp4'), '');
        fs.writeFileSync(path.join(folderPath, '02 Slide.png'), '');
        fs.writeFileSync(path.join(folderPath, '03 Voice.mp3'), '');
        fs.writeFileSync(path.join(folderPath, '03 Music.wav'), '');
        fs.writeFileSync(path.join(folderPath, '04 First.mp4'), '');
        fs.writeFileSync(path.join(folderPath, '04 Second.mp4'), '');
        fs.writeFileSync(path.join(folderPath, '05 Image.png'), '');
        fs.mkdirSync(path.join(folderPath, '05 Photos'));

        const state = getFolderState(folderPath);
        const audioOnly = state.alerts.find((alert) =>
            alert.msg.includes('Audio file without an image or slideshow.'),
        );
        const videoOverlay = state.alerts.find((alert) =>
            alert.msg.includes('Video file overlaid by an image or slideshow.'),
        );
        const duplicateAudio = state.alerts.find((alert) =>
            alert.msg.includes("Two files of type 'AudioFile'."),
        );
        const duplicateVideoAlerts = state.alerts.filter((alert) => alert.key === '4');
        const multipleVisualAlerts = state.alerts.filter((alert) => alert.key === '5');

        assert.deepEqual(audioOnly?.files, ['01 Audio.mp3']);
        assert.deepEqual(videoOverlay?.files, ['02 Slide.png', '02 Video.mp4']);
        assert.deepEqual(duplicateAudio?.files, ['03 Music.wav', '03 Voice.mp3']);
        assert.equal(duplicateVideoAlerts.length, 1);
        assert.match(duplicateVideoAlerts[0].msg, /Two files of type 'Video'/);
        assert.equal(multipleVisualAlerts.length, 1);
        assert.match(multipleVisualAlerts[0].msg, /Multiple visual files/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState does not warn about an audio-only camera entry', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-camera-audio-'));

    try {
        writeConfigFile(folderPath, [{ key: '1', cam: true }]);
        fs.writeFileSync(path.join(folderPath, '01 Audio.mp3'), '');

        const state = getFolderState(folderPath);

        assert.equal(
            state.alerts.some((alert) =>
                alert.msg.includes('Audio file without an image or slideshow.'),
            ),
            false,
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState reports missing base preset and skips camera and microphone alerts', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-no-base-'));

    try {
        writeConfigFile(folderPath, [
            { key: '1', mic: true },
            { key: '2', cam: true },
        ]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');
        fs.writeFileSync(path.join(folderPath, '02 Image.jpg'), '');

        const alerts = getFolderState(folderPath).alerts;

        const baseAlerts = alerts.filter((alert) =>
            alert.msg.includes('Not able to find the base preset'),
        );
        assert.equal(baseAlerts.length, 1);
        assert.equal(baseAlerts[0].type, 'error');
        assert.equal(
            alerts.some((alert) => alert.msg.includes("missing the 'Mic' input")),
            false,
        );
        assert.equal(
            alerts.some((alert) => alert.msg.includes("missing the 'Cam' input")),
            false,
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState reports missing base preset without a config file', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-no-config-'));

    try {
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');

        const alerts = getFolderState(folderPath).alerts;

        assert.equal(
            alerts.filter((alert) => alert.msg.includes('Not able to find the base preset')).length,
            1,
        );
        assert.equal(
            alerts.some((alert) => alert.msg.includes('missing the')),
            false,
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState reports ambiguous base presets', () => {
    const folderPath = fs.mkdtempSync(
        path.join(os.tmpdir(), 'folder-player-config-ambiguous-base-'),
    );

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset><State /></Preset>');
        fs.writeFileSync(
            path.join(folderPath, 'base alternate.vmix'),
            '<Preset><State /></Preset>',
        );
        writeConfigFile(folderPath, [{ key: '1', types: ['Image'] }]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');

        const alerts = getFolderState(folderPath).alerts;

        assert.equal(
            alerts.filter((alert) => alert.msg.includes('Multiple base presets')).length,
            1,
        );
        assert.equal(
            alerts.some((alert) => alert.msg.includes('Not able to find the base preset')),
            false,
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState reports each missing base camera or microphone input once', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-base-inputs-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset>\r\n<State />\r\n</Preset>');
        writeConfigFile(folderPath, [
            { key: '1', mic: true },
            { key: '2', cam: true },
            { key: '3', mic: true, cam: true },
        ]);
        fs.writeFileSync(path.join(folderPath, '01 Image.jpg'), '');
        fs.writeFileSync(path.join(folderPath, '02 Image.jpg'), '');
        fs.writeFileSync(path.join(folderPath, '03 Image.jpg'), '');

        const alerts = getFolderState(folderPath).alerts;

        assert.equal(alerts.filter((alert) => alert.msg.includes("'Mic' input")).length, 1);
        assert.equal(alerts.filter((alert) => alert.msg.includes("'Cam' input")).length, 1);
        assert.equal(
            alerts
                .filter(
                    (alert) =>
                        alert.msg.includes("missing the 'Mic' input") ||
                        alert.msg.includes("missing the 'Cam' input"),
                )
                .every((alert) => alert.key === ''),
            true,
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState warns about extra .vmix presets besides base and generated', () => {
    const parentPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-extra-vmix-'));
    const folderPath = path.join(parentPath, 'Session');

    try {
        fs.mkdirSync(folderPath);
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<XML><State /></XML>');
        fs.writeFileSync(path.join(folderPath, 'Session.vmix'), '');
        fs.writeFileSync(path.join(folderPath, 'Old copy.vmix'), '');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');

        const state = getFolderState(folderPath);
        const extra = state.alerts.filter((alert) =>
            alert.msg.includes('additional .vmix presets'),
        );

        assert.equal(extra.length, 1);
        assert.equal(extra[0].type, 'warning');
        assert.deepEqual(extra[0].files, ['Old copy.vmix']);
    } finally {
        fs.rmSync(parentPath, { recursive: true, force: true });
    }
});

test('getFolderState does not warn when only base and generated presets exist', () => {
    const parentPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-only-vmix-'));
    const folderPath = path.join(parentPath, 'Session');

    try {
        fs.mkdirSync(folderPath);
        fs.writeFileSync(path.join(folderPath, 'Base Studio.vmix'), '<XML><State /></XML>');
        fs.writeFileSync(path.join(folderPath, 'session.VMIX'), '');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');

        const state = getFolderState(folderPath);

        assert.equal(
            state.alerts.some((alert) => alert.msg.includes('additional .vmix presets')),
            false,
        );
    } finally {
        fs.rmSync(parentPath, { recursive: true, force: true });
    }
});

test('getConfigSubfolders lists nested folders that have a config file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-subs-'));

    try {
        fs.mkdirSync(path.join(root, 'Day 2'));
        fs.mkdirSync(path.join(root, 'Day 10'));
        fs.mkdirSync(path.join(root, 'Day 2', 'Evening'));
        fs.mkdirSync(path.join(root, 'No config'));
        writeConfigFile(path.join(root, 'Day 2'));
        writeConfigFile(path.join(root, 'Day 10'));
        writeConfigFile(path.join(root, 'Day 2', 'Evening'));

        const subfolders = getConfigSubfolders(root);

        assert.deepEqual(
            subfolders.map((sub) => sub.relative),
            ['Day 2', path.join('Day 2', 'Evening'), 'Day 10'],
        );
        assert.equal(subfolders[0].path, path.join(root, 'Day 2'));
        // No base preset anywhere, so each playlist reports an error
        assert.ok(subfolders.every((sub) => sub.errors > 0));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('getFolderState warns about out-of-range values in the config file', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-config-range-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset><State /></Preset>');
        writeConfigFile(folderPath, [
            { key: '1', types: ['AudioFile', 'Image'], loop: true, volume: 2000 },
        ]);
        fs.writeFileSync(path.join(folderPath, '01 Audio.mp3'), '');
        fs.writeFileSync(path.join(folderPath, '01 Slide.png'), '');

        const state = getFolderState(folderPath);

        assert.equal(state.config!.get('1')!.volume, 100);
        assert.deepEqual(
            state.alerts.map((alert) => [alert.key, alert.type]),
            [['1', 'warning']],
        );
        assert.match(state.alerts[0].msg, /Volume 2000 is out of range/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderView treats a folder that only groups configured subfolders as a container', () => {
    const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-view-container-'));

    try {
        fs.mkdirSync(path.join(rootPath, 'Day 1'));
        writeConfigFile(path.join(rootPath, 'Day 1'));

        const view = getFolderView(rootPath);

        assert.equal(view.isContainer, true);
        assert.deepEqual(view.alerts, []);
        assert.deepEqual(
            view.subfolders.map((sub) => sub.relative),
            ['Day 1'],
        );
    } finally {
        fs.rmSync(rootPath, { recursive: true, force: true });
    }
});

test('getFolderView warns last about a missing config file and sends playlist items', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-view-no-config-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset><State /></Preset>');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');
        fs.writeFileSync(path.join(folderPath, '03 Talk.mp3'), '');
        fs.writeFileSync(path.join(folderPath, '03 Slide.png'), '');

        const view = getFolderView(folderPath);

        assert.equal(view.isContainer, false);
        assert.equal(view.alerts.at(-1)!.msg, 'No config file in the folder.');
        assert.deepEqual(
            view.items.map((item) => [item.key, item.overlay?.type ?? null]),
            [
                ['1', null],
                ['3', 'Image'],
            ],
        );
        assert.deepEqual(
            view.config.map(([key]) => key),
            ['1', '3'],
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getConfigSubfolders finds folders with a .vfp or a legacy .txt config file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-subs-both-'));

    try {
        fs.mkdirSync(path.join(root, 'New'));
        fs.mkdirSync(path.join(root, 'Old'));
        fs.mkdirSync(path.join(root, 'None'));
        writeConfigFile(path.join(root, 'New'));
        fs.writeFileSync(path.join(root, 'Old', 'folder-player.txt'), '1 cam');

        assert.deepEqual(
            getConfigSubfolders(root).map((sub) => sub.relative),
            ['New', 'Old'],
        );
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('getFolderView opens a folder whose config file is invalid JSON and reports why', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-view-bad-json-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset><State /></Preset>');
        fs.writeFileSync(path.join(folderPath, 'folder-player.vfp'), '{ not json');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');

        const view = getFolderView(folderPath);

        assert.equal(view.hasConfig, true);
        assert.deepEqual(
            view.alerts.map((alert) => [alert.key, alert.type]),
            [['', 'error']],
        );
        assert.match(view.alerts[0].msg, /The config file can't be read/);
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});

test('getFolderState words the alert for the preset left from the folders old name', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'folder-player-old-preset-'));

    try {
        fs.writeFileSync(path.join(folderPath, 'base.vmix'), '<Preset><State /></Preset>');
        fs.writeFileSync(path.join(folderPath, 'Old name.vmix'), '');
        fs.writeFileSync(path.join(folderPath, 'Other.vmix'), '');
        fs.writeFileSync(path.join(folderPath, '01 Video.mp4'), '');
        writeConfigFile(folderPath, [], { preset: 'Old name.vmix' });

        const alerts = getFolderState(folderPath).alerts.filter((alert) =>
            alert.msg.includes('.vmix'),
        );

        assert.equal(alerts.length, 2);
        const generic = alerts.find((alert) => alert.files);
        assert.deepEqual(generic!.files, ['Other.vmix']);
        const old = alerts.find((alert) => alert.files?.[0] === 'Old name.vmix');
        assert.equal(
            old!.msg,
            "'Old name.vmix' is the preset from the folder's old name; it moves to the Recycle Bin the next time you create the preset.",
        );
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
});
