import type {
  HlsConfig,
  LoaderCallbacks,
  LoaderConfiguration,
  PlaylistLoaderContext,
} from 'hls.js'

/** 兼容把 ENDLIST 插进最后一个 EXTINF 与分片地址之间的站点清单。 */
export function normalizeSakuraPlaylist(playlist: string): string {
  if (
    !/^\uFEFF?#EXTM3U(?:\r?\n|$)/.test(playlist) ||
    !/^#EXTINF:/m.test(playlist)
  ) {
    return playlist
  }

  const endlist = /^#EXT-X-ENDLIST[ \t]*(?:\r?\n|$)/gm
  let remaining = playlist.match(endlist)?.length || 0
  if (remaining < 2) return playlist

  // 保留最后一个结束标记，其余字节（包括所有分片 URI 和标签）原样传递。
  return playlist.replace(endlist, (line) => (--remaining === 0 ? line : ''))
}

export function createSakuraPlaylistLoader(
  BaseLoader: HlsConfig['loader']
): NonNullable<HlsConfig['pLoader']> {
  // pLoader 只收到 PlaylistLoaderContext；默认 loader 支持它的父类型。
  const PlaylistLoader = BaseLoader as NonNullable<HlsConfig['pLoader']>
  return class SakuraPlaylistLoader extends PlaylistLoader {
    override load(
      context: PlaylistLoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<PlaylistLoaderContext>
    ) {
      super.load(context, config, {
        ...callbacks,
        onSuccess(response, stats, context, networkDetails) {
          const data = response.data
          const playlist =
            typeof data === 'string' ? normalizeSakuraPlaylist(data) : data
          callbacks.onSuccess(
            playlist === data ? response : { ...response, data: playlist },
            stats,
            context,
            networkDetails
          )
        },
      })
    }
  }
}
