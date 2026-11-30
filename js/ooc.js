/* OOC 5종과 답 파서. 모든 OOC는 1,500자 이내. */

const HEAD = (no) => `[OOC: 잠시 역할극 중단. 새로운 에피소드. UNREAD ONE · ${no}]
조건: NPC/PC 기존설정, 관계성, 성격, 성향, 말투, 서사, 캐릭터정보, 유저노트, 로어북 종합참고. 등장인물은 모두 성인이다.
NPC의 메신저를 몰래 열어 본다. 서사의 현재 시점에서 일주일치 대화를 만든다.`;

const CHAT_RULES = `- 메시지는 짧게, 한 줄에 하나. 실제 메신저처럼 끊어 보내고 맞춤법, 말투, 줄임말, 이모티콘 습관까지 그 사람답게.
- 사진·이모티콘·송금·통화는 괄호로 쓴다: (사진) 무엇 / (이모티콘) 캐릭터+동작·감정(예: 꾸벅 인사하는 곰) / (송금) 금액 / (통화) 보이스톡 12분 / (부재중 전화)
- 일상과 관계가 드러나게. 서사에 없는 큰 사건을 확정하지 않는다.`;

const FORMAT = `#방: 방 이름
@MM.DD
HH:MM 보낸 사람 이름: 메시지`;

