// Regras do Giro: venda, estoque por lote, validade, compra, transferência, quebra, inventário, caixa e relatórios.
// Dinheiro sempre em centavos (inteiro). Datas em hora local, texto 'AAAA-MM-DD HH:MM:SS'.

export class Erro extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
export const diaDe = (d) => iso(d).slice(0, 10);
export const somarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const inicioDoDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const dataLocal = (s) => { const [a, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(a, m - 1, d); };
const diasEntre = (a, b) => Math.round((inicioDoDia(b) - inicioDoDia(a)) / 86400e3);
import { bairrosDa, bairro as acharBairro } from './bairros.js';
// zap = pedido que chega pelo WhatsApp ou por telefone (antes entrava como balcão); fica separado no faturamento (reunião de 03/12)
export const CANAIS = { balcao: 'Balcão', zap: 'WhatsApp e telefone', ze: 'Zé Delivery', ifood: 'iFood' };
// Taxa de cada canal sobre a venda (%). Valores de exemplo até o Warley passar os dele:
// balcão = maquininha; iFood = plano básico (12% de comissão + 3,2% do pagamento online); Zé = a confirmar com ele.
export const TAXAS_PADRAO = { balcao: 1.9, zap: 1.9, ze: 12, ifood: 15.2 };
export const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', app: 'Pago no app', cashback: 'Cashback' };
// como o pagamento do pedido vira forma da venda (cartao é o nome antigo, na entrega)
export const FORMA_DO_PEDIDO = { online: 'app', dinheiro: 'dinheiro', pix: 'pix', debito: 'debito', credito: 'credito', cartao: 'credito' };
const brlTxt = (c) => 'R$ ' + ((c || 0) / 100).toFixed(2).replace('.', ',');
export const MOTIVOS_QUEBRA = ['Vencido', 'Garrafa quebrada', 'Lata amassada', 'Consumo interno', 'Sumiu na contagem', 'Outro'];

export function centavos(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  const s = String(v ?? '').replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  const n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  if (!Number.isFinite(n)) throw new Erro('Valor não entendido.');
  return Math.round(n * 100);
}
export const fone = (s) => { let d = String(s ?? '').replace(/\D/g, ''); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); if (d.length === 8 || d.length === 9) d = '37' + d; if (d.length === 10) d = d.slice(0, 2) + '9' + d.slice(2); return d.length === 11 ? d : ''; };
const inteiro = (v, msg) => { const n = Number(v); if (!Number.isInteger(n)) throw new Erro(msg); return n; };

