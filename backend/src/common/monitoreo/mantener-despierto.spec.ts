import { afterEach, describe, expect, it, vi } from 'vitest';
import { mantenerDespierto } from './mantener-despierto.js';

describe('mantenerDespierto', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sin URL externa no programa pings', () => {
    vi.useFakeTimers();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    mantenerDespierto('');
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('pega a /api/salud cada 10 minutos e ignora errores', () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new Error('caído'));
    vi.stubGlobal('fetch', fetch);
    mantenerDespierto('https://ejemplo.onrender.com/');
    vi.advanceTimersByTime(10 * 60 * 1000 - 1);
    expect(fetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('https://ejemplo.onrender.com/api/salud');
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
