import { EpisodeRoute, readPage, sameLineEpisode } from './page'

const PREV = '.play_but .pre-t'
const NEXT = '.play_but .next-t'
export const EPISODE_LINKS = '.content_playlist a[href], .play_but a[href]'

export function syncEpisodeView(
  doc: Document,
  url: URL,
  route: EpisodeRoute,
  page: NonNullable<ReturnType<typeof readPage>>
) {
  if (doc.title) document.title = doc.title

  // 只同步文字和链接，不把新页面的脚本或交互节点插进来。
  const label = doc.querySelector('.player_detail h1 span')?.textContent
  if (label) {
    $('.player_detail h1 span').text(label)
    $('#hide_play .play_vlist_text.vnow .play_vlist_now')
      .contents()
      .filter((_, node) => node.nodeType === Node.TEXT_NODE)
      .replaceWith(document.createTextNode(label.replace(/^\s*-\s*/, '')))
  }
  const tip = doc.querySelector('#fd_tips li')?.textContent
  if (tip) $('#fd_tips li').first().text(tip)
  $('#short2').text(url.href)

  $<HTMLAnchorElement>('.content_playlist a[href]').each((_, anchor) => {
    const target = sameLineEpisode(anchor.href, url.href, route)
    if (!target) return
    const active = target.episode === route.episode
    $(anchor).parent('li').toggleClass('active conch-02', active)
    if (active) anchor.setAttribute('aria-current', 'page')
    else anchor.removeAttribute('aria-current')
  })

  const setLink = (selector: string, href?: string) => {
    const $link = $(selector).closest('a').toggleClass('btns_disad', !href)
    if (href) $link.attr('href', href)
    else $link.removeAttr('href')
  }
  setLink(PREV, page.prev)
  setLink(NEXT, page.next)
}
