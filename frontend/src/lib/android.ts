interface AppCheckAndroidChannel {
  postMessage(value: string): void
  onmessage: ((event: MessageEvent<string>) => void) | null
}

export interface InstalledApp {
  access?: Record<string, boolean>
  package: string
  label: string
  versionName: string
  versionCode: string
  icon: string
  targetSdk: number
  systemApp: boolean
  splitApk?: boolean
  sizeBytes?: number
  unavailableReason?: string
}

interface ApkSelection {
  name?: string
  path?: string
  splitApk?: boolean
}

function androidChannel(): AppCheckAndroidChannel | undefined {
  const win = window as Window & {
    AppCheckAndroid?: AppCheckAndroidChannel
    PayShieldAndroid?: AppCheckAndroidChannel
  }
  return win.AppCheckAndroid ?? win.PayShieldAndroid
}

export function hasAndroidPickers(): boolean {
  return typeof window !== 'undefined' && Boolean(androidChannel())
}

let pending: Promise<unknown> | null = null

/** All replies and the associated APK stream go through the same native channel. */
async function send<T, R>(command: string, consume: (value: T) => R | PromiseLike<R>): Promise<R> {
  const channel = androidChannel()
  if (!channel) throw new Error('The Android app is not available here.')
  while (pending) {
    await pending.catch(() => undefined)
  }
  const request = new Promise<T>((resolve, reject) => {
    channel.onmessage = (event) => {
      try {
        const reply = JSON.parse(event.data) as T & { error?: string }
        if (reply.error) reject(new Error(reply.error))
        else resolve(reply)
      } catch (error) {
        reject(error)
      }
    }
    channel.postMessage(command)
  }).then(consume)
  pending = request
  try {
    return await request
  } finally {
    pending = null
    channel.onmessage = null
  }
}

async function selectionToFile(selection: ApkSelection): Promise<File | null> {
  if (!selection.path || !selection.name) return null
  const response = await fetch(selection.path)
  if (!response.ok) throw new Error('Android could not read the selected APK.')
  return new File([await response.blob()], selection.name, {
    type: 'application/vnd.android.package-archive',
  })
}

export function chooseAndroidApk(): Promise<File | null> {
  return send('files', selectionToFile)
}

export type Review = {
  mode: 'quick' | 'deep'
  name: string
  pkg: string
  code: string
  version: string
  time: number
  min: number
  target: number
  hash: string
  permissions: string[]
  components?: Record<string, number>
  signers?: string[]
}
export function inspect(mode: Review['mode']) {
  return send(mode, (data: Review) => (data.hash ? data : null))
}

export function listInstalledApps(): Promise<InstalledApp[]> {
  return send('list-apps', (result: { apps: InstalledApp[] }) => result.apps)
}

export type Snapshot = Omit<Review, 'mode' | 'hash'> & {
  mode: 'installed'
  access: Record<string, boolean>
  sdk: number
}
export function readPermissions(pkg: string) {
  return send('permissions:' + pkg, (result: Snapshot) => result)
}
export function openPrivacy(pkg?: string) {
  androidChannel()?.postMessage(pkg ? 'manage:' + pkg : 'privacy')
}

export async function stageInstalledApp(packageName: string): Promise<File> {
  const file = await send('stage-app:' + packageName, selectionToFile)
  if (!file) throw new Error('Android did not return an installed APK.')
  return file
}

export async function stageInstalledAppInfo(
  packageName: string,
): Promise<{ file: File; splitApk: boolean }> {
  return send('stage-app:' + packageName, async (selection: ApkSelection) => {
    const file = await selectionToFile(selection)
    if (!file) throw new Error('Android did not return an installed APK.')
    return { file, splitApk: Boolean(selection.splitApk) }
  })
}

export function switchAndroidConnection(useUsb: boolean): void {
  androidChannel()?.postMessage(useUsb ? 'use-usb' : 'use-hosted')
}

export function setAndroidServerOrigin(origin: string): void {
  androidChannel()?.postMessage('set-origin:' + origin.trim().replace(/\/+$/, ''))
}

export function openPrintDialog(): void {
  const channel = androidChannel()
  if (channel) channel.postMessage('print')
  else window.print()
}
