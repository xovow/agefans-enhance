export const SITE_ORIGIN = 'https://skr.skr1.cc:666'
const PLAY_PATH = /^\/vodplay\/(\d+)-(\d+)-(\d+)\/?$/

export interface EpisodeRoute {
  id: string
  line: string
  episode: number
}

export function parseEpisodeRoute(path: string): EpisodeRoute | undefined {
  const m = PLAY_PATH.exec(path)
  if (!m || !Number.isSafeInteger(Number(m[3]))) return
  return { id: m[1], line: m[2], episode: Number(m[3]) }
}

interface SitePlayerData {
  flag?: unknown
  url?: unknown
  encrypt?: unknown
  id?: unknown
  sid?: unknown
  nid?: unknown
  link_next?: unknown
  link_pre?: unknown
  points?: unknown
  trysee?: unknown
  vod_data?: { vod_name?: unknown }
}

// MacCMS 声明为 JSON。读取原始脚本文本（不会被站点对全局变量的解码修改），不执行页面脚本。
export function parsePlayerData(text: string): SitePlayerData | undefined {
  const m = /^\s*var\s+player_aaaa\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(text)
  if (!m) return
  try {
    return JSON.parse(m[1])
  } catch {
    return undefined
  }
}

export function getMediaSource(data: SitePlayerData, base: string) {
  if (data.flag !== 'play' || typeof data.url !== 'string') return
  if (Number(data.points ?? 0) !== 0 || Number(data.trysee ?? 0) !== 0) return
  const mode = String(data.encrypt ?? 0)
  if (!/^[012]$/.test(mode)) return

  try {
    const encoded = mode === '2' ? atob(data.url) : data.url
    // MacCMS 1/2 两种模式对应旧版 escape 格式，也可能含有 %uXXXX。
    const value =
      mode === '0'
        ? encoded
        : encoded.replace(/%u([\da-f]{4})|%([\da-f]{2})/gi, (_, wide, byte) =>
            String.fromCharCode(parseInt(wide || byte, 16))
          )
    if (!value.trim()) return
    const url = new URL(value, base)
    if (url.protocol !== 'https:' || url.username || url.password) return
    if (!/\.(m3u8|mp4|webm)(?:$|\/)/i.test(url.pathname)) return
    return url.href
  } catch {
    return undefined
  }
}

export function sameLineEpisode(
  link: unknown,
  base: string,
  route: EpisodeRoute
) {
  if (typeof link !== 'string' || !link.trim()) return
  try {
    const url = new URL(link, base)
    if (url.origin !== SITE_ORIGIN || url.username || url.password) return
    const target = parseEpisodeRoute(url.pathname)
    if (target?.id !== route.id || target.line !== route.line) return
    return { url: url.href, episode: target.episode }
  } catch {
    return undefined
  }
}

export function getAdjacentEpisode(
  route: EpisodeRoute,
  base: string,
  preferred: unknown,
  playlist: Iterable<string>,
  next: boolean
) {
  const isInDirection = (episode: number) =>
    next ? episode > route.episode : episode < route.episode
  const explicit = sameLineEpisode(preferred, base, route)
  if (explicit && isInDirection(explicit.episode)) return explicit.url

  let nearest: ReturnType<typeof sameLineEpisode>
  for (const link of playlist) {
    const candidate = sameLineEpisode(link, base, route)
    if (!candidate || !isInDirection(candidate.episode)) continue
    if (
      !nearest ||
      Math.abs(candidate.episode - route.episode) <
        Math.abs(nearest.episode - route.episode)
    ) {
      nearest = candidate
    }
  }
  return nearest?.url
}

export function readPage(
  container: HTMLElement,
  url: URL,
  route: EpisodeRoute
) {
  const doc = container.ownerDocument
  const data = Array.from(container.querySelectorAll('script:not([src])'))
    .map((node) => parsePlayerData(node.textContent || ''))
    .find(Boolean)
  if (!data) return
  // MacCMS 的 link 是换集模板/首集链接，当前集由 id/sid/nid 标识。
  if (
    (data.id != null && String(data.id) !== route.id) ||
    (data.sid != null && String(data.sid) !== route.line) ||
    (data.nid != null && Number(data.nid) !== route.episode)
  )
    return
  const src = getMediaSource(data, url.href)
  if (!src) return

  const animeName =
    doc.querySelector('.player_detail h1 a')?.textContent?.trim() ||
    (typeof data.vod_data?.vod_name === 'string'
      ? data.vod_data.vod_name.trim()
      : '')
  const playlist = Array.from(
    doc.querySelectorAll<HTMLAnchorElement>('.content_playlist a[href]')
  )
  const active = playlist.find(
    (a) => sameLineEpisode(a.href, url.href, route)?.episode === route.episode
  )
  const label = active?.textContent?.trim() || ''
  const episode =
    label.match(/(\d+(?:\.\d+)?)\s*[集话話]/)?.[1] ||
    (/^\d+(?:\.\d+)?$/.test(label) ? label : String(route.episode))
  const links = playlist.map((a) => a.href)

  return {
    src,
    animeName,
    episodeName: String(Number(episode)),
    prev: getAdjacentEpisode(route, url.href, data.link_pre, links, false),
    next: getAdjacentEpisode(route, url.href, data.link_next, links, true),
  }
}
