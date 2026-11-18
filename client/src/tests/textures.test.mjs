import test from 'node:test';
import assert from 'node:assert/strict';

// Mock minimal DOM canvas if running in headless node
if (typeof document === 'undefined') {
  global.document = {
    createElement: (tag) => {
      if (tag === 'canvas') {
        return {
          width: 512,
          height: 512,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            fillRect: () => {},
            strokeRect: () => {},
            beginPath: () => {},
            arc: () => {},
            fill: () => {},
            stroke: () => {},
            moveTo: () => {},
            lineTo: () => {},
            closePath: () => {},
          }),
        };
      }
      return {};
    },
  };
}

import {
  acquireTexture,
  releaseTexture,
  getTextureRefCount,
  disposeTextures,
  createGrassTexture,
  releaseGrassTexture,
} from '../utils/textures.ts';

test('1. acquireTexture increments refCount and caches instance', () => {
  disposeTextures();
  assert.equal(getTextureRefCount('grass'), 0);

  const t1 = createGrassTexture();
  assert.ok(t1);
  assert.equal(getTextureRefCount('grass'), 1);

  const t2 = createGrassTexture();
  assert.equal(t1, t2, 'Should return the identical cached instance');
  assert.equal(getTextureRefCount('grass'), 2);
});

test('2. releaseTexture decrements refCount without early disposal', () => {
  releaseGrassTexture();
  assert.equal(getTextureRefCount('grass'), 1);

  // Calling createGrassTexture again still reuses cached instance
  const t3 = createGrassTexture();
  assert.equal(getTextureRefCount('grass'), 2);

  // Release twice
  releaseGrassTexture();
  releaseGrassTexture();
  assert.equal(getTextureRefCount('grass'), 0, 'Ref count should drop to 0');
});

test('3. Re-acquiring after complete release generates a fresh texture instance', () => {
  let disposed = false;
  const mockFactory = () => {
    return {
      dispose: () => {
        disposed = true;
      },
    };
  };

  const a1 = acquireTexture('test_mock', mockFactory);
  assert.equal(getTextureRefCount('test_mock'), 1);

  releaseTexture('test_mock');
  assert.equal(disposed, true, 'Texture.dispose() should be called on zero refs');
  assert.equal(getTextureRefCount('test_mock'), 0);

  // Re-acquire creates new object
  disposed = false;
  const a2 = acquireTexture('test_mock', mockFactory);
  assert.notEqual(a1, a2);
  assert.equal(getTextureRefCount('test_mock'), 1);

  releaseTexture('test_mock');
  assert.equal(disposed, true);
});

test('4. disposeTextures forces complete cache wipe and ref reset', () => {
  createGrassTexture();
  createGrassTexture();
  assert.equal(getTextureRefCount('grass'), 2);

  disposeTextures();
  assert.equal(getTextureRefCount('grass'), 0);
});
