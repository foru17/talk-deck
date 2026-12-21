import { esc } from '/engine/shared.js';
import { icon } from '/engine/icons.js';

const reveal = ({ step }) => step ? ` data-s="${esc(step)}"` : '';
const image = (src, alt = '') => `<img src="${esc(src)}" alt="${esc(alt)}">`;
const mark = ({ logo, name }) => `<span class="ico">${logo ? image(logo) : esc(Array.from(name)[0])}</span>`;
const poster = (d) => d.poster ? ` poster="${esc(d.poster)}"` : '';
const phone = (item) => `
  <figure class="d-phone"${reveal(item)}>
    <div class="d-phone-body">${image(item.src, item.alt || item.label)}</div>
    <figcaption>${esc(item.label)}</figcaption>
  </figure>`;
const vid = (d) => `
  <figure class="d-video">
    <div class="box-top"><span class="dots"><i></i><i></i><i></i></span>${esc(d.label)}
      <button class="snd" data-sound title="打开 / 关闭声音">${icon('volumeOff')}<span>静音</span></button>
    </div>
    <div class="d-video-media"><video src="${esc(d.src)}"${poster(d)} muted loop playsinline preload="none"${d.playAt != null ? ` data-play-at="${esc(d.playAt)}"` : ''}></video></div>
  </figure>`;

function link({ href, label, step }) {
  if (!/^(https?:\/\/|#|mailto:)/i.test(href)) return '';
  return `<a href="${esc(href)}"${reveal({ step })}>${esc(label || href)} ${icon('arrowUpRight')}</a>`;
}

export const layouts = {
  opener: ({ data: d }) => `
    <figure class="d-opener">
      <video data-opener src="${esc(d.src)}"${poster(d)} playsinline preload="none"></video>
      <button class="d-opener-skip" data-opener-skip type="button">跳过 ${icon('chevR')}</button>
      <button class="d-opener-play" data-opener-play type="button">${icon('play')}<span><b>${esc(d.label)}</b><small>${esc(d.hint)}</small></span></button>
      ${d.caption ? `<figcaption${reveal(d)}>${esc(d.caption)}</figcaption>` : ''}
    </figure>`,

  cover: ({ data: d }) => `
    <div class="cover">
      <div><p class="eyebrow">${esc(d.event)}</p>
        <h1>${esc(d.headline)}<span class="grad-text">${esc(d.highlight)}</span></h1>
        <p class="lead"${reveal(d)}>${esc(d.subtitle)}</p>
        <div class="byline">${d.avatar ? image(d.avatar) : ''}<b>${esc(d.speaker)}</b>${esc(d.role)}</div>
      </div>
      ${d.image ? `<figure>${image(d.image, d.alt)}</figure>` : ''}
    </div>`,

  end: ({ data: d }) => `
    <div class="end">
      <div><h2>${esc(d.headline)}<span class="grad-text">${esc(d.highlight)}</span></h2>
        <p class="lead"${reveal(d)}>${esc(d.text)}</p>
        <div class="links">${(d.links || []).map(link).join('')}</div>
      </div>
      ${d.qr ? `<figure class="qr">${image(d.qr, d.qrLabel)}<figcaption>${esc(d.qrLabel)}</figcaption></figure>` : ''}
    </div>`,

  profile: ({ data: d }) => `
    <div class="split profile">
      <div>${image(d.avatar)}<h3>${esc(d.name)}</h3><p class="lead"${reveal(d)}>${esc(d.bio)}</p></div>
      <ul class="card">${d.platforms.map(p => `
        <li${reveal(p)}>${mark(p)}${esc(p.name)}<b>${esc(p.value)}</b><small>${esc(p.unit)}</small></li>`).join('')}</ul>
    </div>`,

  statement: ({ data: d }) => `
    <div class="statement">
      <blockquote${reveal(d)}>${esc(d.quote)}<span class="grad-text">${esc(d.highlight)}</span></blockquote>
      <ol>${(d.points || []).map((p, i) => `<li${reveal(p)}><b>${String(i + 1).padStart(2, '0')}</b>${esc(p.text)}</li>`).join('')}</ol>
    </div>`,

  logoWall: ({ data: d }) => `
    <ul class="wall"${reveal(d)}>${d.items.map(p => `
      <li class="card"${reveal(p)}>${mark(p)}<b>${esc(p.name)}</b><small>${esc(p.text)}</small></li>`).join('')}</ul>`,

  peopleCards: ({ data: d }) => `
    <div class="row people"${reveal(d)}>${d.items.map(p => `
      <article class="card"${reveal(p)}><header>${image(p.avatar)}<h3>${esc(p.name)}</h3></header>
        <p>${esc(p.text)}</p>${image(p.image, p.alt)}</article>`).join('')}</div>`,

  compare: ({ data: d }) => `
    <div class="row compare"${reveal(d)}>${[d.before, d.after].map((p, i) => `
      ${i ? icon('arrowRight') : ''}
      <figure class="card"${reveal(p)}>${image(p.src, p.alt || p.label)}
        <figcaption><b>${esc(p.label)}</b>${esc(p.text)}</figcaption></figure>`).join('')}</div>`,

  carousel3d: ({ data: d }) => `
    <div class="carousel"${reveal(d)}>
      ${d.items.map((p, i) => `<figure style="--i:${i};--count:${d.items.length}"${reveal(p)}>
        ${image(p.src, p.alt || p.label)}<figcaption>${esc(p.label)}</figcaption></figure>`).join('')}
    </div>`,

  rounds: ({ data: d }) => `
    <div class="row rounds"${reveal(d)}>${d.items.map(p => `
      <figure class="card${p.selected ? ' picked' : ''}"${reveal(p)}>
        ${image(p.src, p.alt || p.label)}
        <figcaption><b>${esc(p.label)}${p.selected ? icon('check') : ''}</b>${esc(p.text)}</figcaption>
      </figure>`).join('')}</div>`,

  phoneShots: ({ data: d }) => `<div class="row phones"${reveal(d)}>${d.items.map(phone).join('')}</div>`,

  videoStage: ({ data: d }) => `
    <div class="split video-stage">${vid(d)}
      <div${reveal(d)}><h3>${esc(d.heading)}</h3><p>${esc(d.text)}</p></div>
    </div>`,

  pipeline: ({ data: d }) => `
    <div class="split pipeline">
      <p class="lead"${reveal(d)}>${esc(d.text)}</p>
      <ol>${d.items.map((p, i) => `
        <li${reveal(p)}><span class="ico">${i + 1}</span><div><b>${esc(p.label)}</b><p>${esc(p.text)}</p></div></li>`).join('')}</ol>
    </div>`,

  barStats: ({ data: d }) => `
    <div class="split stats">
      <div${reveal(d)}><b class="grad-text">${esc(d.value)}</b><p>${esc(d.label)}</p></div>
      <ul>${d.items.map(p => `<li${reveal(p)}>${esc(p.label)}<b>${esc(p.value)}</b>
        <div><i style="width:${Math.max(0, Math.min(100, Number(p.percent) || 0))}%"></i></div></li>`).join('')}</ul>
    </div>`,

  checklist: ({ data: d }) => `
    <ul class="checklist"${reveal(d)}>${d.items.map(p => `
      <li${reveal(p)}><span class="ico">${icon('check')}</span><b>${esc(p.label)}</b>${esc(p.text)}</li>`).join('')}</ul>`,
};
