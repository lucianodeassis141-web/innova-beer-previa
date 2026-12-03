// Pedidos de entrega: o que chega do Zé Delivery, do iFood e do telefone/WhatsApp da loja.
// Caminho de cada pedido: novo -> separando -> pronto -> saiu -> entregue (ou recusado / cancelado).
// Aceitar é o que vira venda: baixa o estoque pelo lote que vence primeiro e entra no caixa, no lucro e no mapa.
import { Erro, iso, CANAIS, centavos, fone as limparFone } from './giro.js';
import { bairro as acharBairro } from './bairros.js';

export const STATUS = { novo: 'Chegando', separando: 'Separando', pronto: 'Pronto', saiu: 'Saiu para entrega', entregue: 'Entregue', recusado: 'Recusado', cancelado: 'Cancelado' };
export const MOTIVOS_RECUSA = ['Item em falta', 'Fora da área de entrega', 'Loja fechando', 'Cliente pediu para cancelar', 'Endereço não encontrado', 'Outro'];
export const PAGAMENTOS = { online: 'Pago no app', dinheiro: 'Dinheiro na entrega', cartao: 'Cartão na entrega', pix: 'Pix na entrega' };
export const NOME_CANAL_PEDIDO = { ...CANAIS, balcao: 'Entrega da loja' };
// Minutos para aceitar antes de o app cancelar. Zé: 11 min, o que aparece nos sistemas de caixa que integram com ele.
// iFood: 8 min é exemplo, a confirmar no contrato. Entrega da loja não vence.
export const PRAZOS_PADRAO = { ze: 11, ifood: 8, balcao: 0 };
// Onde o pedido é aceito. Hoje a API do Zé só libera leitura: o aceite fica no Seu Zé e o Giro confirma depois.
export const ACEITE_PADRAO = { ze: 'seu_ze', ifood: 'giro', balcao: 'giro' };
const SEGUE = { separando: ['pronto', 'saiu'], pronto: ['saiu'], saiu: ['entregue'] };
const QUANDO = { pronto: 'pronto_em', saiu: 'saiu_em', entregue: 'entregue_em' };
const seg = (a, z) => Math.round((new Date(z.replace(' ', 'T')) - new Date(a.replace(' ', 'T'))) / 1000);