export const PROMPTS = {
  profile: `${HEAD('00 프로필')}
메신저 주인(NPC)의 프로필과 친구 목록을 만든다. 이후 OOC는 여기서 정한 이름을 그대로 쓴다.

[규칙]
- 시작일: 이 일주일의 첫날. 서사에 날짜가 있으면 그 뒤로, 없으면 그럴듯하게.
- 저장명: NPC 폰에 저장된 이름. NPC 성격대로(본명, 애칭, 이모티콘 섞인 이름 등).
- 친구 6~9명: 가족, 친한 친구, 친구 모임, 직장·일, 지인을 고르게. 설정에 있는 인물을 먼저 쓰고, 부족하면 NPC의 나이·직업·생활에 맞는 주변 인물을 만든다. 가족 설정이 있으면 꼭 넣는다.
- 단톡 1~3개: 가족, 친구 모임, 회사 등.
- 알림 채널 6~9개: 카드 결제, 간편결제, 배송, 혜택 광고 2~3개(NPC가 가입했을 법한 취미·쇼핑 사이트), 고객센터, 예약·인증. 실존 브랜드 대신 그럴듯한 가상 이름.
- NPC와 PC(상대)는 상태메시지와 프로필 음악을 반드시 채운다. PC 것은 PC 설정과 성격에 맞게.
- 친구 상태메시지는 각자 말투로 짧게, 비워 두는 사람도 있다. 프로필 음악은 친구 2~4명만, 그 사람 취향에 맞는 곡. 없으면 칸을 비운다.

[출력] 역할극 서술 없이 코드블록 하나에 아래 형식 그대로. 한 항목 한 줄.
나: NPC 이름
상대: PC 이름 / 저장명
시작일: YYYY.MM.DD
상태메시지:
프로필 음악: 곡 - 가수
상대 상태메시지:
상대 프로필 음악: 곡 - 가수
포인트색: #RRGGBB
친구: 이름 · 관계 · 저장명 · 상태메시지 · ♪곡 - 가수 (한 줄에 한 명, 없는 칸은 비움)
단톡: 방 이름 · 참여자 이름, 쉼표로 (한 줄에 하나)
알림: 채널 이름 · 종류 (한 줄에 하나)`,

  us: `${HEAD('01 우리 둘')}
NPC와 PC의 1:1 대화방, 그리고 NPC가 혼자 쓰는 나와의 채팅을 만든다.

[규칙]
- 1:1 대화방: 시작일부터 7일. 하루 3~8줄로 짧게. 아침 인사, 밥, 퇴근, 사소한 농담, 사진, 통화 같은 일상 위주로 둘의 관계성이 보이게.
- PC의 메시지는 PC의 설정과 말투에 맞게, 서사에서 드러난 범위 안에서 쓴다. PC의 큰 결정이나 고백을 새로 만들지 않는다.
- PC가 아직 안 읽은 NPC의 마지막 메시지가 있으면 그 줄 끝에 (안읽음).
- 나와의 채팅: NPC가 혼자 적어 둔 메모 3~6개. PC에 관한 메모, 할 일, 사고 싶은 것 등. 보낸 사람은 '나'.
${CHAT_RULES}
- 방 이름은 00 프로필의 저장명을 쓴다.

[출력] 역할극 서술 없이 코드블록 하나에 아래 형식 그대로.
${FORMAT}
(1:1 대화방 7일, 날짜마다 @줄)
#방: 나와의 채팅
@MM.DD
HH:MM 나: 메모`,

  people: `${HEAD('02 가족·친구')}
NPC와 가족, 친구들의 대화방을 만든다.

[규칙]
- 방 3~4개: 가족(1:1 또는 가족 단톡), 친한 친구 1:1, 친구 단톡, 필요하면 하나 더.
- 방마다 3일치. 날짜는 01 우리 둘과 같은 일주일 안에서. 하루 3~8줄로 짧게.
- 인물마다 말투를 확실히 다르게. 부모님은 부모님답게, 친구는 편하게.
- PC 이야기가 자연스럽게 나오면 좋지만 억지로 넣지 않는다. 친구가 놀리거나 가족이 묻는 정도.
${CHAT_RULES}
- 방 이름과 인물 이름은 00 프로필의 저장명·단톡 이름을 그대로 쓴다.

[출력] 역할극 서술 없이 코드블록 하나에 아래 형식 그대로. 방마다 #방 줄로 시작.
${FORMAT}`,

  work: `${HEAD('03 일·지인')}
NPC의 일과 관련된 대화방, 그리고 지인과의 대화방을 만든다.

[규칙]
- 방 3~4개: 직장·일 단톡 또는 상사, 동료나 거래처 1:1, 지인 1~2명(집주인, 단골, 선배, 동호회 등 NPC의 생활에 맞게).
- 방마다 3일치. 날짜는 01 우리 둘과 같은 일주일 안에서. 하루 3~8줄로 짧게.
- 업무 대화는 업무답게(보고, 일정, 확인 부탁, 공지). NPC가 일할 때와 사적일 때 말투가 어떻게 다른지 드러나게.
${CHAT_RULES}
- 방 이름과 인물 이름은 00 프로필의 저장명·단톡 이름을 그대로 쓴다.

[출력] 역할극 서술 없이 코드블록 하나에 아래 형식 그대로. 방마다 #방 줄로 시작.
${FORMAT}`,

  alert: `${HEAD('04 알림')}
NPC 메신저에 온 알림 메시지를 만든다. 결제, 배송, 광고, 문의 답변 등.

[규칙]
- 00 프로필의 알림 채널을 모두 쓴다. 채널마다 알림 2~4개, 같은 일주일 안에서.
- 결제·배송은 01~03의 대화와 맞물리게(데이트, 선물, 회식, 장보기 등). 금액은 원 단위로 구체적으로.
- 혜택 광고는 NPC의 취미와 소비 습관에서 나온다. 쿠폰, 적립, 이벤트 문구를 실제 광고처럼.
- 고객센터는 NPC가 남긴 문의와 그 답변. 예약·인증은 시간과 번호까지.
- 실존 브랜드 대신 00 프로필의 가상 이름을 쓴다. 개인정보는 일부 가린다(카드 끝 4자리, 이름 가운데 등).

[출력] 역할극 서술 없이 코드블록 하나에 아래 형식 그대로. 채널마다 #알림 줄로 시작. 제목, 본문, 버튼을 | 로 나눈다(버튼은 없어도 된다).
#알림: 채널 이름
@MM.DD
HH:MM 제목 | 본문 | 버튼`,
};

export const KINDS = ['profile', 'us', 'people', 'work', 'alert'];
export const STEP = {
  profile: { no: '00', en: 'PROFILE', ko: '프로필 · 친구 목록', desc: 'NPC 상태메시지, 프로필 음악, 친구 목록, 단톡, 알림 채널. 가장 먼저.' },
  us: { no: '01', en: 'US', ko: '우리 둘', desc: 'PC와의 1:1 대화 일주일치와 NPC가 혼자 쓰는 나와의 채팅.' },
  people: { no: '02', en: 'FAMILY & FRIENDS', ko: '가족 · 친구', desc: '가족, 친한 친구, 친구 단톡. 방마다 3일치.' },
  work: { no: '03', en: 'WORK & OTHERS', ko: '일 · 지인', desc: '회사·일 단톡, 동료나 거래처, 지인. 방마다 3일치.' },
  alert: { no: '04', en: 'ALERTS', ko: '알림', desc: '결제, 배송, 혜택 광고, 고객센터 답변, 예약·인증 알림.' },
};
export const PROMPT_LIMIT = 1500;

