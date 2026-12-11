import test from 'node:test';
import assert from 'node:assert/strict';
import { readSkin, applySkin, skinLabel, SKINS, SKIN_KEY } from '../src/skin.js';

// 风格是纯本机偏好：读不到、值非法、存储被禁，都必须退回默认而不是崩。
function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    dump: () => Object.fromEntries(map),
  };
}

test('风格读取：没存过 / 存了非法值都退回 APPLE 风', () => {
  assert.equal(readSkin(fakeStorage()), 'apple');
  assert.equal(readSkin(fakeStorage({ [SKIN_KEY]: 'neon' })), 'apple');
  assert.equal(readSkin(fakeStorage({ [SKIN_KEY]: 'apple' })), 'apple');
  assert.equal(readSkin(fakeStorage({ [SKIN_KEY]: 'warm' })), 'warm');
  // 2026-12-11：「默认/classic」已下线，老设备存的值自动落到 APPLE 风。
  assert.equal(readSkin(fakeStorage({ [SKIN_KEY]: 'classic' })), 'apple');
  // 存储不可用（隐私模式抛错）时也要给默认值
  assert.equal(readSkin({ getItem() { throw new Error('blocked'); } }), 'apple');
});

test('风格写入：落 data-skin、记本机、更新地址栏主题色', () => {
  const storage = fakeStorage();
  const root = { dataset: {} };
  const meta = { content: '', setAttribute(k, v) { this[k] = v; } };
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: () => meta };
  try {
    assert.equal(applySkin('apple', { storage, root }), 'apple');
    assert.equal(root.dataset.skin, 'apple');
    assert.equal(storage.dump()[SKIN_KEY], 'apple');
    assert.equal(meta.content, '#f2f2f7');

    // 暖纸食艺：画布是暖纸底色，地址栏主题色跟着走。
    assert.equal(applySkin('warm', { storage, root }), 'warm');
    assert.equal(root.dataset.skin, 'warm');
    assert.equal(storage.dump()[SKIN_KEY], 'warm');
    assert.equal(meta.content, '#fbf9f5');

    // 已下线的 classic：不写进 DOM，按默认 APPLE 风处理。
    assert.equal(applySkin('classic', { storage, root }), 'apple');
    assert.equal(root.dataset.skin, 'apple');
    assert.equal(storage.dump()[SKIN_KEY], 'apple');
    assert.equal(meta.content, '#f2f2f7');

    // 非法值不该写进 DOM，直接按默认处理
    assert.equal(applySkin('nonexistent', { storage, root }), 'apple');
  } finally {
    globalThis.document = previousDocument;
  }
});

test('风格清单与名称固定为四种，避免界面按名字猜', () => {
  assert.deepEqual(SKINS, ['apple', 'warm', 'clinical', 'precision']);
  assert.equal(skinLabel('apple'), 'APPLE 风');
  assert.equal(skinLabel('warm'), '暖纸食艺');
  assert.equal(skinLabel('clinical'), '现代清爽');
  assert.equal(skinLabel('precision'), '极简精密');
  // 已下线的 classic 与未知值都按默认 APPLE 风显示。
  assert.equal(skinLabel('classic'), 'APPLE 风');
  assert.equal(skinLabel('unknown'), 'APPLE 风');
});

test('写入失败不抛错：切风格失败也不该阻断页面', () => {
  const root = { dataset: {} };
  const storage = { getItem: () => null, setItem() { throw new Error('quota'); } };
  assert.equal(applySkin('apple', { storage, root }), 'apple');
  assert.equal(root.dataset.skin, 'apple');
});
