import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { groupCallAction, groupCallsView } from '../../preview/server/groupcalls.mjs';

const host = { id: 'host-1', name: 'Cacique Aruanã' };
const guest = { id: 'guest-2', name: 'Convidada Tainá' };
const outsider = { id: 'out-3', name: 'Fora da Sala' };

function makeState() {
  return {
    chatGroups: [{ id: 'g1', name: 'Assembleia da Aldeia', members: ['id:host-1'] }],
    groupCalls: [],
    dms: [],
    accounts: [],
  };
}

test('group call invite link: gera token, bloqueia sem token, libera convidado e encerra com a sala', () => {
  const state = makeState();
  const t0 = 1_700_000_000_000;

  // 1. Host inicia chamada de vídeo em grupo
  const started = groupCallAction(state, host, { action: 'gcall_start', groupKey: 'group:g1', kind: 'video' }, t0);
  assert.ok(started.callId);

  const hostView = groupCallsView(state, host, new URLSearchParams(), {}, t0 + 100);
  assert.equal(hostView.calls.length, 1);
  const token = hostView.calls[0].inviteToken;
  assert.ok(typeof token === 'string' && token.length >= 12, 'inviteToken deve ser gerado');

  // 2. Quem não é do grupo não vê a chamada antes de usar o convite
  const beforeGuestView = groupCallsView(state, guest, new URLSearchParams(), {}, t0 + 150);
  assert.equal(beforeGuestView.calls.length, 0);

  // 3. Sem token ou com token inválido -> 403
  assert.throws(
    () => groupCallAction(state, outsider, { action: 'gcall_join', callId: started.callId }, t0 + 200),
    err => err.status === 403
  );
  assert.throws(
    () => groupCallAction(state, outsider, { action: 'gcall_join', callId: started.callId, inviteToken: 'token-errado' }, t0 + 250),
    err => err.status === 403
  );

  // 4. Convidado entra com inviteToken válido
  const joined = groupCallAction(state, guest, { action: 'gcall_join', callId: started.callId, inviteToken: token }, t0 + 300);
  assert.equal(joined.callId, started.callId);

  const guestView = groupCallsView(state, guest, new URLSearchParams(), {}, t0 + 350);
  assert.equal(guestView.calls.length, 1);
  assert.equal(guestView.calls[0].joined, true);
  assert.equal(guestView.calls[0].members.length, 2);

  // 5. Convidado consegue enviar beat e sinal WebRTC para o host
  groupCallAction(state, guest, { action: 'gcall_beat', callId: started.callId }, t0 + 400);
  groupCallAction(state, guest, {
    action: 'gcall_signal',
    callId: started.callId,
    to: 'id:host-1',
    type: 'offer',
    sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=etnias\r\nt=0 0\r\n',
  }, t0 + 450);

  const hostSignals = groupCallsView(state, host, new URLSearchParams(), {}, t0 + 500).calls[0].signals;
  assert.equal(hostSignals.length, 1);
  assert.equal(hostSignals[0].from, 'id:guest-2');
  assert.equal(hostSignals[0].type, 'offer');

  // 6. Ambos saem -> sala encerra e link antigo deixa de valer (404)
  groupCallAction(state, guest, { action: 'gcall_leave', callId: started.callId }, t0 + 600);
  const ended = groupCallAction(state, host, { action: 'gcall_leave', callId: started.callId }, t0 + 650);
  assert.equal(ended.rt.ended, true);

  assert.throws(
    () => groupCallAction(state, outsider, { action: 'gcall_join', callId: started.callId, inviteToken: token }, t0 + 700),
    err => err.status === 404
  );
});

test('preview/calls.js expõe convite por link e compartilhamento de tela (PC e celular)', () => {
  const src = fs.readFileSync(new URL('../../preview/calls.js', import.meta.url), 'utf8');
  assert.match(src, /shareGroupInvite/);
  assert.match(src, /toggleGroupScreenShare/);
  assert.match(src, /getDisplayMedia/);
  assert.match(src, /replaceTrack/);
  assert.match(src, /inviteToken/);
  assert.match(src, /IDLE_POLL_MS\s*=\s*15000/);
});
