// 与 popup.js 中相同的解析逻辑，用于本地验证
const RESERVED_PATHS = new Set([
  'home', 'explore', 'messages', 'notifications', 'search', 'settings',
  'compose', 'i', 'intent', 'share', 'hashtag', 'welcome', 'account',
  'logout', 'login', 'signup', 'about', 'tos', 'privacy', 'explore'
]);

function getUsernameFromUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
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

const url = 'https://x.com/Janhae';
const username = getUsernameFromUrl(url);
console.log('URL:', url);
console.log('解析出的用户名:', username === null ? '(无效/非用户主页)' : username);
console.log('预期: Janhae');
console.log(username === 'Janhae' ? '✓ 通过' : '✗ 失败');