export function criarPedidos(b, G) {
  const prazos = () => ({ ...PRAZOS_PADRAO, ...b.config('prazos', {}) });
  const aceite = () => ({ ...ACEITE_PADRAO, ...b.config('aceite', {}) });
  const ev = (id, evento, u) => b.faz('insert into pedido_eventos (pedido_id, evento, usuario, em) values (?, ?, ?, ?)', id, evento, u, G.t());
  const ler = (id) => { const p = b.um('select * from pedidos where id = ?', Number(id)); if (!p) throw new Erro('Pedido não encontrado.', 404); return p; };
  const valido = (lojaId, produtoId) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', lojaId, produtoId, G.hoje()).q;

  // pedido que passou do prazo sem aceite: o app cancela sozinho, o Giro marca igual
  function expirar() {
    const agora = G.t();
    for (const p of b.todos("select id, prazo_aceite from pedidos where status = 'novo' and prazo_aceite is not null and prazo_aceite < ?", agora)) {
      b.faz("update pedidos set status = 'cancelado', motivo = 'Não foi aceito a tempo', fechado_em = ? where id = ?", p.prazo_aceite, p.id);
      ev(p.id, 'venceu o prazo', 'sistema');
    }
  }

  function chegar({ canal, ref, loja, cliente, fone, endereco, bairro, lat, lon, pagamento, troco, obs, itens }, u = 'integração') {
    if (!CANAIS[canal]) throw new Erro('Canal do pedido inválido.');
    const l = G.loja(loja);
    let r = ref ? String(ref).trim().slice(0, 30) : '';
    if (!r && canal === 'balcao') r = 'ENT-' + String((b.um("select count(*) n from pedidos where canal = 'balcao'").n || 0) + 1).padStart(4, '0');
    if (!r) throw new Erro('Pedido sem número.');
    if (b.um('select id from pedidos where canal = ? and ref = ?', canal, r) || b.um('select id from vendas where canal = ? and ref = ?', canal, r)) throw new Erro(`O pedido ${r} do ${NOME_CANAL_PEDIDO[canal]} já chegou.`, 409);
    if (!Array.isArray(itens) || !itens.length) throw new Erro('O pedido está sem produto.');
    const ii = itens.map((i) => {
      const p = i.produto_id ? G.produto(i.produto_id) : b.um('select * from produtos where ean = ? or sku = ?', String(i.ean ?? ''), String(i.sku ?? ''));
      if (!p) throw new Erro(`Produto do pedido não cadastrado no Giro: ${i.ean || i.sku}.`, 422);
      const q = Number(i.qtd); if (!Number.isInteger(q) || q <= 0 || q > 2000) throw new Erro('Quantidade inválida.');
      return { produto_id: p.id, qtd: q, preco_cent: i.preco_cent > 0 ? Math.round(i.preco_cent) : G.precoAgora(p, l.id).preco };
    });
    const total = ii.reduce((s, x) => s + x.preco_cent * x.qtd, 0);
    const pg = PAGAMENTOS[pagamento] ? pagamento : canal === 'balcao' ? 'dinheiro' : 'online';
    if (canal === 'balcao' && pg === 'online') throw new Erro('Entrega da loja não tem pagamento pelo app.');
    const tr = pg === 'dinheiro' && troco ? centavos(troco) : null;
    if (tr != null && tr < total) throw new Erro('O troco é para quanto? O valor precisa ser maior que o total.');
    const f = fone ? limparFone(fone) : '';
    if (fone && !f) throw new Erro('Telefone do cliente não entendido. Use DDD e número.');
    const nome = String(cliente ?? '').trim().slice(0, 60);
    if (canal === 'balcao' && !nome && !f) throw new Erro('Coloque o nome ou o telefone do cliente.');
    const end = String(endereco ?? '').trim().slice(0, 120);
    if (canal === 'balcao' && !end) throw new Erro('Coloque o endereço da entrega.');
    const bb = acharBairro(bairro), pz = prazos()[canal] || 0, a = G.agora();
    const id = Number(b.faz(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, cliente_fone, endereco, bairro, lat, lon, pagamento, troco_cent, obs, itens, total_cent, prazo_aceite, chegou_em)
      values (?, ?, ?, 'novo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, canal, r, l.id, nome || null, f || null, end || null, bb?.nome ?? null,
      Number.isFinite(Number(lat)) && lat != null && lat !== '' ? Number(lat) : null, Number.isFinite(Number(lon)) && lon != null && lon !== '' ? Number(lon) : null,
      pg, tr, obs ? String(obs).trim().slice(0, 200) : null, JSON.stringify(ii), total, pz ? iso(new Date(a.getTime() + pz * 60e3)) : null, G.t()).lastInsertRowid);
    ev(id, 'chegou', u);
    return { id, ref: r, total_cent: total, loja: l.nome, canal };
  }

  function aceitar(id, u) {
    return b.tx(() => {
      expirar();
      const p = ler(id);
      if (p.status === 'cancelado') throw new Erro(`Esse pedido foi cancelado: ${p.motivo}.`, 409);
      if (p.status !== 'novo') throw new Erro('Esse pedido já foi aceito.', 409);
      const v = G.vender({ loja: p.loja_id, canal: p.canal, ref: p.ref, fone: p.cliente_fone || undefined, nome: p.cliente_nome, itens: JSON.parse(p.itens), bairro: p.bairro, lat: p.lat, lon: p.lon }, u, 'pedido');
      b.faz("update pedidos set status = 'separando', venda_id = ?, aceito_em = ?, por = ? where id = ?", v.id, G.t(), u, p.id);
      ev(p.id, p.canal === 'ze' && aceite().ze === 'seu_ze' ? 'aceito no Seu Zé' : 'aceito', u);
      return { ok: true, venda_id: v.id, total_cent: v.total_cent };
    });
  }

  function avancar(id, { para, entregador }, u) {
    return b.tx(() => {
      const p = ler(id);
      if (!(SEGUE[p.status] || []).includes(para)) throw new Erro(`Esse pedido está como "${STATUS[p.status]}" e não pode ir para "${STATUS[para] || para}".`, 409);
      let ent = null;
      if (para === 'saiu') {
        if (entregador) { ent = b.um('select * from entregadores where id = ? and ativo = 1', Number(entregador)); if (!ent) throw new Erro('Entregador não encontrado.', 404); if (ent.loja_id && ent.loja_id !== p.loja_id) throw new Erro(`${ent.nome} é de outra loja.`); }
        else if (b.um('select 1 from entregadores where ativo = 1 and (loja_id = ? or loja_id is null)', p.loja_id)) throw new Erro('Escolha quem vai levar.');
      }
      const agora = G.t();
      b.faz(`update pedidos set status = ?, ${QUANDO[para]} = ?${para === 'pronto' || para === 'saiu' ? '' : ', fechado_em = ?'}${ent ? ', entregador_id = ' + ent.id : ''} where id = ?`, para, agora, ...(para === 'entregue' ? [agora] : []), p.id);
      if (para === 'saiu' && !p.pronto_em) b.faz('update pedidos set pronto_em = ? where id = ?', agora, p.id);
      ev(p.id, STATUS[para].toLowerCase() + (ent ? ' com ' + ent.nome : ''), u);
      return { ok: true };
    });
  }

  function recusar(id, { motivo, obs }, u) {
    if (!MOTIVOS_RECUSA.includes(motivo)) throw new Erro('Escolha o motivo.');
    const m = motivo === 'Outro' ? String(obs ?? '').trim().slice(0, 120) : motivo;
    if (!m) throw new Erro('Escreva o motivo.');
    return b.tx(() => {
      const p = ler(id);
      if (['entregue', 'recusado', 'cancelado'].includes(p.status)) throw new Erro(p.status === 'entregue' ? 'Pedido já entregue. Se precisar, cancele ou devolva na tela Vendas.' : 'Esse pedido já foi encerrado.', 409);
      if (p.venda_id) G.cancelarVenda(p.venda_id, u, `Pedido ${p.ref}: ${m}`);
      const st = p.status === 'novo' ? 'recusado' : 'cancelado';
      b.faz('update pedidos set status = ?, motivo = ?, fechado_em = ?, por = ? where id = ?', st, m, G.t(), u, p.id);
      ev(p.id, `${st}: ${m}`, u);
      return { ok: true, status: st, estoqueVoltou: !!p.venda_id };
    });
  }

  function listar(lojaId) {
    expirar();
    const f = lojaId ? ' and p.loja_id = ' + Number(lojaId) : '', agora = G.t(), hoje0 = G.hoje() + ' 00:00:00';
    const P = new Map(b.todos('select id, nome, unidade, sku from produtos').map((p) => [p.id, p]));
    const rows = b.todos(`select p.*, l.nome loja, e.nome entregador from pedidos p join lojas l on l.id = p.loja_id left join entregadores e on e.id = p.entregador_id
      where (p.status in ('novo', 'separando', 'pronto', 'saiu') or p.chegou_em >= ?)${f} order by p.chegou_em`, hoje0);
    const pedidos = rows.map((p) => {
      const itens = JSON.parse(p.itens).map((i) => { const pr = P.get(i.produto_id) || {}; const tem = p.status === 'novo' ? valido(p.loja_id, i.produto_id) : null; return { ...i, nome: pr.nome, unidade: pr.unidade, falta: tem != null && tem < i.qtd ? i.qtd - tem : 0 }; });
      return { ...p, itens, restam: p.status === 'novo' && p.prazo_aceite ? seg(agora, p.prazo_aceite) : null, ha: seg(p.chegou_em, agora),
        naRua: p.status === 'saiu' && p.saiu_em ? seg(p.saiu_em, agora) : null, nomeCanal: NOME_CANAL_PEDIDO[p.canal], nomePagamento: PAGAMENTOS[p.pagamento] };
    });
    const hoje = pedidos.filter((p) => p.chegou_em >= hoje0);
    const media = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
    const perdidos = hoje.filter((p) => p.status === 'recusado' || p.status === 'cancelado');
    const resumo = {
      chegaram: hoje.length, entregues: hoje.filter((p) => p.status === 'entregue').length,
      andamento: pedidos.filter((p) => ['separando', 'pronto', 'saiu'].includes(p.status)).length, chegando: pedidos.filter((p) => p.status === 'novo').length,
      aceitar_s: media(hoje.filter((p) => p.aceito_em).map((p) => seg(p.chegou_em, p.aceito_em))),
      sair_s: media(hoje.filter((p) => p.saiu_em).map((p) => seg(p.chegou_em, p.saiu_em))),
      entrega_s: media(hoje.filter((p) => p.entregue_em && p.saiu_em).map((p) => seg(p.saiu_em, p.entregue_em))),
      perdidos: perdidos.length, perdidos_cent: perdidos.reduce((s, p) => s + p.total_cent, 0),
      vendido_cent: hoje.filter((p) => p.venda_id && p.status !== 'cancelado').reduce((s, p) => s + p.total_cent, 0),
    };
    const entregadores = b.todos(`select e.*, l.nome loja, (select count(*) from pedidos x where x.entregador_id = e.id and x.status = 'saiu') narua from entregadores e left join lojas l on l.id = e.loja_id
      where e.ativo = 1 ${lojaId ? 'and (e.loja_id = ' + Number(lojaId) + ' or e.loja_id is null)' : ''} order by e.loja_id, e.nome`);
    return { agora, aceite: aceite(), prazos: prazos(), pedidos, resumo, entregadores, motivos: MOTIVOS_RECUSA, pagamentos: PAGAMENTOS };
  }

  function ficha(id) {
    const p = ler(id);
    return { ...p, itens: JSON.parse(p.itens), eventos: b.todos('select * from pedido_eventos where pedido_id = ? order by em, rowid', p.id) };
  }
  const contar = (lojaId) => { expirar(); return b.um(`select count(*) n from pedidos where status = 'novo' ${lojaId ? 'and loja_id = ' + Number(lojaId) : ''}`).n; };

  return { chegar, aceitar, avancar, recusar, listar, ficha, contar, expirar, prazos, aceite };
}
