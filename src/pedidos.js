// Pedidos de entrega: o que chega do Zé Delivery, do iFood e do WhatsApp/telefone da loja.
// Caminho de cada pedido: novo -> separando -> pronto -> saiu -> entregue (ou recusado / cancelado).
// Aceitar é o que vira venda: baixa o estoque pelo lote que vence primeiro e entra no caixa, no lucro e no mapa.
// Reunião de 03/12: o pedido do telefone e do WhatsApp é canal próprio (zap), separado do balcão; o pedido do Zé
// aceito no Seu Zé fatura sozinho, de madrugada também; o cliente fica guardado com telefone e endereço (sem CPF);
// o mesmo produto pode ter mais de um código no Zé (com e sem promoção).
import { Erro, iso, CANAIS, centavos, fone as limparFone, FORMA_DO_PEDIDO } from './giro.js';
import { bairro as acharBairro } from './bairros.js';

export const STATUS = { novo: 'Chegando', separando: 'Separando', pronto: 'Pronto', saiu: 'Saiu para entrega', entregue: 'Entregue', recusado: 'Recusado', cancelado: 'Cancelado' };
export const MOTIVOS_RECUSA = ['Item em falta', 'Fora da área de entrega', 'Loja fechando', 'Cliente pediu para cancelar', 'Endereço não encontrado', 'Outro'];
// cartao é o nome antigo (cartão na entrega, sem dizer qual): conta como crédito
export const PAGAMENTOS = { online: 'Pago no app', dinheiro: 'Dinheiro na entrega', pix: 'Pix na entrega', debito: 'Débito na entrega', credito: 'Crédito na entrega', cartao: 'Cartão na entrega' };
export const NOME_CANAL_PEDIDO = { ...CANAIS };
// Minutos para aceitar antes de o app cancelar. Zé: 11 min, o que aparece nos sistemas de caixa que integram com ele.
// iFood: 8 min é exemplo, a confirmar no contrato. Pedido do WhatsApp e do telefone não vence.
export const PRAZOS_PADRAO = { ze: 11, ifood: 8, zap: 0 };
// Onde o pedido é aceito. Hoje a API do Zé só libera leitura: o aceite fica no Seu Zé e o Giro fatura quando o pedido chega aceito.
export const ACEITE_PADRAO = { ze: 'seu_ze', ifood: 'giro', zap: 'giro' };
const SEGUE = { separando: ['pronto', 'saiu'], pronto: ['saiu'], saiu: ['entregue'] };
const QUANDO = { pronto: 'pronto_em', saiu: 'saiu_em', entregue: 'entregue_em' };
const seg = (a, z) => Math.round((new Date(z.replace(' ', 'T')) - new Date(a.replace(' ', 'T'))) / 1000);
// o canal antigo dos pedidos de entrega da loja era "balcao"
const canalDe = (c) => (c === 'balcao' ? 'zap' : c);
const numero = (x) => (x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);

