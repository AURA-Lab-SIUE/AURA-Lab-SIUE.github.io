import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YouTubeFrame, embedUrl, PLAYER_ORIGIN } from '../methodosync/src/lib/youtubeFrame';

/** A stand-in for YouTube's side of the frame: records what the page posts to it. */
function setup() {
  const iframe = document.createElement('iframe');
  document.body.appendChild(iframe);
  const posted: { data: any; target: string }[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(((data: string, target: string) => {
    posted.push({ data: JSON.parse(data), target });
  }) as any);
  const states: number[] = [];
  const onUnreachable = vi.fn();
  const player = new YouTubeFrame(iframe, { onStateChange: (s) => states.push(s), onUnreachable });
  const send = (data: unknown, over: Partial<MessageEventInit> = {}) =>
    window.dispatchEvent(new MessageEvent('message', {
      data: typeof data === 'string' ? data : JSON.stringify(data),
      origin: PLAYER_ORIGIN,
      source: iframe.contentWindow,
      ...over,
    }));
  const commands = () => posted.filter((p) => p.data.event === 'command').map((p) => [p.data.func, p.data.args]);
  return { iframe, player, posted, commands, send, states, onUnreachable };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('embedUrl', () => {
  it('names the video, this page, and no other script', () => {
    const u = new URL(embedUrl('jNQXAC9IVRw', 'https://aura-lab.siue.edu'));
    expect(u.origin).toBe('https://www.youtube-nocookie.com');
    expect(u.pathname).toBe('/embed/jNQXAC9IVRw');
    expect(u.searchParams.get('enablejsapi')).toBe('1');
    expect(u.searchParams.get('origin')).toBe('https://aura-lab.siue.edu');
  });
});

describe('YouTubeFrame', () => {
  it('asks the player to report until it answers, then stops', () => {
    const { posted, send } = setup();
    vi.advanceTimersByTime(1000);
    const asked = posted.filter((p) => p.data.event === 'listening').length;
    expect(asked).toBeGreaterThan(1);
    expect(posted.every((p) => p.target === PLAYER_ORIGIN)).toBe(true);
    send({ event: 'initialDelivery', info: {} });
    vi.advanceTimersByTime(5000);
    expect(posted.filter((p) => p.data.event === 'listening')).toHaveLength(asked);
  });

  it('answers readyToListen at once and keeps asking until a report comes', () => {
    const { posted, send } = setup();
    const asks = () => posted.filter((p) => p.data.event === 'listening').length;
    send({ event: 'readyToListen' });
    expect(asks()).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(asks()).toBeGreaterThan(2);
  });

  it('holds commands until the player answers, then sends them in order', () => {
    const { player, commands, send } = setup();
    player.seekTo(42);
    player.playVideo();
    expect(commands()).toEqual([]);
    send({ event: 'initialDelivery', info: {} });
    expect(commands()).toEqual([['seekTo', [42, true]], ['playVideo', []]]);
    player.pauseVideo();
    expect(commands().at(-1)).toEqual(['pauseVideo', []]);
  });

  it('reads the time while paused and carries it forward while playing', () => {
    const { player, send, states } = setup();
    expect(player.getCurrentTime()).toBe(0);
    send({ event: 'infoDelivery', info: { currentTime: 10, playerState: 1, playbackRate: 2 } });
    vi.advanceTimersByTime(200);
    expect(player.getCurrentTime()).toBeCloseTo(10.4, 2);
    vi.advanceTimersByTime(60_000); // reports stopped: never run far ahead of the last one
    expect(player.getCurrentTime()).toBeLessThanOrEqual(12);
    send({ event: 'infoDelivery', info: { currentTime: 11, playerState: 2 } });
    vi.advanceTimersByTime(5000);
    expect(player.getCurrentTime()).toBe(11);
    expect(states).toEqual([1, 2]);
  });

  it('reports the new time right after a seek', () => {
    const { player, send } = setup();
    send({ event: 'infoDelivery', info: { currentTime: 5, playerState: 2 } });
    player.seekTo(90);
    expect(player.getCurrentTime()).toBe(90);
  });

  it('ignores messages from any other origin or window', () => {
    const { player, send, states } = setup();
    const info = { event: 'infoDelivery', info: { currentTime: 99, playerState: 1 } };
    send(info, { origin: 'https://example.com' });
    send(info, { source: window });
    send('not json');
    send('null');
    expect(player.getCurrentTime()).toBe(0);
    expect(states).toEqual([]);
  });

  it('says so when the player never answers, and stops after destroy', () => {
    const a = setup();
    vi.advanceTimersByTime(20_000);
    expect(a.onUnreachable).toHaveBeenCalledTimes(1);
    const b = setup();
    b.player.destroy();
    const n = b.posted.length;
    b.send({ event: 'infoDelivery', info: { currentTime: 9, playerState: 1 } });
    vi.advanceTimersByTime(20_000);
    expect(b.posted).toHaveLength(n);
    expect(b.states).toEqual([]);
    expect(b.onUnreachable).not.toHaveBeenCalled();
  });
});
