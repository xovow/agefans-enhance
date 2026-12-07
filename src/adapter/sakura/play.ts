import Hls from 'hls.js'
import { KPlayer } from '../../player'
import { createKPlayer } from '../common/createKPlayer'
import { createSakuraPlaylistLoader } from './hls'
import { stopNativePlayer } from './native'
import { parseEpisodeRoute, readPage, sameLineEpisode } from './page'
import { EPISODE_LINKS, syncEpisodeView } from './view'

let currentPage: ReturnType<typeof readPage>

export const getAnimeName = () => currentPage?.animeName || ''
export const getEpisodeName = () => currentPage?.episodeName || ''

export function play() {
  const initialUrl = new URL(location.href)
  const initialRoute = parseEpisodeRoute(initialUrl.pathname)
  const $container = $('.player_video').first()
  const container = $container[0]
  if (
    !initialRoute ||
    !container ||
    $container.hasClass('sakura-enhance-active') ||
    document.getElementById('k-player-wrapper')
  )
    return
  const page = readPage(container, initialUrl, initialRoute)
  if (!page) return // 不支持的线路不接管。
  let active = { url: initialUrl, route: initialRoute, page }
  currentPage = page

  const $status = $(
    '<div class="sakura-enhance-status" role="status"/>'
  ).insertAfter($container)
  const $host = $('<div/>').appendTo($container)
  $container.addClass('sakura-enhance-active')
  stopNativePlayer(container)

  let player: KPlayer
  try {
    player = createKPlayer($host[0], {
      context: {
        // 使用播放器当前集，而不是 popstate 已更新、但还没加载好的地址。
        getTopLocationHref: async () => {
          const { url, route } = active
          return `${url.origin}/vodplay/${route.id}-${route.line}-${route.episode}/`
        },
      },
      hlsConfig: {
        pLoader: createSakuraPlaylistLoader(Hls.DefaultConfig.loader),
      },
    })
  } catch (error) {
    console.warn('[agefans-enhance] 无法接管樱之空播放器', error)
    $host.remove()
    $container.children('#k-player-wrapper').remove()
    $status.text('增强播放器初始化失败，请刷新重试。')
    return
  }

  let pending:
    | { href: string; push: boolean; controller: AbortController }
    | undefined
  let playbackError = ''
  const renderStatus = () => $status.text(pending ? '正在换集…' : playbackError)

  let mediaTimer: number | undefined
  const clearMediaTimer = () => window.clearTimeout(mediaTimer)
  const showPlaybackError = (message: string) => {
    clearMediaTimer()
    player.$loading.hide()
    player.showError(message)
    playbackError = message
    renderStatus()
  }
  const onSourceError = () =>
    showPlaybackError('播放失败，请刷新重试或选择其他线路。')
  const loadSource = (source: string) => {
    clearMediaTimer()
    playbackError = ''
    renderStatus()
    player.hideError()
    player.$loading.show()
    mediaTimer = window.setTimeout(() => {
      showPlaybackError('视频加载超时，请刷新重试或选择其他线路。')
    }, 25_000)
    try {
      player.src = source
    } catch (error) {
      console.warn('[agefans-enhance] 无法加载樱之空播放源', error)
      onSourceError()
    }
  }

  const switchEpisode = async (href: string, push = true) => {
    const target = sameLineEpisode(href, active.url.href, active.route)
    if (!target) {
      if (!push) location.reload()
      return
    }
    if (pending?.href === target.url && pending.push === push) return
    const previous = pending
    pending = undefined
    previous?.controller.abort()
    if (target.episode === active.route.episode) {
      renderStatus()
      return
    }

    const url = new URL(target.url)
    const route = { ...active.route, episode: target.episode }
    const request = { href: url.href, push, controller: new AbortController() }
    pending = request
    renderStatus()
    const timeout = window.setTimeout(() => request.controller.abort(), 12_000)
    let changed = false
    try {
      const response = await fetch(url.href, {
        signal: request.controller.signal,
        redirect: 'error',
      })
      if (!response.ok) throw new Error(`换集请求失败（${response.status}）`)
      const doc = new DOMParser().parseFromString(
        await response.text(),
        'text/html'
      )
      const container = doc.querySelector<HTMLElement>('.player_video')
      const page = container && readPage(container, url, route)
      if (!page) throw new Error('目标集不支持页内播放')
      if (pending !== request) return

      if (player.currentTime > 3) await player.setCurrentTimeLog()
      if (pending !== request) return
      player.media.pause()
      if (push) history.pushState(history.state, '', url.href)
      active = { url, route, page }
      currentPage = page
      changed = true
      syncEpisodeView(doc, url, route, page)
      loadSource(page.src)
    } catch (error) {
      if (pending !== request) return
      console.warn('[agefans-enhance] 樱之空页内换集失败', error)
      if (changed) onSourceError()
      else if (push) location.assign(url.href)
      else location.reload()
    } finally {
      window.clearTimeout(timeout)
      if (pending === request) {
        pending = undefined
        renderStatus()
      }
    }
  }

  player.on('prev', () => {
    if (active.page.prev) void switchEpisode(active.page.prev)
    else player.message.info('没有上一集了')
  })
  player.on('next', () => {
    if (active.page.next) void switchEpisode(active.page.next)
    else player.message.info('没有下一集了')
  })
  player.on('sourceerror', onSourceError)
  player.media.addEventListener('error', onSourceError)
  player.on('canplay', () => {
    clearMediaTimer()
    playbackError = ''
    renderStatus()
    player.hideError()
  })
  loadSource(page.src)

  $(document).on('click.sakura', EPISODE_LINKS, function (event) {
    if (
      event.isDefaultPrevented() ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      this.target
    )
      return
    const href = (this as HTMLAnchorElement).href
    if (!sameLineEpisode(href, active.url.href, active.route)) return
    event.preventDefault()
    void switchEpisode(href)
  })
  window.addEventListener(
    'popstate',
    () => void switchEpisode(location.href, false)
  )
}
