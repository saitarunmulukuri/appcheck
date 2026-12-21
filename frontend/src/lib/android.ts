interface PayShieldAndroidChannel {
  postMessage(value: string): void
  onmessage: ((event: MessageEvent<string>) => void) | null
}

function androidChannel(): PayShieldAndroidChannel | undefined {
  return (window as Window & { PayShieldAndroid?: PayShieldAndroidChannel }).PayShieldAndroid
}

export function hasAndroidPickers(): boolean {
  return typeof window !== 'undefined' && Boolean(androidChannel())
}

let selectionOpen = false

export async function chooseAndroidApk(kind: 'installed' | 'files'): Promise<File | null> {
  const channel = androidChannel()
  if (!channel || selectionOpen) return null
  selectionOpen = true
  try {
    const result = await new Promise<{ name?: string; path?: string; error?: string }>(
      (resolve, reject) => {
        channel.onmessage = (event) => {
          try {
            resolve(JSON.parse(event.data))
          } catch (error) {
            reject(error)
          }
        }
        channel.postMessage(kind)
      },
    )
    if (result.error) throw new Error(result.error)
    if (!result.path || !result.name) return null
    const response = await fetch(result.path)
    if (!response.ok) throw new Error('Android could not read the selected APK.')
    return new File([await response.blob()], result.name, {
      type: 'application/vnd.android.package-archive',
    })
  } finally {
    channel.onmessage = null
    selectionOpen = false
  }
}

export function switchAndroidConnection(useUsb: boolean): void {
  androidChannel()?.postMessage(useUsb ? 'use-usb' : 'use-hosted')
}

export function openPrintDialog(): void {
  const channel = androidChannel()
  if (channel) channel.postMessage('print')
  else window.print()
}
