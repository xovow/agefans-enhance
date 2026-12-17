import { runtime } from '../../runtime'
import { FSDM_HOST_RE, FSDM_PLAYER_HOSTS } from './antiDebug'
import {
  iframePlayer,
  runInPlayerFrame,
  runInTop,
  runInTopIframe,
} from './play'
import './index.scss'

runtime.register({
  domains: [/fsdm\d*\.com/],
  opts: [
    { test: '*', setup: () => $('body').addClass('fsdm') },
    { test: /^\/vodplay\//, run: runInTop },
    { test: /^\/vodplay\//, run: runInTopIframe, runInIframe: true },
  ],
  search: {
    name: '番薯动漫',
    search: (cn) =>
      `https://www.fsdm03.com/vodsearch/-------------.html?wd=${cn}`,
    getAnimeScope: () =>
      window.location.pathname.match(/^\/vodplay\/([^-]+)-/)?.[1] || '',
  },
})

runtime.register({
  domains: [...FSDM_PLAYER_HOSTS],
  opts: [{ test: '*', runInIframe: true, run: runInPlayerFrame }],
  search: {
    getSearchName: () => requestTopValue('getSearchName'),
    getEpisode: () => requestTopValue('getEpisode'),
  },
})

function isTrustedFsdmOrigin(origin: string) {
  try {
    return FSDM_HOST_RE.test(new URL(origin).hostname)
  } catch {
    return false
  }
}

function requestTopValue(key: 'getSearchName' | 'getEpisode') {
  return new Promise<string>((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve('')
    }, 3000)
    const onMessage = (event: MessageEvent) => {
      if (event.source !== parent) return
      if (!isTrustedFsdmOrigin(event.origin)) return
      if (event.data?.key !== key || typeof event.data?.name !== 'string') {
        return
      }
      window.clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
      resolve(event.data.name)
    }
    window.addEventListener('message', onMessage)
    parent.postMessage({ key }, '*')
  })
}

export { iframePlayer }
