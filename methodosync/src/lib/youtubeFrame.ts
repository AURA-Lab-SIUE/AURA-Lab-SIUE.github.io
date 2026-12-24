import type { YTPlayerState } from '../types/annotation'

/**
 * Drives a plain YouTube <iframe> with postMessage, the way YouTube's own IFrame Player API does,
 * so none of YouTube's code runs in this page. The site keeps other sites' scripts off its pages
 * (test/outside-scripts.test.ts).
 */

export const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com'

const ASK_EVERY_MS = 250
const GIVE_UP_AFTER_MS = 15_000
/** The player reports several times a second while playing; never guess further ahead than this. */
const MAX_CARRY_SECONDS = 1

const PLAYING: YTPlayerState = 1

/** Messages that mean the player has heard this page and is reporting to it. */
const REPORTING = new Set(['initialDelivery', 'infoDelivery', 'alreadyInitialized'])

export function embedUrl(videoId: string, pageOrigin: string): string {
  const params = new URLSearchParams({ enablejsapi: '1', rel: '0', playsinline: '1', origin: pageOrigin })
  return `${PLAYER_ORIGIN}/embed/${encodeURIComponent(videoId)}?${params}`
}

interface YouTubeFrameEvents {
  onReady?: () => void
  onStateChange?: (state: YTPlayerState) => void
  onUnreachable?: () => void
}

interface PlayerMessage {
  event?: string
  info?: { currentTime?: number; playerState?: YTPlayerState; playbackRate?: number } | null
}

export class YouTubeFrame {
  private readonly iframe: HTMLIFrameElement
  private readonly events: YouTubeFrameEvents
  private readonly askTimer: ReturnType<typeof setInterval>
  private readonly giveUpTimer: ReturnType<typeof setTimeout>
  private ready = false
  private waiting: string[] = []
  private time = 0
  private timeReadAt = 0
  private rate = 1
  private state: YTPlayerState = -1

  constructor(iframe: HTMLIFrameElement, events: YouTubeFrameEvents = {}) {
    this.iframe = iframe
    this.events = events
    window.addEventListener('message', this.onMessage)
    // The player stays silent until a page asks it to report, and cannot hear before it has loaded.
    this.askTimer = setInterval(() => this.ask(), ASK_EVERY_MS)
    this.giveUpTimer = setTimeout(() => this.events.onUnreachable?.(), GIVE_UP_AFTER_MS)
  }

  playVideo(): void {
    this.command('playVideo')
  }

  pauseVideo(): void {
    this.command('pauseVideo')
  }

  seekTo(seconds: number): void {
    this.readTime(seconds)
    this.command('seekTo', [seconds, true])
  }

  getCurrentTime(): number {
    if (this.state !== PLAYING) return this.time
    const carried = ((performance.now() - this.timeReadAt) / 1000) * this.rate
    return this.time + Math.min(carried, MAX_CARRY_SECONDS)
  }

  destroy(): void {
    window.removeEventListener('message', this.onMessage)
    clearInterval(this.askTimer)
    clearTimeout(this.giveUpTimer)
  }

  private readonly onMessage = (e: MessageEvent): void => {
    if (e.origin !== PLAYER_ORIGIN || e.source !== this.iframe.contentWindow) return
    let message: PlayerMessage | null
    try {
      message = JSON.parse(e.data)
    } catch {
      return
    }
    if (!message?.event) return
    if (message.event === 'readyToListen') this.ask()
    // Keep asking until a report comes: other messages can arrive while the player still ignores us.
    if (!this.ready && REPORTING.has(message.event)) this.becomeReady()

    const info = message.info
    if (!info || typeof info !== 'object') return
    if (typeof info.playbackRate === 'number') this.rate = info.playbackRate
    if (typeof info.currentTime === 'number') this.readTime(info.currentTime)
    if (typeof info.playerState === 'number' && info.playerState !== this.state) {
      // Fix the clock at the moment play stops or starts, in case this report carries no time.
      if (typeof info.currentTime !== 'number') this.readTime(this.getCurrentTime())
      this.state = info.playerState
      this.events.onStateChange?.(info.playerState)
    }
  }

  private becomeReady(): void {
    this.ready = true
    clearInterval(this.askTimer)
    clearTimeout(this.giveUpTimer)
    this.events.onReady?.()
    for (const text of this.waiting.splice(0)) this.send(text)
  }

  private readTime(seconds: number): void {
    this.time = seconds
    this.timeReadAt = performance.now()
  }

  private command(func: string, args: unknown[] = []): void {
    const text = JSON.stringify({ event: 'command', func, args })
    if (this.ready) this.send(text)
    else this.waiting.push(text)
  }

  private ask(): void {
    this.send(JSON.stringify({ event: 'listening' }))
  }

  private send(text: string): void {
    this.iframe.contentWindow?.postMessage(text, PLAYER_ORIGIN)
  }
}
