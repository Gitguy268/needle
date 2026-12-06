/* glassform/fx: page effects. Classic script (works from file://), no deps.
   Load with <script src="fx/fx.js" defer></script>. Exposes window.fx. */
(() => {
  'use strict'
  document.documentElement.classList.add('fx-ready') // early, so reveal targets start hidden
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const store = {
    get(k) { try { return localStorage.getItem(k) } catch { return null } },
    set(k, v) { try { localStorage.setItem(k, v) } catch { /* private mode: setting just won't stick */ } },
  }

  // Reveal on scroll: adds .fx-in once. Children of [data-fx-stagger] and .fx-stack get --i.
  function reveal(root) {
    root.querySelectorAll('[data-fx-stagger], .fx-stack').forEach((p) =>
      [...p.children].forEach((c, i) => c.style.setProperty('--i', i)))
    const els = root.querySelectorAll('.fx-rise, .fx-blur-in, [data-fx-words], [data-fx-scramble]')
    if (!('IntersectionObserver' in window)) { els.forEach(show); return }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { show(e.target); io.unobserve(e.target) }
    }), { rootMargin: '0px 0px -8% 0px' })
    els.forEach((el) => io.observe(el))
  }
  function show(el) {
    el.classList.add('fx-in')
    if (el.hasAttribute('data-fx-scramble')) scramble(el)
  }

  // Word-by-word reveal. Screen readers get the sentence once via aria-label.
  function words(root) {
    root.querySelectorAll('[data-fx-words]:not([data-fx-done])').forEach((el) => {
      const text = el.textContent.trim()
      el.setAttribute('aria-label', text)
      el.textContent = ''
      text.split(/\s+/).forEach((w, i) => {
        const s = document.createElement('span')
        s.className = 'fx-w'; s.setAttribute('aria-hidden', 'true'); s.style.setProperty('--i', i)
        s.textContent = w
        el.append(s, ' ')
      })
      el.setAttribute('data-fx-done', '')
    })
  }

  // Text scramble: random glyphs settle into the real text, left to right.
  const GLYPHS = '!<>-_\\/[]{}=+*^?#01'
  function scramble(el) {
    const final = el.dataset.fxText ?? (el.dataset.fxText = el.textContent)
    if (reduce.matches || el._fxRun) { el.textContent = final; return }
    el._fxRun = true
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', final)
    const dur = Number(el.dataset.fxScramble) || 700, t0 = performance.now()
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur), fixed = Math.floor(p * final.length)
      el.textContent = final.slice(0, fixed) + [...final.slice(fixed)].map((ch) =>
        ch === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0]).join('')
      if (p < 1) requestAnimationFrame(tick); else { el.textContent = final; el._fxRun = false }
    }
    requestAnimationFrame(tick)
  }

  // Spotlight: one listener for all .fx-spotlight elements.
  function spotlight() {
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest?.('.fx-spotlight'); if (!el) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${e.clientX - r.left}px`)
      el.style.setProperty('--my', `${e.clientY - r.top}px`)
    }, { passive: true })
  }

  // Modular dot digits on a 5x5 grid. Filled cells next to each other are bridged,
  // which gives the rounded "blob" strokes. Rows are top to bottom, 1 = filled.
  const DIGITS = {
    0: ['01110', '11011', '11011', '11011', '01110'], 1: ['01100', '11100', '01100', '01100', '11110'],
    2: ['11110', '00011', '01110', '11000', '11111'], 3: ['11110', '00011', '01110', '00011', '11110'],
    4: ['00110', '01110', '11010', '11111', '00010'], 5: ['11111', '11000', '11110', '00011', '11110'],
    6: ['01110', '11000', '11110', '11011', '01110'], 7: ['11111', '00011', '00110', '01100', '11000'],
    8: ['01110', '11011', '01110', '11011', '01110'], 9: ['01110', '11011', '01111', '00011', '01110'],
  }
  function dotGlyph(rows) {
    const on = (x, y) => rows[y]?.[x] === '1'
    let s = ''
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      if (!on(x, y)) continue
      s += `<circle cx="${x * 10 + 5}" cy="${y * 10 + 5}" r="5"/>`
      if (on(x + 1, y)) s += `<rect x="${x * 10 + 5}" y="${y * 10}" width="10" height="10"/>`
      if (on(x, y + 1)) s += `<rect x="${x * 10}" y="${y * 10 + 5}" width="10" height="10"/>`
    }
    return `<svg viewBox="0 0 50 50" aria-hidden="true">${s}</svg>`
  }
  function dots(root) {
    root.querySelectorAll('[data-fx-dots]:not([data-fx-done])').forEach((el) => {
      const text = el.textContent.trim()
      el.setAttribute('aria-label', text); el.classList.add('fx-dots')
      el.innerHTML = [...text].map((c) => DIGITS[c] ? dotGlyph(DIGITS[c]) : `<span aria-hidden="true">${c === ' ' ? '&nbsp;' : c.replace(/[<>&]/g, '')}</span>`).join('')
      el.setAttribute('data-fx-done', '')
    })
  }

  // Sounds: tiny synth blips, OFF until the visitor turns them on.
  const KEY = 'fx-sound'
  let ctx = null
  const sound = {
    get on() { return store.get(KEY) === '1' },
    set on(v) {
      store.set(KEY, v ? '1' : '0')
      document.querySelectorAll('[data-fx-sound-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(!!v)))
      if (v) play('toggle')
    },
  }
  const VOICES = { click: [880, 0.04, 'square'], hover: [1320, 0.025, 'sine'], toggle: [660, 0.08, 'triangle'] }
  function play(kind) {
    if (!sound.on || !VOICES[kind]) return
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)()
      const [f, len, type] = VOICES[kind], t = ctx.currentTime
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + len)
      g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.01)
    } catch { /* no audio device: stay silent */ }
  }
  function sounds() {
    document.querySelectorAll('[data-fx-sound-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(sound.on)))
    document.addEventListener('click', (e) => {
      const t = e.target.closest?.('[data-fx-sound-toggle]')
      if (t) { sound.on = !sound.on; return }
      const s = e.target.closest?.('[data-fx-sound]'); if (s) play(s.dataset.fxSound === 'hover' ? 'click' : s.dataset.fxSound || 'click')
    })
    document.addEventListener('pointerover', (e) => {
      const s = e.target.closest?.('[data-fx-sound="hover"]')
      if (s && !s.contains(e.relatedTarget)) play('hover')
    }, { passive: true })
  }

  function init(root = document) { words(root); dots(root); reveal(root) }
  window.fx = { init, scramble, play, sound, dotGlyph, DIGITS }
  // Deferred scripts run while readyState is already 'interactive', before later deferred
  // scripts that may add fx classes, so wait for DOMContentLoaded (or load, if injected late).
  let started = false
  const start = () => { if (started) return; started = true; init(); spotlight(); sounds() }
  if (document.readyState === 'complete') start()
  else { document.addEventListener('DOMContentLoaded', start, { once: true }); addEventListener('load', start, { once: true }) }
})()
