const PLAYER = '#k-player-wrapper'
const NATIVE_MEDIA = 'iframe, video, audio, object, embed'

/** 接管后卸载站点媒体；即便 MacPlayer 重建，仍只保留增强播放器。 */
export function stopNativePlayer(container: HTMLElement) {
  const remove = (node: Element) => {
    if (node.closest(PLAYER)) return
    if (node instanceof HTMLMediaElement) {
      // 仅移出 DOM 不会终止仍被站点引用的 video/audio。
      node.pause()
      node.removeAttribute('src')
      node.srcObject = null
      node.querySelectorAll('source').forEach((source) => source.remove())
      node.load()
    }
    node.remove()
  }

  container.querySelectorAll(NATIVE_MEDIA).forEach(remove)
  // 保留 #playleft 等外壳给原站脚本，监视整个播放区，而不是绑定某个会被替换的节点。
  const observer = new MutationObserver((records) => {
    for (const { target, addedNodes } of records) {
      if (target instanceof Element && target.closest(PLAYER)) continue
      addedNodes.forEach((node) => {
        if (
          !(node instanceof Element) ||
          !container.contains(node) ||
          node.closest(PLAYER)
        )
          return
        node.querySelectorAll(NATIVE_MEDIA).forEach(remove)
        if (node.matches(NATIVE_MEDIA)) remove(node)
      })
    }
  })
  observer.observe(container, { childList: true, subtree: true })
}