export function criarGiro(b, agoraFn = () => new Date()) {
  const agora = () => agoraFn();
  const t = () => iso(agora());
  const hoje = () => diaDe(agora());
  const cfg = () => ({ alvoDias: 7, janelaDias: 28, ...b.config('regras', {}) });
  const taxas = () => ({ ...TAXAS_PADRAO, ...b.config('taxas', {}) });
  // custos fixos do mês por loja, em centavos: a soma dos itens (energia, aluguel, equipe...).
  // O total antigo, de antes dos itens, vira um item "Custos fixos (total)" uma vez só.
  let migrou = false;
  function fixos() {
    if (!migrou) {
      migrou = true;
      const velho = b.config('fixos', null);
      if (velho && Object.keys(velho).length) {
        if (!b.um('select 1 x from custos_fixos limit 1')) for (const [lid, v] of Object.entries(velho)) if (Number(v) > 0 && b.um('select id from lojas where id = ?', Number(lid))) b.faz('insert into custos_fixos (loja_id, nome, valor_cent, ativo) values (?, ?, ?, 1)', Number(lid), 'Custos fixos (total)', Math.round(Number(v) * 100));
        b.gravarConfig('fixos', {});
      }
    }
    const m = {}; for (const r of b.todos('select loja_id, sum(valor_cent) v from custos_fixos where ativo = 1 group by loja_id')) m[r.loja_id] = r.v; return m;
  }

  const loja = (id) => { const l = b.um('select * from lojas where id = ? and ativa = 1', Number(id)); if (!l) throw new Erro('Loja não encontrada.', 404); return l; };
  const produto = (id) => { const p = b.um('select * from produtos where id = ?', Number(id)); if (!p) throw new Erro('Produto não encontrado.', 404); return p; };
  const lojas = () => b.todos('select * from lojas where ativa = 1 order by id');
  const produtos = () => b.todos('select * from produtos where ativo = 1 order by categoria, nome');

  /* ---------- estoque e ritmo ---------- */
  const saldo = (lojaId, produtoId) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ?', lojaId, produtoId).q;
  function saldos() {
    const m = new Map();
    for (const r of b.todos('select loja_id, produto_id, sum(qtd) q from lotes group by loja_id, produto_id')) m.set(`${r.loja_id}:${r.produto_id}`, r.q);
    return m;
  }
  // unidades vendidas por loja e produto nos últimos N dias (até agora)
  function vendidos(dias = cfg().janelaDias, ate = agora()) {
    const m = new Map(), de = iso(somarDias(inicioDoDia(ate), -dias));
    for (const r of b.todos(`select v.loja_id, i.produto_id, sum(i.qtd) q from venda_itens i join vendas v on v.id = i.venda_id
      where v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ? group by v.loja_id, i.produto_id`, de, iso(inicioDoDia(ate))))
      m.set(`${r.loja_id}:${r.produto_id}`, r.q);
    return m;
  }
  const minimos = () => { const m = new Map(); for (const r of b.todos('select * from minimos')) m.set(`${r.loja_id}:${r.produto_id}`, r.minimo); return m; };

  // Tirar do estoque pelo que vence primeiro (sem validade por último). Grava de qual lote saiu.
  // Venda e transferência nunca saem de lote vencido (vencido só sai por quebra).
  function tirar(lojaId, produtoId, qtd, ref, loteId = null, semVencido = false) {
    let falta = qtd;
    const corte = semVencido ? hoje() : '0000-00-00';
    const lotes = loteId
      ? b.todos('select * from lotes where id = ? and loja_id = ? and produto_id = ? and qtd > 0 and (validade is null or validade >= ?)', loteId, lojaId, produtoId, corte)
      : b.todos('select * from lotes where loja_id = ? and produto_id = ? and qtd > 0 and (validade is null or validade >= ?) order by validade is null, validade, id', lojaId, produtoId, corte);
    const saiu = [];
    for (const l of lotes) {
      if (!falta) break;
      const q = Math.min(falta, l.qtd);
      b.faz('update lotes set qtd = qtd - ? where id = ?', q, l.id);
      b.faz('insert into consumos (ref, lote_id, qtd) values (?, ?, ?)', ref, l.id, q);
      saiu.push({ lote: l, qtd: q }); falta -= q;
    }
    if (falta) {
      const p = produto(produtoId), tem = qtd - falta;
      const venc = semVencido ? b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and validade < ?', lojaId, produtoId, hoje()).q : 0;
      if (venc) throw new Erro(`${p.nome}: dentro da validade só tem ${tem} ${p.unidade}. Outras ${venc} estão vencidas e não podem ser vendidas: lance a quebra delas.`, 409);
      throw new Erro(`${p.nome}: o sistema tem ${tem} ${p.unidade} ${loteId ? 'neste lote' : 'nesta loja'} e saíram ${qtd}. Confira o estoque ou faça a contagem.`, 409);
    }
    return saiu;
  }
  function por(lojaId, produtoId, qtd, validade, origem) {
    const l = validade != null ? b.um('select id from lotes where loja_id = ? and produto_id = ? and validade = ? order by id desc limit 1', lojaId, produtoId, validade)
      : b.um('select id from lotes where loja_id = ? and produto_id = ? and validade is null order by id desc limit 1', lojaId, produtoId);
    if (l) b.faz('update lotes set qtd = qtd + ? where id = ?', qtd, l.id);
    else b.faz('insert into lotes (loja_id, produto_id, validade, qtd, entrada_em, origem) values (?, ?, ?, ?, ?, ?)', lojaId, produtoId, validade, qtd, t(), origem);
  }
  const mov = (lojaId, produtoId, tipo, qtd, custo, motivo, ref, u) =>
    b.faz('insert into movimentos (loja_id, produto_id, tipo, qtd, custo_cent, motivo, ref, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', lojaId, produtoId, tipo, qtd, custo, motivo ?? null, ref ?? null, u, t());

  /* ---------- preço e promoção ---------- */
  function promoAtiva(produtoId, lojaId, quando = t()) {
    return b.um(`select * from promocoes where produto_id = ? and (loja_id is null or loja_id = ?) and encerrada_em is null and inicio <= ? and fim >= ?
      order by preco_cent limit 1`, produtoId, lojaId, quando, quando);
  }
  const precoAgora = (p, lojaId) => { const pr = promoAtiva(p.id, lojaId); return pr ? { preco: pr.preco_cent, promo: pr } : { preco: p.preco_cent, promo: null }; };

  /* ---------- clientes ---------- */
  // extra: endereço e bairro do pedido (o CPF não fica no cadastro)
  function clientePorFone(f, nome, lojaId, extra = {}) {
    const k = fone(f); if (!k) return null;
    const ed = String(extra?.endereco ?? '').trim().slice(0, 120), bd = String(extra?.bairro ?? '').trim().slice(0, 40);
    const c = b.um('select * from clientes where fone = ?', k);
    if (c) {
      if (nome && !c.nome) b.faz('update clientes set nome = ? where id = ?', String(nome).slice(0, 60), c.id);
      if (ed && ed !== c.endereco) b.faz('update clientes set endereco = ? where id = ?', ed, c.id);
      if (bd && !c.bairro) b.faz('update clientes set bairro = ? where id = ?', bd, c.id);
      return b.um('select * from clientes where id = ?', c.id);
    }
    const id = Number(b.faz('insert into clientes (nome, fone, bairro, endereco, loja_id, criado_em) values (?, ?, ?, ?, ?, ?)', String(nome || '').trim().slice(0, 60), k, bd, ed || null, lojaId, t()).lastInsertRowid);
    return b.um('select * from clientes where id = ?', id);
  }

  /* ---------- formas de pagamento ---------- */
  // Uma venda pode ser paga em mais de uma forma (parte no Pix, parte no dinheiro). Sem dizer: pedido de app é "pago no app", o resto é dinheiro.
  function formasDe({ canal, pagamento, pagamentos }, total) {
    if (Array.isArray(pagamentos) && pagamentos.length) {
      const L = pagamentos.map((x) => ({ forma: String(x.forma || ''), valor_cent: x.valor_cent != null && x.valor_cent !== '' ? Math.round(Number(x.valor_cent)) : centavos(x.valor) })).filter((x) => x.valor_cent);
      for (const x of L) { if (!FORMAS[x.forma]) throw new Erro('Forma de pagamento inválida.'); if (!(x.valor_cent > 0)) throw new Erro('Valor de pagamento inválido.'); }
      const soma = L.reduce((s, x) => s + x.valor_cent, 0);
      if (soma !== total) throw new Erro(`As formas de pagamento somam ${brlTxt(soma)} e a venda é de ${brlTxt(total)}.`);
      const m = new Map(); for (const x of L) m.set(x.forma, (m.get(x.forma) || 0) + x.valor_cent);
      return [...m].map(([forma, valor_cent]) => ({ forma, valor_cent }));
    }
    const f = FORMAS[pagamento] ? pagamento : FORMA_DO_PEDIDO[pagamento] || (canal === 'ze' || canal === 'ifood' ? 'app' : 'dinheiro');
    return total ? [{ forma: f, valor_cent: total }] : [];
  }
  const formaPrincipal = (vendaId) => b.um('select forma from venda_pagamentos where venda_id = ? order by valor_cent desc limit 1', Number(vendaId))?.forma ?? null;
  const saldoCash = (cid) => b.um('select coalesce(sum(valor_cent), 0) v from cashback where cliente_id = ?', cid).v;

  /* ---------- venda ---------- */
  // origem 'tela' usa o preço da loja; 'pedido' (aceite na tela de Pedidos) e 'integracao' guardam o preço com que o pedido chegou (o Zé e o iFood cobram o preço deles).
  // forcar: o pedido do app já foi aceito, então a venda entra mesmo se o sistema tiver menos do que saiu (sai o que tem e fica o aviso do que faltou).
  // quando: a hora em que o pedido entrou (pedido da madrugada faturado sozinho fica na hora dele).
  function vender({ loja: lojaId, canal, ref, fone: f, nome, itens, bairro: nb, lat, lon, pagamento, pagamentos, cliente: extra, forcar, quando }, u, origem = 'tela') {
    const l = loja(lojaId);
    if (!CANAIS[canal]) throw new Erro('Escolha o canal da venda.');
    if (!Array.isArray(itens) || !itens.length) throw new Erro('A venda está sem produto.');
    const r = ref ? String(ref).trim().slice(0, 30) : null;
    if ((canal === 'ze' || canal === 'ifood') && !r) throw new Erro(`Coloque o número do pedido do ${CANAIS[canal]}, para o mesmo pedido não entrar duas vezes.`);
    const em = origem !== 'tela' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(quando || '') && quando <= t() ? quando : t();
    const forca = !!forcar && origem !== 'tela';
    return b.tx(() => {
      if (r && b.um('select id from vendas where canal = ? and ref = ?', canal, r)) throw new Erro(`O pedido ${r} do ${CANAIS[canal]} já foi lançado.`, 409);
      const c = f ? clientePorFone(f, nome, l.id, extra || {}) : null;
      if (f && !c) throw new Erro('Telefone do cliente não entendido. Use DDD e número.');
      const linhas = itens.map((i) => { const p = produto(i.produto_id); const q = inteiro(i.qtd, 'Quantidade inválida.'); if (q <= 0 || q > 2000) throw new Erro('Quantidade inválida.'); const pr = precoAgora(p, l.id); if ((origem === 'integracao' || origem === 'pedido') && i.preco_cent > 0) pr.preco = Math.round(i.preco_cent); return { p, q, ...pr }; });
      const total = linhas.reduce((s, x) => s + x.preco * x.q, 0), custo = linhas.reduce((s, x) => s + x.p.custo_cent * x.q, 0);
      const pags = formasDe({ canal, pagamento, pagamentos }, total);
      const usaCash = pags.find((x) => x.forma === 'cashback')?.valor_cent || 0;
      if (usaCash) { if (!c) throw new Erro('Para usar o cashback, coloque o telefone do cliente.'); const sd = saldoCash(c.id); if (usaCash > sd) throw new Erro(`O cliente tem ${brlTxt(sd)} de cashback.`); }
      const taxa = Math.round((total - usaCash) * (taxas()[canal] || 0) / 100);
      // onde foi: o endereço do pedido ou o bairro do cliente
      const bb = acharBairro(nb, l.cidade) || (c?.bairro ? acharBairro(c.bairro, l.cidade) : null);
      const temNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x));
      const pLat = temNum(lat) ? Number(lat) : bb?.lat != null ? bb.lat + (Math.random() - 0.5) * 0.004 : null;
      const pLon = temNum(lon) ? Number(lon) : bb?.lon != null ? bb.lon + (Math.random() - 0.5) * 0.004 : null;
      const formaTxt = pags.length > 1 ? 'misto' : pags[0]?.forma ?? null;
      const id = Number(b.faz('insert into vendas (loja_id, canal, ref, cliente_id, total_cent, custo_cent, taxa_cent, pagamento, bairro, lat, lon, origem, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', l.id, canal, r, c?.id ?? null, total, custo, taxa, formaTxt, bb?.nome ?? null, pLat, pLon, origem, u, em).lastInsertRowid);
      for (const x of pags) b.faz('insert into venda_pagamentos (venda_id, forma, valor_cent) values (?, ?, ?)', id, x.forma, x.valor_cent);
      const faltou = [];
      for (const x of linhas) {
        let q = x.q;
        if (forca) {
          const tem = b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and qtd > 0 and (validade is null or validade >= ?)', l.id, x.p.id, hoje()).q;
          if (tem < q) { faltou.push({ produto_id: x.p.id, nome: x.p.nome, qtd: q - tem }); q = tem; }
        }
        if (q) tirar(l.id, x.p.id, q, 'venda:' + id, null, true);
        b.faz('insert into venda_itens (venda_id, produto_id, qtd, preco_cent, custo_cent, promo_id) values (?, ?, ?, ?, ?, ?)', id, x.p.id, x.q, x.preco, x.p.custo_cent, x.promo?.id ?? null);
        mov(l.id, x.p.id, 'venda', -x.q, x.p.custo_cent, x.q > q ? `faltaram ${x.q - q} no sistema` : null, 'venda:' + id, u);
      }
      // cashback: usa o saldo e ganha uma parte do que pagou (só balcão e WhatsApp, e só se o dono ligar)
      if (usaCash) b.faz('insert into cashback (cliente_id, venda_id, valor_cent, obs, em) values (?, ?, ?, ?, ?)', c.id, id, -usaCash, 'usado na venda', t());
      const pct = Number(b.config('cashback', {})?.pct) || 0;
      let ganhou = 0;
      if (c && pct > 0 && (canal === 'balcao' || canal === 'zap')) { ganhou = Math.floor((total - usaCash) * pct / 100); if (ganhou > 0) b.faz('insert into cashback (cliente_id, venda_id, valor_cent, obs, em) values (?, ?, ?, ?, ?)', c.id, id, ganhou, 'ganho na venda', t()); }
      return { id, total_cent: total, faltou, cashback_cent: ganhou, cliente_id: c?.id ?? null };
    });
  }
  // Cancelar a venda inteira: todo o produto volta para o lote de onde saiu e o valor sai do caixa.
  // Venda de hoje some do caixa de hoje; venda de outro dia entra como estorno no caixa do dia em que foi cancelada.
  const motivoDe = (m) => { const s = String(m ?? '').trim().slice(0, 160); if (!s) throw new Erro('Escreva o motivo.'); return s; };
  const itensDaVenda = (id) => b.todos('select i.rowid rid, i.*, p.nome from venda_itens i join produtos p on p.id = i.produto_id where i.venda_id = ? order by i.rowid', id);
  // venda cancelada: o cashback ganho sai e o usado volta
  const desfazCashback = (vendaId) => b.faz('insert into cashback (cliente_id, venda_id, valor_cent, obs, em) select cliente_id, venda_id, -valor_cent, ?, ? from cashback where venda_id = ?', 'venda cancelada', t(), vendaId);
  function cancelarVenda(id, u, motivo) {
    const m = motivoDe(motivo);
    return b.tx(() => {
      const v = b.um('select * from vendas where id = ?', Number(id));
      if (!v) throw new Erro('Venda não encontrada.', 404);
      if (v.cancelada_em) throw new Erro('Essa venda já foi cancelada.', 409);
      for (const c of b.todos('select c.*, l.produto_id from consumos c join lotes l on l.id = c.lote_id where c.ref = ?', 'venda:' + v.id)) {
        b.faz('update lotes set qtd = qtd + ? where id = ?', c.qtd, c.lote_id);
        mov(v.loja_id, c.produto_id, 'cancelamento', c.qtd, produto(c.produto_id).custo_cent, m, 'venda:' + v.id, u);
      }
      b.faz("delete from consumos where ref = ?", 'venda:' + v.id);
      const itens = itensDaVenda(v.id).map((i) => ({ produto_id: i.produto_id, nome: i.nome, qtd: i.qtd, preco_cent: i.preco_cent }));
      b.faz('insert into estornos (venda_id, loja_id, canal, tipo, valor_cent, custo_cent, forma, itens, motivo, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', v.id, v.loja_id, v.canal, 'cancelamento', v.total_cent, v.custo_cent, formaPrincipal(v.id), JSON.stringify(itens), m, u, t());
      b.faz('update vendas set cancelada_em = ?, cancelada_por = ? where id = ?', t(), u, v.id);
      desfazCashback(v.id);
      return { ok: true, valor_cent: v.total_cent, itens: itens.reduce((s, i) => s + i.qtd, 0) };
    });
  }
  // Troca ou devolução de parte da compra: só os itens escolhidos voltam para o estoque, e só o valor deles sai do caixa.
  // Devolveu tudo, a venda fica como cancelada.
  function devolver(id, { itens, motivo }, u) {
    const m = motivoDe(motivo);
    if (!Array.isArray(itens) || !itens.some((i) => Number(i.qtd) > 0)) throw new Erro('Escolha o que voltou e quantos.');
    return b.tx(() => {
      const v = b.um('select * from vendas where id = ?', Number(id));
      if (!v) throw new Erro('Venda não encontrada.', 404);
      if (v.cancelada_em) throw new Erro('Essa venda já foi cancelada.', 409);
      const linhas = itensDaVenda(v.id);
      let valor = 0, custo = 0; const saiu = [];
      for (const it of itens) {
        let q = inteiro(it.qtd, 'Quantidade inválida.'); if (!q) continue; if (q < 0) throw new Erro('Quantidade inválida.');
        const minhas = linhas.filter((l) => l.produto_id === Number(it.produto_id) && l.qtd > 0);
        const tem = minhas.reduce((s, l) => s + l.qtd, 0);
        if (!minhas.length) throw new Erro('Esse produto não está nessa venda.');
        if (q > tem) throw new Erro(`${minhas[0].nome}: a venda tem ${tem} e voltaram ${q}.`);
        saiu.push({ produto_id: minhas[0].produto_id, nome: minhas[0].nome, qtd: q, preco_cent: minhas[0].preco_cent });
        for (const l of minhas) {
          if (!q) break;
          const x = Math.min(q, l.qtd); q -= x; l.qtd -= x; valor += x * l.preco_cent; custo += x * l.custo_cent;
          if (l.qtd) b.faz('update venda_itens set qtd = ? where rowid = ?', l.qtd, l.rid); else b.faz('delete from venda_itens where rowid = ?', l.rid);
        }
        // volta para o lote de onde saiu por último
        let falta = saiu.at(-1).qtd;
        for (const c of b.todos('select c.rowid rid, c.* from consumos c join lotes l on l.id = c.lote_id where c.ref = ? and l.produto_id = ? order by c.rowid desc', 'venda:' + v.id, saiu.at(-1).produto_id)) {
          if (!falta) break;
          const x = Math.min(falta, c.qtd); falta -= x;
          b.faz('update lotes set qtd = qtd + ? where id = ?', x, c.lote_id);
          if (x === c.qtd) b.faz('delete from consumos where rowid = ?', c.rid); else b.faz('update consumos set qtd = qtd - ? where rowid = ?', x, c.rid);
        }
        mov(v.loja_id, saiu.at(-1).produto_id, 'devolução', saiu.at(-1).qtd, produto(saiu.at(-1).produto_id).custo_cent, m, 'venda:' + v.id, u);
      }
      const total = v.total_cent - valor, taxa = v.total_cent ? Math.round(v.taxa_cent * total / v.total_cent) : 0;
      b.faz('update vendas set total_cent = ?, custo_cent = ?, taxa_cent = ? where id = ?', total, v.custo_cent - custo, taxa, v.id);
      const fp = formaPrincipal(v.id);
      b.faz('insert into estornos (venda_id, loja_id, canal, tipo, valor_cent, custo_cent, forma, itens, motivo, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', v.id, v.loja_id, v.canal, 'devolucao', valor, custo, fp, JSON.stringify(saiu), m, u, t());
      let resta = valor;
      for (const pg of b.todos('select rowid rid, forma, valor_cent from venda_pagamentos where venda_id = ? order by valor_cent desc', v.id)) {
        if (!resta) break;
        const x = Math.min(resta, pg.valor_cent); resta -= x;
        if (x === pg.valor_cent) b.faz('delete from venda_pagamentos where rowid = ?', pg.rid); else b.faz('update venda_pagamentos set valor_cent = valor_cent - ? where rowid = ?', x, pg.rid);
      }
      const sobrou = b.um('select count(*) n from venda_itens where venda_id = ?', v.id).n;
      if (!sobrou) { b.faz('update vendas set cancelada_em = ?, cancelada_por = ? where id = ?', t(), u, v.id); desfazCashback(v.id); }
      return { ok: true, valor_cent: valor, total_cent: total, cancelada: !sobrou };
    });
  }
  // Vendas para achar e mexer: do dia, de um período (de/até), ou pela busca (cliente, telefone, número do pedido do app ou #número da venda) nos últimos 90 dias.
  function listarVendas({ loja: lojaId, dia, busca, canal, de, ate } = {}) {
    const q = String(busca ?? '').trim().slice(0, 40), valido = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && !isNaN(dataLocal(x));
    const d = valido(dia) ? dia : hoje();
    let d1 = valido(de) ? de : null, d2 = valido(ate) ? ate : null;
    if (d1 || d2) { d1 = d1 || d2; d2 = d2 || d1; if (d1 > d2) [d1, d2] = [d2, d1]; }
    const p = [], w = [];
    if (q) {
      w.push('v.criado_em >= ?'); p.push(iso(somarDias(inicioDoDia(agora()), -90)));
      const n = /^#?(\d{1,7})$/.exec(q), dig = q.replace(/\D/g, '');
      const ors = ['c.nome like ?', 'v.ref like ?']; p.push(`%${q}%`, `%${q}%`);
      if (dig.length >= 4) { ors.push('c.fone like ?'); p.push(`%${dig}%`); }
      if (n) { ors.push('v.id = ?'); p.push(Number(n[1])); }
      w.push('(' + ors.join(' or ') + ')');
    } else if (d1) { w.push('v.criado_em >= ? and v.criado_em < ?'); p.push(d1 + ' 00:00:00', iso(somarDias(dataLocal(d2), 1))); }
    else { w.push('v.criado_em >= ? and v.criado_em < ?'); p.push(d + ' 00:00:00', iso(somarDias(dataLocal(d), 1))); }
    const cn = canal && CANAIS[canal] ? canal : '';
    if (cn) { w.push('v.canal = ?'); p.push(cn); }
    if (lojaId) { w.push('v.loja_id = ?'); p.push(Number(lojaId)); }
    const onde = w.join(' and ');
    const vs = b.todos(`select v.*, l.nome loja, c.nome cliente, c.fone, cp.id cupom_id, cp.emitido_em cupom_emitido, cp.numero cupom_numero
      from vendas v join lojas l on l.id = v.loja_id left join clientes c on c.id = v.cliente_id left join cupons cp on cp.venda_id = v.id
      where ${onde} order by v.criado_em desc, v.id desc limit ${q || d1 ? 300 : 120}`, ...p);
    for (const v of vs) {
      v.itens = itensDaVenda(v.id).map((i) => ({ produto_id: i.produto_id, nome: i.nome, qtd: i.qtd, preco_cent: i.preco_cent }));
      v.estornos = b.todos('select tipo, valor_cent, forma, itens, motivo, usuario, criado_em from estornos where venda_id = ? order by id', v.id).map((e) => ({ ...e, itens: JSON.parse(e.itens) }));
      v.pagamentos = b.todos('select forma, valor_cent from venda_pagamentos where venda_id = ? order by valor_cent desc', v.id);
    }
    const total = b.um(`select count(*) n, coalesce(sum(v.total_cent), 0) v from vendas v left join clientes c on c.id = v.cliente_id where ${onde} and v.cancelada_em is null`, ...p);
    return { dia: d, busca: q, canal: cn, de: d1, ate: d2, total, vendas: vs };
  }
  // Achar cliente na hora de vender (pelo nome ou pelo telefone)
  function acharClientes(busca) {
    const q = String(busca ?? '').trim().slice(0, 40); if (q.length < 2) return [];
    const dig = q.replace(/\D/g, '');
    return b.todos(`select id, nome, fone, bairro from clientes where nome like ? ${dig.length >= 3 ? 'or fone like ?' : ''} order by nome limit 8`, `%${q}%`, ...(dig.length >= 3 ? [`%${dig}%`] : []));
  }

  /* ---------- compra (entrada de nota) ---------- */
  function comprar({ loja: lojaId, fornecedor, nota, itens }, u) {
    const l = loja(lojaId);
    const forn = String(fornecedor ?? '').trim().slice(0, 60); if (!forn) throw new Erro('Escreva o fornecedor.');
    if (!Array.isArray(itens) || !itens.length) throw new Erro('A nota está sem produto.');
    return b.tx(() => {
      const linhas = itens.map((i) => {
        const p = produto(i.produto_id), q = inteiro(i.qtd, 'Quantidade inválida.'), c = centavos(i.custo);
        if (q <= 0) throw new Erro('Quantidade inválida.'); if (c <= 0) throw new Erro(`${p.nome}: coloque o custo de cada unidade.`);
        const val = p.validade ? String(i.validade || '').slice(0, 10) : null;
        if (p.validade && !/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new Erro(`${p.nome}: coloque a validade do lote.`);
        return { p, q, c, val };
      });
      const total = linhas.reduce((s, x) => s + x.c * x.q, 0);
      const id = Number(b.faz('insert into compras (loja_id, fornecedor, nota, total_cent, usuario, criado_em) values (?, ?, ?, ?, ?, ?)', l.id, forn, nota ? String(nota).slice(0, 30) : null, total, u, t()).lastInsertRowid);
      for (const x of linhas) {
        por(l.id, x.p.id, x.q, x.val, 'compra:' + id);
        if (x.c !== x.p.custo_cent) { b.faz('update produtos set custo_cent = ? where id = ?', x.c, x.p.id); b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', x.p.id, x.c, t(), 'compra:' + id); }
        mov(l.id, x.p.id, 'compra', x.q, x.c, null, 'compra:' + id, u);
      }
      return { id, total_cent: total };
    });
  }

  /* ---------- transferência, quebra, promoção, preço ---------- */
  function transferir({ de, para, produto_id, qtd, lote_id }, u) {
    const a = loja(de), z = loja(para), p = produto(produto_id), q = inteiro(qtd, 'Quantidade inválida.');
    if (a.id === z.id) throw new Erro('Escolha outra loja para receber.'); if (q <= 0) throw new Erro('Quantidade inválida.');
    return b.tx(() => {
      const ref = `transf:${a.id}>${z.id}:${Date.now()}`;
      for (const s of tirar(a.id, p.id, q, ref, lote_id ? Number(lote_id) : null, true)) por(z.id, p.id, s.qtd, s.lote.validade, ref);
      mov(a.id, p.id, 'transferência', -q, p.custo_cent, `para ${z.nome}`, ref, u);
      mov(z.id, p.id, 'transferência', q, p.custo_cent, `de ${a.nome}`, ref, u);
      return { ok: true };
    });
  }
  // foto: a foto tirada na hora pelo celular (data:image/...;base64), guardada junto da quebra
  function quebrar({ loja: lojaId, produto_id, qtd, motivo, lote_id, foto }, u) {
    const l = loja(lojaId), p = produto(produto_id), q = inteiro(qtd, 'Quantidade inválida.');
    if (q <= 0) throw new Erro('Quantidade inválida.');
    if (!MOTIVOS_QUEBRA.includes(motivo)) throw new Erro('Escolha o motivo da quebra.');
    let img = null;
    if (foto) {
      const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(foto));
      if (!m) throw new Erro('A foto não foi entendida. Tire de novo.');
      if (m[2].length > 2_800_000) throw new Erro('Foto muito grande. Tire de novo.');
      img = { mime: 'image/' + m[1], b64: m[2] };
    }
    return b.tx(() => {
      const ref = 'quebra:' + Date.now() + ':' + Math.random().toString(36).slice(2, 7);
      tirar(l.id, p.id, q, ref, lote_id ? Number(lote_id) : null);
      mov(l.id, p.id, 'quebra', -q, p.custo_cent, motivo, ref, u);
      if (img) b.faz('insert into quebra_fotos (ref, mime, b64, em) values (?, ?, ?, ?)', ref, img.mime, img.b64, t());
      return { ok: true, ref, valor_cent: q * p.custo_cent, foto: !!img };
    });
  }
  const fotoQuebra = (ref) => b.um('select mime, b64 from quebra_fotos where ref = ?', String(ref ?? ''));
  function promover({ produto_id, loja: lojaId, preco, dias, motivo }, u) {
    const p = produto(produto_id), l = lojaId ? loja(lojaId) : null, c = centavos(preco), d = inteiro(dias, 'Quantos dias?');
    if (c <= 0 || c >= p.preco_cent) throw new Erro('O preço da promoção precisa ser menor que o preço de hoje.');
    if (d < 1 || d > 60) throw new Erro('A promoção vai de 1 a 60 dias.');
    const ini = t(), fim = iso(new Date(inicioDoDia(somarDias(agora(), d)).getTime() - 1000));
    const id = Number(b.faz('insert into promocoes (produto_id, loja_id, preco_cent, inicio, fim, motivo, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?)', p.id, l?.id ?? null, c, ini, fim, motivo ? String(motivo).slice(0, 80) : null, u, t()).lastInsertRowid);
    return { id, fim };
  }
  const encerrarPromo = (id, u) => { b.faz('update promocoes set encerrada_em = ? where id = ? and encerrada_em is null', t(), Number(id)); return { ok: true, u }; };
  function mudarPreco({ produto_id, preco }, u) {
    const p = produto(produto_id), c = centavos(preco);
    if (c <= 0) throw new Erro('Preço inválido.');
    if (c === p.preco_cent) return { ok: true };
    b.tx(() => { b.faz('update produtos set preco_cent = ?, preco_desde = ? where id = ?', c, t(), p.id); b.faz('insert into precos (produto_id, preco_cent, desde, usuario) values (?, ?, ?, ?)', p.id, c, t(), u); });
    return { ok: true };
  }
  function mudarMinimo({ loja: lojaId, produto_id, minimo }) {
    const l = loja(lojaId), p = produto(produto_id), m = inteiro(minimo, 'Mínimo inválido.');
    if (m < 0) throw new Erro('Mínimo inválido.');
    b.faz('insert into minimos (loja_id, produto_id, minimo) values (?, ?, ?) on conflict (loja_id, produto_id) do update set minimo = excluded.minimo', l.id, p.id, m);
    return { ok: true };
  }

  /* ---------- estoque: teto, compra sugerida, dinheiro parado e curva ABC ---------- */
  // Estoque máximo de 7 dias (reunião de 03/12): o teto é o que vende em 7 dias, ou o mínimo se for maior.
  // O que passa do teto é dinheiro parado. A compra sugerida não passa do teto: o fardo arredonda para baixo,
  // e só passa um fardo quando o produto está em falta ou abaixo do mínimo.
  // Curva ABC pelo faturamento da janela em cada loja: A soma 80%, B vai até 95%, C é o resto.
  function estoque(lojaId) {
    const { alvoDias, janelaDias } = cfg(), S = saldos(), V = vendidos(janelaDias), M = minimos();
    const ls = lojaId ? [loja(lojaId)] : lojas();
    const fat = new Map();
    for (const r of b.todos(`select v.loja_id, i.produto_id, sum(i.qtd * i.preco_cent) v from venda_itens i join vendas v on v.id = i.venda_id
      where v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ? group by v.loja_id, i.produto_id`, iso(somarDias(inicioDoDia(agora()), -janelaDias)), iso(inicioDoDia(agora()))))
      fat.set(`${r.loja_id}:${r.produto_id}`, r.v);
    const linhas = [];
    for (const l of ls) {
      const daLoja = [];
      for (const p of produtos()) {
        const k = `${l.id}:${p.id}`, q = S.get(k) || 0, v = V.get(k) || 0, min = M.get(k) || 0;
        if (!q && !v && !min) continue;
        const porDia = v / janelaDias, semana = Math.round(porDia * 7);
        const cobertura = porDia > 0 ? q / porDia : null;
        const teto = Math.max(Math.ceil(porDia * alvoDias), min);
        const falta = Math.max(0, teto - q), fardo = Math.max(1, p.fardo || 1);
        let sugerido = Math.floor(falta / fardo) * fardo, passa = 0;
        if (!sugerido && falta > 0 && (q <= 0 || q < min)) { sugerido = fardo; passa = q + fardo - teto; }
        const acima = Math.max(0, q - teto);
        const situacao = q <= 0 && v > 0 ? 'ruptura' : q < min ? 'abaixo' : !v && q > 0 ? 'parado' : acima > 0 ? 'excesso' : sugerido ? 'comprar' : 'ok';
        const x = { loja_id: l.id, loja: l.nome, produto_id: p.id, sku: p.sku, nome: p.nome, categoria: p.categoria, fardo: p.fardo, unidade: p.unidade, unidade_compra: p.unidade_compra, fornecedor_id: p.fornecedor_id,
          estoque: q, minimo: min, semana, porDia, cobertura, teto, sugerido, passa, acima, acima_cent: acima * p.custo_cent, custo_cent: p.custo_cent, valor_cent: q * p.custo_cent, fat_cent: fat.get(k) || 0, situacao };
        daLoja.push(x); linhas.push(x);
      }
      const tot = daLoja.reduce((s2, x) => s2 + x.fat_cent, 0); let acc = 0;
      for (const x of [...daLoja].sort((a, z) => z.fat_cent - a.fat_cent)) { const antes = acc; acc += x.fat_cent; x.abc = !tot || !x.fat_cent ? 'C' : antes / tot < 0.8 ? 'A' : antes / tot < 0.95 ? 'B' : 'C'; }
    }
    return { alvoDias, janelaDias, linhas, acima_cent: linhas.reduce((s2, x) => s2 + x.acima_cent, 0), valor_cent: linhas.reduce((s2, x) => s2 + x.valor_cent, 0) };
  }

  /* ---------- validade x ritmo de venda ---------- */
  // Para cada lote com validade: no ritmo das últimas semanas, o que vence antes de vender?
  function validade(lojaId) {
    const { janelaDias } = cfg(), V = vendidos(janelaDias), S = saldos(), d0 = agora();
    const lotes = b.todos(`select l.*, p.nome, p.sku, p.custo_cent, p.preco_cent, p.unidade, j.nome loja from lotes l join produtos p on p.id = l.produto_id join lojas j on j.id = l.loja_id
      where l.qtd > 0 and l.validade is not null ${lojaId ? 'and l.loja_id = ' + Number(lojaId) : ''} order by l.loja_id, l.produto_id, l.validade, l.id`);
    const out = []; let grupo = null, antes = 0;
    for (const l of lotes) {
      const k = `${l.loja_id}:${l.produto_id}`;
      if (k !== grupo) { grupo = k; antes = 0; }
      const porDia = (V.get(k) || 0) / janelaDias, dias = diasEntre(d0, dataLocal(l.validade));
      const vendeAteVencer = Math.max(0, porDia * Math.max(dias, 0));
      const sobra = Math.min(l.qtd, Math.max(0, Math.ceil(antes + l.qtd - vendeAteVencer)));
      const diasParaVender = porDia > 0 ? (antes + l.qtd) / porDia : null;
      antes += l.qtd;
      if (!sobra) { if (dias <= 45) out.push({ ...base(l), dias, porDia, diasParaVender, sobra: 0, risco: 'ok' }); continue; }
      // outra loja que venderia a sobra antes de vencer
      let destino = null;
      if (dias > 3) for (const o of lojas()) {
        if (o.id === l.loja_id) continue;
        const ko = `${o.id}:${l.produto_id}`, pd = (V.get(ko) || 0) / janelaDias, livre = Math.floor(pd * (dias - 2) - (S.get(ko) || 0));
        if (livre >= Math.min(sobra, 6) && (!destino || livre > destino.livre)) destino = { loja_id: o.id, loja: o.nome, livre, qtd: Math.min(sobra, livre) };
      }
      out.push({ ...base(l), dias, porDia, diasParaVender, sobra, sobra_cent: sobra * l.custo_cent, destino, risco: dias < 0 ? 'vencido' : 'risco' });
    }
    function base(l) { return { lote_id: l.id, loja_id: l.loja_id, loja: l.loja, produto_id: l.produto_id, nome: l.nome, sku: l.sku, unidade: l.unidade, qtd: l.qtd, validade: l.validade, custo_cent: l.custo_cent, preco_cent: l.preco_cent, promo: promoAtiva(l.produto_id, l.loja_id) }; }
    const ordem = { vencido: 0, risco: 1, ok: 2 };
    out.sort((a, z) => ordem[a.risco] - ordem[z.risco] || (z.sobra_cent || 0) - (a.sobra_cent || 0) || a.dias - z.dias);
    return { janelaDias, lotes: out, emRisco_cent: out.filter((x) => x.risco !== 'ok').reduce((s, x) => s + x.sobra_cent, 0) };
  }

  /* ---------- margem ---------- */
  function margens() {
    const desde = iso(somarDias(agora(), -30)), V = vendidos(28);
    return produtos().map((p) => {
      const antes = b.um('select custo_cent from custos where produto_id = ? and desde < ? order by desde desc, id desc limit 1', p.id, desde);
      const ult = b.um('select desde from custos where produto_id = ? order by desde desc, id desc limit 1', p.id);
      const custoAntes = antes ? antes.custo_cent : p.custo_cent;
      const margem = p.preco_cent ? (p.preco_cent - p.custo_cent) / p.preco_cent : 0, margemAntes = p.preco_cent ? (p.preco_cent - custoAntes) / p.preco_cent : 0;
      const subiu = p.custo_cent > custoAntes * 1.02 && (!ult || p.preco_desde < ult.desde);
      let semana = 0; for (const l of lojas()) semana += (V.get(`${l.id}:${p.id}`) || 0) / 4;
      return { produto_id: p.id, sku: p.sku, nome: p.nome, categoria: p.categoria, preco_cent: p.preco_cent, custo_cent: p.custo_cent, custoAntes_cent: custoAntes,
        margem, margemAntes, subiu, semana: Math.round(semana), perdaSemana_cent: subiu ? Math.round(semana * (p.custo_cent - custoAntes)) : 0, preco_desde: p.preco_desde };
    });
  }

  /* ---------- vendas: totais e séries ---------- */
  function totais(de, ate, lojaId) {
    const f = lojaId ? ' and loja_id = ' + Number(lojaId) : '';
    return b.um(`select count(*) pedidos, coalesce(sum(total_cent), 0) total, coalesce(sum(custo_cent), 0) custo from vendas where cancelada_em is null and criado_em >= ? and criado_em < ?${f}`, de, ate);
  }
  // Vendas do painel do dono num dia ou num período (de e até em 'AAAA-MM-DD'; sem nada, hoje). Filtro de data pedido pelo Luciano em 04/12.
  // Um dia: hora a hora, contra o mesmo dia da semana anterior (hoje: até a mesma hora).
  // Período: dia a dia, contra o período anterior do mesmo tamanho; mês começado no dia 1, contra os mesmos dias do mês passado.
  // Período que termina hoje compara até a mesma hora; o gráfico do anterior mostra os dias inteiros.
  function hoje_(deTxt, ateTxt) {
    const a = agora(), hj = inicioDoDia(a), valida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(dataLocal(s));
    let ate = valida(ateTxt) ? dataLocal(ateTxt) : hj, de = valida(deTxt) ? dataLocal(deTxt) : ate;
    if (ate > hj) ate = hj; if (de > hj) de = hj; if (de > ate) [de, ate] = [ate, de];
    if (diasEntre(de, ate) > 365) de = somarDias(ate, -365);
    const n = diasEntre(de, ate) + 1, ehHoje = diaDe(ate) === diaDe(hj);
    const mes = n > 1 && de.getDate() === 1 && de.getMonth() === ate.getMonth() && de.getFullYear() === ate.getFullYear();
    const voltar = (d) => {
      if (n === 1) return somarDias(d, -7);
      if (!mes) return somarDias(d, -n);
      const x = new Date(d), dia = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() - 1);
      x.setDate(Math.min(dia, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x;
    };
    const fim = ehHoje ? a : somarDias(ate, 1), dA = voltar(de), fA = voltar(fim), fACheio = voltar(somarDias(ate, 1));
    // 4 semanas antes: mesmo dia da semana, fora a semana que pode ter tido feriado ou jogo (pedido do Warley em 03/12)
    const d28 = somarDias(de, -28), f28 = somarDias(fim, -28);
    const dias = Array.from({ length: n }, (_, i) => somarDias(de, i)), horaAte = ehHoje ? a.getHours() : 23;
    const porLoja = [null, ...lojas().map((l) => l.id)].map((id) => {
      const f = id ? ' and loja_id = ' + Number(id) : '';
      const atual = totais(iso(de), iso(fim), id), comparado = totais(iso(dA), iso(fA), id), antes28 = totais(iso(d28), iso(f28), id);
      const serie = [], antes = [];
      if (n === 1) {
        // acumulado do dia; o que vendeu antes das 9h entra no primeiro ponto
        const hr = (ini, ate_) => { const m = new Array(24).fill(0); for (const r of b.todos(`select cast(substr(criado_em, 12, 2) as integer) h, sum(total_cent) v from vendas where cancelada_em is null and criado_em >= ? and criado_em < ?${f} group by h`, iso(ini), iso(ate_))) m[r.h] = r.v; return m; };
        const H = hr(de, fim), P = hr(dA, fACheio);
        let s1 = H.slice(0, 9).reduce((s, v) => s + v, 0), s2 = P.slice(0, 9).reduce((s, v) => s + v, 0);
        for (let i = 9; i <= 23; i++) { s1 += H[i]; s2 += P[i]; serie.push(i <= Math.max(horaAte, 9) ? s1 : null); antes.push(s2); }
      } else {
        const porDia = (ini, ate_) => new Map(b.todos(`select substr(criado_em, 1, 10) d, sum(total_cent) v from vendas where cancelada_em is null and criado_em >= ? and criado_em < ?${f} group by d`, iso(ini), iso(ate_)).map((r) => [r.d, r.v]));
        const A = porDia(de, fim), P = porDia(dA, fACheio);
        for (const d of dias) { serie.push(A.get(diaDe(d)) || 0); antes.push(P.get(diaDe(voltar(d))) || 0); }
      }
      return { loja_id: id, loja: id ? loja(id).nome : 'As 3 lojas', atual, comparado, antes28, serie, antes };
    });
    return { agora: t(), hora: a.getHours(), de: diaDe(de), ate: diaDe(ate), dias: n, hoje: ehHoje, mes, modo: n === 1 ? 'hora' : 'dia',
      comparadoDe: diaDe(dA), comparadoAte: diaDe(somarDias(fACheio, -1)), comparado28De: diaDe(d28), comparado28Ate: diaDe(somarDias(ate, -28)),
      rotulos: n === 1 ? Array.from({ length: 15 }, (_, i) => `${p2(i + 9)}h`) : dias.map((d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`), porLoja };
  }

  /* ---------- caixa ---------- */
  function caixa(dia, lojaId) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(dia || '') ? dia : hoje(), ate = iso(somarDias(dataLocal(d), 1));
    const ls = lojaId ? [loja(lojaId)] : lojas();
    return { dia: d, lojas: ls.map((l) => ({ loja_id: l.id, loja: l.nome, canais: Object.keys(CANAIS).map((c) => {
      const s = b.um('select count(*) n, coalesce(sum(total_cent), 0) v from vendas where loja_id = ? and canal = ? and cancelada_em is null and criado_em >= ? and criado_em < ?', l.id, c, d + ' 00:00:00', ate);
      // cancelamento e devolução feitos neste dia de venda de outro dia: o dinheiro saiu hoje
      const e = b.um(`select count(*) n, coalesce(sum(e.valor_cent), 0) v from estornos e join vendas v on v.id = e.venda_id
        where e.loja_id = ? and e.canal = ? and e.criado_em >= ? and e.criado_em < ? and v.criado_em < ?`, l.id, c, d + ' 00:00:00', ate, d + ' 00:00:00');
      const f = b.um('select * from caixas where loja_id = ? and dia = ? and canal = ?', l.id, d, c);
      return { canal: c, nome: CANAIS[c], pedidos: s.n, vendido_cent: s.v, estornos: e.n, estornado_cent: e.v, sistema_cent: s.v - e.v, fechado: f ? { informado_cent: f.informado_cent, diferenca_cent: f.informado_cent - f.sistema_cent, sistemaNoFechamento_cent: f.sistema_cent, obs: f.obs, usuario: f.usuario, em: f.fechado_em } : null };
    }) })) };
  }
  function fecharCaixa({ loja: lojaId, dia, canal, informado, obs }, u) {
    const l = loja(lojaId); if (!CANAIS[canal]) throw new Erro('Canal inválido.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || dia > hoje()) throw new Erro('Dia inválido.');
    const v = centavos(informado); if (v < 0) throw new Erro('Valor inválido.');
    const s = caixa(dia, l.id).lojas[0].canais.find((x) => x.canal === canal);
    if (s.fechado) throw new Erro('Esse caixa já foi fechado.', 409);
    if (v !== s.sistema_cent && !String(obs ?? '').trim()) throw new Erro('Deu diferença: escreva o motivo antes de fechar.');
    b.faz('insert into caixas (loja_id, dia, canal, sistema_cent, informado_cent, obs, usuario, fechado_em) values (?, ?, ?, ?, ?, ?, ?, ?)', l.id, dia, canal, s.sistema_cent, v, obs ? String(obs).slice(0, 200) : null, u, t());
    return { ok: true, diferenca_cent: v - s.sistema_cent };
  }

  /* ---------- inventário ---------- */
  function abrirInventario(lojaId, u) {
    const l = loja(lojaId);
    if (b.um('select id from inventarios where loja_id = ? and fechado_em is null', l.id)) throw new Erro('Já tem uma contagem aberta nesta loja.', 409);
    return b.tx(() => {
      const id = Number(b.faz('insert into inventarios (loja_id, aberto_em, aberto_por) values (?, ?, ?)', l.id, t(), u).lastInsertRowid);
      for (const x of estoque(l.id).linhas) b.faz('insert into contagens (inventario_id, produto_id, sistema) values (?, ?, ?)', id, x.produto_id, x.estoque);
      return { id };
    });
  }
  function inventario(id) {
    const i = b.um('select i.*, l.nome loja from inventarios i join lojas l on l.id = i.loja_id where i.id = ?', Number(id));
    if (!i) throw new Erro('Contagem não encontrada.', 404);
    const itens = b.todos('select c.*, p.nome, p.sku, p.ean, p.categoria, p.custo_cent from contagens c join produtos p on p.id = c.produto_id where c.inventario_id = ? order by p.categoria, p.nome', i.id);
    const contados = itens.filter((x) => x.contado != null);
    return { ...i, itens, contados: contados.length, diferenca_cent: contados.reduce((s, x) => s + (x.contado - x.sistema) * x.custo_cent, 0) };
  }
  function contar(id, { produto_id, ean, contado, somar }) {
    const i = b.um('select * from inventarios where id = ? and fechado_em is null', Number(id));
    if (!i) throw new Erro('Essa contagem já foi fechada.', 409);
    const p = ean ? b.um('select * from produtos where ean = ?', String(ean).trim()) : produto(produto_id);
    if (!p) throw new Erro('Código de barras não cadastrado.', 404);
    if (!b.um('select 1 from contagens where inventario_id = ? and produto_id = ?', i.id, p.id)) b.faz('insert into contagens (inventario_id, produto_id, sistema) values (?, ?, ?)', i.id, p.id, saldo(i.loja_id, p.id));
    if (somar) b.faz('update contagens set contado = coalesce(contado, 0) + ? where inventario_id = ? and produto_id = ?', inteiro(somar, 'Quantidade inválida.'), i.id, p.id);
    else { const n = contado === '' || contado == null ? null : inteiro(contado, 'Quantidade inválida.'); if (n != null && n < 0) throw new Erro('Quantidade inválida.'); b.faz('update contagens set contado = ? where inventario_id = ? and produto_id = ?', n, i.id, p.id); }
    return b.um('select c.*, p.nome from contagens c join produtos p on p.id = c.produto_id where inventario_id = ? and produto_id = ?', i.id, p.id);
  }
  function fecharInventario(id, u) {
    return b.tx(() => {
      const inv = inventario(id); if (inv.fechado_em) throw new Erro('Essa contagem já foi fechada.', 409);
      for (const x of inv.itens) {
        if (x.contado == null || x.contado === x.sistema) continue;
        const d = x.contado - x.sistema, ref = 'inventario:' + inv.id;
        if (d < 0) { const tem = saldo(inv.loja_id, x.produto_id); if (tem > 0) tirar(inv.loja_id, x.produto_id, Math.min(-d, tem), ref); }
        else { const ult = b.um('select validade from lotes where loja_id = ? and produto_id = ? order by validade desc limit 1', inv.loja_id, x.produto_id); por(inv.loja_id, x.produto_id, d, ult?.validade ?? null, ref); }
        mov(inv.loja_id, x.produto_id, 'ajuste de contagem', d, x.custo_cent, `contou ${x.contado}, sistema ${x.sistema}`, ref, u);
      }
      b.faz('update inventarios set fechado_em = ?, fechado_por = ? where id = ?', t(), u, inv.id);
      return inventario(inv.id);
    });
  }

  /* ---------- quebras ---------- */
  function quebras(dias = 30, lojaId = null) {
    const de = iso(somarDias(inicioDoDia(agora()), -dias + 1));
    const linhas = b.todos(`select m.*, p.nome, l.nome loja, (f.ref is not null) foto from movimentos m join produtos p on p.id = m.produto_id join lojas l on l.id = m.loja_id
      left join quebra_fotos f on f.ref = m.ref where m.tipo = 'quebra' and m.criado_em >= ? ${lojaId ? 'and m.loja_id = ' + Number(lojaId) : ''} order by m.criado_em desc`, de);
    const val = (x) => -x.qtd * x.custo_cent;
    const somar = (k) => { const m = new Map(); for (const x of linhas) m.set(x[k], (m.get(x[k]) || 0) + val(x)); return [...m].map(([nome, valor_cent]) => ({ nome, valor_cent })).sort((a, z) => z.valor_cent - a.valor_cent); };
    return { dias, total_cent: linhas.reduce((s, x) => s + val(x), 0), comFoto: linhas.filter((x) => x.foto).length, total: linhas.length, porMotivo: somar('motivo'), porLoja: somar('loja'), linhas: linhas.slice(0, 60).map((x) => ({ ...x, valor_cent: val(x) })) };
  }

  /* ---------- clientes ---------- */
  function clientes({ busca, produto_id, sumidos, loja: lojaId } = {}) {
    const a = agora(), d90 = iso(somarDias(a, -90));
    let sql = `select c.*, l.nome loja, max(v.criado_em) ultima, count(v.id) pedidos, coalesce(sum(case when v.criado_em >= ? then v.total_cent end), 0) gasto90
      from clientes c left join lojas l on l.id = c.loja_id left join vendas v on v.cliente_id = c.id and v.cancelada_em is null where 1 = 1`;
    const p = [d90];
    if (busca) { sql += ' and (c.nome like ? or c.fone like ? or c.bairro like ?)'; const q = `%${String(busca).slice(0, 40)}%`; p.push(q, q, q); }
    if (lojaId) { sql += ' and c.loja_id = ?'; p.push(Number(lojaId)); }
    if (produto_id) { sql += ' and c.id in (select v2.cliente_id from vendas v2 join venda_itens i on i.venda_id = v2.id where i.produto_id = ? and v2.criado_em >= ?)'; p.push(Number(produto_id), d90); }
    sql += ' group by c.id';
    let r = b.todos(sql, ...p).map((c) => ({ ...c, dias: c.ultima ? diasEntre(new Date(c.ultima.replace(' ', 'T')), a) : null }));
    if (sumidos) r = r.filter((c) => c.dias != null && c.dias >= 30);
    r.sort((x, z) => z.gasto90 - x.gasto90 || (x.dias ?? 999) - (z.dias ?? 999));
    return { total: r.length, aceitam: r.filter((c) => c.aceita_promo).length, linhas: r.slice(0, 200) };
  }

  /* ---------- relatórios ---------- */
  function periodo(tipo, ref = agora()) {
    const d = inicioDoDia(ref);
    if (tipo === 'dia') return { de: d, ate: somarDias(d, 1), antes: [somarDias(d, -7), somarDias(d, -6)], rotulo: 'mesmo dia da semana passada' };
    if (tipo === 'semana') { const s = somarDias(d, -((d.getDay() + 6) % 7)); return { de: s, ate: somarDias(s, 7), antes: [somarDias(s, -7), s], rotulo: 'semana passada' }; }
    if (tipo === 'ano') { const s = new Date(d.getFullYear(), 0, 1); return { de: s, ate: new Date(d.getFullYear() + 1, 0, 1), antes: [new Date(d.getFullYear() - 1, 0, 1), s], rotulo: 'ano passado' }; }
    const s = new Date(d.getFullYear(), d.getMonth(), 1);
    return { de: s, ate: new Date(d.getFullYear(), d.getMonth() + 1, 1), antes: [new Date(d.getFullYear(), d.getMonth() - 1, 1), s], rotulo: 'mês passado' };
  }
  function relatorio(tipo = 'mes', lojaId) {
    if (!['dia', 'semana', 'mes', 'ano'].includes(tipo)) tipo = 'mes';
    const P = periodo(tipo), ate = new Date(Math.min(P.ate, agora().getTime() + 1000)), f = lojaId ? ' and v.loja_id = ' + Number(lojaId) : '';
    // o período anterior vai só até o mesmo ponto, para comparar igual com igual
    const corte = new Date(P.antes[0].getTime() + (ate - P.de));
    const atual = totais(iso(P.de), iso(ate), lojaId), antes = totais(iso(P.antes[0]), iso(corte), lojaId);
    const q = (sql, ...p) => b.todos(sql, ...p);
    const de = iso(P.de), a = iso(ate);
    const canais = q(`select canal, count(*) pedidos, sum(total_cent) total, sum(custo_cent) custo from vendas v where cancelada_em is null and criado_em >= ? and criado_em < ?${f} group by canal`, de, a);
    const porLoja = q(`select l.nome loja, count(v.id) pedidos, coalesce(sum(v.total_cent), 0) total, coalesce(sum(v.custo_cent), 0) custo from lojas l left join vendas v on v.loja_id = l.id and v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ? where l.ativa = 1 ${lojaId ? 'and l.id = ' + Number(lojaId) : ''} group by l.id order by l.id`, de, a);
    const top = q(`select p.nome, sum(i.qtd) qtd, sum(i.qtd * i.preco_cent) total, sum(i.qtd * (i.preco_cent - i.custo_cent)) margem from venda_itens i join vendas v on v.id = i.venda_id join produtos p on p.id = i.produto_id
      where v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ?${f} group by p.id order by total desc limit 10`, de, a);
    const passo = tipo === 'dia' ? [11, 2] : tipo === 'ano' ? [0, 7] : [0, 10];
    const serie = q(`select substr(criado_em, ${passo[0] + 1}, ${passo[1]}) k, sum(total_cent) v from vendas v where cancelada_em is null and criado_em >= ? and criado_em < ?${f} group by k order by k`, de, a);
    const qb = q(`select coalesce(sum(-m.qtd * m.custo_cent), 0) v from movimentos m where m.tipo = 'quebra' and m.criado_em >= ? and m.criado_em < ? ${lojaId ? 'and m.loja_id = ' + Number(lojaId) : ''}`, de, a)[0].v;
    const cx = q(`select coalesce(sum(informado_cent - sistema_cent), 0) v, count(*) n from caixas where dia >= ? and dia < ? ${lojaId ? 'and loja_id = ' + Number(lojaId) : ''}`, de.slice(0, 10), diaDe(P.ate))[0];
    // série completa, com zero onde não vendeu
    const rot = [], val = [], mapa = new Map(serie.map((s) => [s.k, s.v]));
    if (tipo === 'dia') for (let h = 8; h <= 23; h++) { rot.push(`${p2(h)}h`); val.push(mapa.get(p2(h)) || 0); }
    else if (tipo === 'ano') for (let m = 0; m < 12; m++) { const k = `${P.de.getFullYear()}-${p2(m + 1)}`; rot.push(['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][m]); val.push(new Date(P.de.getFullYear(), m, 1) > ate ? null : mapa.get(k) || 0); }
    else for (let x = new Date(P.de); x < P.ate; x = somarDias(x, 1)) { const k = diaDe(x); rot.push(`${p2(x.getDate())}/${p2(x.getMonth() + 1)}`); val.push(x > ate ? null : mapa.get(k) || 0); }
    return { tipo, de, ate: a, rotuloAntes: P.rotulo, atual, antes, canais, porLoja, top, quebras_cent: qb, caixa: cx, serie: { rotulos: rot, valores: val } };
  }

  /* ---------- faturamento e lucro por canal ---------- */
  function financeiro(tipo = 'mes', lojaId) {
    if (!['dia', 'semana', 'mes', 'ano'].includes(tipo)) tipo = 'mes';
    const P = periodo(tipo), ate = new Date(Math.min(P.ate, agora().getTime() + 1000)), f = lojaId ? ' and loja_id = ' + Number(lojaId) : '';
    const corte = new Date(P.antes[0].getTime() + (ate - P.de));
    const soma = (de, a, extra = '') => b.todos(`select canal, loja_id, count(*) pedidos, coalesce(sum(total_cent), 0) total, coalesce(sum(custo_cent), 0) custo, coalesce(sum(taxa_cent), 0) taxa
      from vendas where cancelada_em is null and criado_em >= ? and criado_em < ?${f}${extra} group by canal, loja_id`, iso(de), iso(a));
    const agora_ = soma(P.de, ate), antes = soma(P.antes[0], corte);
    const junta = (rows, chave) => { const m = new Map(); for (const r of rows) { const k = chave(r); const x = m.get(k) || { pedidos: 0, total: 0, custo: 0, taxa: 0 }; x.pedidos += r.pedidos; x.total += r.total; x.custo += r.custo; x.taxa += r.taxa; m.set(k, x); } for (const x of m.values()) x.lucro = x.total - x.custo - x.taxa; return m; };
    const porCanal = junta(agora_, (r) => r.canal), porCanalAntes = junta(antes, (r) => r.canal), porLoja = junta(agora_, (r) => r.loja_id);
    const tot = junta(agora_, () => 'tudo').get('tudo') || { pedidos: 0, total: 0, custo: 0, taxa: 0, lucro: 0 };
    const totAntes = junta(antes, () => 'tudo').get('tudo') || { pedidos: 0, total: 0, custo: 0, taxa: 0, lucro: 0 };
    // custos fixos do mês (aluguel, equipe, energia), na proporção dos dias do período que já passaram
    const F = fixos(), dias = (ate - P.de) / 86400e3, diasMes = 30.4;
    const fixoPeriodo = Math.round((lojaId ? (F[lojaId] || 0) : lojas().reduce((s, l) => s + (F[l.id] || 0), 0)) * dias / diasMes);
    const serie = b.todos(`select substr(criado_em, 1, ${tipo === 'ano' ? 7 : tipo === 'dia' ? 13 : 10}) k, sum(total_cent - custo_cent - taxa_cent) lucro, sum(total_cent) total from vendas
      where cancelada_em is null and criado_em >= ? and criado_em < ?${f} group by k order by k`, iso(P.de), iso(ate));
    return { tipo, de: iso(P.de), ate: iso(ate), rotuloAntes: P.rotulo, taxas: taxas(), total: tot, antes: totAntes, fixo_cent: fixoPeriodo, temFixo: Object.values(F).some((v) => v > 0),
      canais: Object.keys(CANAIS).map((k) => ({ canal: k, nome: CANAIS[k], ...(porCanal.get(k) || { pedidos: 0, total: 0, custo: 0, taxa: 0, lucro: 0 }), antes: porCanalAntes.get(k) || { pedidos: 0, total: 0, lucro: 0 } })),
      lojas: lojas().filter((l) => !lojaId || l.id === Number(lojaId)).map((l) => ({ loja_id: l.id, nome: l.nome, ...(porLoja.get(l.id) || { pedidos: 0, total: 0, custo: 0, taxa: 0, lucro: 0 }), fixo_cent: Math.round((F[l.id] || 0) * dias / diasMes) })),
      serie };
  }
  function ajustes() { return { taxas: taxas(), fixos: fixos(), regras: cfg() }; }
  function gravarAjustes({ taxas: tx, alvoDias }) {
    if (tx) { const o = {}, atual = taxas(); for (const k of Object.keys(CANAIS)) { const raw = tx[k] === undefined || tx[k] === '' ? atual[k] : tx[k]; const v = Number(String(raw ?? '').replace(',', '.')); if (!Number.isFinite(v) || v < 0 || v > 60) throw new Erro(`Taxa do ${CANAIS[k]} inválida.`); o[k] = v; } b.gravarConfig('taxas', o); }
    if (alvoDias != null) { const v = inteiro(alvoDias, 'Dias de estoque inválidos.'); if (v < 1 || v > 60) throw new Erro('Dias de estoque: de 1 a 60.'); b.gravarConfig('regras', { ...b.config('regras', {}), alvoDias: v }); }
    return ajustes();
  }

  /* ---------- CRM: grupos de clientes ---------- */
  function crm(lojaId) {
    const a = agora(), d90 = iso(somarDias(a, -90));
    const rows = b.todos(`select c.*, l.nome loja, min(v.criado_em) primeira, max(v.criado_em) ultima, count(v.id) pedidos,
      coalesce(sum(case when v.criado_em >= ? then v.total_cent end), 0) gasto90, coalesce(sum(case when v.criado_em >= ? then 1 end), 0) pedidos90, coalesce(sum(v.total_cent), 0) gasto
      from clientes c left join lojas l on l.id = c.loja_id left join vendas v on v.cliente_id = c.id and v.cancelada_em is null ${lojaId ? 'where c.loja_id = ' + Number(lojaId) : ''} group by c.id`, d90, d90);
    const seg = (c) => {
      if (!c.ultima) return 'sem compra';
      const dias = diasEntre(new Date(c.ultima.replace(' ', 'T')), a), desde = diasEntre(new Date(c.primeira.replace(' ', 'T')), a);
      c.dias = dias;
      if (desde <= 30) return 'novos';
      if (dias >= 45) return 'sumidos';
      if (dias >= 21 && c.pedidos90 >= 2) return 'risco';
      if (c.pedidos90 >= 6 && dias < 21) return 'fieis';
      return 'ocasionais';
    };
    for (const c of rows) c.grupo = seg(c);
    const vips = [...rows].sort((x, z) => z.gasto90 - x.gasto90).slice(0, Math.max(1, Math.round(rows.length * 0.1)));
    const corte = vips.at(-1)?.gasto90 || 0;
    for (const c of rows) c.vip = c.gasto90 >= corte && c.gasto90 > 0;
    const grupos = ['fieis', 'novos', 'risco', 'sumidos', 'ocasionais'].map((g) => { const r = rows.filter((c) => c.grupo === g); return { grupo: g, clientes: r.length, gasto90: r.reduce((s, c) => s + c.gasto90, 0) }; });
    const fat90 = b.um(`select coalesce(sum(total_cent), 0) v from vendas where cancelada_em is null and criado_em >= ? ${lojaId ? 'and loja_id = ' + Number(lojaId) : ''}`, d90).v;
    const ident90 = rows.reduce((s, c) => s + c.gasto90, 0);
    const ativos = rows.filter((c) => c.dias != null && c.dias < 30);
    const freq = rows.filter((c) => c.pedidos90 >= 2).map((c) => 90 / c.pedidos90);
    return { total: rows.length, ativos: ativos.length, vip_corte: corte, grupos, parteDaBase: fat90 ? ident90 / fat90 : 0,
      ticket: rows.reduce((s, c) => s + c.gasto90, 0) / Math.max(1, rows.reduce((s, c) => s + c.pedidos90, 0)),
      intervalo: freq.length ? freq.reduce((s, x) => s + x, 0) / freq.length : null,
      clientes: rows.sort((x, z) => z.gasto90 - x.gasto90).map((c) => ({ id: c.id, nome: c.nome, fone: c.fone, bairro: c.bairro, loja: c.loja, grupo: c.grupo, vip: c.vip, dias: c.dias ?? null, pedidos90: c.pedidos90, gasto90: c.gasto90, aceita_promo: c.aceita_promo })) };
  }
  function ficha(id) {
    const c = b.um('select c.*, l.nome loja from clientes c left join lojas l on l.id = c.loja_id where c.id = ?', Number(id));
    if (!c) throw new Erro('Cliente não encontrado.', 404);
    const pedidos = b.todos('select v.id, v.criado_em, v.canal, v.total_cent, l.nome loja from vendas v join lojas l on l.id = v.loja_id where v.cliente_id = ? and v.cancelada_em is null order by v.criado_em desc limit 12', c.id);
    const favoritos = b.todos(`select p.nome, sum(i.qtd) qtd, count(distinct v.id) vezes from venda_itens i join vendas v on v.id = i.venda_id join produtos p on p.id = i.produto_id
      where v.cliente_id = ? and v.cancelada_em is null group by p.id order by vezes desc, qtd desc limit 5`, c.id);
    const t = b.um('select count(*) n, coalesce(sum(total_cent), 0) v, min(criado_em) primeira from vendas where cliente_id = ? and cancelada_em is null', c.id);
    return { ...c, pedidos, favoritos, total_cent: t.v, n: t.n, primeira: t.primeira };
  }

  /* ---------- mapa: onde estão os pedidos, cidade por cidade ---------- */
  // Arcos tem a lista de bairros do OpenStreetMap. Nas cidades sem lista, os bairros saem dos endereços dos próprios pedidos.
  function mapa({ dias = 30, canal, loja: lojaId, medida = 'pedidos', cidade } = {}) {
    const d = Math.min(365, Math.max(1, Number(dias) || 30)), a = agora(), de = iso(somarDias(inicioDoDia(a), -d + 1)), deAntes = iso(somarDias(inicioDoDia(a), -2 * d + 1));
    const ls = lojas(), cidades = [...new Set(ls.map((l) => l.cidade).filter(Boolean))];
    const cid = lojaId ? loja(lojaId).cidade : cidades.includes(cidade) ? cidade : cidades[0] || '';
    const daCidade = ls.filter((l) => !cid || l.cidade === cid).map((l) => Number(l.id));
    const filtro = `${canal && CANAIS[canal] ? ` and canal = '${canal}'` : ''}${lojaId ? ' and loja_id = ' + Number(lojaId) : daCidade.length ? ` and loja_id in (${daCidade.join(',')})` : ''}`;
    const porB = (x, y) => new Map(b.todos(`select bairro, count(*) pedidos, sum(total_cent) total, count(distinct cliente_id) clientes from vendas where cancelada_em is null and bairro is not null and criado_em >= ? and criado_em < ?${filtro} group by bairro`, x, y).map((r) => [r.bairro, r]));
    const agoraB = porB(de, iso(a)), antesB = porB(deAntes, de);
    let lista = bairrosDa(cid);
    if (!lista.length) lista = b.todos(`select bairro nome, avg(lat) lat, avg(lon) lon from vendas where cancelada_em is null and bairro is not null and lat is not null and criado_em >= ?${filtro} group by bairro`, deAntes);
    const bairros = lista.map((bb) => { const r = agoraB.get(bb.nome) || { pedidos: 0, total: 0, clientes: 0 }, s2 = antesB.get(bb.nome) || { pedidos: 0, total: 0 }; return { ...bb, pedidos: r.pedidos, total_cent: r.total || 0, clientes: r.clientes, ticket_cent: r.pedidos ? Math.round(r.total / r.pedidos) : 0, antes: medida === 'total' ? s2.total || 0 : s2.pedidos }; })
      .sort((x, z) => (medida === 'total' ? z.total_cent - x.total_cent : z.pedidos - x.pedidos));
    const pontos = b.todos(`select lat, lon, canal from vendas where cancelada_em is null and lat is not null and criado_em >= ?${filtro} order by id desc limit 2500`, de);
    const semEndereco = b.um(`select count(*) n from vendas where cancelada_em is null and bairro is null and criado_em >= ?${filtro}`, de).n;
    return { dias: d, medida, cidade: cid, cidades, bairros, pontos, semEndereco, lojas: ls.filter((l) => !cid || l.cidade === cid).map((l) => ({ id: l.id, nome: l.nome, cidade: l.cidade, lat: l.lat, lon: l.lon })) };
  }

  return { financeiro, ajustes, gravarAjustes, crm, ficha, mapa, taxas, fixos, fotoQuebra, formasDe, formaPrincipal, clientePorFone, agora, t, hoje, cfg, lojas, produtos, loja, produto, saldo, vender, cancelarVenda, devolver, listarVendas, acharClientes, comprar, transferir, quebrar, promover, encerrarPromo, mudarPreco, mudarMinimo,
    estoque, validade, margens, hojeResumo: hoje_, caixa, fecharCaixa, abrirInventario, inventario, contar, fecharInventario, quebras, clientes, relatorio, precoAgora, promoAtiva };
}
