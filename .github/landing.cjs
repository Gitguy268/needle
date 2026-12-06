// Builds a one-page project site from README.md. Usage: node .github/landing.cjs <outdir> [Owner/repo] [branch]
// Hero (title, tagline, screenshot, install command) comes from the README's opening block;
// the rest of the README follows with a table of contents. Page effects come from .github/fx/
// (a copy of glassform/fx) and are copied next to index.html. Needs `marked`.
const fs = require('node:fs');
const path = require('node:path');
const { marked } = require('marked');

const out = process.argv[2] || '_landing';
const slugRepo = process.argv[3] || process.env.GITHUB_REPOSITORY || 'Gitguy268/' + path.basename(process.cwd());
const branch = process.argv[4] || process.env.GITHUB_REF_NAME || 'main';
const repoUrl = `https://github.com/${slugRepo}`;
const raw = `https://raw.githubusercontent.com/${slugRepo}/${branch}/`;
const blob = `${repoUrl}/blob/${branch}/`;
const md = fs.readFileSync('README.md', 'utf8');

const seen = new Map();
const slug = (s) => {
  const base = s.replace(/<[^>]+>/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
  const n = seen.get(base) || 0;
  seen.set(base, n + 1);
  return n ? `${base}-${n}` : base;
};
const toc = [];
marked.use({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const id = slug(text);
      if (depth === 2) toc.push({ id, text: text.replace(/<[^>]+>/g, '') });
      return `<h${depth} id="${id}">${text}</h${depth}>\n`;
    },
  },
});

const absolutize = (html) =>
  html
    .replace(/\b(src|srcset)="(?!https?:|data:|#|\/\/)\.?\/?([^"]+)"/g, (_, a, p) => `${a}="${raw}${p}"`)
    .replace(/\bhref="(?!https?:|mailto:|#|\/\/)\.?\/?([^"]+)"/g, (_, p) => `href="${blob}${p}"`);
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const isBadge = (img) => /shields\.io|badge\.svg|\/badge\b/i.test(img);

// The opening <div align="center"> block (title, tagline, nav links, badges, screenshot) becomes the hero.
let headMd = '', restMd = md;
const opening = md.match(/^\s*<div align="center">([\s\S]*?)<\/div>\s*/i);
if (opening) { headMd = opening[1]; restMd = md.slice(opening[0].length); }
const headHtml = absolutize(marked.parse(headMd));
let body = absolutize(marked.parse(restMd));

// First level-1 heading, markdown or HTML (via the lexer, so a "# comment" in a code block never wins).
const firstH1 = (src) => {
  for (const t of marked.lexer(src)) {
    if (t.type === 'heading' && t.depth === 1) return t.text;
    const m = t.type === 'html' && t.raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (m) return m[1];
  }
  return '';
};
const title = text(firstH1(headMd || md)) || path.basename(slugRepo);
if (!opening) body = body.replace(/<h1[^>]*>[\s\S]*?<\/h1>\s*/i, ''); // the hero shows it

// Tagline: the first paragraph that is prose, not a row of links or badges.
const paras = [...(headHtml + body).matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
const prose = paras.find((p) => !/<img/i.test(p) && text(p.replace(/<a [^>]*>[\s\S]*?<\/a>/g, '')).replace(/[·|•\s]/g, '').length > 20) || '';
const lede = text(prose);

// Hero picture: the first image that is not a badge, from the opening block (or the body).
const firstPicture = (html) => [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]).find((i) => !isBadge(i)) || '';
const headImg = firstPicture(headHtml);
const heroImg = headImg || firstPicture(body);
const heroSrc = (heroImg.match(/\ssrc="([^"]+)"/) || [])[1] || '';
const heroAlt = (heroImg.match(/\salt="([^"]*)"/) || [, title])[1];
if (heroImg && !headImg) body = body.replace(heroImg, ''); // shown in the hero already

// Install command: the first code block after a heading about installing or starting.
let install = '';
let installDepth = 0; // depth of the matching heading; its subheadings (### Homebrew) still count
for (const t of marked.lexer(md)) {
  if (t.type === 'heading' && (!installDepth || t.depth <= installDepth))
    installDepth = /install|quick ?start|get started|^start|run it/i.test(t.text) ? t.depth : 0;
  else if (installDepth && t.type === 'code' && /^(sh|bash|shell|zsh|console)?$/.test(t.lang || '')) {
    install = t.text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).slice(0, 3).join('\n');
    break;
  }
}

