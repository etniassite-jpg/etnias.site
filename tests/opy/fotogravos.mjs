import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  fotogravosAction,
  fotogravosPrepareUpload,
  fotogravosView,
  fotogravosMedia,
  fotogravosDownloadOriginal
} from '../../preview/server/fotogravos.mjs';

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'fg-test-'));
  const state = {
    accounts: [
      { id: 'u-admin', name: 'Cacique Admin', username: 'admin', role: 'admin' },
      { id: 'u-manager', name: 'Curadora Fotogravos', username: 'curadora' },
      { id: 'u-photog', name: 'Kauã Fotógrafo', username: 'kaua', povo: 'Guarani' },
      { id: 'u-buyer', name: 'Compradora Rede', username: 'compradora' }
    ]
  };
  const savedMedia = new Map();
  const saveMedia = async (id, bytes, type) => { savedMedia.set(id, { bytes, type }); };
  const mediaInput = item => {
    if (!item?.data) return null;
    const [, type, b64] = /^data:([^;]+);base64,(.+)$/.exec(item.data) || [];
    if (!type || !b64) return null;
    return { id: '11111111-1111-4111-8111-' + String(savedMedia.size + 100000000000).slice(0, 12), kind: 'image', type, bytes: Buffer.from(b64, 'base64') };
  };
  return { dir, state, savedMedia, saveMedia, mediaInput };
}

test('Fotogravos Indígenas: fluxo completo (gestor, fotógrafo, marca-d\'água, original privado, comissão, compra, download e repasse)', async () => {
  const { dir, state, savedMedia, saveMedia, mediaInput } = makeFixture();
  try {
    const [mainAdmin, manager, photog, buyer] = state.accounts;

    // 1. Admin principal escolhe gestor exclusivo do Fotogravos (sem dar admin geral)
    fotogravosAction(state, mainAdmin, { action: 'fotogravos_admin_set_managers', userId: manager.id }, {}, { baseDir: dir });
    assert.equal(fotogravosView(state, manager).isFotogravosAdmin, true);
    assert.equal(fotogravosView(state, manager).isMainAdmin, false);

    // 2. Fotógrafo envia cadastro + gestor aprova
    fotogravosAction(state, photog, {
      action: 'fotogravos_photographer_apply',
      nome: 'Kauã Guarani',
      povo: 'Guarani',
      comunidade: 'Aldeia Boa Vista',
      bio: 'Registro territorial e memória.',
      autorizacaoDireitos: true
    });
    const phId = state.fotogravos.photographers[0].id;
    fotogravosAction(state, manager, { action: 'fotogravos_admin_photographer_decide', id: phId, status: 'aprovado' });

    // 3. Fotógrafo publica obra original (privada) -> gera prévia com marca-d'água e guarda original fora de savedMedia
    const up = await fotogravosPrepareUpload({
      autorNome: 'Kauã Guarani',
      photo: { name: 'rio.png', data: PNG_1X1 }
    }, { mediaInput, saveMedia, dataDir: dir });
    assert.ok(up.previewMediaId);
    assert.ok(up.originalFile);
    assert.ok(savedMedia.has(up.previewMediaId));

    fotogravosAction(state, photog, {
      action: 'fotogravos_photo_save',
      autorNome: 'Kauã Guarani',
      titulo: 'Nascer do Sol no Rio',
      descricao: 'Registro da manhã na aldeia.',
      categoria: 'territorio',
      keywords: 'rio, alvorada, guarani',
      licencas: [{ tipo: 'pessoal', preco: '100,00' }, { tipo: 'exclusiva', preco: '500,00' }],
      autorizacaoDireitos: true
    }, up);

    const photo = state.fotogravos.photos[0];
    // Não aparece na vitrine pública antes de publicada
    assert.equal(fotogravosView(state, buyer).photos.length, 0);
    assert.equal(fotogravosMedia(state, buyer, photo.previewMediaId), null);

    // Gestor publica obra na vitrine coletiva
    fotogravosAction(state, manager, { action: 'fotogravos_admin_photo_decide', id: photo.id, status: 'publicada' });
    const pubView = fotogravosView(state, buyer);
    assert.equal(pubView.photos.length, 1);
    assert.equal(pubView.photos[0].autorNome, 'Kauã Guarani');
    assert.ok(fotogravosMedia(state, buyer, photo.previewMediaId));

    // 4. Configura comissão de 15% e compra obra
    fotogravosAction(state, manager, { action: 'fotogravos_admin_commission_save', percent: 15, justification: 'Política padrão' });
    const ordRes = fotogravosAction(state, buyer, { action: 'fotogravos_order_create', photoId: photo.id, licenca: 'pessoal' });
    const order = ordRes.orders[0];
    assert.equal(order.grossCents, 10000);
    assert.equal(order.etniaCents, 1500);
    assert.equal(order.photographerCents, 8500);

    // Download bloqueado antes da confirmação do pagamento
    await assert.rejects(() => fotogravosDownloadOriginal(state, buyer, new URLSearchParams({ orderId: order.id, token: 'bad' }), dir), /confirm/);

    // Gestor confirma pagamento -> libera download seguro com token válido e registra saldo
    fotogravosAction(state, manager, { action: 'fotogravos_admin_order_confirm', orderId: order.id, status: 'confirmado' });
    const buyerView = fotogravosView(state, buyer);
    const dlUrl = new URL('https://etnias.site' + buyerView.myOrders[0].downloadUrl);
    const dl = await fotogravosDownloadOriginal(state, buyer, dlUrl.searchParams, dir);
    assert.ok(dl.buffer.length > 0);
    assert.match(dl.filename, /nascer-do-sol-no-rio/);

    // Outro usuário não consegue baixar o original de outro comprador
    await assert.rejects(() => fotogravosDownloadOriginal(state, photog, dlUrl.searchParams, dir), /comprador/);

    // 5. Extrato do fotógrafo e solicitação/pagamento de repasse
    const phView = fotogravosView(state, photog);
    assert.equal(phView.myFinance.availableCents, 8500);
    assert.equal(phView.myFinance.etniaCents, 1500);

    fotogravosAction(state, photog, { action: 'fotogravos_payout_request', chavePixOuConta: 'pix@kaua.org', valor: '85,00' });
    const payoutId = state.fotogravos.payouts[0].id;
    fotogravosAction(state, manager, { action: 'fotogravos_admin_payout_decide', id: payoutId, status: 'pago', note: 'PIX-E2E-123' });
    const afterPayout = fotogravosView(state, photog);
    assert.equal(afterPayout.myFinance.availableCents, 0);
    assert.equal(afterPayout.myFinance.paidOutCents, 8500);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
