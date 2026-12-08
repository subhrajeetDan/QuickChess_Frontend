import { describe, expect, it, vi } from 'vitest';
import { errorBody, fakeBackend } from '../test/helpers.tsx';
import { extractGameId } from './games.ts';
import { api, ApiError } from './http.ts';

describe('api()', () => {
  it('sends to /api with the token and JSON body; returns the JSON', async () => {
    const requests = fakeBackend(() => ({ status: 201, body: { ok: true } }));

    const result = await api('POST', '/games', { token: 't1', body: { color: 'white' } });

    expect(result).toEqual({ ok: true });
    expect(requests).toEqual([
      { method: 'POST', path: '/games', body: { color: 'white' }, token: 't1' },
    ]);
  });

  it("an error response → ApiError with the server's code and message", async () => {
    fakeBackend(() => ({ status: 409, body: errorBody('GAME_FULL', 'Full') }));

    await expect(api('POST', '/games/x/join')).rejects.toMatchObject({
      status: 409,
      code: 'GAME_FULL',
      message: 'Full',
    });
  });

  it('validation errors → the first message per field', async () => {
    fakeBackend(() => ({
      status: 400,
      body: errorBody('VALIDATION_ERROR', 'Invalid', [
        { path: 'password', message: 'Too short' },
        { path: 'password', message: 'Second problem' },
        { path: 'email', message: 'Bad email' },
      ]),
    }));

    const error = (await api('POST', '/auth/signup').catch((e: unknown) => e)) as ApiError;

    expect(error.fieldErrors).toEqual({ password: 'Too short', email: 'Bad email' });
  });

  it('server unreachable (fetch fails, or the proxy answers without our error body)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })));
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 502, code: 'NETWORK_ERROR' });
  });
});

describe('extractGameId', () => {
  it.each([
    ['AbCd2345', 'AbCd2345'],
    ['  AbCd2345 ', 'AbCd2345'],
    ['http://localhost:5173/game/AbCd2345', 'AbCd2345'],
    ['http://localhost:5173/game/AbCd2345?x=1#y', 'AbCd2345'],
  ])('%j → %j', (input, id) => {
    expect(extractGameId(input)).toBe(id);
  });

  it.each(['', 'AbCd234', 'AbCd23456', 'AbCd2340' /* 0 is not used */, 'http://x/game/'])(
    '%j → nothing',
    (input) => {
      expect(extractGameId(input)).toBeUndefined();
    },
  );
});
