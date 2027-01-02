// 교회 홈·주보 화면을 미리 찍어 둔다 — public/church/snap/*.json (저장소에는 넣지 않고 배포본에만 들어간다)
//
// 까닭: public/church/index.html 은 화면을 Google Apps Script 웹앱에서 받아 오는데, 웹앱은 빨라도 1-2초,
//       웹앱 캐시가 비어 있으면 7-8초가 걸린다(2027-01-01 측정). 그동안 방문자는 「불러오는 중」만 본다.
// 방법: 배포할 때(그리고 한 시간마다) 웹앱 화면을 받아 같은 사이트에 두고, 껍데기 페이지가 이것을 먼저 보여 준다.
//       껍데기는 그 뒤에 웹앱에서 새 화면을 받아, 다르면 한 번 다시 연다. (내용의 기준은 그대로 웹앱이다)
//
// 오시는 길(visit)은 찍지 않는다 — 교회 전화·계좌가 적힌 쪽이라 사본을 따로 두지 않는다.
// 전화·계좌·이메일 모양이 보이는 화면도 찍지 않는다(그 쪽은 전처럼 웹앱에서 바로 받는다).
//
// 주보는 토요일 18시(한국 시간)에 다음 주일 것으로 바뀐다. 껍데기는 그 뒤에는 그 전에 찍은 것(at)을 쓰지 않는다.
// 그래서 .github/workflows/deploy.yml 이 토요일 18시 바로 뒤와 날마다 0시 바로 뒤에 여러 번 더 찍는다. (2027-01-02)
//
// GitHub Actions 에서: 정해진 시각 실행(schedule)인데 배포본과 달라진 것이 없으면 deploy=false 를 내보내 배포를 건너뛴다.
import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// public/church/index.html 의 EXEC 와 같은 주소
const EXEC = 'https://script.google.com/macros/s/AKfycbyEawdezDUb1pfpvjZkF-p7tLT8jM4lrJdZFzV_ECmCLgMwb7llTm0CPzOW_AhxJ8sd/exec';
const LIVE = 'https://jc1224g.github.io/gmilsim_bible/church/snap/';
const PAGES = [['bulletin', ''], ['home', 'page=home'], ['schedule', 'page=schedule'], ['qt', 'page=qt']];
const PRIVATE = [
  ['휴대폰 번호', /01[016789]-?\d{3,4}-?\d{4}/],
  ['전화번호', /\b0\d{1,2}-\d{3,4}-\d{4}\b/],
  ['계좌번호 모양', /\b\d{3,6}-\d{2,6}-\d{2,8}\b/],
  ['주민번호 모양', /\b\d{6}-[1-4]\d{6}\b/],
  ['이메일', /[\w.+-]+@[\w-]+\.[a-z]{2,}/i],
];

const out = fileURLToPath(new URL('../public/church/snap/', import.meta.url));
const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);  // 한국 날짜

async function getJson(url, tries) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(done => setTimeout(done, 3000));
    }
  }
}

await mkdir(out, { recursive: true });
let changed = false;
for (const [name, query] of PAGES) {
  let html = null;
  try {
    const d = await getJson(EXEC + '?' + (query ? query + '&' : '') + 'format=json', 3);
    if (!d || d.ok !== true || typeof d.html !== 'string') throw new Error('뜻밖의 응답');
    const text = d.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    const hit = PRIVATE.find(([, re]) => re.test(text));
    if (hit) console.log(`! ${name}: ${hit[0]}가 보여 찍지 않음`); else html = d.html;
  } catch (e) {
    console.log(`! ${name}: 받지 못함 (${e.message})`);
  }

  let old = null;  // 지금 배포되어 있는 것
  try { old = await getJson(LIVE + name + '.json', 1); } catch (e) { /* 없으면 없는 대로 */ }
  const same = html === null ? !old : !!old && old.html === html && old.day === day;
  if (!same) changed = true;

  if (html !== null) await writeFile(out + name + '.json', JSON.stringify({ ok: true, day, at: Date.now(), html }));
  console.log(`${name}: ${html === null ? '없음' : html.length + '자'}${same ? '' : ' (달라짐)'}`);
}

const deploy = process.env.GITHUB_EVENT_NAME !== 'schedule' || changed;
console.log(deploy ? '배포함' : '달라진 것이 없어 배포를 건너뜀');
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`);
