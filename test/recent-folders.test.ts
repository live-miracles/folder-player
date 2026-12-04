import assert from 'node:assert/strict';
import test from 'node:test';

import {
    addRecentFolder,
    groupRecentFolders,
    normalizeFolderPath,
    parseRecentFolders,
    removeRecentFolder,
    setRecentBase,
    setRecentLast,
} from '../ui/recent-folders.js';

test('normalizeFolderPath drops trailing separators but keeps a drive root', () => {
    assert.equal(
        normalizeFolderPath('E:\\Data\\Step 7\\IE Step 7 English v003\\'),
        'E:\\Data\\Step 7\\IE Step 7 English v003',
    );
    assert.equal(normalizeFolderPath('  E:\\Data\\Step 7  '), 'E:\\Data\\Step 7');
    assert.equal(normalizeFolderPath('/media/show//'), '/media/show');
    assert.equal(normalizeFolderPath('E:\\'), 'E:\\');
    assert.equal(normalizeFolderPath('E:'), 'E:');
});

test('parseRecentFolders reads the old plain-path list and merges duplicates', () => {
    const saved = JSON.stringify([
        'E:\\Data\\Step 7\\Day 1\\',
        { folder: 'E:\\Data\\Step 7\\Day 2', base: 'E:\\Data\\Step 7\\base.vmix' },
        'e:\\data\\step 7\\day 1',
    ]);

    assert.deepEqual(parseRecentFolders(saved), [
        { folder: 'E:\\Data\\Step 7\\Day 1' },
        { folder: 'E:\\Data\\Step 7\\Day 2', base: 'E:\\Data\\Step 7\\base.vmix' },
    ]);
    assert.deepEqual(parseRecentFolders(null), []);
    assert.deepEqual(parseRecentFolders('not json'), []);
});

test('addRecentFolder moves a folder to the front once, with or without a trailing slash', () => {
    const base = 'E:\\Data\\base.vmix';
    let recent = addRecentFolder([], 'E:\\Data\\Day 1', base, 50);
    recent = addRecentFolder(recent, 'E:\\Data\\Day 2', base, 50);
    recent = addRecentFolder(recent, 'E:\\Data\\Day 1\\', undefined, 50);

    assert.deepEqual(recent, [
        { folder: 'E:\\Data\\Day 1', base }, // base kept from before
        { folder: 'E:\\Data\\Day 2', base },
    ]);
    assert.equal(addRecentFolder(recent, 'E:\\Other', null, 2).length, 2);
});

test('setRecentBase and removeRecentFolder match folders with or without a trailing slash', () => {
    const recent = [{ folder: 'E:\\Data\\Day 1' }, { folder: 'E:\\Data\\Day 2' }];

    assert.deepEqual(setRecentBase(recent, 'E:\\Data\\Day 1\\', 'E:\\Data\\base.vmix')[0], {
        folder: 'E:\\Data\\Day 1',
        base: 'E:\\Data\\base.vmix',
    });
    assert.deepEqual(removeRecentFolder(recent, 'E:\\Data\\Day 2\\'), [
        { folder: 'E:\\Data\\Day 1' },
    ]);
});

test('groupRecentFolders groups by base in the order folders were used', () => {
    const eventBase = 'E:\\Event\\base.vmix';
    const otherBase = 'D:\\Other\\base.vmix';
    const recent = [
        { folder: 'E:\\Event\\v2', base: eventBase },
        { folder: 'D:\\Other\\Intro', base: otherBase },
        { folder: 'E:\\Event\\v1', base: eventBase },
        { folder: 'C:\\Loose', base: null },
        { folder: 'E:\\Event\\v3', base: eventBase.toUpperCase() },
        { folder: 'F:\\Unknown' },
    ];

    const groups = groupRecentFolders(recent);

    assert.deepEqual(
        groups.map((g) => [g.base, g.location, g.folders.map((f) => f.name)]),
        [
            [eventBase, 'E:\\Event', ['v2', 'v1', 'v3']],
            [otherBase, 'D:\\Other', ['Intro']],
            [null, null, ['Loose', 'Unknown']],
        ],
    );
});

test('groupRecentFolders gives each folder its short location', () => {
    const [group] = groupRecentFolders([
        {
            folder: '\\\\192.168.99.125\\Share\\IPA\\July 17-21\\Step 7\\IE Step 7 English v002',
            base: '\\\\192.168.99.125\\Share\\IPA\\July 17-21\\Step 7\\base.vmix',
        },
    ]);

    assert.deepEqual(group?.folders, [
        {
            folder: '\\\\192.168.99.125\\Share\\IPA\\July 17-21\\Step 7\\IE Step 7 English v002',
            name: 'IE Step 7 English v002',
            where: '\\\\192.168.99.125\\Share\\…\\Step 7',
        },
    ]);
});

test('setRecentLast remembers the folder open inside a content folder without moving it', () => {
    const recent = [
        { folder: 'E:\\Event', base: null },
        { folder: 'E:\\Other', base: null },
    ];

    const updated = setRecentLast(recent, 'e:\\event\\', 'E:\\Event\\Day 3');

    assert.deepEqual(updated, [
        { folder: 'E:\\Event', base: null, last: 'E:\\Event\\Day 3' },
        { folder: 'E:\\Other', base: null },
    ]);
    // Opening the content folder itself forgets it
    assert.deepEqual(setRecentLast(updated, 'E:\\Event', 'E:\\Event'), recent);
    assert.deepEqual(setRecentLast(updated, 'E:\\Event', null), recent);
});

test('addRecentFolder keeps the folder that was open inside the content folder', () => {
    const recent = [
        { folder: 'E:\\Other', base: null },
        { folder: 'E:\\Event', base: null, last: 'E:\\Event\\Day 3' },
    ];

    assert.deepEqual(addRecentFolder(recent, 'E:\\Event\\', undefined, 10)[0], {
        folder: 'E:\\Event',
        base: null,
        last: 'E:\\Event\\Day 3',
    });
});

test('parseRecentFolders reads the folder that was open inside a content folder', () => {
    const raw = JSON.stringify([
        { folder: 'E:\\Event\\', base: 'E:\\base.vmix', last: 'E:\\Event\\Day 3\\' },
        { folder: 'E:\\Plain', last: 5 },
    ]);

    assert.deepEqual(parseRecentFolders(raw), [
        { folder: 'E:\\Event', base: 'E:\\base.vmix', last: 'E:\\Event\\Day 3' },
        { folder: 'E:\\Plain', base: undefined },
    ]);
});
