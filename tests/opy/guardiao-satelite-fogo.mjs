import test from 'node:test';
import assert from 'node:assert/strict';
import { searchSatelliteFires, importSatelliteFiresToState } from '../../preview/server/satelite-fogo.mjs';

const mockTerra = {
  id: 'terra-marajo-1',
  nome: 'Marajo-PA',
  uf: 'PA',
  coordenadas: [
    [-0.1, -50.9],
    [-0.1, -48.4],
    [-2.0, -48.4],
    [-2.0, -50.9]
  ]
};

const mockFetch = async (url) => {
  if (String(url).includes('painel-do-fogo')) {
    return {
      ok: true,
      json: async () => ([
        {
          id_evento: 9001,
          status_evento: 'Ativo',
          persistencia_dias: 12,
          area_total_evento: 45.5,
          latitude: -0.85,
          longitude: -49.55,
          municipio: 'Anajás - PA',
          unidade_conservacao: 'APA do Arquipélago do Marajó',
          dt_ultima_visao: '2027-01-02T05:00:00Z'
        },
        {
          id_evento: 9002,
          status_evento: 'Ativo',
          persistencia_dias: 5,
          area_total_evento: 10.0,
          latitude: -23.55,
          longitude: -46.63,
          municipio: 'São Paulo - SP',
          dt_ultima_visao: '2027-01-02T05:00:00Z'
        }
      ])
    };
  }
  if (String(url).endsWith('/Brasil/')) {
    return { ok: true, text: async () => '<a href="focos_diario_br_20270102.csv">csv</a>' };
  }
  return {
    ok: true,
    text: async () => [
      'id,lat,lon,data_hora_gmt,satelite,municipio,estado,pais,municipio_id,estado_id,pais_id,numero_dias_sem_chuva,precipitacao,risco_fogo,bioma,frp',
      'f1,-0.80,-49.60,2027-01-02 04:29:00,NOAA-21,ANAJAS,PARA,Brasil,1500701,15,33,4,0.0,0.9,Amazonia,88.5',
      'f2,-23.55,-46.63,2027-01-02 04:29:00,NOAA-21,SAO PAULO,SAO PAULO,Brasil,3550308,35,33,2,0.0,0.4,Mata Atlantica,12.0'
    ].join('\n')
  };
};

test('searchSatelliteFires filtra pela terra demarcada e omite nomes de portais externos', async () => {
  const res = await searchSatelliteFires({ terra: mockTerra, dias: 3 }, { fetchImpl: mockFetch });
  assert.equal(res.itens.length, 2, 'Deve retornar apenas os 2 registros dentro de Marajo-PA (excluindo SP)');
  for (const it of res.itens) {
    assert.equal(it.terraId, 'terra-marajo-1');
    assert.doesNotMatch(it.descricao, /CENSIPAM|SIPAM|INPE|BDQueimadas|NASA|FIRMS/i, 'Descrição não deve expor nomes de portais externos');
  }
});

test('importSatelliteFiresToState grava sem duplicar e com autor neutro do Guardião', async () => {
  const res = await searchSatelliteFires({ terra: mockTerra, dias: 3 }, { fetchImpl: mockFetch });
  const state = { guardiao: { denuncias: [] } };
  const r1 = importSatelliteFiresToState(state, { id: 'adm1', name: 'Liderança' }, res.itens);
  assert.equal(r1.added, 2);
  assert.equal(r1.skipped, 0);
  assert.equal(state.guardiao.denuncias[0].autor_nome, 'Monitoramento Automatizado · Guardião');

  const r2 = importSatelliteFiresToState(state, { id: 'adm1', name: 'Liderança' }, res.itens);
  assert.equal(r2.added, 0);
  assert.equal(r2.skipped, 2);
});
