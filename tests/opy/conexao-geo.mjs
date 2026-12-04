import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineKm,
  nearestKnownCity,
  conexaoAction,
  conexaoDiscoveryView,
  GEO_RETENTION_DAYS,
  CONEXAO_RADIUS_OPTIONS
} from '../../preview/server/conexao.mjs';
import { accountAction } from '../../preview/server/account.mjs';

function makeState() {
  return {
    accounts: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Ana SP', username: 'ana', createdAt: 1000 },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Beto Guarulhos', username: 'beto', createdAt: 1000, location: { city: 'Guarulhos', uf: 'SP', country: 'BR' } },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Caio Santos', username: 'caio', createdAt: 1000, location: { city: 'Santos', uf: 'SP', country: 'BR' } },
      { id: '44444444-4444-4444-8444-444444444444', name: 'Dara Campinas', username: 'dara', createdAt: 1000, location: { city: 'Campinas', uf: 'SP', country: 'BR' } },
      { id: '55555555-5555-4555-8555-555555555555', name: 'Eloá Rio', username: 'eloa', createdAt: 1000, location: { city: 'Rio de Janeiro', uf: 'RJ', country: 'BR' } },
      { id: '66666666-6666-4666-8666-666666666666', name: 'Tainá Manaus', username: 'taina', createdAt: 1000, location: { city: 'Manaus', uf: 'AM', country: 'BR' } },
      { id: '77777777-7777-4777-8777-777777777777', name: 'Vini Vizinho', username: 'vini', createdAt: 1000, conexaoGeo: { lat: -23.55, lon: -46.63, updatedAt: 1000000, expiresAt: 1000000 + 30 * 864e5 } }
    ],
    follows: {},
    friends: {},
    communities: [],
    events: []
  };
}

test('Haversine e fallback gratuito nearestKnownCity calculam distâncias com precisão', () => {
  const sp = [-23.55, -46.63];
  const guarulhos = [-23.45, -46.53];
  const campinas = [-22.90, -47.06];
  const rio = [-22.90, -43.17];

  const dG = haversineKm(sp, guarulhos);
  const dC = haversineKm(sp, campinas);
  const dR = haversineKm(sp, rio);
  assert.ok(dG >= 12 && dG <= 18, `SP-Guarulhos esperado ~15km, veio ${dG}`);
  assert.ok(dC >= 80 && dC <= 90, `SP-Campinas esperado ~85km, veio ${dC}`);
  assert.ok(dR >= 350 && dR <= 365, `SP-Rio esperado ~357km, veio ${dR}`);

  const near = nearestKnownCity(-23.5505, -46.6333);
  assert.equal(near.city, 'São Paulo');
  assert.equal(near.uf, 'SP');
  assert.equal(near.country, 'BR');
});

test('conexao_geo_set exige autorização, protege coordenadas exatas e filtra raios 20–200 km', () => {
  const now = 1_000_000;
  const state = makeState();
  const ana = state.accounts[0];

  // Desativa permissão primeiro: tentativa sem authorized=true deve ser barrada (403)
  conexaoAction(state, ana, { action: 'conexao_prefs_save', privacy: { allowGeolocation: false } }, null, now);
  assert.throws(() => conexaoAction(state, ana, { action: 'conexao_geo_set', lat: -23.55052, lon: -46.63331 }, null, now), e => e.status === 403);

  // Autorização explícita (authorized=true) habilita e grava apenas coordenada aproximada (~1 km) com retenção LGPD de 30 dias
  const setRes = conexaoAction(state, ana, { action: 'conexao_geo_set', lat: -23.55052, lon: -46.63331, authorized: true }, null, now);
  assert.equal(setRes.geoUpdated, true);
  assert.equal(setRes.throttled, false);
  assert.equal(ana.conexaoGeo.lat, -23.55);
  assert.equal(ana.conexaoGeo.lon, -46.63);
  assert.equal(ana.conexaoGeo.expiresAt, now + GEO_RETENTION_DAYS * 864e5);
  assert.equal(setRes.myGeoStatus.source, 'gps');
  assert.equal(setRes.myGeoStatus.city, 'São Paulo');
  assert.equal('lat' in setRes.myGeoStatus, false, 'nunca retorna latitude crua ao cliente');
  assert.equal('lon' in setRes.myGeoStatus, false, 'nunca retorna longitude crua ao cliente');

  // Atualização redundante (< 300 m e < 15 s) é controlada pelo throttle do servidor
  const dupRes = conexaoAction(state, ana, { action: 'conexao_geo_set', lat: -23.5506, lon: -46.6334, authorized: true }, null, now + 5000);
  assert.equal(dupRes.throttled, true);

  // Busca por proximidade: 20 km inclui Vizinho (<2 km) e Guarulhos (~15 km), exclui Santos/Campinas/Rio
  const v20 = conexaoDiscoveryView(state, ana, new URLSearchParams({ radiusKm: '20', proximityOnly: '1', sort: 'distance' }), null, now + 1000);
  assert.deepEqual(v20.radiusOptions, CONEXAO_RADIUS_OPTIONS);
  const names20 = v20.profiles.map(p => p.name);
  assert.ok(names20.includes('Vini Vizinho'));
  assert.ok(names20.includes('Beto Guarulhos'));
  assert.equal(names20.includes('Caio Santos'), false);
  assert.equal(names20.includes('Dara Campinas'), false);
  assert.equal(names20.includes('Eloá Rio'), false);

  // Privacidade: perfil muito próximo (< 2 km) exibe "Menos de 2 km" e nunca coordenadas exatas
  const vini = v20.profiles.find(p => p.name === 'Vini Vizinho');
  assert.equal(vini.distanceLabel, 'Menos de 2 km');
  assert.equal('lat' in vini, false);
  assert.equal('lon' in vini, false);
  assert.equal('conexaoGeo' in vini, false);

  // Raio de 100 km inclui Santos (~55 km) e Campinas (~85 km), mas exclui Rio (~357 km)
  const v100 = conexaoDiscoveryView(state, ana, new URLSearchParams({ radiusKm: '100', proximityOnly: '1', sort: 'distance' }), null, now + 1000);
  const names100 = v100.profiles.map(p => p.name);
  assert.ok(names100.includes('Caio Santos'));
  assert.ok(names100.includes('Dara Campinas'));
  assert.equal(names100.includes('Eloá Rio'), false);
});