// One palette per project, picked from the repo name so each page looks a little different.
const PALETTES = [
  ['#0b132b', '#1c2541', '#3a506b', '#5bc0be'], ['#1a0b2e', '#3c1361', '#7b2cbf', '#e0aaff'],
  ['#0f1a12', '#1f3d2b', '#2d6a4f', '#95d5b2'], ['#2b0f0e', '#5c1a1b', '#a4243b', '#f4a259'],
  ['#0d1b2a', '#1b263b', '#415a77', '#e0a458'], ['#111111', '#2b2d42', '#8d99ae', '#ef233c'],
];
const hash = [...slugRepo.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pal = PALETTES[hash % PALETTES.length];

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${attr(title)}</title>
<meta name="description" content="${attr(lede.slice(0, 160))}">
<meta property="og:title" content="${attr(title)}">
<meta property="og:description" content="${attr(lede.slice(0, 200))}">
${heroSrc ? `<meta property="og:image" content="${attr(heroSrc)}">\n<link rel="preload" as="image" href="${attr(heroSrc)}" fetchpriority="high">` : ''}
<meta name="theme-color" content="${pal[0]}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='${pal[0]}'/><text x='16' y='23' font-family='Georgia,serif' font-size='20' text-anchor='middle' fill='${pal[3]}'>${attr(title[0] || '·')}</text></svg>`)}">
<link rel="stylesheet" href="fx/fx.css">
<script src="fx/fx.js" defer></script>
<script src="fx/shader-hero.js" defer></script>
<style>
:root { color-scheme: light dark; --bg:#fbfaf7; --fg:#1d1f22; --muted:#5b6169; --line:#dcdad3; --code:#f1efe9; --link:#0b57d0; --accent:${pal[3]};
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
@media (prefers-color-scheme: dark) { :root { --bg:#0e0f11; --fg:#e8e6e1; --muted:#a2a7ae; --line:#2c2f34; --code:#17191c; --link:#8ab4f8; } }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 24px; }
body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.65 var(--sans); }
a { color:var(--link); text-underline-offset:3px; }
.skip { position:absolute; left:-999px; } .skip:focus { left:16px; top:16px; z-index:10; background:var(--bg); padding:8px 12px; }
.hero { color:#fff; --fx-fallback: linear-gradient(155deg, ${pal[0]} 0%, ${pal[1]} 45%, ${pal[2]} 100%); }
.hero-in { max-width:1180px; margin:0 auto; padding:20px 20px 56px; display:grid; gap:40px; grid-template-columns:minmax(0,1fr); }
.top { display:flex; justify-content:space-between; align-items:center; gap:16px; font:13px/1.4 var(--mono); }
.top a { color:#fff; } .top .owner { opacity:.8; }
.kicker { font:12px/1.4 var(--mono); letter-spacing:.08em; text-transform:uppercase; opacity:.85; margin:0 0 14px; }
.hero h1 { font:600 clamp(2.8rem,8vw,6rem)/.95 var(--serif); letter-spacing:-.03em; margin:0 0 20px; text-wrap:balance; }
.lede { font-size:clamp(1.05rem,1.6vw,1.3rem); line-height:1.5; max-width:34em; margin:0; opacity:.92; text-wrap:pretty; }
.ctas { display:flex; flex-wrap:wrap; gap:12px 18px; align-items:center; margin-top:28px; }
.btn { display:inline-flex; align-items:center; gap:8px; padding:12px 20px; border-radius:999px; font-weight:650; text-decoration:none; min-height:44px; }
.btn.primary { background:#fff; color:${pal[0]}; } .btn.ghost { color:#fff; border:1px solid rgb(255 255 255 / .45); }
.install { margin-top:24px; display:flex; align-items:stretch; max-width:640px; background:rgb(0 0 0 / .35); border:1px solid rgb(255 255 255 / .18); border-radius:12px; backdrop-filter:blur(8px); }
.install pre { margin:0; padding:12px 16px; flex:1; overflow:auto; background:none; color:#fff; font:14px/1.5 var(--mono); }
.install button { border:0; border-left:1px solid rgb(255 255 255 / .18); background:none; color:#fff; font:13px var(--mono); padding:0 16px; cursor:pointer; min-width:72px; }
.shot { margin:0; border-radius:14px; overflow:hidden; box-shadow:0 30px 60px -20px rgb(0 0 0 / .55), 0 0 0 1px rgb(255 255 255 / .12); background:${pal[1]}; }
.shot img { display:block; width:100%; height:auto; aspect-ratio:16/10; object-fit:contain; } /* reserves space: no layout shift */
@media (min-width:980px) { .hero:not(.no-shot) .hero-in { grid-template-columns:minmax(0,5fr) minmax(0,6fr); align-items:center; padding-top:20px; } .top { grid-column:1 / -1; } }
.layout { max-width:1180px; margin:0 auto; padding:48px 20px 24px; display:grid; gap:40px; grid-template-columns:minmax(0,1fr); }
@media (min-width:980px) { .layout { grid-template-columns:200px minmax(0,1fr); } .toc { position:sticky; top:24px; align-self:start; } }
.toc { font-size:14px; } .toc p { font:12px var(--mono); color:var(--muted); text-transform:uppercase; letter-spacing:.08em; margin:0 0 8px; }
.toc ol { list-style:none; margin:0; padding:0; display:flex; flex-wrap:wrap; gap:4px 14px; } @media (min-width:980px) { .toc ol { display:block; } .toc li { margin:6px 0; } }
.toc a { color:var(--muted); text-decoration:none; } .toc a:hover { color:var(--fg); }
.readme { max-width:820px; overflow-wrap:break-word; }
.readme h2 { font:600 clamp(1.6rem,3vw,2.1rem)/1.15 var(--serif); letter-spacing:-.01em; margin:2.2em 0 .6em; padding-top:.6em; border-top:1px solid var(--line); }
.readme h3 { font-size:1.3rem; margin:1.8em 0 .5em; }
.readme img { max-width:100%; height:auto; border-radius:8px; }
.readme pre { background:var(--code); padding:14px 16px; border-radius:10px; overflow:auto; }
.readme code { background:var(--code); padding:.15em .35em; border-radius:4px; font:.88em var(--mono); }
.readme pre code { background:none; padding:0; }
.readme table { display:block; overflow:auto; border-collapse:collapse; font-size:15px; }
.readme th, .readme td { border-bottom:1px solid var(--line); padding:8px 14px 8px 0; text-align:left; vertical-align:top; }
.readme blockquote { margin:16px 0; padding:2px 16px; border-left:3px solid var(--accent); color:var(--muted); }
.readme summary { cursor:pointer; font-weight:600; }
.end { max-width:1180px; margin:48px auto 0; padding:0 20px; }
.cta { background:${pal[0]}; color:#fff; border-radius:20px; padding:clamp(28px,5vw,56px); display:grid; gap:16px; justify-items:start; }
.cta h2 { font:600 clamp(1.8rem,4vw,3rem)/1.05 var(--serif); margin:0; max-width:16em; }
.cta p { margin:0; opacity:.85; max-width:36em; }
footer { max-width:1180px; margin:0 auto; padding:32px 20px 0; color:var(--muted); font-size:14px; }
footer nav { display:flex; flex-wrap:wrap; gap:8px 20px; } footer a { color:inherit; }
footer .fx-footer-word { font-family:var(--serif); font-weight:600; color:var(--accent); margin-top:24px; }
</style>
</head>
<body class="fx-grain-page">
<a class="skip" href="#readme">Skip to the docs</a>
<header class="hero${heroSrc ? '' : ' no-shot'}" data-fx-shader="mesh" data-colors="${pal.join(',')}" data-speed="0.25">
  <div class="hero-in">
    <nav class="top" aria-label="Project"><span class="owner">${attr(slugRepo.split('/')[0])} /</span><span style="margin-right:auto">${attr(title)}</span><a href="${repoUrl}">GitHub</a><a href="${repoUrl}/releases">Releases</a></nav>
    <div>
      <p class="kicker" data-fx-scramble="700">Open source · ${attr(slugRepo)}</p>
      <h1 data-fx-words>${attr(title)}</h1>
      ${lede ? `<p class="lede">${attr(lede)}</p>` : ''}
      <div class="ctas"><a class="btn primary fx-press" href="${repoUrl}">View on GitHub <span aria-hidden="true">↗</span></a>${toc.length ? `<a class="btn ghost fx-press" href="#${toc[0].id}">Read the docs <span aria-hidden="true">↓</span></a>` : ''}</div>
      ${install ? `<div class="install"><pre><code>${attr(install)}</code></pre><button type="button" data-copy aria-label="Copy the install command">Copy</button></div>` : ''}
    </div>
    ${heroSrc ? `<figure class="shot fx-rise"><img src="${attr(heroSrc)}" alt="${attr(heroAlt)}" fetchpriority="high"></figure>` : ''}
  </div>
</header>
<div class="layout">
  ${toc.length ? `<nav class="toc" aria-label="On this page"><p>On this page</p><ol>${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join('')}</ol></nav>` : '<span></span>'}
  <main id="readme" class="readme">
${body.replace(/<img\b(?![^>]*\sloading=)/gi, '<img loading="lazy" decoding="async"')}
  </main>
</div>
<section class="end" aria-labelledby="cta-h"><div class="cta fx-rise">
  <h2 id="cta-h">Found a bug, or want a feature?</h2>
  <p>${attr(title)} is open source. Issues and pull requests are welcome.</p>
  <div class="ctas" style="margin-top:6px"><a class="btn primary fx-press" href="${repoUrl}/issues/new">Open an issue</a><a class="btn ghost fx-press" href="${repoUrl}">Star on GitHub <span aria-hidden="true">↗</span></a></div>
</div></section>
<footer>
  <nav aria-label="More"><a href="${repoUrl}">Source</a><a href="${repoUrl}/releases">Releases</a><a href="${repoUrl}/issues">Issues</a><a href="https://gitguy268.github.io/">More projects by Gitguy268</a></nav>
  <div class="fx-footer-word" aria-hidden="true">${attr(title)}</div>
</footer>
<script>
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  navigator.clipboard?.writeText(b.previousElementSibling.textContent).then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1500); }, () => {});
});
</script>
</body>
</html>
`;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), page);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
// Copy the effects kit next to the page.
const fxSrc = path.join('.github', 'fx');
if (fs.existsSync(fxSrc)) fs.cpSync(fxSrc, path.join(out, 'fx'), { recursive: true });
else console.warn('landing: .github/fx missing, page will render without effects');
