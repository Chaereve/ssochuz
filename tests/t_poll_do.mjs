/* ============================================================================
   t_poll_do.mjs · Durable Object PollHub chạy THẬT bằng node:sqlite
   (giống tests/t_membership_do.mjs): tạo đợt, ứng viên, bầu 2+1, bầu trùng,
   tổng vượt trần, đề xuất trùng/rải rác, giới hạn spam, gộp trùng,
   bổ sung thông tin, đợt hết hạn và các chế độ mở kết quả.

   Chạy:  node --experimental-sqlite tests/t_poll_do.mjs
   (npm test cũng gọi bài này — xem tests/run.js)
============================================================================ */
import { makeSql } from './fake_stats_do.mjs';
import { PollHub, pollNormTitle } from '../worker/poll-hub.js';

const sql = makeSql();
const state = {
  storage: {
    sql,
    transactionSync(fn) {
      sql.raw.exec('BEGIN');
      try { fn(); sql.raw.exec('COMMIT'); } catch (e) { sql.raw.exec('ROLLBACK'); throw e; }
    },
  },
};
const hub = new PollHub(state, {});
const fail = [];
const ck = (name, ok, got) => { if (!ok) fail.push(name + (got !== undefined ? ' got=' + JSON.stringify(got) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, method = 'GET', body) {
  const r = await hub.fetch(new Request('https://poll.internal' + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: r.status, data: await r.json() };
}
const future = new Date(Date.now() + 11 * 86400000).toISOString();
const past = new Date(Date.now() - 3600000).toISOString();

/* ---- chuẩn hoá tên (chống trùng không dấu + đ) ---- */
ck('norm bỏ dấu+đ', pollNormTitle('Nàng Dâu Đảo!') === 'nang dau dao', pollNormTitle('Nàng Dâu Đảo!'));
ck('norm gộp khoảng', pollNormTitle('  Mùa   Hè ') === 'mua he');

/* ---- chưa có đợt: trạng thái trống ---- */
let r = await call('/current?voter=v1');
ck('trống: campaign null', r.data.campaign === null && r.data.nominees.length === 0, r.data);

/* ---- tạo đợt + ứng viên ---- */
r = await call('/admin/campaign', 'POST', {
  campaign: { id: 'c1', label: 'Đợt 01/2027', maxVotesPerUser: 3, endsAt: future, showResultsMode: 'after_vote', autoPublishNomination: true, status: 'active' },
});
ck('tạo đợt c1', r.data.ok && r.data.campaign.label === 'Đợt 01/2027' && r.data.campaign.maxVotesPerUser === 3, r.data);
await sleep(5);
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c1', storyId: 'busaba', title: 'Busaba Lạc Lối Giữa Đêm Trăng', author: 'Jay_Jaylix', isAdult: false, tags: ['Lãng mạn', 'Cổ trang'] } });
ck('thêm ứng viên 1 (201)', r.status === 201 && r.data.nominee.storyId === 'busaba', r.data);
const busabaId = r.data.nominee.id;
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c1', title: 'My Mermaid', author: 'Nalin Thara', isAdult: true } });
ck('thêm ứng viên 2', r.status === 201, r.data);
const mermaidId = r.data.nominee.id;
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c1', title: 'my mermaid' } });
ck('thêm trùng bị chặn 409', r.status === 409 && r.data.code === 'dup-nominee', r.data);

/* ---- after_vote: chưa bầu thì ẩn phiếu ---- */
r = await call('/current?voter=v1');
ck('after_vote: chưa bầu ⇒ ẩn phiếu', r.data.showResults === false && r.data.nominees.every((n) => n.votes === null), r.data);
ck('after_vote: voterCount 0', r.data.voterCount === 0 && r.data.totalVotes === 0, r.data);

/* ---- bầu dồn 2 + 1 ---- */
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v1', allocations: { [busabaId]: 2, [mermaidId]: 1 }, note: 'ủng hộ tram' });
ck('bầu 2+1 ok + mở kết quả', r.data.ok && r.data.showResults === true, r.data);
ck('busaba 2 phiếu', r.data.nominees.find((n) => n.id === busabaId)?.votes === 2, r.data.nominees);
ck('mermaid 1 phiếu', r.data.nominees.find((n) => n.id === mermaidId)?.votes === 1);
ck('voterCount 1 · totalVotes 3', r.data.voterCount === 1 && r.data.totalVotes === 3, r.data);
ck('myBallot đúng allocations + note', r.data.myBallot?.allocations?.[busabaId] === 2 && r.data.myBallot?.note === 'ủng hộ tram', r.data.myBallot);

/* ---- bầu trùng bị chặn ---- */
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v1', allocations: { [busabaId]: 1 } });
ck('bầu trùng 409 already-voted', r.status === 409 && r.data.code === 'already-voted' && r.data.myBallot?.total === 3, r.data);

/* ---- tổng vượt trần / phiếu âm / ứng viên lạ ---- */
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v2', allocations: { [busabaId]: 4 } });
ck('tổng 4 > 3 bị chặn 400', r.status === 400 && r.data.code === 'bad-total', r.data);
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v2', allocations: { [busabaId]: 0 } });
ck('phiếu 0 bị chặn', r.status === 400, r.data);
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v2', allocations: { 'khong-co': 1 } });
ck('ứng viên lạ bị chặn', r.status === 400 && r.data.code === 'bad-nominee', r.data);
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v2', allocations: { [busabaId]: 1 } });
ck('v2 bầu 1 ok', r.data.ok === true, r.data);
r = await call('/current?voter=v2');
ck('busaba lên 3 sau v2', r.data.nominees.find((n) => n.id === busabaId)?.votes === 3 && r.data.voterCount === 2, r.data);

/* ---- đề xuất truyện mới: lên đầu danh sách, cờ needsEnrich ---- */
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v3', ip: 'ip3', title: 'Mùa hè không tên', authorOrLink: '' });
ck('đề xuất 201 + needsEnrich + community', r.status === 201 && r.data.nominee.needsEnrich === true && r.data.nominee.source === 'community', r.data);
const nomId = r.data.nominee.id;
r = await call('/current?voter=v9');
ck('đề cử mới lên ĐẦU danh sách', r.data.nominees[0]?.id === nomId, r.data.nominees.map((n) => n.title));
ck('v9 chưa bầu ⇒ phiếu vẫn ẩn', r.data.showResults === false && r.data.nominees.every((n) => n.votes === null));

/* trùng (không dấu, khác hoa/thường) — kể cả khi người khác gửi */
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v4', ip: 'ip4', title: 'mua he KHONG ten' });
ck('đề xuất trùng 409 dup-nominee', r.status === 409 && r.data.code === 'dup-nominee' && r.data.existing?.id === nomId, r.data);

/* ô "Tác giả hoặc Link": link ⇒ referenceUrl, chữ ⇒ author */
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v4', ip: 'ip4', title: 'Whale Store xoxo', authorOrLink: 'https://example.com/whale' });
ck('link vào referenceUrl', r.data.ok && r.data.nominee.referenceUrl === 'https://example.com/whale' && r.data.nominee.author === '', r.data);
const whaleId = r.data.nominee.id;
ck('whale lên ĐẦU (trước cả nom trước)', (await call('/current?voter=v9')).data.nominees[0]?.id === whaleId);
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v4', ip: 'ip4', title: 'Reverse With Me', authorOrLink: 'Key?' });
ck('chữ vào author', r.data.ok && r.data.nominee.author === 'Key?', r.data);

/* ---- chặn spam đề xuất: 3/giờ theo người bầu và theo IP ---- */
for (let i = 0; i < 3; i++) {
  const rr = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v5', ip: 'ip5-' + i, title: 'Truyện spam số ' + i });
  ck('spam voter lần ' + (i + 1) + ' được qua', rr.data.ok === true, rr.data);
}
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v5', ip: 'ip5-x', title: 'Truyện spam bốn' });
ck('spam voter lần 4 bị 429', r.status === 429 && r.data.code === 'rate-limited', r.data);
for (let i = 0; i < 3; i++) {
  await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v6-' + i, ip: 'ip-shared', title: 'Truyện chung IP ' + i });
}
r = await call('/nominate', 'POST', { campaignId: 'c1', voter: 'v6-z', ip: 'ip-shared', title: 'Truyện chung IP bốn' });
ck('spam IP lần 4 bị 429', r.status === 429, r.data);

/* ---- bổ sung thông tin: hết cờ needsEnrich ---- */
r = await call('/admin/nominee-update', 'POST', { id: nomId, patch: { coverUrl: 'https://img.example/mua-he.jpg', synopsis: 'Văn án mùa hè.', author: 'Tác Giả X', tags: ['Thanh xuân'] } });
ck('enrich xong needsEnrich=false', r.data.ok && r.data.nominee.needsEnrich === false && r.data.nominee.author === 'Tác Giả X', r.data);

/* ---- gộp trùng: phiếu + allocations trong phiếu đã gửi dồn sang bộ đích ---- */
r = await call('/vote', 'POST', { campaignId: 'c1', voter: 'v9', allocations: { [whaleId]: 2 } });
ck('v9 dồn 2 cho whale', r.data.ok === true, r.data);
const whaleVotesBefore = (await call('/admin/results?campaignId=c1')).data.nominees.find((n) => n.id === whaleId)?.votes;
r = await call('/admin/merge', 'POST', { fromId: whaleId, toId: busabaId });
ck('merge ok', r.data.ok === true, r.data);
ck('busaba nhận thêm phiếu whale', r.data.nominee.votes === 3 + whaleVotesBefore, r.data.nominee);
r = await call('/current?voter=v9');
ck('phiếu của v9 chuyển sang busaba', r.data.myBallot?.allocations?.[busabaId] === 2 && r.data.myBallot?.allocations?.[whaleId] === undefined, r.data.myBallot);
ck('whale biến mất khỏi danh sách công khai', !r.data.nominees.some((n) => n.id === whaleId));

/* ---- ẩn ứng viên: mất khỏi công khai, còn trong kết quả quản trị ---- */
r = await call('/admin/nominee-update', 'POST', { id: mermaidId, patch: { status: 'hidden' } });
ck('ẩn mermaid ok', r.data.ok && r.data.nominee.status === 'hidden', r.data);
r = await call('/current?voter=v1');
ck('mermaid không còn công khai', !r.data.nominees.some((n) => n.id === mermaidId));
r = await call('/admin/results?campaignId=c1');
ck('results vẫn thấy mermaid hidden', r.data.nominees.some((n) => n.id === mermaidId && n.status === 'hidden'));
ck('results có lời nhắn của v1', r.data.ballots.some((b) => b.note === 'ủng hộ tram'));
ck('results đếm voter đúng', r.data.voterCount === 3, r.data.voterCount);

/* ---- đợt hết hạn: không bầu được, kết quả tự mở ---- */
await sleep(5);
r = await call('/admin/campaign', 'POST', { campaign: { id: 'c2', label: 'Đợt cũ', maxVotesPerUser: 3, endsAt: past, showResultsMode: 'after_end', autoPublishNomination: true, status: 'active' } });
ck('tạo đợt c2 đã hết hạn', r.data.ok && r.data.campaign.ended === true, r.data);
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c2', title: 'Truyện đợt cũ' } });
const oldId = r.data.nominee.id;
r = await call('/vote', 'POST', { campaignId: 'c2', voter: 'v1', allocations: { [oldId]: 1 } });
ck('bầu đợt hết hạn 409 ended', r.status === 409 && r.data.code === 'ended', r.data);
r = await call('/current?voter=v-chua-bau');
ck('after_end + hết hạn ⇒ kết quả mở', r.data.campaign?.id === 'c2' && r.data.showResults === true && r.data.nominees[0]?.votes === 0, r.data);

/* ---- hạn mặc định 2 tuần: tạo đợt KHÔNG đặt endsAt ⇒ tự +14 ngày ---- */
await sleep(5);
{
  const before = Date.now();
  r = await call('/admin/campaign', 'POST', { campaign: { label: 'Đợt hạn mặc định', status: 'closed' } });
  const endTs = Date.parse(r.data.campaign?.endsAt || '');
  ck('tạo đợt không endsAt ⇒ hạn mặc định ~2 tuần',
    r.data.ok === true && Number.isFinite(endTs)
      && endTs > before + 13 * 86400000 && endTs < before + 15 * 86400000, r.data);
}

/* ---- wishlist khi chưa có đợt + archived chuyển trang sang idle ---- */
r = await call('/wishlist', 'POST', { voter: 'w1', ip: 'ip9', title: 'Gợi Ý Mới', authorOrLink: 'Tác Giả Gợi' });
ck('wishlist tạo mới 201 count=1', r.status === 201 && r.data.ok && r.data.wishlist.requestCount === 1, r.data);
r = await call('/wishlist', 'POST', { voter: 'w2', ip: 'ip10', title: 'goi y moi' });
ck('wishlist trùng không dấu ⇒ gộp count=2', r.data.ok && r.data.merged === true && r.data.wishlist.requestCount === 2, r.data);
r = await call('/admin/wishlist');
ck('admin wishlist 1 dòng count=2', r.data.ok && r.data.wishlist.length === 1 && r.data.wishlist[0].requestCount === 2, r.data);
await sleep(5);
r = await call('/admin/campaign', 'POST', { campaign: { id: 'c3', label: 'Đợt lưu trữ', maxVotesPerUser: 3, endsAt: new Date(Date.now() + 86400000).toISOString(), showResultsMode: 'after_end', autoPublishNomination: true, status: 'active' } });
ck('tạo đợt c3 để lưu trữ', r.data.ok === true, r.data);
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c3', title: 'Truyện Lưu Trữ A' } });
const archA = r.data.nominee.id;
r = await call('/admin/nominee-add', 'POST', { nominee: { campaignId: 'c3', title: 'Truyện Lưu Trữ B' } });
const archB = r.data.nominee.id;
r = await call('/vote', 'POST', { campaignId: 'c3', voter: 'va', allocations: { [archA]: 2 } });
ck('bầu c3 A=2', r.data.ok === true, r.data);
r = await call('/vote', 'POST', { campaignId: 'c3', voter: 'vb', allocations: { [archB]: 1 } });
ck('bầu c3 B=1', r.data.ok === true, r.data);
r = await call('/admin/campaign', 'POST', { campaign: { id: 'c3', status: 'archived' } });
ck('đưa c3 vào lưu trữ', r.data.ok && r.data.campaign.status === 'archived', r.data);
{
  const camps = (await call('/admin/campaigns', 'GET')).data.campaigns || [];
  for (const c of camps) {
    if (c.id !== 'c3') await call('/admin/campaign', 'POST', { campaign: { id: c.id, status: 'archived' } });
  }
}
r = await call('/current?voter=va');
ck('hết đợt hiện tại ⇒ mode idle + lưu trữ c3 đúng Top', r.data.mode === 'idle' && r.data.campaign === null
  && r.data.lastClosedArchive?.campaign?.id === 'c3'
  && r.data.lastClosedArchive.nominees[0]?.title === 'Truyện Lưu Trữ A'
  && r.data.lastClosedArchive.nominees[0]?.votes === 2, r.data.lastClosedArchive);

/* ---- tổng kết ---- */
console.log(JSON.stringify({
  errors: fail,
  checks: [
    'norm-title', 'empty-current', 'admin-campaign+nominee-add+dup', 'hạn mặc định 2 tuần',
    'after_vote ẩn phiếu trước khi bầu', 'bầu dồn 2+1 + mở kết quả',
    'chống bầu trùng 409 / tổng vượt trần / phiếu 0 / ứng viên lạ',
    'đề xuất lên đầu + needsEnrich + trùng không dấu + link/author + spam 3/giờ theo voter&IP',
    'enrich hết cờ', 'merge dồn phiếu + allocations', 'ẩn ứng viên',
    'đợt hết hạn 409 + after_end tự mở kết quả',
    'wishlist gộp trùng + archived ⇒ idle kèm lastClosedArchive',
  ],
}));
sql.close();
if (fail.length) process.exit(1);
