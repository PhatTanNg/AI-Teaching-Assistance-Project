// Behaviour around the AI provider, tested against a local stand-in for it.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

process.env.ACCESS_TOKEN_SECRET = 'test-only-secret';
process.env.NODE_ENV = 'test';
delete process.env.OPENAI_API_KEY;
delete process.env.RESEND_API_KEY;

let mongo, server, base, ai;
let prompts = []; // system prompts the fake AI received
let reply; // decides the fake AI's answer for one request

const ok = (content) => ({ status: 200, body: { choices: [{ message: { content } }] } });
const limited = { status: 429, body: { error: { message: 'Rate limit reached in organization `org_secret123`' } } };
const isNotes = (prompt) => prompt.includes('Cornell Notes from');

before(async () => {
  ai = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', async () => {
      const prompt = JSON.parse(raw).messages[0].content;
      prompts.push(prompt);
      const { status, body } = await reply(prompt);
      res.writeHead(status, { 'Content-Type': 'application/json', 'retry-after': '0' });
      res.end(JSON.stringify(body));
    });
  }).listen(0);
  process.env.AI_BASE_URL = `http://127.0.0.1:${ai.address().port}`;
  process.env.AI_API_KEY = 'fake-key';

  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { default: app } = await import('../src/app.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  ai?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(() => { prompts = []; });

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const newUser = async (name) => {
  const creds = { username: name, email: `${name}@example.test`, password: 'example-pass-123' };
  await call('POST', '/api/auth/signup', { body: creds });
  const res = await call('POST', '/api/auth/signin', { body: { usernameOrEmail: name, password: creds.password } });
  return res.body.accessToken;
};

const newTranscript = async (token) => {
  const res = await call('POST', '/api/content/transcripts', {
    token,
    body: { subject: 'Plant Biology', rawTranscript: 'Plants turn light into chemical energy.' },
  });
  assert.equal(res.status, 201);
  return res.body._id;
};

const waitForNotes = async (token, id) => {
  for (let i = 0; i < 100; i += 1) {
    const res = await call('GET', `/api/content/transcripts/${id}/notes`, { token });
    if (res.body.status !== 'pending') return res;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('notes stayed pending');
};

test('a rate-limited AI call is retried', async () => {
  const token = await newUser('retryuser');
  let calls = 0;
  reply = () => (++calls === 1 ? limited : ok('Corrected text.'));

  const res = await call('POST', '/api/transcribe/correct', { token, body: { text: 'corected text' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.corrected, 'Corrected text.');
  assert.equal(calls, 2);
});

test('provider error details never reach the client', async () => {
  const token = await newUser('leakuser');
  reply = () => limited;

  const res = await call('POST', '/api/transcribe/correct', { token, body: { text: 'hello' } });
  assert.equal(res.status, 502);
  assert.match(res.body.error, /busy/);
  assert.doesNotMatch(JSON.stringify(res.body), /org_secret123/);
});

test('regenerating during the first run makes one set of notes', async () => {
  const token = await newUser('notesuser');
  reply = async (prompt) => {
    if (isNotes(prompt)) await new Promise((resolve) => setTimeout(resolve, 200));
    return ok(isNotes(prompt) ? '# My notes' : '[]');
  };

  const id = await newTranscript(token);
  assert.equal((await call('POST', `/api/content/transcripts/${id}/notes/regenerate`, { token })).status, 200);

  const res = await waitForNotes(token, id);
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ready');
  assert.equal(res.body.notes.text, '# My notes');
  const notePrompts = prompts.filter(isNotes);
  assert.equal(notePrompts.length, 1);
});

test('a failed notes job is reported as failed', async () => {
  const token = await newUser('failuser');
  reply = (prompt) => (isNotes(prompt) ? limited : ok('[]'));

  const id = await newTranscript(token);
  const res = await waitForNotes(token, id);
  assert.equal(res.status, 404);
  assert.equal(res.body.status, 'failed');
});
