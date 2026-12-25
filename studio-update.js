// SPDX-License-Identifier: GPL-2.0-or-later
/* The Settings sheet behind the gear, and the bar that comes up from the bottom when there is a newer Obimo.
   Once a day the panel asks GitHub. If GitHub does not answer, it asks the Obimo website.
   Nothing about you or your PC is sent, and nothing installs itself. */
(() => {
  const GITHUB = 'https://api.github.com/repos/Momo410/obimo/releases/latest', HOME = 'https://obimo.aiwithmomo.com/', SITE = HOME + 'app.json';
  const HOUR = 36e5, DAY = 24 * HOUR, preview = new URLSearchParams(location.search);
  const check = $('checkUpdate'), says = $('updateSays'), get = $('settingsGet'), quiet = says.textContent;

  /* Everything below comes from the internet, so it is only ever shown as plain, short text. */
  const plain = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
  const number = /^\d+\.\d+\.\d+$/;
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  const lines = text => String(text || '').split(/\r?\n/).filter(l => /^\s*[-*] /.test(l)).slice(0, 3).map(l => plain(l.replace(/^\s*[-*] /, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#]/g, ''), 120));
  const problem = says => Object.assign(Error(says), {says});
  const read = (url, headers) => fetch(url, {headers, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'});

  async function askGitHub() {
    const r = await read(GITHUB, {Accept: 'application/vnd.github+json'});
    if (r.status === 404) return null;                    // no public release yet
    if (r.status === 403 || r.status === 429) {           // GitHub answers 60 questions an hour for everybody on the same internet connection
      const at = new Date(r.headers.get('x-ratelimit-reset') * 1000 || Date.now() + HOUR);
      throw problem('GitHub is busy. Try again after ' + at.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}));
    }
    if (!r.ok) throw problem('GitHub has a problem right now. Try again later.');
    const {tag_name: tag, body, html_url: page} = await r.json(), version = String(tag).replace(/^v/, '');
    if (!number.test(version) || !/^https:\/\/github\.com\/Momo410\/obimo\/releases\//.test(page)) throw Error('Unexpected release');
    return {version, news: lines(body), page};
  }
  async function askSite() {
    const r = await read(SITE);
    if (!r.ok) throw Error('The website answered ' + r.status);
    const {version} = await r.json();
    if (!number.test(version)) throw Error('Unexpected file');
    return {version, news: [], page: HOME};
  }
  const gitHub = async () => save('update.github', await askGitHub()), website = async () => save('update.site', await askSite());
  const best = () => [load('update.github', null), load('update.site', null)].filter(Boolean).reduce((a, b) => !a || newer(b.version, a.version) ? b : a, null);

  const bar = $('note'), head = $('noteHead'), more = $('noteMore'), go = $('noteGo');
  let item = null;
  function next() {
    const found = best();
    return found && newer(found.version, VERSION) && load('update.later', '') !== found.version
      ? {version: found.version, title: 'Obimo ' + found.version + ' is here', list: found.news, link: found.page} : null;
  }
  function open(on) { bar.classList.toggle('open', on); more.inert = !on; head.setAttribute('aria-expanded', String(on)); }
  function show() {
    const found = best(), fresh = !!found && newer(found.version, VERSION);
    get.hidden = !fresh; check.hidden = fresh; says.textContent = fresh ? 'Obimo ' + found.version + ' is here' : quiet;
    if (fresh) get.href = found.page;
    const was = item?.version; item = next();
    if (item && item.version !== was) {
      $('noteTitle').textContent = item.title;
      $('noteList').replaceChildren(...item.list.map(t => Object.assign(document.createElement('li'), {textContent: t})));
      go.href = item.link; open(false);
    }
    if (bar.hidden === !item) return;
    bar.hidden = !item; dispatchEvent(new Event('resize'));       // the pages keep room for the bar
  }
  /* Never in the middle of a recording or a stream: then the bar waits, and looks again in a minute. */
  async function live() {
    if (!S.connected) return false;
    try { return (await Promise.all(['GetRecordStatus', 'GetStreamStatus'].map(q => S.obs.call(q)))).some(r => r.outputActive); } catch { return false; }
  }
  let soon = 0;
  async function arrive() { clearTimeout(soon); if (bar.hidden && next() && await live()) soon = setTimeout(arrive, 6e4); else show(); }

  function away() { if (item) save('update.later', item.version); show(); }
  $('noteClose').onclick = away;
  /* Pull it up to read it, push it down to put it away. A click works too. */
  let from = null, pulled = false;
  head.onpointerdown = e => { from = e.clientY; pulled = false; head.setPointerCapture(e.pointerId); };
  head.onpointermove = e => {
    if (from === null) return;
    const y = e.clientY - from;
    if (Math.abs(y) > 6) pulled = true;
    if (y < -14 && !bar.classList.contains('open')) { open(true); from = e.clientY; }
    bar.style.translate = '0 ' + Math.max(0, e.clientY - from) + 'px';
  };
  head.onpointerup = head.onpointercancel = e => {
    if (from === null) return;
    const y = e.clientY - from; from = null; bar.style.translate = '';
    if (e.type === 'pointerup' && y > 24) bar.classList.contains('open') ? open(false) : away();
  };
  head.onclick = () => { if (!pulled) open(!bar.classList.contains('open')); pulled = false; };
  bar.addEventListener('keydown', e => { if (e.key === 'Escape' && bar.classList.contains('open')) { open(false); head.focus(); } });

  /* Once a day. The website only when GitHub has no answer. After a miss it asks again in an hour, not tomorrow. */
  async function look() {
    if (Math.abs(Date.now() - load('update.asked', 0)) >= DAY) {
      save('update.asked', Date.now());
      const missed = await gitHub().then(() => false, () => true);
      if (missed) save('update.asked', Date.now() - DAY + HOUR - 1e5);
      if (missed || !load('update.github', null)) await website().catch(() => {});
    }
    arrive();
  }
  check.onclick = async () => {
    check.disabled = true; says.textContent = 'Looking...';
    const [git, site] = await Promise.allSettled([gitHub(), website()]);
    if (git.status === 'fulfilled') save('update.asked', Date.now());
    save('update.later', ''); show();
    if (!check.hidden) says.textContent = git.status === 'fulfilled' && load('update.github', null) || site.status === 'fulfilled' ? 'You have the newest Obimo'
      : git.status === 'fulfilled' ? 'No release on GitHub yet' : git.reason.says || 'Could not reach GitHub or the website. Are you online?';
    check.disabled = false;
  };
  if (!preview.has('preview')) { arrive(); look(); setInterval(look, HOUR); }          // the preview stays offline

  /* OBS opens a link from a custom dock in a window of its own, where nobody is signed in. Only a Ctrl + click goes to
     the person's browser, so in OBS every click on a link becomes one. */
  if (/ OBS\//.test(navigator.userAgent)) document.addEventListener('click', e => {
    const link = e.target.closest('a[target=_blank]');
    if (!link || e.ctrlKey) return;
    e.preventDefault();
    link.dispatchEvent(new MouseEvent('click', {ctrlKey: true, bubbles: true, cancelable: true}));
  });

  const sheet = $('settings'), gear = $('btnSettings'), close = $('closeSettings');
  function unfold(on) { sheet.hidden = !on; gear.setAttribute('aria-expanded', String(on)); if (on) close.focus({preventScroll: true}); }
  gear.onclick = () => unfold(sheet.hidden);
  close.onclick = () => { unfold(false); gear.focus(); };
  $('btnConn').addEventListener('click', () => unfold(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) close.click(); });
  document.addEventListener('pointerdown', e => { if (!sheet.hidden && !sheet.contains(e.target) && !gear.contains(e.target)) unfold(false); }, true);
})();
