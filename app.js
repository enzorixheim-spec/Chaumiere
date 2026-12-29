'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const pl = (n, s, p = s + 's') => `${n.toLocaleString('fr-FR')} ${n > 1 ? p : s}`;

/* ═════════ Rangement des données (IndexedDB) ═════════ */
let base, livres = new Map();
const ouvrir = () => new Promise((ok, ko) => {
  const r = indexedDB.open('chaumiere', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('livres', {keyPath:'id'});
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const ecrire = f => new Promise((ok, ko) => {
  const t = base.transaction('livres', 'readwrite'); f(t.objectStore('livres'));
  t.oncomplete = ok; t.onerror = t.onabort = () => ko(t.error);
});
const reglages = {
  lire(k, d) { try { return JSON.parse(localStorage.getItem('ch-' + k)) ?? d; } catch { return d; } },
  poser(k, v) { try { localStorage.setItem('ch-' + k, JSON.stringify(v)); } catch {} }
};
async function ranger(l) {
  l.maj = Date.now();
  try { await ecrire(s => s.put(l)); livres.set(l.id, l); return true; }
  catch (e) { toast('Oups, ce livre n’a pas pu être enregistré. Le téléphone est peut-être plein.'); return false; }
}
async function retirer(l) { await ecrire(s => s.delete(l.id)); livres.delete(l.id); }
const nouveau = (o = {}) => ({id: crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2), isbns:[], titre:'', auteur:'', editeur:'', annee:'', pages:0, collection:'', ark:'', couv:'', lieu:'', etat:'', prete:'', note:'', ex:1, envie:false, attente:false, ajoute:Date.now(), ...o});
const possedes = () => [...livres.values()].filter(l => !l.envie);

/* ═════════ ISBN et comparaison des titres ═════════ */
function isbn13(s) {
  s = String(s || '').replace(/[\s\-.]/g, '').toUpperCase();
  const cle = d => (10 - [...d].reduce((a, c, i) => a + c * (i % 2 ? 3 : 1), 0) % 10) % 10;
  if (/^97[89]\d{10}$/.test(s)) return cle(s.slice(0, 12)) === +s[12] ? s : '';
  if (/^\d{9}[\dX]$/.test(s)) {
    if ([...s].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11) return '';
    const d = '978' + s.slice(0, 9); return d + cle(d);
  }
  return '';
}
const plat = s => String(s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const VIDES = new Set('le la les l un une des de du d et a au aux en the of and an tome t vol volume livre roman romans poche integrale edition'.split(' '));
const romain = r => { let n = 0, p = 0; for (const c of [...r].reverse()) { const v = {i:1,v:5,x:10}[c]; n += v < p ? -v : v; p = Math.max(p, v); } return n; };
function tome(t) {
  const s = String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const m = s.match(/\b(?:tome|vol(?:ume)?|livre|partie|t)\b\.?\s*(\d{1,3}|[ivx]+)\b/) || s.match(/[.,;(#°]\s*(\d{1,3})\s*(?=[,.:;)\-–]|$)/) || s.match(/\s(\d{1,3})$/);
  return m ? (/\d/.test(m[1]) ? +m[1] : romain(m[1])) : null;
}
function mots(t) {
  const n = tome(t), w = plat(t).replace(/\b(tome|vol|volume|t|livre|partie)\s+[ivx]+\b/g, ' ').split(' ').filter(x => x && !VIDES.has(x) && +x !== n);
  return new Set(w.length ? w : plat(t).split(' ').filter(Boolean));
}
const memes = (a, b) => a.size > 0 && a.size === b.size && [...a].every(x => b.has(x));
function empreinte(l) {
  if (l._cle !== l.titre + '|' + l.auteur) Object.defineProperties(l, {
    _cle:{value:l.titre + '|' + l.auteur, writable:true, configurable:true}, _m:{value:mots(l.titre), configurable:true},
    _p:{value:mots(l.titre.split(/\s*[:(–—]|\s-\s|\.\s/)[0]), configurable:true}, _t:{value:tome(l.titre), configurable:true},
    _a:{value:new Set(plat(l.auteur).split(' ').filter(x => x.length > 2)), configurable:true}});
  return l;
}
function ressemble(a, b) {
  if (!a.titre || !b.titre) return false;
  empreinte(a); empreinte(b);
  if (a._t !== null && b._t !== null && a._t !== b._t) return false;
  let c = 0; for (const x of a._m) if (b._m.has(x)) c++;
  const score = 2 * c / (a._m.size + b._m.size);
  if (!a._a.size || !b._a.size) return score >= .95;
  if (![...a._a].some(x => b._a.has(x))) return false;
  return score >= .75 || memes(a._p, b._p) || memes(a._m, b._p) || memes(a._p, b._m);
}
const parIsbn = (i, envie = false) => [...livres.values()].find(l => l.envie === envie && l.isbns.includes(i));
const jumeaux = l => possedes().filter(x => x.id !== l.id && ressemble(l, x));
function chercher(q, liste) {
  const m = plat(q).split(' ').filter(Boolean), i = isbn13(q);
  return liste.filter(l => i ? l.isbns.includes(i) : m.every(w => plat([l.titre, l.auteur, l.collection, l.lieu, l.prete].join(' ')).includes(w)));
}

/* ═════════ Catalogues en ligne ═════════ */
async function appel(u) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
  try { const r = await fetch(u, {signal:c.signal}); if (!r.ok) throw Error(r.status); return await r.text(); } finally { clearTimeout(t); }
}
const nom = s => { // « Saint-Exupéry, Antoine de (1900-1944). Auteur du texte » → « Antoine de Saint-Exupéry »
  s = s.replace(/\s*\([^)]*\)/g, '').replace(/\.\s+[A-ZÀ-Ý][^.]{4,}$/, '').trim();
  const [n, p] = s.split(/,\s*/); return p ? `${p}${/['’]$/.test(p) ? '' : ' '}${n}` : n;
};
function lireBnf(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  if (d.querySelector('parsererror')) throw Error('xml');
  return [...d.getElementsByTagNameNS('*', 'dc')].map(r => {
    const v = n => [...r.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', n)].map(x => x.textContent.trim());
    const ids = v('identifier'), cr = v('creator'), desc = v('description');
    const bons = cr.filter(c => /auteur|scénar|dessin|illustr/i.test(c.split(')').pop()));
    let titre = (v('title')[0] || '').replace(/\s*\[[^\]]*\]/g, '').split(/\s+\/\s+/)[0].replace(/\s+([.,])/g, '$1').trim();
    return {titre: titre.charAt(0).toUpperCase() + titre.slice(1), auteur: [...new Set((bons.length ? bons : cr).map(nom))].slice(0, 2).join(', '),
      editeur: (v('publisher')[0] || '').replace(/\s*\([^)]*\)\s*$/, ''), annee: ((v('date')[0] || '').match(/\d{4}/) || [''])[0],
      pages: +((v('format').join(' ').match(/(\d+)\s*p\b/) || [])[1] || 0), collection: (desc.find(x => /^Collection/.test(x)) || '').replace(/^Collection\s*:\s*/, '').replace(/\s*;.*$/, ''),
      ark: (ids.join(' ').match(/ark:\/12148\/cb\w+/) || [''])[0], isbns: [...new Set(ids.map(x => isbn13(x.replace(/^\D*?(?=[\d])/, '').split(' ')[0])).filter(Boolean))]};
  }).filter(l => l.titre);
}
const BNF = 'https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=';
const bnf = (q, n) => appel(BNF + n + '&query=' + encodeURIComponent(q)).then(lireBnf);
const olIsbn = i => appel(`https://openlibrary.org/api/books?bibkeys=ISBN:${i}&format=json&jscmd=data`).then(t => {
  const b = Object.values(JSON.parse(t))[0]; if (!b) return null;
  return {titre: [b.title, b.subtitle].filter(Boolean).join(' : '), auteur: (b.authors || []).slice(0, 2).map(a => a.name).join(', '), editeur: b.publishers?.[0]?.name || '',
    annee: ((b.publish_date || '').match(/\d{4}/) || [''])[0], pages: b.number_of_pages || 0, couv: b.cover?.medium || '', isbns:[i]};
});
/* renvoie {livre} trouvé, {vide} inconnu partout, ou {panne} si le réseau manque */
async function identifier(i) {
  if (!navigator.onLine) return {panne:true};
  const [a, b] = await Promise.allSettled([bnf(`bib.fuzzyISBN all "${i}"`, 1).then(r => r[0]), olIsbn(i)]);
  const x = a.value, y = b.value;
  if (x || y) return {livre: {...(y || {}), ...Object.fromEntries(Object.entries(x || {}).filter(([, v]) => v)), isbns:[i]}};
  return a.status === 'rejected' ? {panne:true} : {vide:true};
}
async function chercherEnLigne(q) {
  const i = isbn13(q);
  if (i) { const r = await identifier(i); if (r.panne) throw Error('panne'); return r.livre ? [r.livre] : []; }
  const m = plat(q).split(' ').filter(w => w && (w.length > 1 || /\d/.test(w)));
  if (!m.length) return [];
  let r = [], panne;
  try { r = await bnf(`bib.anywhere all "${m.join(' ')}" and bib.doctype any "a"`, 25); } catch (e) { panne = e; }
  if (r.length < 3) try {
    const o = JSON.parse(await appel('https://openlibrary.org/search.json?limit=10&fields=title,author_name,cover_i,first_publish_year&q=' + encodeURIComponent(q)));
    r.push(...o.docs.map(d => ({titre:d.title, auteur:(d.author_name || []).slice(0, 2).join(', '), annee:String(d.first_publish_year || ''), couv: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', isbns:[]}))); panne = 0;
  } catch (e) { if (panne) throw e; }
  if (panne && !r.length) throw panne;
  const vus = new Set(); return r.filter(l => { const k = plat(l.titre + l.auteur + l.editeur); return !vus.has(k) && vus.add(k); }).slice(0, 15);
}
/* complète un par un les livres scannés sans réseau */
let enFile = false;
async function completer() {
  if (enFile || !navigator.onLine) return; enFile = true;
  for (const l of [...livres.values()].filter(l => l.attente && l.isbns[0])) {
    const r = await identifier(l.isbns[0]); if (r.panne) break;
    if (!livres.has(l.id)) continue;
    if (r.livre && !l.titre) Object.assign(l, r.livre, {isbns:l.isbns}); l.attente = false; await ranger(l); rafraichir(); majFil(l);
  }
  enFile = false;
}

/* ═════════ Dessins de livres ═════════ */
const TOILES = [['#7d2e2a','#f3d9a0'],['#2f5a45','#f0dfa8'],['#35506f','#f1deb0'],['#c08a35','#38220f'],['#5c3a5e','#f3d7c0'],['#8a5a38','#fbe9c2'],['#4d7072','#fdf0cf'],['#a14f3a','#fdebc8'],['#e3cfa0','#5a3218'],['#6e7c3c','#fdf3cd'],['#33364f','#e9c778'],['#b8738a','#fff2e0']];
const hache = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const toile = l => { const [t, i] = TOILES[hache(l.auteur || l.titre || l.id) % 12]; return `--t:${t};--i:${i}`; };
const titreDe = l => l.titre || (l.attente ? 'En attente de réseau' : 'Titre à compléter');
const sources = l => [l.couv, l.ark && `https://catalogue.bnf.fr/couverture?appName=NE&idArk=${l.ark}&couverture=1`, l.isbns?.[0] && `https://covers.openlibrary.org/b/isbn/${l.isbns[0]}-M.jpg?default=false`].filter(u => /^https:\/\//.test(u || ''));
const couv = l => { const s = sources(l); return `<span class="couv" style="${toile(l)}"><span>${esc(titreDe(l))}</span>${s.length ? `<img loading="lazy" decoding="async" alt="" src="${esc(s[0])}" data-s="${esc(JSON.stringify(s.slice(1)))}">` : ''}</span>`; };
document.addEventListener('error', e => { // couverture introuvable : source suivante, sinon la reliure dessinée
  const i = e.target; if (i.tagName !== 'IMG' || !i.dataset.s) return;
  if (navigator.onLine && self.caches) caches.open('couvertures').then(c => c.delete(i.src)).catch(() => {});
  const s = JSON.parse(i.dataset.s); if (s.length) { i.dataset.s = JSON.stringify(s.slice(1)); i.src = s[0]; } else i.remove();
}, true);
document.addEventListener('load', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.s && i.naturalWidth < 20) i.remove(); }, true);
const dos = l => { const h = hache(l.id), H = 116 + h % 37, W = Math.min(50, Math.max(34, l.pages ? 28 + l.pages / 22 : 34 + h % 12));
  return `<button class="dos o${h % 4}" data-id="${l.id}" style="${toile(l)};--h:${H}px;--w:${W | 0}px" aria-label="${esc(titreDe(l) + (l.auteur ? ', ' + l.auteur : ''))}"><span>${esc(titreDe(l))}</span></button>`; };
const BIBELOTS = [
  '<path d="M16 62V34h10v28z" fill="#fbeed3"/><path d="M16 38q-3 8 0 10M26 36q3 6 1 12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M21 34v-5" stroke="#333" stroke-width="1.500"/><path d="M21 14q7 9 0 15-7-6 0-15z" fill="#ffd36b"/><circle cx="21" cy="22" r="14" fill="#ffc65c" opacity=".22"/><path d="M10 60h22l-3 4H13z" fill="#c9953c"/>',
  '<path d="M11 44h20l-3 20H14z" fill="#b5613b"/><path d="M9 42h24v6H9z" fill="#cf7a50"/><path d="M21 42q-2-14-12-18M21 42q0-20 2-30M21 42q3-14 12-20" stroke="#6b9a57" stroke-width="2.500" fill="none"/><g fill="#7fb268"><ellipse cx="9" cy="24" rx="6" ry="4"/><ellipse cx="23" cy="12" rx="4.500" ry="6"/><ellipse cx="33" cy="21" rx="6" ry="4"/><ellipse cx="14" cy="32" rx="5" ry="3"/><ellipse cx="28" cy="31" rx="5" ry="3"/></g>',
  '<path d="M16 18h10v12q11 6 11 19 0 15-16 15T5 49q0-13 11-19z" fill="#cfe6df" opacity=".55"/><path d="M7 46q14-6 28 0 2 16-14 16T7 46z" fill="#9b6cc0"/><circle cx="16" cy="52" r="2" fill="#e8d2ff"/><circle cx="24" cy="56" r="1.500" fill="#e8d2ff"/><circle cx="25" cy="49" r="1.500" fill="#e8d2ff"/><path d="M15 12h12v7H15z" fill="#a4713f"/>',
  '<path d="M6 64q-4-22 10-24h10q14 4 10 24z" fill="#d98a45"/><circle cx="21" cy="32" r="12" fill="#e59a52"/><path d="M10 27L9 13l9 7zM32 27l1-14-9 7z" fill="#e59a52"/><path d="M14 32q2.500 2.500 5 0M23 32q2.500 2.500 5 0" stroke="#3b2418" stroke-width="1.800" fill="none"/><path d="M20 36h3l-1.500 2z" fill="#a1463f"/><path d="M36 60q8-2 3-14" stroke="#d98a45" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M16 64q0-10 5-10t5 10z" fill="#fbeed3"/>',
  '<path d="M17 64q3-16 0-24h9q-3 10 1 24z" fill="#f6e6c5"/><path d="M3 42q2-24 18-24t18 24q-18 6-36 0z" fill="#c9402f"/><g fill="#fbeed3"><circle cx="13" cy="33" r="3.500"/><circle cx="25" cy="26" r="3"/><circle cx="31" cy="37" r="3"/></g>'];
const bibelot = n => `<svg class="bibelot" viewBox="0 0 42 64" aria-hidden="true">${BIBELOTS[n % 5]}</svg>`;
const ligne = (l, extra = '') => `<button class="ligne" data-id="${l.id}">${couv(l)}<div><b>${esc(titreDe(l))}</b><small>${esc([l.auteur, l.lieu].filter(Boolean).join(' · ') || l.isbns[0] || '')}</small>${l.prete ? `<em>Prêté à ${esc(l.prete)}</em>` : ''}${extra}</div></button>`;

/* ═════════ Maison ═════════ */
const HOTES = [[10,'des champignons vont pousser devant la porte'],[25,'deux lanternes vont s’allumer sur le chemin'],[50,'un chat viendra s’installer'],[100,'le jardin va fleurir'],[200,'une chouette se posera dans l’arbre'],[350,'un renard viendra dormir au jardin'],[500,'une tour va pousser à côté du toit'],[1000,'un petit dragon viendra garder les livres']];
const momentDuJour = () => { const c = reglages.lire('moment', 'auto'); if (c !== 'auto') return c; const h = new Date().getHours(); return h >= 8 && h < 17 ? 'jour' : h >= 6 && h < 21 ? 'soir' : 'nuit'; };
const installee = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function maison() {
  const p = possedes(), n = p.length, prenom = reglages.lire('prenom', ''), m = momentDuJour();
  $('#scene').dataset.m = m;
  const vus = reglages.lire('hotes', 0);
  $$('.hote').forEach(g => { const s = +g.dataset.seuil; g.classList.toggle('la', n >= s); g.classList.toggle('neuf', n >= s && s > vus); });
  const atteint = HOTES.filter(h => n >= h[0]).pop()?.[0] || 0; if (vue === 'maison' && atteint !== vus) reglages.poser('hotes', atteint);
  const h = new Date().getHours(), salut = (h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour') + (prenom ? ' ' + esc(prenom) : '');
  $('#compte').innerHTML = n ? `${salut}, <b>${n.toLocaleString('fr-FR')}</b> ${n > 1 ? 'livres dorment' : 'livre dort'} ici` : `${salut}, la chaumière attend son premier livre`;
  const suiv = HOTES.find(x => n < x[0]), prec = HOTES.filter(x => n >= x[0]).pop()?.[0] || 0;
  $('#jalon').innerHTML = suiv ? `<div class="jauge"><i style="width:${Math.max(3, 100 * (n - prec) / (suiv[0] - prec))}%"></i></div>Encore ${pl(suiv[0] - n, 'livre')} et ${suiv[1]}.` : 'La chaumière est au complet, et le dragon veille.';
  const nonSauves = p.filter(l => l.ajoute > reglages.lire('sauve', 0)).length;
  $('#conseil').innerHTML = /iPhone|iPad/.test(navigator.userAgent) && !installee()
    ? `<div class="mot"><b>Avant de ranger ton premier livre</b>Installe la chaumière sur ton écran d’accueil : touche le bouton Partager de Safari, puis « Sur l’écran d’accueil », et ouvre-la ensuite depuis son icône. Les livres rangés ici, dans Safari, n’y apparaîtraient pas.</div>`
    : nonSauves >= 40 ? `<div class="mot"><b>${pl(nonSauves, 'livre')} à mettre à l’abri</b>Tes livres vivent uniquement sur ce téléphone. Une sauvegarde de temps en temps évite de tout recommencer.<button class="btn plein" data-sauve>Sauvegarder maintenant</button></div>` : '';
  const r = [...p].sort((a, b) => b.ajoute - a.ajoute).slice(0, 12);
  $('#recents').innerHTML = r.length ? `<h3>Derniers rangés</h3><div class="file">${r.map(l => `<button data-id="${l.id}" aria-label="${esc(titreDe(l))}">${couv(l)}</button>`).join('')}</div>` : '';
}

/* ═════════ Étagères ═════════ */
const FILTRES = {tous:['Tous', () => true], lire:['À lire', l => l.etat === 'lire'], cours:['En cours', l => l.etat === 'cours'], lu:['Lus', l => l.etat === 'lu'], prete:['Prêtés', l => l.prete], completer:['À compléter', l => !l.titre]};
let filtre = 'tous', suite = [], pose = 0;
const nomTri = l => { const a = (l.auteur || 'zzz').split(',')[0].trim().split(' '); return plat(a.pop() + ' ' + a.join(' ') + ' ' + l.titre); };
const titreTri = l => plat(l.titre || 'zzz').replace(/^(l|le|la|les|un|une|des|the) /, '');
function etageres() {
  const p = possedes(), q = $('#q').value.trim(), tri = reglages.lire('tri', 'auteur'), mode = reglages.lire('mode', 'dos');
  $('#filtres').innerHTML = Object.entries(FILTRES).map(([k, [n, f]]) => { const c = p.filter(f).length; return c || k === 'tous' || k === filtre ? `<button data-f="${k}" aria-pressed="${k === filtre}">${n}${k === 'tous' ? '' : ' ' + c}</button>` : ''; }).join('');
  suite = (q ? chercher(q, p) : p).filter(FILTRES[filtre][1]);
  const cle = new Map(suite.map(l => [l.id, tri === 'titre' ? titreTri(l) : nomTri(l)]));
  suite.sort(tri === 'recent' ? (a, b) => b.ajoute - a.ajoute : (a, b) => cle.get(a.id) < cle.get(b.id) ? -1 : 1);
  $('#nb').textContent = pl(suite.length, 'livre'); $('#tri').value = tri; $('#vue-mode').textContent = mode === 'dos' ? 'Voir en liste' : 'Voir les dos';
  $('#rayons').innerHTML = ''; $('#rayons').className = mode === 'dos' ? '' : 'liste'; pose = 0;
  if (!suite.length) $('#rayons').innerHTML = `<div class="vide"><svg viewBox="0 0 42 64">${BIBELOTS[3]}</svg><b>${p.length ? 'Rien sur cette étagère' : 'Les étagères sont vides'}</b>${p.length ? 'Essaie un autre mot ou un autre filtre.' : 'Touche le grand bouton doré, puis « À la maison », pour ranger tes premiers livres.'}</div>`;
  else poser();
}
function poser() {
  if (pose >= suite.length) return;
  if (reglages.lire('mode', 'dos') !== 'dos') { $('#rayons').insertAdjacentHTML('beforeend', suite.slice(pose, pose += 60).map(l => ligne(l)).join('')); return; }
  const large = $('#rayons').clientWidth + 32 - 20; let html = '', fait = 0;
  while (pose < suite.length && fait < 14) { // on remplit chaque planche jusqu'au bord
    let x = 0, r = '', n = Math.round(pose / 4) + fait, bib = (n + fait) % 2 === 0, k = 0;
    while (pose < suite.length) {
      const d = dos(suite[pose]), w = +d.match(/--w:(\d+)/)[1] + 1;
      if (bib && k === 3 + n % 3 && x + 48 <= large) { r += bibelot(n); x += 49; bib = false; }
      if (x + w > large) break; r += d; x += w; pose++; k++;
    }
    if (pose >= suite.length && x + 50 < large) r += bibelot(n + 1);
    html += `<div class="rayon-rangee">${r}</div>`; fait++;
  }
  $('#rayons').insertAdjacentHTML('beforeend', html);
}
new IntersectionObserver(e => { if (e[0].isIntersecting && vue === 'etageres') { poser(); } }, {rootMargin:'900px'}).observe($('#sentinelle'));
addEventListener('scroll', () => { if (vue === 'etageres' && innerHeight + scrollY > document.body.scrollHeight - 1000) poser(); }, {passive:true});
let largeur = innerWidth; addEventListener('resize', () => { if (innerWidth !== largeur) { largeur = innerWidth; if (vue === 'etageres') etageres(); } });

function envies() {
  const e = [...livres.values()].filter(l => l.envie).sort((a, b) => b.ajoute - a.ajoute);
  $('#liste-envies').innerHTML = e.length ? `<div class="liste">${e.map(l => ligne(l)).join('')}</div>` : `<div class="vide"><svg viewBox="0 0 42 64">${BIBELOTS[2]}</svg><b>Aucune envie pour l’instant</b>Quand un livre te tente en magasin, scanne-le et garde-le ici.</div>`;
}
function carnet() {
  const s = reglages.lire('sauve', 0), n = possedes().filter(l => l.ajoute > s).length;
  $('#etat-sauv').textContent = s ? `Dernière sauvegarde le ${new Date(s).toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'})}. ${n ? pl(n, 'livre ajouté', 'livres ajoutés') + ' depuis.' : 'Tout est à l’abri.'}` : 'Tes livres sont enregistrés sur ce téléphone et nulle part ailleurs. Garde une copie dans Fichiers ou envoie-la par mail.';
  $('#prenom').value = reglages.lire('prenom', ''); $('#moment').value = reglages.lire('moment', 'auto'); $('#son').checked = reglages.lire('son', true);
}

/* ═════════ Navigation ═════════ */
let vue = 'maison';
const VUES = {maison:[maison, '#2b4a36'], etageres:[etageres, '#553423'], envies:[envies, '#4a2f55'], carnet:[carnet, '#6b4229']};
function aller(v) {
  vue = v; $$('.vue').forEach(s => s.hidden = s.id !== 'v-' + v);
  document.documentElement.style.setProperty('--fond', VUES[v][1]);
  $$('#nav [data-vue]').forEach(b => b.dataset.vue === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0); VUES[v][0]();
}
const rafraichir = () => VUES[vue][0]();
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; ($('#feuille').open ? $('#feuille') : document.body).append(t); t.classList.add('la'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('la'), 2800); }

/* ═════════ Feuille (fiche, verdict, ajout) ═════════ */
const F = $('#feuille'), FI = $('#feuille-in');
let agir = {}, fermeture = null;
function feuille(html, actions = {}, auFermer = null) {
  FI.innerHTML = `<button class="rond x" data-a="fermer" aria-label="Fermer">${ic('croix')}</button>` + html; agir = actions; fermeture = auFermer; $('#toast').classList.remove('la'); FI.scrollTop = 0;
  if (!F.open) F.showModal();
}
const fermer = () => F.open && F.close();
F.addEventListener('close', () => { const f = fermeture; fermeture = null; f?.(); });
F.addEventListener('click', e => {
  if (e.target === F) return fermer();
  const b = e.target.closest('[data-a]'); if (b) { if (b.dataset.a === 'fermer') fermer(); else agir[b.dataset.a]?.(b); return; }
  const l = e.target.closest('[data-id]'); if (l && livres.has(l.dataset.id)) fiche(livres.get(l.dataset.id));
});
const infos = l => `<div class="fiche">${couv(l)}<div><h2>${esc(titreDe(l))}</h2><p>${esc(l.auteur)}</p><p class="d">${esc([l.editeur, l.collection, l.annee].filter(Boolean).join(', '))}</p>${l.isbns?.[0] ? `<p class="d">ISBN ${esc(l.isbns[0])}</p>` : ''}</div></div>`;

function fiche(l) {
  const lieux = [...new Set(possedes().map(x => x.lieu).filter(Boolean))].sort();
  const garder = async () => { for (const c of FI.querySelectorAll('[data-c]')) { const v = c.value.trim(); if (l[c.dataset.c] !== v) { l[c.dataset.c] = v; if (c.dataset.c === 'titre') l.attente = false; l._sale = true; } } if (l._sale) { delete l._sale; await ranger(l); } };
  feuille(`${infos(l)}<div class="pile">
    ${l.envie ? `<button class="btn plein" data-a="achete">Il est à moi maintenant !</button>` : `
    <div class="etats" role="group" aria-label="Lecture">${[['lire','À lire'],['cours','En cours'],['lu','Lu']].map(([k, n]) => `<button data-a="etat" data-k="${k}" aria-pressed="${l.etat === k}">${n}</button>`).join('')}</div>
    <label class="champ">Où est-il rangé ?<input data-c="lieu" list="lieux" value="${esc(l.lieu)}" placeholder="Salon, chambre, étagère du haut…"></label><datalist id="lieux">${lieux.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label class="champ">Prêté à<input data-c="prete" value="${esc(l.prete)}" placeholder="Personne"></label>`}
    <label class="champ">Petit mot<textarea data-c="note" placeholder="Un souvenir, un avis…">${esc(l.note)}</textarea></label>
    <details ${l.titre ? '' : 'open'}><summary style="min-height:44px;display:flex;align-items:center;font-weight:700">Corriger la fiche</summary><div class="pile">
      <label class="champ">Titre<input data-c="titre" value="${esc(l.titre)}"></label><label class="champ">Auteur<input data-c="auteur" value="${esc(l.auteur)}"></label>
      <label class="champ">Éditeur<input data-c="editeur" value="${esc(l.editeur)}"></label></div></details>
    <button class="btn plein" data-a="fermer">Terminé</button><button class="btn rouge" data-a="oter">Retirer ce livre</button></div>`,
    {etat: async b => { l.etat = l.etat === b.dataset.k ? '' : b.dataset.k; FI.querySelectorAll('[data-a=etat]').forEach(x => x.setAttribute('aria-pressed', x.dataset.k === l.etat)); await ranger(l); },
     achete: async () => { await garder(); l.envie = false; l.ajoute = Date.now(); await ranger(l); son('neuf'); toast('Bienvenue dans la chaumière !'); fermer(); },
     oter: async b => { if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = 'Le retirer pour de bon ? Touche encore pour confirmer'; return; } fermeture = null; await retirer(l); fermer(); toast('Livre retiré'); rafraichir(); fil = fil.filter(x => x !== l); if (scan.ouvert) dessinerFil(); }},
    async () => { await garder(); rafraichir(); if (scan.ouvert) dessinerFil(); });
}

/* verdict du magasin */
const tete = (c, dessin, t, p) => `<div class="verdict ${c}"><svg viewBox="${dessin === 3 ? '0 8 44 58' : '0 0 42 66'}" aria-hidden="true">${BIBELOTS[dessin]}</svg><div><h2>${t}</h2><p>${p}</p></div></div>`;
async function verifier(i) {
  scan.pause = true; const rep = () => { scan.pause = false; };
  const mien = parIsbn(i);
  if (mien) return possede(mien, rep);
  son('bip'); feuille('<div class="sablier"><i></i>Je fouille les étagères…</div>', {}, rep);
  let ferme = false; F.addEventListener('close', () => ferme = true, {once:true});
  const r = await identifier(i); if (ferme) return;
  if (!r.livre) {
    const l = {titre:'', auteur:'', isbns:[i]};
    son('doute');
    return feuille(tete('doute', 2, 'Je ne suis pas sûre', r.panne ? 'Ce code-barres n’est pas chez toi, mais sans réseau je ne peux pas comparer le titre.' : 'Ce code-barres n’est pas chez toi, et aucun catalogue ne connaît ce livre.') +
      `<div class="pile"><p>Tu as peut-être une autre édition. Tape le titre pour vérifier :</p><button class="btn plein" data-a="titre">Chercher par titre</button><button class="btn" data-a="ajouter">Le ranger quand même</button></div>`,
      {titre: () => { fermer(); $('#scan-q').focus(); }, ajouter: () => entrer({...l, attente:!!r.panne}, false)}, rep);
  }
  verdict(r.livre, rep);
}
function possede(l, rep) {
  son('deja'); const details = [l.lieu && `Il est rangé ici : ${esc(l.lieu)}.`, l.prete && `Tu l’as prêté à ${esc(l.prete)}.`].filter(Boolean).join(' ');
  feuille(tete('oui', 3, 'Tu l’as déjà !', details || 'Il t’attend sur tes étagères.') + infos(l) + `<div class="pile"><button class="btn plein" data-a="fermer">Scanner un autre livre</button><button class="btn" data-a="voir">Voir sa fiche</button></div>`, {voir: () => { rep?.(); fiche(l); }}, rep);
}
function verdict(l, rep) {
  const j = jumeaux(l), envie = (l.isbns[0] && parIsbn(l.isbns[0], true)) || [...livres.values()].find(x => x.envie && ressemble(x, l));
  const actions = {ajouter: () => entrer(l, false, envie), envie: () => entrer(l, true), idem: async () => { const x = j[0]; x.isbns = [...new Set([...x.isbns, ...l.isbns])]; if (await ranger(x)) toast('C’est noté : cette édition aussi sera reconnue.'); fermer(); }};
  if (j.length) {
    son('deja');
    return feuille(tete('peut', 4, 'Attention, tu l’as sûrement', 'Le même titre est déjà chez toi, dans une autre édition.') + infos(l) + `<div class="pile"><h3>Sur tes étagères</h3>${j.slice(0, 4).map(x => ligne(x, x.editeur ? `<small>${esc([x.editeur, x.annee].filter(Boolean).join(', '))}</small>` : '')).join('')}
      <button class="btn plein" data-a="fermer">Je le laisse en rayon</button>${l.isbns.length ? '<button class="btn" data-a="idem">Oui, c’est bien le même livre</button>' : ''}<button class="btn" data-a="ajouter">Je le prends quand même</button></div>`, actions, rep);
  }
  son('neuf');
  feuille(tete('non', 1, 'Tu ne l’as pas', envie ? 'Et il est dans ta liste d’envies !' : 'Aucune trace de lui dans la chaumière.') + infos(l) + `<div class="pile"><button class="btn plein" data-a="ajouter">Je l’achète, range-le</button>${envie ? '' : '<button class="btn" data-a="envie">Garder dans mes envies</button>'}<button class="btn" data-a="fermer">Scanner un autre livre</button></div>`, actions, rep);
}
async function entrer(o, envie, ancienne) {
  const l = nouveau({...o, envie});
  if (await ranger(l)) { if (!envie && ancienne) await retirer(ancienne); toast(envie ? 'Ajouté à tes envies' : 'Bienvenue dans la chaumière !'); son('neuf'); }
  if (!l.titre && !l.attente) fiche(l); else fermer(); rafraichir(); return l;
}

/* ajout à la main, avec recherche dans les catalogues */
function ajouter(envie = false, depart = '') {
  let res = [];
  feuille(`<h2 style="font-size:30px;padding-right:50px;margin-bottom:14px">${envie ? 'Une nouvelle envie' : 'Ranger un livre'}</h2><div class="pile"><form id="f-ligne" class="cherche" style="background:var(--creme)">${ic('loupe')}<input type="search" value="${esc(depart)}" placeholder="Titre et auteur, ou ISBN" aria-label="Titre et auteur, ou ISBN" enterkeyhint="search"></form><div class="pile" id="f-res"><p>Je cherche le livre dans les catalogues et je remplis la fiche pour toi.</p></div><button class="btn" data-a="main">Tout écrire à la main</button></div>`,
    {main: () => aLaMain(envie, FI.querySelector('#f-ligne input').value),
     prendre: async b => { const l = res[+b.dataset.n], deja = !envie && (l.isbns.map(i => parIsbn(i)).find(Boolean) || jumeaux(l)[0]);
       if (deja && !b.dataset.sur) { b.dataset.sur = 1; b.querySelector('div').insertAdjacentHTML('beforeend', '<em>Tu as déjà ce titre. Touche encore pour l’ajouter.</em>'); return; } entrer(l, envie); }}, rafraichir);
  const f = $('#f-ligne'), lancer = async () => {
    const q = f.querySelector('input').value.trim(); if (!q) return; const z = $('#f-res');
    z.innerHTML = '<div class="sablier"><i></i>Je demande aux bibliothécaires…</div>';
    try { res = await chercherEnLigne(q); if (!z.isConnected) return;
      z.innerHTML = res.length ? res.map((l, n) => `<button class="ligne" data-a="prendre" data-n="${n}">${couv(l)}<div><b>${esc(l.titre)}</b><small>${esc(l.auteur)}</small><small>${esc([l.editeur, l.annee].filter(Boolean).join(', '))}</small></div></button>`).join('') : '<p>Rien trouvé. Essaie avec moins de mots, ou écris-le à la main.</p>';
    } catch { if (z.isConnected) z.innerHTML = '<p>Les catalogues ne répondent pas. Vérifie le réseau, ou écris le livre à la main.</p>'; }
  };
  f.addEventListener('submit', e => { e.preventDefault(); f.querySelector('input').blur(); lancer(); });
  if (depart) lancer(); else f.querySelector('input').focus();
}
function aLaMain(envie, titre) {
  feuille(`<h2 style="font-size:30px;padding-right:50px;margin-bottom:14px">À la plume</h2><form class="pile" id="f-main"><label class="champ">Titre<input name="titre" required value="${esc(isbn13(titre) ? '' : titre)}"></label><label class="champ">Auteur<input name="auteur"></label><label class="champ">Éditeur<input name="editeur"></label><button class="btn plein">${envie ? 'Garder cette envie' : 'Ranger ce livre'}</button></form>`, {}, rafraichir);
  $('#f-main').addEventListener('submit', e => { e.preventDefault(); const d = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()])); if (d.titre) entrer({...d, isbns:isbn13(titre) ? [isbn13(titre)] : []}, envie); });
}

/* ═════════ Scanner ═════════ */
const scan = {ouvert:false, mode:'magasin', pause:false, flux:null, dernier:'', vuA:0, jeton:0};
let fil = [];
ZXingWASM.prepareZXingModule({overrides:{locateFile:p => p.endsWith('.wasm') ? 'zxing_reader.wasm' : p}});
const LECTURE = {formats:['EAN13'], tryHarder:true, tryRotate:true, tryInvert:false, maxNumberOfSymbols:3};
function ouvrirScan(mode) {
  reveilSon(); scan.ouvert = true; scan.pause = false; fil = []; $('#scanner').hidden = false; document.body.style.overflow = 'hidden'; $('#scan-q').value = ''; changerMode(mode); camera();
}
function fermerScan() { scan.ouvert = false; couper(); $('#scanner').hidden = true; document.body.style.overflow = ''; rafraichir(); }
function changerMode(m) { scan.mode = m; scan.dernier = ''; $$('.bascule button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m)); $('#scan-q').value = ''; dessinerFil(); }
function couper() { scan.jeton++; scan.flux?.getTracks().forEach(t => t.stop()); scan.flux = null; $('#video').srcObject = null; $('#torche').hidden = true; }
const camEtat = (t, off) => { $('#cam-etat').textContent = t; $('.viseur').classList.toggle('off', !!off); $('#photo').hidden = !off; };
async function camera() {
  couper(); const j = scan.jeton; camEtat('J’ouvre l’œil…'); $('#photo').hidden = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error();
    const flux = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:'environment'}, width:{ideal:1920}, height:{ideal:1080}}});
    if (j !== scan.jeton) return flux.getTracks().forEach(t => t.stop());
    scan.flux = flux; const v = $('#video'), piste = flux.getVideoTracks()[0]; v.srcObject = flux; await v.play().catch(() => {});
    const cap = piste.getCapabilities?.() || {};
    // Un zoom léger permet de tenir le livre plus loin : la mise au point de l'iPhone est bien meilleure.
    if (cap.zoom?.max >= 2) piste.applyConstraints({advanced:[{zoom:Math.max(cap.zoom.min, 1.8)}]}).catch(() => {});
    if (cap.torch) { const t = $('#torche'); t.hidden = false; let on = false; t.onclick = () => piste.applyConstraints({advanced:[{torch:on = !on}]}).catch(() => {}); }
    camEtat('Vise le code-barres au dos du livre'); lire(j);
  } catch (e) { if (j === scan.jeton) camEtat(e?.name === 'NotAllowedError' ? 'L’appareil photo est bloqué. Autorise-le dans Réglages, Safari, Appareil photo, puis reviens ici.' : 'L’appareil photo ne s’ouvre pas. Prends le code-barres en photo, ou tape le titre plus bas.', true); }
}
const toileScan = document.createElement('canvas'), ctx = toileScan.getContext('2d', {willReadFrequently:true});
async function lire(j) {
  const v = $('#video'); let tour = 0;
  while (j === scan.jeton) {
    if (!scan.pause && v.videoWidth && !document.hidden) {
      const W = v.videoWidth, H = v.videoHeight, r = v.clientWidth / v.clientHeight; // on ne lit que la partie visible
      let w = W, h = H; if (W / H > r) w = H * r; else h = W / r;
      const e = Math.min(1, (tour++ % 3 ? 900 : 1400) / w); toileScan.width = w * e; toileScan.height = h * e;
      ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, toileScan.width, toileScan.height);
      try { const c = await ZXingWASM.readBarcodes(ctx.getImageData(0, 0, toileScan.width, toileScan.height), LECTURE); if (j === scan.jeton && !scan.pause) trouve(c.map(x => x.text)); }
      catch (e) { camEtat('Le lecteur de codes n’a pas pu se charger. Rouvre l’app avec du réseau.', true); return; }
    }
    await new Promise(k => setTimeout(k, 90));
  }
}
function trouve(codes) {
  if (!codes.length) { if (Date.now() - scan.vuA > 1500) scan.dernier = ''; return; }
  const i = codes.map(isbn13).find(Boolean), t = Date.now();
  if (!i) { if (t - scan.vuA > 2500) { scan.vuA = t; camEtat('Ce code n’est pas un ISBN. Cherche celui qui commence par 978 ou 979.'); } return; }
  scan.vuA = t; if (i === scan.dernier) return; scan.dernier = i;
  camEtat('Vise le code-barres au dos du livre'); const z = $('.viseur'); z.classList.add('vu'); setTimeout(() => z.classList.remove('vu'), 450);
  scan.mode === 'magasin' ? verifier(i) : enRafale(i);
}
async function enRafale(i) {
  const deja = parIsbn(i);
  if (deja) { son('deja'); fil = [deja, ...fil.filter(x => x !== deja)]; deja.vu2 = true; dessinerFil(); delete deja.vu2; return; }
  const env = parIsbn(i, true), l = env || nouveau({isbns:[i]}); l.envie = false; if (!l.titre) l.attente = true; l.ajoute = Date.now();
  livres.set(l.id, l); // réservé tout de suite : un second passage du même code sera reconnu
  if (!await ranger(l)) { livres.delete(l.id); return; } son('neuf'); fil.unshift(l); dessinerFil();
  if (!l.titre) { const r = await identifier(i); if (r.panne || !livres.has(l.id)) return majFil(l); if (r.livre && !l.titre) Object.assign(l, r.livre); l.attente = false; await ranger(l); majFil(l); }
}
const majFil = () => { if (scan.ouvert && scan.mode === 'maison' && !$('#scan-q').value) dessinerFil(); };
function dessinerFil() {
  const z = $('#scan-liste');
  if (scan.mode === 'magasin') { z.innerHTML = '<div class="aide"><b>Déjà chez toi, ou pas ?</b><br>Scanne le livre qui te tente. Je te réponds tout de suite.</div>'; return; }
  const n = fil.filter(l => !l.envie).length;
  z.innerHTML = fil.length ? `<div class="aide">${pl(n, 'livre scanné', 'livres scannés')} cette fois-ci. Continue, je les range au fur et à mesure.</div><div class="liste">${fil.slice(0, 60).map(l => ligne(l, l.vu2 ? `<em>Déjà rangé${l.ex > 1 ? `, en ${l.ex} exemplaires` : ''}</em>` : l.titre && jumeaux(l).length ? '<em>Un livre très proche est déjà rangé</em>' : '')).join('')}</div>` : '<div class="aide"><b>Prête pour le grand rangement ?</b><br>Passe les livres devant l’appareil l’un après l’autre, sans rien toucher.</div>';
}
/* recherche au clavier depuis le scanner */
$('#scan-q').addEventListener('input', () => {
  const q = $('#scan-q').value.trim(); if (q.length < 2) return dessinerFil();
  const i = isbn13(q); if (i) { $('#scan-q').blur(); $('#scan-q').value = ''; return scan.mode === 'magasin' ? verifier(i) : enRafale(i); }
  const r = chercher(q, possedes()).slice(0, 30);
  $('#scan-liste').innerHTML = `<div class="aide">${r.length ? `<b>${r.length > 1 ? r.length + ' livres' : 'Un livre'} chez toi</b>` : `<b>Rien de tel chez toi</b><br>Vérifie l’orthographe, ou essaie juste le nom de l’auteur.`}</div><div class="liste">${r.map(l => ligne(l)).join('')}<button class="btn plein" id="scan-plus">Chercher « ${esc(q)} » dans les catalogues</button></div>`;
});
$('#scan-form').addEventListener('submit', e => { e.preventDefault(); $('#scan-q').blur(); });
$('#scan-liste').addEventListener('click', e => { if (e.target.closest('#scan-plus')) enMagasinParTitre($('#scan-q').value.trim()); });
async function enMagasinParTitre(q) {
  if (scan.mode === 'maison') { scan.pause = true; ajouter(false, q); fermeture = () => { scan.pause = false; }; return; }
  scan.pause = true; let res = []; const rep = () => { scan.pause = false; };
  feuille('<div class="sablier"><i></i>Je demande aux bibliothécaires…</div>', {}, rep);
  try { res = await chercherEnLigne(q); } catch { if (F.open) feuille('<p style="padding:20px 50px 20px 0">Les catalogues ne répondent pas. Vérifie le réseau.</p>', {}, rep); return; }
  if (!F.open) return;
  feuille(`<h2 style="font-size:28px;padding-right:50px;margin-bottom:12px">${res.length ? 'Lequel est-ce ?' : 'Rien trouvé'}</h2><div class="pile">${res.map((l, n) => `<button class="ligne" data-a="choisir" data-n="${n}">${couv(l)}<div><b>${esc(l.titre)}</b><small>${esc(l.auteur)}</small><small>${esc([l.editeur, l.annee].filter(Boolean).join(', '))}</small></div></button>`).join('') || '<p>Essaie avec le titre exact ou le nom de l’auteur.</p>'}</div>`,
    {choisir: b => { const l = res[+b.dataset.n], m = l.isbns.map(i => parIsbn(i)).find(Boolean); m ? possede(m, rep) : verdict(l, rep); }}, rep);
}
$('#photo input').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; camEtat('Je regarde la photo…', true);
  try { const c = await ZXingWASM.readBarcodes(f, LECTURE), i = c.map(x => isbn13(x.text)).find(Boolean); camEtat(i ? 'Trouvé ! Tu peux photographier le suivant.' : 'Je ne vois pas de code-barres de livre. Réessaie de plus près, bien à plat.', true); if (i) scan.mode === 'magasin' ? verifier(i) : enRafale(i); }
  catch { camEtat('Cette photo n’a pas pu être lue. Réessaie.', true); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (scan.ouvert) couper(); } else { if (scan.ouvert) camera(); else if (!F.open) rafraichir(); completer(); } });

