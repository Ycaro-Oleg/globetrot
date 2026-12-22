import { createAppApi } from './api';

jest.mock('./env', () => ({ API_ORIGIN: 'https://example.test' }));

describe('the session ended', () => {
  const answer = jest.fn();
  const ended = jest.fn();
  let token: string | null = 'old';
  const api = createAppApi(() => token, ended);
  const real = globalThis.fetch;
  beforeEach(() => {
    jest.clearAllMocks();
    token = 'old';
    globalThis.fetch = answer;
  });
  afterEach(() => {
    globalThis.fetch = real;
  });
  const refused = () => new Response('{}', { status: 401 });

  it('signs out on a 401', async () => {
    answer.mockResolvedValueOnce(refused());
    await api.GET('/v1/me');
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('ignores a late 401 for a token already replaced', async () => {
    answer.mockImplementationOnce(async () => {
      token = 'new';
      return refused();
    });
    await api.GET('/v1/me');
    expect(ended).not.toHaveBeenCalled();
  });
});
