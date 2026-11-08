// Short sound effects for the projector only, synthesized with the Web Audio API (no audio files to load).
// Browsers only allow audio after a user interaction; the context is unlocked on the first click/key press.

export type SoundName = 'join' | 'start' | 'tick' | 'reveal' | 'fanfare'

const STORAGE_KEY = 'quizzle:sound-muted'

// Notes as [frequency Hz, start s, duration s]
const SOUNDS: Record<SoundName, { wave: OscillatorType, gain: number, notes: [number, number, number][] }> = {
  join: { wave: 'sine', gain: 0.12, notes: [[880, 0, 0.08], [1320, 0.07, 0.12]] },
  start: { wave: 'triangle', gain: 0.15, notes: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.18]] },
  tick: { wave: 'square', gain: 0.04, notes: [[1000, 0, 0.04]] },
  reveal: { wave: 'triangle', gain: 0.18, notes: [[784, 0, 0.12], [1047, 0.12, 0.3]] },
  fanfare: { wave: 'triangle', gain: 0.16, notes: [[523, 0, 0.15], [659, 0.15, 0.15], [784, 0.3, 0.15], [1047, 0.45, 0.5], [784, 0.65, 0.12], [1047, 0.8, 0.6]] },
}

export function useSounds() {
  const muted = ref(false)
  let ctx: AudioContext | null = null

  function unlock() {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  }

  onMounted(() => {
    try {
      muted.value = localStorage.getItem(STORAGE_KEY) === '1'
    }
    catch {
      // storage unavailable: keep default
    }
    addEventListener('pointerdown', unlock)
    addEventListener('keydown', unlock)
  })
  onBeforeUnmount(() => {
    removeEventListener('pointerdown', unlock)
    removeEventListener('keydown', unlock)
    ctx?.close().catch(() => {})
  })

  watch(muted, (m) => {
    try {
      localStorage.setItem(STORAGE_KEY, m ? '1' : '0')
    }
    catch {
      // ignore
    }
  })

  function play(name: SoundName) {
    if (muted.value || !ctx || ctx.state !== 'running') return
    const { wave, gain, notes } = SOUNDS[name]
    const t0 = ctx.currentTime
    for (const [freq, start, dur] of notes) {
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = wave
      osc.frequency.value = freq
      // Short attack/decay envelope avoids clicks
      amp.gain.setValueAtTime(0, t0 + start)
      amp.gain.linearRampToValueAtTime(gain, t0 + start + 0.01)
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur)
      osc.connect(amp).connect(ctx.destination)
      osc.start(t0 + start)
      osc.stop(t0 + start + dur + 0.02)
    }
  }

  return { muted, play }
}