test('LGPD: retenção de 30 dias expira coordenadas antigas e conexao_geo_clear apaga imediatamente', () => {
  const now = 1_000_000;
  const state = makeState();
  const ana = state.accounts[0];
  conexaoAction(state, ana, { action: 'conexao_geo_set', lat: -23.55, lon: -46.63, authorized: true }, null, now);
  assert.ok(ana.conexaoGeo);

  // Após 31 dias, as coordenadas expiradas são ignoradas automaticamente
  const future = now + 31 * 864e5;
  const expiredView = conexaoDiscoveryView(state, ana, new URLSearchParams({ radiusKm: '50' }), null, future);
  assert.equal(expiredView.myGeoStatus.hasGps, false);

  // Limpeza imediata pelo usuário
  const cleared = conexaoAction(state, ana, { action: 'conexao_geo_clear', disable: true }, null, now + 1000);
  assert.equal(cleared.geoCleared, true);
  assert.equal(ana.conexaoGeo, undefined);
  assert.equal(cleared.myGeoStatus.allowGeolocation, false);
  assert.equal(cleared.myGeoStatus.hasGps, false);

  // Revogação geral de consentimento de localização em accountAction também apaga conexaoGeo
  conexaoAction(state, ana, { action: 'conexao_geo_set', lat: -23.55, lon: -46.63, authorized: true }, null, now + 2000);
  accountAction(state, ana, { action: 'consent_update', location: false }, 'sess-1', now + 3000);
  assert.equal(ana.conexaoGeo, undefined);
  assert.equal(ana.location, undefined);
});

test('Fallback manual (País/Estado/Cidade) funciona sem GPS e participa da busca por proximidade e cidade', () => {
  const now = 1_000_000;
  const state = makeState();
  const ana = state.accounts[0];

  // GPS desativado
  conexaoAction(state, ana, { action: 'conexao_geo_clear', disable: true }, null, now);

  // Define localização manual: Brasil / AM / Manaus
  const man = conexaoAction(state, ana, { action: 'conexao_manual_location_set', country: 'BR', uf: 'AM', city: 'Manaus' }, null, now + 100);
  assert.equal(man.manualLocationSaved, true);
  assert.equal(man.myGeoStatus.source, 'manual');
  assert.equal(man.myGeoStatus.city, 'Manaus');
  assert.equal(man.myGeoStatus.uf, 'AM');
  assert.equal(man.myGeoStatus.hasCoords, true);

  // Busca por proximidade (20 km) encontra Tainá em Manaus mesmo sem GPS!
  const v = conexaoDiscoveryView(state, ana, new URLSearchParams({ radiusKm: '20', proximityOnly: '1' }), null, now + 200);
  assert.deepEqual(v.profiles.map(p => p.name), ['Tainá Manaus']);

  // Filtro explícito por Estado (UF=RJ) encontra Eloá no Rio mesmo estando em Manaus
  const vRj = conexaoDiscoveryView(state, ana, new URLSearchParams({ radiusKm: '200', uf: 'RJ' }), null, now + 200);
  assert.deepEqual(vRj.profiles.map(p => p.name), ['Eloá Rio']);

  // Filtro por cidade funciona mesmo sem GPS e após limpar localização manual
  conexaoAction(state, ana, { action: 'conexao_geo_clear', disable: true, clearManual: true }, null, now + 300);
  const vCity = conexaoDiscoveryView(state, ana, new URLSearchParams({ uf: 'RJ', city: 'Rio' }), null, now + 400);
  assert.deepEqual(vCity.profiles.map(p => p.name), ['Eloá Rio']);
});
