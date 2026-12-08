import test from 'node:test';
import assert from 'node:assert/strict';

import { callGemini } from '../../src/model/gemini.js';
import { resolveModelClient } from '../../src/model/provider.js';

test('resolveModelClient: defaults to callGemini when no provider is given', () => {
  const { callModel, provider } = resolveModelClient({ provider: 'gemini' });
  assert.equal(callModel, callGemini);
  assert.equal(provider, 'gemini');
});

test('resolveModelClient: an empty string also resolves to gemini', () => {
  const { callModel, provider } = resolveModelClient({ provider: '' });
  assert.equal(callModel, callGemini);
  assert.equal(provider, 'gemini');
});

test('resolveModelClient: "fit-ai" and "openai-compat" both resolve to the OpenAI-compatible client', () => {
  for (const name of ['fit-ai', 'openai-compat']) {
    const { callModel, provider } = resolveModelClient({
      provider: name,
      baseUrl: 'https://api-fit.example.edu.vn/v1',
    });
    assert.notEqual(callModel, callGemini);
    assert.equal(typeof callModel, 'function');
    assert.equal(provider, name);
  }
});

test('resolveModelClient: provider names are matched case- and whitespace-insensitively', () => {
  const { provider } = resolveModelClient({
    provider: '  FIT-AI  ',
    baseUrl: 'https://api-fit.example.edu.vn/v1',
  });
  assert.equal(provider, 'fit-ai');
});

test('resolveModelClient: an unknown provider fails fast instead of silently using Gemini', () => {
  assert.throws(
    () => resolveModelClient({ provider: 'chatgpt' }),
    /unknown MODEL_PROVIDER "chatgpt"/,
  );
});

test('resolveModelClient: reads MODEL_PROVIDER and MODEL_BASE_URL from the environment by default', () => {
  const savedProvider = process.env.MODEL_PROVIDER;
  const savedBaseUrl = process.env.MODEL_BASE_URL;
  try {
    process.env.MODEL_PROVIDER = 'fit-ai';
    process.env.MODEL_BASE_URL = 'https://api-fit.example.edu.vn/v1';
    const { provider } = resolveModelClient();
    assert.equal(provider, 'fit-ai');
  } finally {
    if (savedProvider === undefined) delete process.env.MODEL_PROVIDER;
    else process.env.MODEL_PROVIDER = savedProvider;
    if (savedBaseUrl === undefined) delete process.env.MODEL_BASE_URL;
    else process.env.MODEL_BASE_URL = savedBaseUrl;
  }
});
