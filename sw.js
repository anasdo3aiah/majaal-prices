/* مجال برايس — service worker
   الهدف: أي نسخة جديدة توصل للأبلكيشن المثبّت على الموبايل من غير أي خطوة من المستخدم.
   - الشبكة الأول للصفحة نفسها (وبـ no-store) عشان كاش جيت هاب ما يمسكها.
   - كاش باسم جديد مع كل نشر، والقديم بيتشال.
   - skipWaiting + clients.claim: الـ worker القديم ما يقدرش يفضل ماسك الصفحة.
   - ولو ده تحديث: كل نافذة مفتوحة بتتعاد تحميلها فورًا، حتى لو الصفحة القديمة مفيهاش كود بيتابع التحديث.
   - version.json بيتقري من الشبكة على طول، عشان الصفحة تعرف إن فيه نسخة جديدة.
*/
const CACHE = 'majaal-prices-v73';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const wasUpdate = keys.some(k => k !== CACHE);   /* فيه كاش قديم = ده تحديث مش أول تنصيب */
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    if (!wasUpdate) return;
    /* كل نافذة مفتوحة تعيد تحميل نفسها: الصفحة الجديدة بتيجي من الشبكة، فالتحديث بيبان فورًا.
       مش بنستنى الـ navigate جوه waitUntil — الصفحة الجديدة محتاجة الـ worker ده يبقى فاضي
       عشان يرد على طلب التصفح، ولو استنيناه هنا بيتعمل قفل (الطلب مستني التنشيط والتنشيط مستني الطلب). */
    setTimeout(() => {
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(wins => {
        wins.forEach(w => { try { w.navigate(w.url); } catch (e) { /* نافذة مش قابلة للتحكم */ } });
      }).catch(() => {});
    }, 300);
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;   /* سوبابيز وغيره: شبكة على طول */

  /* رقم النسخة: شبكة بس، عشان الصفحة تعرف إن فيه نشر جديد */
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => Response.error()));
    return;
  }

  const isShell = req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isShell) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          const c = await caches.open(CACHE);
          c.put(req, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const cached = await caches.match(req);
        if (cached) return cached;
        const shell = await caches.match('./index.html');
        return shell || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) {
        const c = await caches.open(CACHE);
        c.put(req, fresh.clone());
      }
      return fresh;
    } catch (err) {
      return Response.error();
    }
  })());
});
