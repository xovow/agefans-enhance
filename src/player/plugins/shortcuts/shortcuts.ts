import { renderKey } from '../../../utils/renderKey'
import { KPlayer } from '../../Kplayer'
import { KeyBindings } from './keybindings'
import { Command, Commands } from './types'
import { normalizeKeyEvent } from './utils'

declare module '../../KPlayer' {
  interface KPlayer {
    shortcuts: Shortcuts
  }
}

export class Shortcuts {
  private unsubscribe: () => void

  constructor(private player: KPlayer) {
    player.shortcuts = this
    this.updateTips()
    this.unsubscribe = Shortcuts.keyBindings.subscribe(this.updateTips)
    window.addEventListener('keydown', this.handleKeyEvent, { capture: true })
    window.addEventListener('keyup', this.handleKeyEvent, { capture: true })
  }
  static Commands = Commands
  static keyBindings = new KeyBindings()
  private static commands: Command[] = []

  static registerCommand(
    command: Command['command'],
    keydown: Command['keydown'],
    keyup?: Command['keyup']
  ) {
    this.commands.push({ command, keydown, keyup })
  }

  handleKeyEvent = (e: KeyboardEvent) => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName!)) return
    const key = normalizeKeyEvent(e)

    const command = Shortcuts.keyBindings.getCommand(key)
    if (command) {
      e.preventDefault()
      this.invoke(command, e)
    }
  }

  invoke(command: string, e: KeyboardEvent) {
    const cmd = Shortcuts.commands.find((cmd) => cmd.command === command)
    if (cmd) {
      const type = e.type === 'keydown' ? 'keydown' : 'keyup'
      cmd[type]?.call(this.player, e)
    }
  }

  // 扩展的隔离执行环境可能没有 CustomElementRegistry，不依赖自定义元素注册。
  updateTips = () => {
    this.player.$wrapper.find('k-shortcuts-tip[command]').each((_, el) => {
      const command = el.getAttribute('command')!
      const key = Shortcuts.keyBindings.getKeyBinding(command)?.key ?? ''
      el.textContent = renderKey(key)
    })
  }

  destroy() {
    this.unsubscribe()
    window.removeEventListener('keydown', this.handleKeyEvent, {
      capture: true,
    })
    window.removeEventListener('keyup', this.handleKeyEvent, { capture: true })
  }
}

export function setup(player: KPlayer) {
  new Shortcuts(player)
}