export function criarPedidos(b, G, GE = null) {
  const prazos = () => ({ ...PRAZOS_PADRAO, ...b.config('prazos', {}) });
  const aceite = () => ({ ...ACEITE_PADRAO, ...b.config('aceite', {}) });
  const ev = (id, evento, u) => b.faz('insert into pedido_eventos (pedido_id, evento, usuario, em) values (?, ?, ?, ?)', id, evento, u, G.t());
  const ler = (id) => { const p = b.um('select * from pedidos where id = ?', Number(id)); if (!p) throw new Erro('Pedido não encontrado.', 404); return p; };
  const valido = (lojaId, produtoId) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', lojaId, produtoId, G.hoje()).q;
  const faturaSozinho = () => !GE || GE.zeCfg().faturarSozinho !== false;
  const avisar = (x) => { if (GE) GE.avisar(x); };

  // Pedido que passou do prazo sem aceite: o app cancela sozinho, o Giro marca igual.
  // Pedido do Zé aceito no Seu Zé não some: fica esperando a confirmação e vira aviso (o faturamento não pode se perder).
  function expirar() {
    const agora = G.t(), ac = aceite();
    for (const p of b.todos("select id, canal, ref, loja_id, prazo_aceite from pedidos where status = 'novo' and prazo_aceite is not null and prazo_aceite < ?", agora)) {
      if (p.canal === 'ze' && ac.ze === 'seu_ze') {
        b.faz('update pedidos set prazo_aceite = null where id = ?', p.id);
        ev(p.id, 'prazo passou sem confirmação no Giro', 'sistema');
        avisar({ loja: p.loja_id, tipo: 'pedido-sem-confirmar', txt: `Pedido ${p.ref} do Zé passou do prazo sem confirmação no Giro. Veja no Seu Zé se foi aceito e confirme aqui para entrar no caixa.`, ref: 'expirou:' + p.id });
        continue;
      }
      b.faz("update pedidos set status = 'cancelado', motivo = 'Não foi aceito a tempo', fechado_em = ? where id = ?", p.prazo_aceite, p.id);
      ev(p.id, 'venceu o prazo', 'sistema');
    }
  }

  // Cada item do pedido vira um produto do Giro. No Zé, pelo código do produto no Zé (pode ter mais de um por produto);
  // código novo fica guardado no pedido e o aceite espera alguém ligar o código a um produto.
  function itemDoPedido(i, canal, l) {
    const q = Number(i.qtd); if (!Number.isInteger(q) || q <= 0 || q > 2000) throw new Erro('Quantidade inválida.');
    const preco = numero(i.preco_cent) > 0 ? Math.round(numero(i.preco_cent)) : i.preco != null && i.preco !== '' ? centavos(i.preco) : 0;
    const codigo = i.codigo != null && i.codigo !== '' ? String(i.codigo).trim().slice(0, 40) : '';
    let p = i.produto_id ? G.produto(i.produto_id) : null;
    if (!p && codigo && canal === 'ze' && GE) { const z = GE.zeAcharCodigo(codigo, l.id); if (z) p = G.produto(z.produto_id); }
    if (!p && (i.ean || i.sku)) p = b.um('select * from produtos where (ean = ? and ean <> \'\') or (sku = ? and sku <> \'\')', String(i.ean ?? ''), String(i.sku ?? '')) || null;
    if (!p) {
      if (canal === 'ze' && codigo) return { codigo, nome_ze: String(i.nome ?? i.descricao ?? '').trim().slice(0, 80), produto_id: null, qtd: q, preco_cent: preco, promo: i.promo ? 1 : 0 };
      throw new Erro(`Produto do pedido não cadastrado no Giro: ${i.ean || i.sku || i.nome || 'sem código'}.`, 422);
    }
    if (canal === 'ze' && codigo && GE) GE.zeVisto(codigo, l.id, p.id, preco, !!i.promo);
    return { produto_id: p.id, qtd: q, preco_cent: preco > 0 ? preco : G.precoAgora(p, l.id).preco, ...(codigo ? { codigo } : {}), ...(i.promo ? { promo: 1 } : {}) };
  }

  function chegar({ canal: c0, ref, loja, cliente, fone, endereco, bairro, lat, lon, pagamento, troco, obs, itens, aceito, quando }, u = 'integração') {
    const canal = canalDe(c0);
    if (!CANAIS[canal] || canal === 'balcao') throw new Erro('Canal do pedido inválido.');
    const l = G.loja(loja);
    const r0 = ref ? String(ref).trim().slice(0, 30) : '';
    if (!Array.isArray(itens) || !itens.length) throw new Erro('O pedido está sem produto.');
    const pg = PAGAMENTOS[pagamento] ? pagamento : canal === 'zap' ? 'dinheiro' : 'online';
    if (canal === 'zap' && pg === 'online') throw new Erro('Pedido do WhatsApp e do telefone não tem pagamento pelo app.');
    const f = fone ? limparFone(fone) : '';
    if (fone && !f) throw new Erro('Telefone do cliente não entendido. Use DDD e número.');
    const nome = String(cliente ?? '').trim().slice(0, 60);
    if (canal === 'zap' && !nome && !f) throw new Erro('Coloque o nome ou o telefone do cliente.');
    const end = String(endereco ?? '').trim().slice(0, 120);
    if (canal === 'zap' && !end) throw new Erro('Coloque o endereço da entrega.');
    const res = b.tx(() => {
      let r = r0;
      if (!r && canal === 'zap') r = 'ENT-' + String((b.um("select count(*) n from pedidos where canal = 'zap'").n || 0) + 1).padStart(4, '0');
      if (!r) throw new Erro('Pedido sem número.');
      if (b.um('select id from pedidos where canal = ? and ref = ?', canal, r) || b.um('select id from vendas where canal = ? and ref = ?', canal, r)) throw new Erro(`O pedido ${r} do ${NOME_CANAL_PEDIDO[canal]} já chegou.`, 409);
      const ii = itens.map((i) => itemDoPedido(i, canal, l));
      const total = ii.reduce((s, x) => s + x.preco_cent * x.qtd, 0);
      const tr = pg === 'dinheiro' && troco ? centavos(troco) : null;
      if (tr != null && tr < total) throw new Erro('O troco é para quanto? O valor precisa ser maior que o total.');
      const bb = acharBairro(bairro, l.cidade), pz = prazos()[canal] || 0, a = G.agora();
      // o cliente fica guardado com telefone e endereço já na chegada (o CPF não)
      const cli = f ? G.clientePorFone(f, nome, l.id, { endereco: end, bairro: bb?.nome || '' }) : null;
      const chegou = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(quando || '') && quando <= G.t() ? quando : G.t();
      const id = Number(b.faz(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, cliente_fone, cliente_id, endereco, bairro, lat, lon, pagamento, troco_cent, obs, itens, total_cent, prazo_aceite, chegou_em)
        values (?, ?, ?, 'novo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, canal, r, l.id, nome || null, f || null, cli?.id ?? null, end || null, bb?.nome ?? null,
        numero(lat), numero(lon), pg, tr, obs ? String(obs).trim().slice(0, 200) : null, JSON.stringify(ii), total, pz && !aceito ? iso(new Date(a.getTime() + pz * 60e3)) : null, chegou).lastInsertRowid);
      ev(id, 'chegou', u);
      const semCodigo = ii.filter((x) => !x.produto_id);
      if (semCodigo.length) avisar({ loja: l.id, tipo: 'ze-codigo', txt: `Pedido ${r} do Zé chegou com ${semCodigo.length === 1 ? 'um produto' : semCodigo.length + ' produtos'} sem código ligado no Giro (${semCodigo.map((x) => x.nome_ze || x.codigo).join(', ').slice(0, 120)}). Ligue o código na tela Zé Delivery para faturar.`, ref: 'ze-codigo:' + id });
      return { id, ref: r, total_cent: total, loja: l.nome, canal, semCodigo: semCodigo.length };
    });
    // Aceito no app (Seu Zé): fatura sozinho, sem ninguém na tela, de madrugada também
    if (aceito && canal !== 'zap' && faturaSozinho() && !res.semCodigo) {
      try { const f2 = faturar(res.id, 'sistema', { forcar: true, sozinho: true }); res.faturado = true; res.venda_id = f2.venda_id; }
      catch (e) { avisar({ loja: l.id, tipo: 'faturar', txt: `Pedido ${res.ref} do ${NOME_CANAL_PEDIDO[canal]} não faturou sozinho: ${e.message}`, ref: 'faturar:' + res.id }); }
    }
    return res;
  }

  // Aceitar vira venda. forcar: o pedido já foi aceito no app, então entra mesmo se o sistema tiver menos (fica o aviso do que faltou).
  function faturar(id, u, { forcar = false, sozinho = false, pagamento } = {}) {
    return b.tx(() => {
      if (!sozinho) expirar();
      const p = ler(id);
      if (p.status === 'cancelado') throw new Erro(`Esse pedido foi cancelado: ${p.motivo}.`, 409);
      if (p.status !== 'novo') throw new Erro('Esse pedido já foi aceito.', 409);
      const itens = JSON.parse(p.itens);
      const falta = itens.filter((i) => !i.produto_id);
      if (falta.length) throw new Erro(`Ligue antes o código ${falta[0].codigo} do Zé (${falta[0].nome_ze || 'produto novo'}) a um produto do Giro.`, 409);
      const forma = FORMA_DO_PEDIDO[pagamento] || FORMA_DO_PEDIDO[p.pagamento] || (p.canal === 'zap' ? 'dinheiro' : 'app');
      const v = G.vender({ loja: p.loja_id, canal: p.canal, ref: p.ref, fone: p.cliente_fone || undefined, nome: p.cliente_nome, itens, bairro: p.bairro, lat: p.lat, lon: p.lon,
        pagamento: forma, cliente: { endereco: p.endereco || '' }, forcar: forcar || p.canal === 'ze', quando: sozinho ? p.chegou_em : undefined }, u, 'pedido');
      const quem = sozinho ? 'faturado sozinho (aceito no app)' : p.canal === 'ze' && aceite().ze === 'seu_ze' ? 'aceito no Seu Zé' : 'aceito';
      b.faz("update pedidos set status = 'separando', venda_id = ?, aceito_em = ?, por = ?, cliente_id = coalesce(cliente_id, ?) where id = ?", v.id, G.t(), u, v.cliente_id, p.id);
      ev(p.id, quem, u);
      if (v.faltou?.length) avisar({ loja: p.loja_id, tipo: 'faltou', txt: `Pedido ${p.ref}: o sistema não tinha ${v.faltou.map((x) => `${x.qtd} ${x.nome}`).join(', ')}. O pedido entrou; confira o estoque.`, ref: 'faltou:' + v.id });
      return { ok: true, venda_id: v.id, total_cent: v.total_cent, faltou: v.faltou || [] };
    });
  }
  const aceitar = (id, u, op = {}) => faturar(id, u, { forcar: !!op.forcar, pagamento: op.pagamento });

  // A integração avisa o que mudou no app: aceito, cancelado, saiu, entregue
  function atualizarExterno({ canal: c0, ref, status }, u = 'integração') {
    const canal = canalDe(c0), p = b.um('select * from pedidos where canal = ? and ref = ?', canal, String(ref ?? '').trim());
    if (!p) throw new Erro('Pedido não encontrado.', 404);
    if (status === 'aceito') { if (p.status !== 'novo') return { ok: true, igual: true }; return faturar(p.id, u, { forcar: true, sozinho: true }); }
    if (status === 'cancelado') {
      if (['entregue', 'recusado', 'cancelado'].includes(p.status)) return { ok: true, igual: true };
      return recusar(p.id, { motivo: 'Outro', obs: 'Cancelado no app' }, u);
    }
    if (status === 'saiu' && (p.status === 'separando' || p.status === 'pronto')) return avancar(p.id, { para: 'saiu', livre: true }, u);
    if (status === 'entregue' && p.status === 'saiu') return avancar(p.id, { para: 'entregue' }, u);
    return { ok: true, igual: true };
  }

  function avancar(id, { para, entregador, livre }, u) {
    return b.tx(() => {
      const p = ler(id);
      if (!(SEGUE[p.status] || []).includes(para)) throw new Erro(`Esse pedido está como "${STATUS[p.status]}" e não pode ir para "${STATUS[para] || para}".`, 409);
      let ent = null;
      if (para === 'saiu') {
        if (entregador) { ent = b.um('select * from entregadores where id = ? and ativo = 1', Number(entregador)); if (!ent) throw new Erro('Entregador não encontrado.', 404); if (ent.loja_id && ent.loja_id !== p.loja_id) throw new Erro(`${ent.nome} é de outra loja.`); }
        else if (!livre && b.um('select 1 x from entregadores where ativo = 1 and (loja_id = ? or loja_id is null)', p.loja_id)) throw new Erro('Escolha quem vai levar.');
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
      const itens = JSON.parse(p.itens).map((i) => { const pr = P.get(i.produto_id) || {}; const tem = p.status === 'novo' && i.produto_id ? valido(p.loja_id, i.produto_id) : null; return { ...i, nome: pr.nome || i.nome_ze || 'Código ' + i.codigo, unidade: pr.unidade, semCodigo: !i.produto_id, falta: tem != null && tem < i.qtd ? i.qtd - tem : 0 }; });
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

  return { chegar, aceitar, faturar, atualizarExterno, avancar, recusar, listar, ficha, contar, expirar, prazos, aceite };
}
