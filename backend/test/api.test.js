// End-to-end tests of the real Express app against a throwaway MongoDB.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

process.env.ACCESS_TOKEN_SECRET = 'test-only-secret';
process.env.NODE_ENV = 'test';
process.env.AI_DAILY_LIMIT = '3';
delete process.env.OPENAI_API_KEY;
delete process.env.AI_API_KEY;
delete process.env.RESEND_API_KEY;

let mongo, server, base;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { default: app } = await import('../src/app.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const newUser = async (name) => {
  const creds = { username: name, email: `${name}@example.test`, password: 'example-pass-123' };
  assert.equal((await call('POST', '/api/auth/signup', { body: creds })).status, 201);
  const res = await call('POST', '/api/auth/signin', { body: { usernameOrEmail: name, password: creds.password } });
  assert.equal(res.status, 200);
  const me = await call('GET', '/api/users/me', { token: res.body.accessToken });
  return { token: res.body.accessToken, id: me.body.user._id };
};

test('health check reports the database', async () => {
  const res = await call('GET', '/api/health');
  assert.deepEqual(res.body, { ok: true, db: true });
});

test('AI endpoints reject anonymous callers', async () => {
  for (const path of ['/api/transcribe/upload', '/api/transcribe/correct', '/api/analyze', '/api/chat/stream']) {
    assert.equal((await call('POST', path, { body: {} })).status, 401, path);
  }
});

test('one user cannot read or change another user\'s data', async () => {
  const alice = await newUser('alice');
  const eve = await newUser('eve');

  const subject = (await call('POST', '/api/subjects', { token: alice.token, body: { name: 'Physics' } })).body;
  const lecture = (await call('POST', `/api/subjects/${subject._id}/lectures`, { token: alice.token, body: { name: 'Week 1' } })).body;
  const transcript = (await call('POST', '/api/content/transcripts', {
    token: alice.token,
    body: { subject: 'Physics', rawTranscript: 'Newton wrote three laws of motion.' },
  })).body;
  const transcriptId = transcript._id || transcript.transcript?._id;
  assert.ok(subject._id && lecture._id && transcriptId, 'setup failed');

  const attempts = [
    ['GET', `/api/content/transcripts/${transcriptId}`],
    ['GET', `/api/content/transcripts/${transcriptId}/keyword-groups`],
    ['GET', `/api/content/transcripts/${transcriptId}/summary`],
    ['GET', `/api/subjects/${subject._id}/lectures`],
    ['PUT', `/api/subjects/lectures/${lecture._id}`, { name: 'hacked' }],
    ['DELETE', `/api/subjects/lectures/${lecture._id}`],
    ['POST', `/api/subjects/${subject._id}/lectures`, { name: 'spam' }],
    ['POST', '/api/content/keyword-groups', { transcriptId, studyDate: '2026-01-01' }],
    ['GET', `/api/revision/progress/${alice.id}`],
  ];
  for (const [method, path, body] of attempts) {
    const res = await call(method, path, { token: eve.token, body });
    assert.equal(res.status, 404, `${method} ${path} -> ${res.status}`);
  }

  const own = await call('GET', `/api/subjects/${subject._id}/lectures`, { token: alice.token });
  assert.equal(own.status, 200);
  assert.deepEqual(own.body.map((l) => l.name), ['Week 1']);
  assert.equal((await call('GET', `/api/revision/progress/${alice.id}`, { token: alice.token })).status, 200);
});

test('revision always uses the signed-in user, not the id the client sends', async () => {
  const bob = await newUser('bob');
  const mallory = await newUser('mallory');
  const { RevisionSet } = await import('../src/revision/models/revisionModels.js');
  const set = new RevisionSet({ studentId: bob.id });
  await set.save({ validateBeforeSave: false });

  assert.equal((await call('GET', `/api/revision/sets/${set._id}`, { token: mallory.token })).status, 404);
  assert.equal((await call('GET', `/api/revision/export/pdf/${set._id}`, { token: mallory.token })).status, 404);
  const listed = await call('GET', `/api/revision/sets?student_id=${bob.id}`, { token: mallory.token });
  assert.deepEqual(listed.body.sets, []);
});

test('daily AI limit applies per user', async () => {
  const carol = await newUser('carol');
  const hit = () => call('POST', '/api/chat/stream', { token: carol.token, body: {} });
  for (let i = 0; i < 3; i += 1) assert.equal((await hit()).status, 400);
  assert.equal((await hit()).status, 429);
});
