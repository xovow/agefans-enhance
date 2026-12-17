/**
 * bocchi 在模块顶层通过 document.head.append(style) 注入样式。
 * 脚本使用 @run-at document-start 时，document.head 可能尚未创建，
 * 或宿主页面的 <link>/<style> 尚未解析完成。
 * 这里仅在顶层样式模块同步执行期间暂存样式节点，随后立即恢复原生 document.head，
 * 并统一在 DOMContentLoaded 时挂载/重排到 <head> 末尾，避免被宿主样式覆盖或影响同环境其他脚本。
 */
const pendingNodes: Node[] = []
let shimInstalled = false

if (typeof document !== 'undefined') {
  const headShim = {
    append(...nodes: (Node | string)[]) {
      for (const node of nodes) {
        if (node instanceof Node) pendingNodes.push(node)
      }
    },
  }

  if (!document.head || document.readyState === 'loading') {
    shimInstalled = true
    Object.defineProperty(document, 'head', {
      configurable: true,
      get() {
        return headShim
      },
    })
  }
}

export function finishDocumentHeadShim() {
  if (typeof document === 'undefined') return

  if (shimInstalled) {
    shimInstalled = false
    delete (document as unknown as { head?: HTMLHeadElement | null }).head
  }

  const flushToHeadEnd = () => {
    const target = document.head || document.documentElement
    if (!target) return

    if (pendingNodes.length) {
      pendingNodes.forEach((node) => target.appendChild(node))
      pendingNodes.length = 0
    }

    // 若样式已提前挂载到 <head>（例如脚本在 <head> 出现后但文档仍解析中执行），
    // 重新追加到末尾确保优先级高于宿主页面样式表。
    target.querySelectorAll('style[data-bocchi]').forEach((style) => {
      target.appendChild(style)
    })
  }

  if (document.readyState !== 'loading') {
    flushToHeadEnd()
  } else {
    window.addEventListener('DOMContentLoaded', flushToHeadEnd, { once: true })
  }
}
