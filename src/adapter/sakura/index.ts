import { runtime } from '../../runtime'
import { parseEpisodeRoute, SITE_ORIGIN } from './page'
import { getAnimeName, getEpisodeName, play } from './play'
import './index.scss'

runtime.register({
  domains: [SITE_ORIGIN],
  opts: [
    {
      test: () => !!parseEpisodeRoute(location.pathname),
      setup: () => $('body').addClass('sakura'),
      run: play,
    },
  ],
  search: {
    name: '樱之空动漫',
    search: (cn) => `${SITE_ORIGIN}/vodsearch/${cn}-------------/`,
    getSearchName: getAnimeName,
    getEpisode: getEpisodeName,
    getAnimeScope: () => {
      const id = parseEpisodeRoute(location.pathname)?.id
      return id ? `sakura:${id}` : ''
    },
  },
})
