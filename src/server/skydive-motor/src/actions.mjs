// Open Skydive v0.6.6 (Apache-2.0) src/actions.mjs dosyasından alındı. DEĞİŞTİRİLDİ (Nova): yalnız keys, toPoint ve delay kaldı.
export const keys = new Set([
  'enter',
  'tab',
  'space',
  'escape',
  'backspace',
  'delete',
  'left',
  'right',
  'up',
  'down',
  'home',
  'end',
  'pageup',
  'pagedown',
  'shift+enter',
  'shift+tab',
  'primary+a',
  'primary+c',
  'primary+x',
  'primary+z',
  'primary+shift+z',
  'primary+f',
  'primary+b',
  'primary+i',
  'primary+u',
  'primary+s',
  'primary+k',
  'primary+l',
  'primary+t',
  'primary+shift+t',
  'primary+n',
  'primary+tab',
  'primary+shift+tab',
])
export function toPoint({ x, y }, rect) {
  return {
    x: Math.round(rect.x + (x / 1000) * (rect.width - 1)),
    y: Math.round(rect.y + (y / 1000) * (rect.height - 1)),
  }
}
export function delay(ms, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
