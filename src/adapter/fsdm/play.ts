import { createKPlayer } from '../common/createKPlayer'
import { defineIframePlayer } from '../common/defineIframePlayer'
import { sleep } from '../../utils/sleep'
import {
  FsdmPlayerConfig,
  getCapturedPlayerConfig,
  getPageWindow,
  isPlayerBootstrapHooked,
  waitForCapturedPlayerConfig,
} from './antiDebug'

const PLAYER_FRAME_SELECTOR = '#playleft > iframe'
const DECRYPT_SALT = '3G7Fh9Dp6R2QsE8w'

function normalizePathname(href: string) {
  try {
    return new URL(href, window.location.href).pathname
  } catch {
    return href
  }
}

function getActive() {
  return $<HTMLAnchorElement>('.module-play-list-link.active').first()
}

function getAnimeName() {
  return $('.module-player-info h1 a').first().text().trim()
}

function getEpisodeName() {
  const $active = getActive()
  return $active.find('span').first().text().trim() || $active.text().trim()
}

function parseEpisodeIndex(href?: string | null) {
  if (!href) return null
  const match = href.match(/\/vodplay\/[^-]+-\d+-(\d+)\.html/)
  return match ? Number(match[1]) : null
}

function getSwitchEpisodeURL(next: boolean) {
  const $active = getActive()
  if (!$active.length) return undefined

  const $nextSibling = $active.next('.module-play-list-link')
  const $prevSibling = $active.prev('.module-play-list-link')
  const activeIdx = parseEpisodeIndex($active.attr('href'))
  const nextIdx = parseEpisodeIndex($nextSibling.attr('href'))
  const prevIdx = parseEpisodeIndex($prevSibling.attr('href'))

  let isAscending = true
  if (activeIdx !== null && nextIdx !== null) {
    isAscending = nextIdx > activeIdx
  } else if (activeIdx !== null && prevIdx !== null) {
    isAscending = prevIdx < activeIdx
  }

  const $target = (isAscending ? next : !next) ? $nextSibling : $prevSibling
  return ($target[0] as HTMLAnchorElement | undefined)?.href
}

export const iframePlayer = defineIframePlayer({
  iframeSelector: PLAYER_FRAME_SELECTOR,
  getActive,
  setActive: (href) => {
    const $links = $<HTMLAnchorElement>('.module-play-list-link')
    const targetPath = normalizePathname(href)
    const $matched = $links.filter(
      (_, el) => normalizePathname(el.href) === targetPath
    )
    if (!$matched.length) return

    const $playon = $('.module-play-list-link .playon').first()
    const targetEl = $matched[0]

    $links.each((_, el) => {
      const isCurrent = el === targetEl
      el.classList.toggle('active', isCurrent)
      if (isCurrent) {
        if ($playon.length) {
          $(el).append($playon)
        } else if (!$(el).find('.playon').length) {
          $(el).append('<div class="playon"><i></i><i></i><i></i><i></i></div>')
        }
      }
    })

    const nextUrl = getSwitchEpisodeURL(true)
    const $nextBtn = $<HTMLAnchorElement>('.handle-btn-name a[title^="下一集"]')
    if ($nextBtn.length) {
      if (nextUrl) {
        $nextBtn.attr('href', nextUrl).removeAttr('aria-disabled')
      } else {
        $nextBtn.removeAttr('href').attr('aria-disabled', 'true')
      }
    }
  },
  getEpisodeList: () => $<HTMLAnchorElement>('.module-play-list-link'),
  getSwitchEpisodeURL,
  search: {
    getSearchName: () => getAnimeName(),
    getEpisode: () => getEpisodeName(),
  },
})

export function runInTop() {
  iframePlayer.runInTop()

  const frame = document.querySelector<HTMLIFrameElement>(PLAYER_FRAME_SELECTOR)
  if (frame) {
    frame.removeAttribute('allowfullscreen')
    frame.allow = 'autoplay; fullscreen; picture-in-picture'
  }
}

export function runInTopIframe() {
  iframePlayer.runInIframe()
  // 已提取出新播放页的 iframe 地址，立即移除内嵌播放器避免重复拉流。
  $(PLAYER_FRAME_SELECTOR).remove()
}

function decryptPlayerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('//')) return `${window.location.protocol}${trimmed}`

  const pageWindow = getPageWindow()
  const CryptoJS = pageWindow.CryptoJS
  if (!CryptoJS) return ''

  const viewportId =
    document
      .querySelector('meta[name="viewport"]')
      ?.getAttribute('id')
      ?.replace(/^now_/, '') || ''
  const charsetId =
    document
      .querySelector('meta[charset="UTF-8"]')
      ?.getAttribute('id')
      ?.replace(/^now_/, '') || ''

  if (!viewportId || !charsetId || viewportId.length !== charsetId.length) {
    return ''
  }

  const pairs: { id: number; text: string }[] = []
  for (let i = 0; i < charsetId.length; i++) {
    pairs.push({ id: Number(charsetId[i]), text: viewportId[i] })
  }
  pairs.sort((a, b) => a.id - b.id)

  const token = pairs.map((item) => item.text).join('')
  try {
    const hash = CryptoJS.MD5(token + DECRYPT_SALT).toString()
    const key = CryptoJS.enc.Utf8.parse(hash.substring(16))
    const iv = CryptoJS.enc.Utf8.parse(hash.substring(0, 16))
    const decrypted = CryptoJS.AES.decrypt(trimmed, key, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    })
    const result = decrypted.toString(CryptoJS.enc.Utf8).trim()
    if (result.startsWith('//')) return `${window.location.protocol}${result}`
    return result
  } catch {
    return ''
  }
}

function extractFallbackVideoUrl(): string {
  const videos = document.querySelectorAll<HTMLVideoElement>('video')
  for (const video of Array.from(videos)) {
    const candidates = [
      video.currentSrc,
      video.src,
      video.getAttribute('src') || '',
      ...Array.from(video.querySelectorAll('source[src]')).map(
        (source) => source.getAttribute('src') || ''
      ),
    ]
    for (const candidate of candidates) {
      const trimmed = candidate.trim()
      if (!trimmed || trimmed.startsWith('blob:')) continue
      return trimmed.startsWith('//')
        ? `${window.location.protocol}${trimmed}`
        : trimmed
    }
  }
  return ''
}

function cleanupOriginalPlayer() {
  document.querySelectorAll<HTMLVideoElement>('video').forEach((video) => {
    try {
      video.pause()
      video.muted = true
      video.removeAttribute('src')
      video.querySelectorAll('source').forEach((source) => source.remove())
      video.load()
    } catch {}
    video.remove()
  })

  $('#loading, #mui-player, .m-player, #player_pause, #error').remove()
}

function hasValidConfigUrl(
  config: FsdmPlayerConfig | undefined
): config is FsdmPlayerConfig {
  return typeof config?.url === 'string' && config.url.trim().length > 0
}

async function resolvePlayerConfig(): Promise<FsdmPlayerConfig | undefined> {
  const pageWindow = getPageWindow()
  const readCurrentConfig = () => {
    const captured = getCapturedPlayerConfig()
    if (hasValidConfigUrl(captured)) return captured
    const globalConfig = pageWindow.config as FsdmPlayerConfig | undefined
    if (hasValidConfigUrl(globalConfig)) return globalConfig
    return undefined
  }

  const immediate = readCurrentConfig()
  if (immediate) return immediate

  const timeoutMs = 5000
  const deadline = Date.now() + timeoutMs

  const pollConfig = async (): Promise<FsdmPlayerConfig | undefined> => {
    while (Date.now() < deadline) {
      const current = readCurrentConfig()
      if (current) return current
      await sleep(100)
    }
    return readCurrentConfig()
  }

  if (!isPlayerBootstrapHooked()) {
    return pollConfig()
  }

  return new Promise<FsdmPlayerConfig | undefined>((resolve) => {
    let settled = false
    const finish = (config: FsdmPlayerConfig | undefined) => {
      if (settled) return
      settled = true
      resolve(config)
    }

    waitForCapturedPlayerConfig(timeoutMs).then((captured) => {
      if (hasValidConfigUrl(captured)) {
        finish(captured)
      }
    })

    pollConfig().then((polled) => {
      finish(polled)
    })
  })
}

export async function runInPlayerFrame() {
  document.body.classList.add('fsdm-player-frame')

  const config = await resolvePlayerConfig()
  let videoUrl = config?.url ? decryptPlayerUrl(config.url) : ''

  if (!videoUrl) {
    videoUrl = extractFallbackVideoUrl()
  }

  cleanupOriginalPlayer()

  $('#k-player-wrapper, #k-player-container').remove()
  const container = document.createElement('div')
  container.id = 'k-player-container'
  document.body.appendChild(container)

  const player = createKPlayer(container, {
    eventToParentWindow: true,
  })

  if (!videoUrl) {
    player.showError('解析播放地址失败，请刷新页面或切换线路重试')
    return
  }

  player.src = videoUrl
}