/* ---------------- 파서 ---------------- */

const stripMd = (s) => s.replace(/\*\*|__|`/g, '');
const unq = (s) => String(s || '').replace(/^[\s"'“”‘’「『]+|[\s"'“”‘’」』]+$/g, '').trim();
const UNREG = /^[\s(（\[]*(미등록|없음|정보\s*부족|n\/?a|-|—)[\s)）\]]*\.?$/i;
const val = (v) => (v == null || UNREG.test(String(v).trim()) ? '' : String(v).trim());
const splitDot = (s) => String(s || '').split(/\s*[·•∙|]\s*/).map(unq);

function lines(text) {
  return String(text || '').replace(/\r/g, '').split('\n')
    .map((l) => stripMd(l).replace(/^\s*(?:[-*•>]\s+)/, '').replace(/\s+$/, ''))
    .filter((l) => !/^\s*```/.test(l));
}

export function detect(text) {
  const t = lines(text).join('\n');
  if (/잠시 역할극 중단/.test(t) && /\[출력\]/.test(t)) return 'prompt';
  if (/^\s*#?\s*알림\s*[:：]/m.test(t) && /^\s*\d{1,2}:\d{2}\s+[^:：]*\|/m.test(t)) return 'alert';
  if (/^\s*(나|상대|시작일|상태메시지|친구)\s*[:：]/m.test(t) && (t.match(/^\s*친구\s*[:：]/gm) || []).length >= 2) return 'profile';
  if (/나와의\s*채팅/.test(t)) return 'us';
  if (/^\s*#?\s*방\s*[:：]/m.test(t)) return 'room';
  return null;
}

export function parseProfile(text) {
  const p = { me: '', pc: '', pcSaved: '', start: '', status: '', music: '', pcStatus: '', pcMusic: '', accent: '', friends: [], groups: [], channels: [] };
  for (const raw of lines(text)) {
    const m = raw.match(/^\s*([^:：]{1,10}?)\s*[:：]\s*(.*)$/);
    if (!m) continue;
    const k = m[1].replace(/\s/g, '');
    const v = m[2].trim();
    if (k === '나') p.me = unq(val(v));
    else if (k === '상대') { const [a, b] = v.split(/\s*[\/／]\s*/); p.pc = unq(val(a)); p.pcSaved = unq(val(b)); }
    else if (k === '시작일') p.start = val(v);
    else if (k === '상태메시지') p.status = unq(val(v));
    else if (k === '프로필음악') p.music = unq(val(v));
    else if (k === '상대상태메시지') p.pcStatus = unq(val(v));
    else if (k === '상대프로필음악') p.pcMusic = unq(val(v)).replace(/^♪\s*/, '');
    else if (k === '포인트색') { const h = v.match(/#([0-9a-f]{6})/i); p.accent = h ? '#' + h[1].toUpperCase() : ''; }
    else if (k === '친구') {
      const [name, rel, saved, ...rest] = splitDot(v);
      const mi = rest.findIndex((x) => /^[♪♬♫]/.test(x));
      const music = mi >= 0 ? val(rest.splice(mi).join(' · ').replace(/^[♪♬♫]\s*/, '')) : '';
      if (val(name)) p.friends.push({ name: val(name), rel: val(rel), saved: val(saved) || val(name), status: val(rest.filter(Boolean).join(' · ')), music });
    }
    else if (k === '단톡') { const [name, members] = splitDot(v); if (val(name)) p.groups.push({ name: val(name), members: String(members || '').split(/\s*[,，、]\s*/).map(unq).filter(Boolean) }); }
    else if (k === '알림') { const [name, kind] = splitDot(v); if (val(name)) p.channels.push({ name: val(name), kind: val(kind) }); }
  }
  if (!p.me && !p.friends.length) return { error: '이름이랑 친구 목록이 안 보여. 답을 전부 복사했는지 확인해 봐.' };
  if (!p.pcSaved) p.pcSaved = p.pc;
  return { data: p };
}

const SPECIAL = /^[(（]\s*(사진|이모티콘|송금|통화|부재중\s*전화|부재중|동영상|파일|링크|위치|선물)\s*[)）]\s*(.*)$/;

/* 대화방 · 알림 공통 파서. kind: 'room' | 'alert' */
export function parseRooms(text, kind) {
  const rooms = [];
  let room = null;
  let date = '';
  let last = null;
  const startRoom = (name, isAlert) => {
    room = { name: unq(name).replace(/^[(（\[]|[)）\]]$/g, ''), alert: isAlert, msgs: [] };
    rooms.push(room);
    last = null;
  };
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#*\s*(방|대화방|단톡|알림|채널)\s*[:：]\s*(.+)$/);
    if (h) { startRoom(h[2].split(/\s*[\/／]\s*/)[0], /알림|채널/.test(h[1])); continue; }
    const d = line.match(/^[@\[]\s*(?:(\d{4})\s*[.\-\/]\s*)?(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})\s*일?\s*(?:\([^)]*\)|[월화수목금토일]요?일?)?\s*\]?$/);
    if (d) { date = `${String(d[2]).padStart(2, '0')}.${String(d[3]).padStart(2, '0')}`; last = null; continue; }
    if (!room) continue;
    const isAlert = kind === 'alert' || room.alert;
    let tm = line.match(/^(\d{1,2}:\d{2})\s+(.*)$/);
    /* 시간 없이 '이름: 메시지'로 온 줄. 이미 나온 사람이거나 첫 줄이면 앞 메시지 시간을 이어 받는다 */
    if (!tm && !isAlert) {
      const sm = line.match(/^([^:：]{1,12}?)\s*[:：]\s*(.+)$/);
      const who = sm ? unq(sm[1]) : '';
      if (sm && !/^https?$/i.test(who) && (!last || who === '나' || room.msgs.some((x) => x.who === who))) tm = [line, last ? last.time : '', line];
    }
    if (tm) {
      const time = tm[1] ? tm[1].padStart(5, '0') : '';
      let rest = tm[2];
      if (isAlert) {
        const parts = rest.split(/\s*\|\s*/).map((s) => s.trim());
        last = { date, time, title: parts[0] || '', body: parts[1] || '', button: parts[2] || '' };
        room.msgs.push(last);
        continue;
      }
      const m = rest.match(/^([^:：]{1,24}?)\s*[:：]\s*(.*)$/);
      if (!m) { last = null; continue; }
      let body = m[2].trim();
      let unread = false;
      if (/[(（]\s*안\s*읽음\s*[)）]\s*$/.test(body)) { unread = true; body = body.replace(/[(（]\s*안\s*읽음\s*[)）]\s*$/, '').trim(); }
      const tail = body.match(/^(.+?)\s*([(（]\s*(?:사진|이모티콘|송금|선물)\s*[)）].*)$/);
      if (tail && !SPECIAL.test(body)) {
        room.msgs.push({ date, time, who: unq(m[1]), text: tail[1].trim(), type: 'text', unread: false });
        body = tail[2].trim();
      }
      let type = 'text';
      let note = '';
      const sp = body.match(SPECIAL);
      if (sp) {
        const t = sp[1].replace(/\s/g, '');
        type = { 사진: 'photo', 이모티콘: 'emoji', 송금: 'money', 통화: 'call', 부재중전화: 'missed', 부재중: 'missed', 동영상: 'photo', 파일: 'file', 링크: 'file', 위치: 'file', 선물: 'gift' }[t] || 'text';
        note = sp[2].trim();
        if (type === 'photo' && sp[1].includes('동영상')) note = '동영상 · ' + note;
        body = note;
      }
      last = { date, time, who: unq(m[1]), text: body, type, unread };
      room.msgs.push(last);
      continue;
    }
    if (last && !/^\(?\s*(대화|기록|방|알림)\s*반복\s*\)?$/.test(line)) {
      if (isAlert) last.body = last.body ? `${last.body}\n${line}` : line;
      else last.text = `${last.text}\n${line}`;
    }
  }
  const ok = rooms.filter((r) => r.msgs.length);
  if (!ok.length) return { error: kind === 'alert' ? '#알림 줄이랑 알림 내용이 안 보여. 04 알림 답이 맞는지 확인해 봐.' : '#방 줄이랑 메시지가 안 보여. 대화 답이 맞는지 확인해 봐.' };
  return { data: ok };
}

export function parse(kind, text) {
  if (!String(text || '').trim()) return { error: '붙여 넣은 게 비어 있어.' };
  if (detect(text) === 'prompt') return { error: 'OOC 문장이 그대로 들어왔어. 채팅에서 받은 답을 복사해 와.' };
  if (kind === 'profile') return parseProfile(text);
  return parseRooms(text, kind === 'alert' ? 'alert' : 'room');
}
