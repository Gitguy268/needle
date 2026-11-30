/* glassform/fx shader hero: Paper Shaders behind any element with data-fx-shader.
   <section data-fx-shader="grain" data-colors="#ff5a1f,#ffd166,#3a0ca3" data-shape="wave">…</section>
   Types: grain | mesh | dither. (Paper texture is plain CSS: .fx-paper in fx.css.) Loads vendor/paper-shaders.min.js only when the
   element is near the viewport. Without WebGL2 the CSS fallback gradient stays.
   Reduced motion renders one still frame. ShaderMount itself pauses off-screen and in
   hidden tabs; we cap the pixel count so big screens stay cheap. */
(() => {
  'use strict'
  const base = document.currentScript?.src.replace(/[^/]*$/, '') ?? 'fx/'
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let lib = null

  function load() {
    lib ??= new Promise((ok, fail) => {
      if (window.PaperShaders) return ok(window.PaperShaders)
      const s = document.createElement('script')
      s.src = base + 'vendor/paper-shaders.min.js'
      s.onload = () => ok(window.PaperShaders); s.onerror = fail
      document.head.append(s)
    })
    return lib
  }

  const num = (v, d) => (v == null || v === '' ? d : Number(v))
  function uniforms(P, el) {
    const d = el.dataset, col = P.getShaderColorFromString
    const colors = (d.colors || '#7300ff,#eba8ff,#00bfff,#2a00ff').split(',').map((c) => col(c.trim()))
    const sizing = {
      u_fit: P.ShaderFitOptions[d.fit || 'cover'], u_scale: num(d.scale, 1), u_rotation: num(d.rotation, 0),
      u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0,
    }
    switch (el.dataset.fxShader) {
      case 'mesh': return [P.meshGradientFragmentShader, { ...sizing,
        u_colors: colors, u_colorsCount: colors.length, u_distortion: num(d.distortion, 0.8),
        u_swirl: num(d.swirl, 0.1), u_grainMixer: num(d.grain, 0), u_grainOverlay: num(d.grainOverlay, 0.15) }]
      case 'dither': return [P.ditheringFragmentShader, { ...sizing, u_fit: P.ShaderFitOptions[d.fit || 'none'],
        u_colorBack: colors[0], u_colorFront: colors[1] ?? colors[0],
        u_shape: P.DitheringShapes[d.shape || 'warp'], u_type: P.DitheringTypes[d.type || '4x4'], u_pxSize: num(d.px, 3) }]
      default: return [P.grainGradientFragmentShader, { ...sizing,
        u_colorBack: col(d.back || '#000000'), u_colors: colors, u_colorsCount: colors.length,
        u_softness: num(d.softness, 0.5), u_intensity: num(d.intensity, 0.5), u_noise: num(d.noise, 0.25),
        u_shape: P.GrainGradientShapes[d.shape || 'corners'], u_noiseTexture: P.getShaderNoiseTexture() }]
    }
  }

  // Compiling the shader costs ~1-3 s of CPU on a slow phone, so phones, touch-only devices,
  // Save-Data and low core counts keep the CSS gradient unless the element has data-fx-always.
  const light = matchMedia('(max-width: 899px), (hover: none)').matches || navigator.connection?.saveData ||
    (navigator.hardwareConcurrency || 8) < 4
  async function mount(el) {
    if (el._fxShader || (light && !el.hasAttribute('data-fx-always'))) return
    if (!document.createElement('canvas').getContext('webgl2')) return
    try {
      const P = await load(), [frag, u] = uniforms(P, el)
      // ShaderMount throws on images that are still loading (the grain noise texture)
      await Promise.all(Object.values(u).map((v) => v instanceof HTMLImageElement && !v.complete ? v.decode() : 0))
      const speed = still ? 0 : num(el.dataset.speed, 0.6)
      // frame offset gives the reduced-motion still an interesting moment instead of t=0
      el._fxShader = new P.ShaderMount(el, frag, u, undefined, speed, num(el.dataset.frame, 4000), 1, 1920 * 1080)
    } catch (e) { console.warn('[fx] shader fell back to CSS:', e) }
  }

  function scan() {
    const els = document.querySelectorAll('[data-fx-shader]')
    if (!('IntersectionObserver' in window)) return els.forEach(mount)
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { io.unobserve(e.target); mount(e.target) }
    }), { rootMargin: '200px' })
    els.forEach((el) => io.observe(el))
  }
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 600))
  let scanned = false
  // Start after load, when the browser is idle, so the shader never delays the first paint.
  const once = () => { if (!scanned) { scanned = true; idle(scan) } }
  if (document.readyState === 'complete') once()
  else addEventListener('load', once, { once: true })
})()
