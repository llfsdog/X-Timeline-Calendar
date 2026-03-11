(function () {
  'use strict';

  const RESERVED_PATHS = new Set([
    'home', 'explore', 'messages', 'notifications', 'search', 'settings',
    'compose', 'i', 'intent', 'share', 'hashtag', 'welcome', 'account',
    'logout', 'login', 'signup', 'about', 'tos', 'privacy', 'explore'
  ]);

  /**
   * 判断是否为 X/Twitter 用户主页并提取用户名
   * 用户主页格式: x.com/username 或 twitter.com/username（无后续路径或仅有 tab 等）
   */
  function getUsernameFromUrl(url) {
    if (!url) return null;
    let host;
    try {
      const u = new URL(url);
      host = u.hostname.toLowerCase();
      if (host !== 'x.com' && host !== 'twitter.com' && host !== 'www.x.com' && host !== 'www.twitter.com') {
        return null;
      }
      const path = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
      if (!path || RESERVED_PATHS.has(path.toLowerCase())) return null;
      return path;
    } catch (_) {
      return null;
    }
  }

  function $(id) {
    return document.getElementById(id);
  }

  function showHint(msg, isError) {
    const el = $('hint');
    el.textContent = msg;
    el.classList.remove('hidden');
    el.classList.toggle('error', !!isError);
  }

  function hideHint() {
    $('hint').classList.add('hidden');
  }

  async function init() {
    const usernameEl = $('username');
    const sinceEl = $('since');
    const untilEl = $('until');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const url = tab && tab.url ? tab.url : '';
      const username = getUsernameFromUrl(url);

      if (username) {
        usernameEl.value = '@' + username;
        usernameEl.placeholder = '';
        hideHint();
      } else {
        usernameEl.value = '';
        usernameEl.placeholder = '请在 X 用户主页使用';
        showHint('请在 X 用户主页使用', true);
      }

      const today = new Date().toISOString().slice(0, 10);
      if (!sinceEl.value) sinceEl.value = today;
      if (!untilEl.value) untilEl.value = today;
    } catch (e) {
      usernameEl.placeholder = '请在 X 用户主页使用';
      showHint('无法获取当前页面，请刷新后重试', true);
    }
  }

  $('searchBtn').addEventListener('click', async function () {
    const usernameEl = $('username');
    const rawUsername = usernameEl.value.trim().replace(/^@/, '');
    const username = rawUsername || null;

    if (!username) {
      showHint('请在 X 用户主页使用', true);
      return;
    }

    const since = $('since').value;
    const until = $('until').value;

    if (!since || !until) {
      showHint('请选择起始日期和结束日期', true);
      return;
    }

    if (since > until) {
      showHint('起始日期不能晚于结束日期', true);
      return;
    }

    hideHint();

    // X 的 until: 是「独占」的（不包含该日），所以结束日期 +1 天，用户选的「结束日期」才包含在内（用 UTC 避免时区错位）
    const [y, m, d] = until.split('-').map(Number);
    const untilNext = new Date(Date.UTC(y, m - 1, d + 1));
    const untilParam = untilNext.toISOString().slice(0, 10);

    const q = `from:${username} since:${since} until:${untilParam}`;
    const searchUrl = 'https://x.com/search?q=' + encodeURIComponent(q) + '#xtc=1';

    await chrome.tabs.create({ url: searchUrl });
    window.close();
  });

  init();
})();