/* petits sons de clochette */
let ac; const reveilSon = () => { try { ac ||= new (window.AudioContext || webkitAudioContext)(); ac.resume(); } catch {} };
function son(n) {
  if (!ac || !reglages.lire('son', true)) return;
  const N = {neuf:[[784,0],[1175,.09]], deja:[[330,0],[262,.13]], doute:[[440,0],[415,.12]], bip:[[660,0]]}[n];
  for (const [f, d] of N) { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + d; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.25, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + .45); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .5); }
}

/* ═════════ Sauvegarde ═════════ */
const jourLocal = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
async function donner(texte, nomF, type) {
  const f = new File([texte], nomF, {type});
  if (navigator.canShare?.({files:[f]}) && navigator.maxTouchPoints) { try { await navigator.share({files:[f]}); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nomF; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); return true;
}
async function sauvegarder() {
  if (await donner(JSON.stringify({app:'chaumiere', version:1, date:new Date().toISOString(), livres:[...livres.values()]}), `chaumiere-${jourLocal()}.json`, 'application/json')) { reglages.poser('sauve', Date.now()); toast('Tes livres sont à l’abri'); rafraichir(); }
}
$('#exporter').onclick = sauvegarder;
$('#csv').onclick = () => { const c = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`; donner('\ufeff' + [['Titre','Auteur','Éditeur','Année','ISBN','Rangement','Lecture','Prêté à','Note'], ...possedes().sort((a, b) => nomTri(a) < nomTri(b) ? -1 : 1).map(l => [l.titre, l.auteur, l.editeur, l.annee, l.isbns.join(' '), l.lieu, {lire:'À lire', cours:'En cours', lu:'Lu'}[l.etat] || '', l.prete, l.note])].map(r => r.map(c).join(';')).join('\r\n'), `mes-livres-${jourLocal()}.csv`, 'text/csv'); };
$('#importer').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (d.app !== 'chaumiere' || !Array.isArray(d.livres)) throw 0;
    const modele = nouveau(), bons = d.livres.filter(l => l && /^[\w-]{1,60}$/.test(l.id)).map(l => { const o = {id:l.id, maj:+l.maj || 0};
      for (const k in modele) if (k !== 'id') o[k] = typeof l[k] === typeof modele[k] ? l[k] : modele[k];
      o.isbns = Array.isArray(l.isbns) ? l.isbns.map(isbn13).filter(Boolean) : []; return o; });
    let n = 0; const neufs = bons.filter(l => { const x = livres.get(l.id) || (!l.envie && l.isbns.map(i => parIsbn(i)).find(Boolean)); if (!x) n++; return !x || (x.id === l.id && l.maj > (x.maj || 0)); });
    await ecrire(s => neufs.forEach(l => s.put(l))); neufs.forEach(l => livres.set(l.id, l));
    toast(n ? pl(n, 'livre retrouvé', 'livres retrouvés') : 'Tous ces livres étaient déjà là'); rafraichir(); completer();
  } catch { toast('Ce fichier n’est pas une sauvegarde de la chaumière'); }
};

/* ═════════ Branchements ═════════ */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || F.contains(b)) return; const d = b.dataset;
  if (d.vue) aller(d.vue); else if (d.scan) ouvrirScan(d.scan); else if (d.mode) changerMode(d.mode);
  else if (d.f) { filtre = d.f; etageres(); } else if ('sauve' in d) sauvegarder();
  else if (d.id && livres.has(d.id)) { const l = livres.get(d.id); if (scan.ouvert) { scan.pause = true; fiche(l); const f = fermeture; fermeture = () => { scan.pause = false; f(); }; } else fiche(l); }
});
$('#fermer-scan').onclick = fermerScan; $('#btn-ajout').onclick = () => ajouter(); $('#btn-envie').onclick = () => ajouter(true);
let tq; $('#q').oninput = () => { clearTimeout(tq); tq = setTimeout(etageres, 140); };
$('#tri').onchange = e => { reglages.poser('tri', e.target.value); etageres(); };
$('#vue-mode').onclick = () => { reglages.poser('mode', reglages.lire('mode', 'dos') === 'dos' ? 'liste' : 'dos'); etageres(); };
$('#prenom').onchange = e => reglages.poser('prenom', e.target.value.trim()); $('#moment').onchange = e => reglages.poser('moment', e.target.value); $('#son').onchange = e => reglages.poser('son', e.target.checked);
addEventListener('online', completer);
(async () => {
  try { base = await ouvrir(); await new Promise((ok, ko) => { const r = base.transaction('livres').objectStore('livres').getAll(); r.onsuccess = () => { r.result.forEach(l => livres.set(l.id, l)); ok(); }; r.onerror = ko; }); }
  catch { toast('Le rangement du téléphone est inaccessible. Quitte la navigation privée.'); }
  aller('maison'); completer(); navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
