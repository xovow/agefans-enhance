export interface FsdmPlayerConfig {
  url?: string
  vkey?: string
  next?: string
  title?: string
  poster?: string
}

export const FSDM_HOST_RE = /(?:^|\.)fsdm\d*\.com$/i
export const FSDM_PLAYER_HOSTS = [
  'ym.xn--yvs369f.icu',
  'ym.bjdaile.fun',
  'api.bytegooty.com',
] as const

const ANTI_DEBUG_SOURCE_RE =
  /disableDebugger|\bdebugger\b|while\s*\(\s*!!\s*\[\s*\]\s*\)\s*\{\s*\}/
const ANTI_DEBUG_FN_NAME = '_0xd29c58'

let capturedConfig: FsdmPlayerConfig | undefined
let resolveCapturedConfig: ((config: FsdmPlayerConfig) => void) | undefined
let playerBootstrapHooked = false
const capturedConfigPromise = new Promise<FsdmPlayerConfig>((resolve) => {
  resolveCapturedConfig = resolve
})

declare const exportFunction:
  | (<T extends (...args: any[]) => any>(fn: T, targetScope: object) => T)
  | undefined

function exportToPageWindow<T extends (...args: any[]) => any>(
  fn: T,
  pageWindow: Window & Record<string, any>
): T {
  return typeof exportFunction === 'function'
    ? exportFunction(fn, pageWindow)
    : fn
}

export function getPageWindow(): Window & Record<string, any> {
  return (
    typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  ) as Window & Record<string, any>
}

export function isPlayerBootstrapHooked() {
  return playerBootstrapHooked
}

export function getCapturedPlayerConfig(): FsdmPlayerConfig | undefined {
  return capturedConfig
}

export function waitForCapturedPlayerConfig(timeoutMs = 15000) {
  if (capturedConfig?.url) return Promise.resolve(capturedConfig)

  return new Promise<FsdmPlayerConfig | undefined>((resolve) => {
    const timer = window.setTimeout(() => resolve(capturedConfig), timeoutMs)
    capturedConfigPromise.then((config) => {
      window.clearTimeout(timer)
      resolve(config)
    })
  })
}

function isAntiDebugTimer(handler: TimerHandler) {
  if (typeof handler === 'function') {
    if (handler.name === ANTI_DEBUG_FN_NAME) return true
    try {
      const source = Function.prototype.toString.call(handler)
      return ANTI_DEBUG_SOURCE_RE.test(source)
    } catch {
      return false
    }
  }
  return ANTI_DEBUG_SOURCE_RE.test(String(handler))
}

function guardAntiDebugInterval(pageWindow: Window & Record<string, any>) {
  const nativeSetInterval = pageWindow.setInterval
  if (typeof nativeSetInterval !== 'function') return

  const guardedSetInterval = function (handler: TimerHandler) {
    if (arguments.length > 0 && isAntiDebugTimer(handler)) {
      return 0
    }
    return Reflect.apply(nativeSetInterval, pageWindow, arguments)
  }

  pageWindow.setInterval = exportToPageWindow(guardedSetInterval, pageWindow)
}

function hookPlayerBootstrap(pageWindow: Window & Record<string, any>) {
  const handlePlayerCall = (config: FsdmPlayerConfig) => {
    if (!config || typeof config !== 'object') return
    capturedConfig = config
    if (typeof config.url === 'string' && config.url.trim()) {
      resolveCapturedConfig?.(config)
    }
  }

  try {
    // 播放器页的 setting.js 在全局声明了 function player(config) 并附带同步反调试与 MuiPlayer 初始化。
    // 提前在页面 window 上定义不可重定义的 player，可让 V8 在 GlobalDeclarationInstantiation 阶段
    // 直接中止 setting.js（既跳过同步/定时器反调试，也避免创建原 MuiPlayer 与重复拉流），
    // 同时由我们的 player(config) 接住页面内联脚本传入的 config。
    Object.defineProperty(pageWindow, 'player', {
      value: exportToPageWindow(handlePlayerCall, pageWindow),
      writable: false,
      configurable: false,
    })
    playerBootstrapHooked = true
  } catch {
    // 若页面脚本已先于用户脚本执行，后续由 runInPlayerFrame 兜底接管并清理原播放器。
  }
}

const hostname = location.hostname
const isFsdmMainHost = FSDM_HOST_RE.test(hostname)
const isFsdmPlayerHost = (FSDM_PLAYER_HOSTS as readonly string[]).includes(
  hostname
)

if (isFsdmMainHost || isFsdmPlayerHost) {
  const pageWindow = getPageWindow()
  guardAntiDebugInterval(pageWindow)

  if (isFsdmPlayerHost && parent !== self) {
    hookPlayerBootstrap(pageWindow)
  }
}
