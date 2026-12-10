// Gestão do Giro, o que saiu da reunião com o Warley (03/12) e foi feito em 10/12:
// acessos por função, registro de quem fez o quê, fornecedores e ordem de compra com preço combinado, entrada de nota
// (XML, chave, texto e foto) com conversão aprendida por fornecedor, códigos e margem no Zé, indicadores da Ambev,
// caixa da loja por forma de pagamento, acerto do entregador, cupom fiscal a emitir, custos fixos item a item,
// aniversário, cashback e avisos. Puro (sem node:), roda no servidor e na prévia.
import { Erro, iso, diaDe, somarDias, inicioDoDia, centavos, fone as limparFone, FORMAS, CANAIS } from './giro.js';
import { lerNFe, lerChave, lerTexto, fatorDe, acharProduto, normal } from './nfe.js';

export const PAPEIS = { dono: 'Dono', gerente: 'Gerente', caixa: 'Caixa', atendente: 'Atendente', entregador: 'Entregador', contabil: 'Contabilidade' };
export const SOBRE_PAPEL = {
  dono: 'Vê as 3 lojas, o dinheiro, os cadastros e o registro de tudo.',
  gerente: 'Toca a loja dele: vende, pedidos, caixa, estoque, compras, contagem e o Zé.',
  caixa: 'Vende no balcão, fecha o caixa, atende pedidos e o WhatsApp.',
  atendente: 'Atende os pedidos e o WhatsApp. Vê o estoque, não mexe no caixa.',
  entregador: 'Só as entregas dele: o mapa, a rota e o acerto do troco.',
  contabil: 'Só leitura do financeiro das 3 lojas, e marca os cupons fiscais emitidos.',
};
// as telas de cada acesso: o menu e o servidor usam a mesma lista
export const TELAS_DE = {
  gerente: ['pedidos', 'entregas', 'atendimento', 'vender', 'vendas', 'caixa', 'estoque', 'compras', 'validade', 'inventario', 'quebras', 'ze', 'cupons'],
  caixa: ['pedidos', 'entregas', 'atendimento', 'vender', 'vendas', 'caixa', 'quebras', 'validade', 'cupons'],
  atendente: ['pedidos', 'entregas', 'atendimento', 'quebras', 'validade', 'estoque'],
  entregador: ['entregas'],
  contabil: ['contabil', 'lucro', 'relatorios', 'vendas', 'caixa', 'cupons'],
};
export const podeTela = (papel, tela) => papel === 'dono' || (TELAS_DE[papel] || []).includes(tela);

const dataLocal = (s) => { const [a, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, d); };
const diaValido = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(dataLocal(s));
const txt = (v, max, msg) => { const s = String(v ?? '').trim().slice(0, max); if (msg && !s) throw new Erro(msg); return s; };
const sim = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true';
const inteiro = (v, msg) => { const n = Number(v); if (!Number.isInteger(n)) throw new Erro(msg || 'Número inválido.'); return n; };
const brl = (c) => 'R$ ' + ((c || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const seg = (a, z) => Math.round((new Date(z.replace(' ', 'T')) - new Date(a.replace(' ', 'T'))) / 1000);
const centDe = (x) => (x.custo_cent != null && x.custo_cent !== '' ? Math.round(Number(x.custo_cent)) : centavos(x.custo));

// código de barras interno (EAN-13 começando com 2, a faixa de uso da própria loja) para produto sem código
export function ean13(base12) { const d = String(base12).replace(/\D/g, '').slice(0, 12).padStart(12, '0'); let s = 0; for (let i = 0; i < 12; i++) s += Number(d[i]) * (i % 2 ? 3 : 1); return d + ((10 - (s % 10)) % 10); }
export const codigoInterno = (id) => ean13('2' + String(id).padStart(11, '0'));

export const ZE_PADRAO = { margemMin: 0, seuZeUrl: '', valorIndicador_cent: 40, faturarSozinho: true, portfolio: [], horario: { de: 10, ate: 23 },
  metas: { disponibilidade: null, aceitacao: 95, portfolio: null, liberacao: 85, entrega: 85 } };
export const ATEND_PADRAO = {
  boasVindas: { ligada: false, texto: 'Oi! Aqui é da {loja}. Recebemos sua mensagem e já vamos responder. Se for pedido, pode mandar os produtos e o endereço.' },
  movimentoAlto: { ligado: false, minutos: 60, texto: 'Hoje o movimento está alto: a entrega pode levar até {minutos} minutos.' },
  aniversario: { ligado: false, hora: 10, texto: 'Feliz aniversário, {nome}! A equipe da {loja} deseja um ótimo dia. Se for comemorar, a gente entrega gelado.' },
};
export const CONTADOR_PADRAO = { nome: '', fone: '', quando: 'desligado', hora: 9 };

export function criarGestao(b, G) {
  const t = () => G.t();
  const deep = (a, z) => { const o = { ...a }; for (const k of Object.keys(z || {})) o[k] = z[k] && typeof z[k] === 'object' && !Array.isArray(z[k]) && a[k] && typeof a[k] === 'object' ? { ...a[k], ...z[k] } : z[k]; return o; };
  const zeCfg = () => deep(ZE_PADRAO, b.config('ze', {}));
  const atendCfg = () => deep(ATEND_PADRAO, b.config('atendimento', {}));
  const contadorCfg = () => ({ ...CONTADOR_PADRAO, ...b.config('contador', {}) });
  const cashCfg = () => ({ pct: 0, ...b.config('cashback', {}) });
  const regrasCfg = () => ({ quebraComFoto: true, ...b.config('regras_extra', {}) });

  /* ---------- avisos (o que precisa de atenção, para o dono e para a loja) ---------- */
  function avisar({ loja, tipo, txt: texto, ref }) { b.faz('insert into avisos (loja_id, tipo, txt, ref, criado_em) values (?, ?, ?, ?, ?) on conflict do nothing', loja ?? null, tipo, String(texto).slice(0, 300), ref ?? null, t()); }
  const avisos = ({ loja } = {}) => b.todos(`select a.*, l.nome loja from avisos a left join lojas l on l.id = a.loja_id where a.visto_em is null ${loja ? 'and (a.loja_id = ' + Number(loja) + ' or a.loja_id is null)' : ''} order by a.id desc limit 40`);
  const visto = (id, u) => { b.faz('update avisos set visto_em = ?, visto_por = ? where id = ? and visto_em is null', t(), u, Number(id)); return { ok: true }; };

  /* ---------- registro: quem fez o quê, não se apaga ---------- */
  function registrar(u, acao, detalhe, loja) {
    b.faz('insert into registro (em, usuario, nome, papel, loja_id, acao, detalhe) values (?, ?, ?, ?, ?, ?, ?)', t(), u?.login || String(u || 'sistema'), u?.nome ?? null, u?.papel ?? null,
      loja != null && loja !== '' ? Number(loja) || null : u?.loja_id ?? null, String(acao).slice(0, 120), detalhe == null || detalhe === '' ? null : String(detalhe).slice(0, 700));
  }
  function registros({ usuario, loja, dia, busca } = {}) {
    const w = [], p = [];
    if (diaValido(dia)) { w.push('r.em >= ? and r.em < ?'); p.push(dia + ' 00:00:00', iso(somarDias(dataLocal(dia), 1))); }
    if (usuario) { w.push('r.usuario = ?'); p.push(String(usuario)); }
    if (loja) { w.push('r.loja_id = ?'); p.push(Number(loja)); }
    if (busca) { w.push('(r.acao like ? or r.detalhe like ? or r.nome like ?)'); const q = `%${String(busca).slice(0, 40)}%`; p.push(q, q, q); }
    const linhas = b.todos(`select r.*, l.nome loja from registro r left join lojas l on l.id = r.loja_id ${w.length ? 'where ' + w.join(' and ') : ''} order by r.id desc limit 300`, ...p);
    const pessoas = b.todos('select distinct usuario, nome from registro order by nome');
    return { linhas, pessoas };
  }

  /* ---------- fornecedores ---------- */
  const fornecedores = () => b.todos(`select f.*, (select count(*) from produtos p where p.fornecedor_id = f.id and p.ativo = 1) produtos, (select max(criado_em) from compras c where c.fornecedor_id = f.id) ultima
    from fornecedores f order by f.ativo desc, f.nome`);
  const fornecedor = (id) => { const f = b.um('select * from fornecedores where id = ?', Number(id)); if (!f) throw new Erro('Fornecedor não encontrado.', 404); return f; };
  function salvarFornecedor(d) {
    const nome = txt(d.nome, 60, 'Escreva o nome do fornecedor.'), cnpj = String(d.cnpj ?? '').replace(/\D/g, '') || null, f = d.fone ? limparFone(d.fone) : '';
    if (cnpj && cnpj.length !== 14) throw new Erro('CNPJ: 14 números.');
    if (d.fone && String(d.fone).trim() && !f) throw new Erro('WhatsApp do fornecedor: DDD e número.');
    if (cnpj && b.um('select id from fornecedores where cnpj = ? and id <> ?', cnpj, Number(d.id) || 0)) throw new Erro('Já tem fornecedor com esse CNPJ.', 409);
    const contato = txt(d.contato, 60) || null, obs = txt(d.obs, 200) || null, ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    if (!d.id) return { id: Number(b.faz('insert into fornecedores (nome, cnpj, fone, contato, obs, ativo) values (?, ?, ?, ?, ?, 1)', nome, cnpj, f || null, contato, obs).lastInsertRowid) };
    fornecedor(d.id);
    b.faz('update fornecedores set nome = ?, cnpj = ?, fone = ?, contato = ?, obs = ?, ativo = ? where id = ?', nome, cnpj, f || null, contato, obs, ativo, Number(d.id));
    return { id: Number(d.id) };
  }
  function fornecedorPorCnpj(cnpj, nome) {
    const c = String(cnpj || '').replace(/\D/g, ''); if (c.length !== 14) return null;
    const f = b.um('select * from fornecedores where cnpj = ?', c); if (f) return f;
    const id = Number(b.faz('insert into fornecedores (nome, cnpj, ativo) values (?, ?, 1)', String(nome || 'Fornecedor ' + c).slice(0, 60), c).lastInsertRowid);
    return fornecedor(id);
  }

  /* ---------- conversão aprendida: o código do fornecedor vira o produto do Giro e quantas unidades vêm ---------- */
  const conversao = (fid, codigo) => (fid && codigo ? b.um('select * from fornecedor_itens where fornecedor_id = ? and codigo = ?', Number(fid), String(codigo)) : null);
  const aprender = (fid, codigo, produtoId, fator) => {
    if (!fid || !codigo || !produtoId) return;
    const f = Math.max(1, Math.min(1000, Math.round(Number(fator) || 1)));
    b.faz(`insert into fornecedor_itens (fornecedor_id, codigo, produto_id, fator, atualizado_em) values (?, ?, ?, ?, ?)
      on conflict (fornecedor_id, codigo) do update set produto_id = excluded.produto_id, fator = excluded.fator, atualizado_em = excluded.atualizado_em`, Number(fid), String(codigo).slice(0, 80), Number(produtoId), f, t());
  };
  // Linhas da nota prontas para conferir: qual produto do Giro, quantas unidades de venda e o custo de cada uma.
  function prepararLinhas(itens, fid, origem) {
    const ps = G.produtos();
    return itens.map((i) => {
      const codigo = origem === 'xml' ? String(i.codigo || '') : 'txt:' + normal(i.descricao).slice(0, 70);
      const c = conversao(fid, codigo);
      let p = c ? ps.find((x) => x.id === c.produto_id) || null : null, fator = c?.fator || null, como = c ? 'aprendido' : null;
      if (!p && (i.ean || i.eanTrib)) { p = ps.find((x) => x.ean && (x.ean === i.ean || x.ean === i.eanTrib)) || null; if (p) como = 'código de barras'; }
      if (!p) { p = acharProduto(i.descricao, ps); if (p) como = 'nome parecido'; }
      if (!fator) {
        if (origem === 'xml') { fator = fatorDe(i); if (fator === 1 && p && p.fardo > 1 && i.eanTrib && p.ean === i.eanTrib && i.ean && i.ean !== p.ean) fator = p.fardo; }
        else fator = i.unidade === 'duzia' ? 12 : i.unidade === 'un' ? 1 : p?.fardo || 1;
      }
      const qn = Number(i.qtd) || 0;
      let unit = null;
      if (origem === 'xml') unit = qn ? ((Number(i.total) || 0) - (Number(i.desconto) || 0)) / qn / fator : null;
      else if (i.valores?.length) {
        // texto: o valor pode ser o total da linha, o preço do fardo ou o preço de cada unidade; fica o que mais se parece com o custo de hoje
        const v = i.valores, cand = [v[v.length - 1] / Math.max(1, qn) / fator, v[v.length - 1] / fator, ...(fator > 1 ? [v[v.length - 1]] : [])];
        if (v.length >= 2) cand.unshift(v[0] / fator);
        unit = p ? cand.sort((a, z) => Math.abs(a * 100 - p.custo_cent) - Math.abs(z * 100 - p.custo_cent))[0] : cand[0];
      }
      const custo = unit != null && Number.isFinite(unit) ? Math.round(unit * 100) : p ? p.custo_cent : null;
      // custo muito longe do último quase sempre é conversão errada (foi o que bagunçou o estoque em Lagoa)
      const desvio = p && custo ? custo / p.custo_cent - 1 : 0;
      return { descricao: i.descricao, codigo, unidade_nota: i.unidade || 'un', qtd_nota: qn, fator, qtd: Math.round(qn * fator), produto_id: p?.id ?? null, produto: p?.nome ?? null, como,
        custo_cent: custo, custo_atual_cent: p?.custo_cent ?? null, validade: p ? !!p.validade : null,
        alerta: Math.abs(desvio) > 0.25 ? `Custo de cada unidade ${desvio > 0 ? 'mais de ' + Math.round(desvio * 100) + '% acima' : Math.round(-desvio * 100) + '% abaixo'} do último. Confira quantas unidades vêm em cada ${String(i.unidade || 'embalagem').toLowerCase()}.` : null };
    });
  }

  /* ---------- notas: XML (arquivo ou e-mail), chave de acesso, texto e foto ---------- */
  function receberXml(xml, origem = 'arquivo', lojaId = null) {
    let n; try { n = lerNFe(xml); } catch (e) { throw new Erro(e.message); }
    const ja = b.um('select id, compra_id from notas where chave = ?', n.chave);
    if (ja) return { id: ja.id, chave: n.chave, repetida: true, lancada: !!ja.compra_id, fornecedor: n.fornecedor, numero: n.numero };
    const l = lojaId ? G.loja(lojaId) : n.destCnpj ? b.um('select * from lojas where cnpj = ? and ativa = 1', n.destCnpj) : null;
    const id = Number(b.faz('insert into notas (chave, cnpj, fornecedor, numero, emitida_em, total_cent, itens, xml, origem, loja_id, recebida_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      n.chave, n.cnpj, n.fornecedor, n.numero, n.emitida_em, n.total_cent, JSON.stringify(n.itens), String(xml).slice(0, 2e6), origem, l?.id ?? null, t()).lastInsertRowid);
    fornecedorPorCnpj(n.cnpj, n.fornecedor);
    avisar({ loja: l?.id, tipo: 'nota', txt: `Chegou ${origem === 'email' ? 'pelo e-mail ' : ''}a nota ${n.numero} de ${n.fornecedor}, ${brl(n.total_cent)}${l ? ' para ' + l.nome : ''}. Dê entrada quando a mercadoria chegar.`, ref: 'nota:' + n.chave });
    return { id, chave: n.chave, repetida: false, fornecedor: n.fornecedor, numero: n.numero, total_cent: n.total_cent };
  }
  const notasPendentes = (lojaId) => b.todos(`select n.id, n.chave, n.cnpj, n.fornecedor, n.numero, n.emitida_em, n.total_cent, n.origem, n.loja_id, l.nome loja, n.recebida_em
    from notas n left join lojas l on l.id = n.loja_id where n.compra_id is null ${lojaId ? 'and (n.loja_id is null or n.loja_id = ' + Number(lojaId) + ')' : ''} order by n.id desc limit 30`);
  function abrirNota(id) {
    const n = b.um('select * from notas where id = ?', Number(id)); if (!n) throw new Erro('Nota não encontrada.', 404);
    if (n.compra_id) throw new Erro(`Essa nota já teve entrada (compra #${n.compra_id}).`, 409);
    const f = fornecedorPorCnpj(n.cnpj, n.fornecedor);
    const ordem = f ? b.um("select id from ordens where fornecedor_id = ? and status in ('aberta','enviada') " + (n.loja_id ? 'and loja_id = ' + n.loja_id : '') + ' order by id desc limit 1', f.id) : null;
    return { nota: { id: n.id, chave: n.chave, numero: n.numero, fornecedor: n.fornecedor, emitida_em: n.emitida_em, total_cent: n.total_cent, loja_id: n.loja_id, origem: n.origem },
      fornecedor: f, ordem_id: ordem?.id ?? null, linhas: prepararLinhas(JSON.parse(n.itens), f?.id, 'xml') };
  }
  function porChave(chave) {
    const c = lerChave(chave); if (!c) throw new Erro('Chave de acesso inválida: são 44 números e o último confere os outros. Digite de novo ou leia o código de barras do DANFE.');
    const n = b.um('select id from notas where chave = ?', c.chave);
    if (n) return { ...abrirNota(n.id), chave: c };
    const f = b.um('select * from fornecedores where cnpj = ?', c.cnpj);
    return { chave: c, fornecedor: f || null, aguardando: true, aviso: `A nota ${c.numero} ${f ? 'de ' + f.nome + ' ' : ''}ainda não chegou ao Giro. Quando o XML chegar no e-mail, ela aparece pronta aqui. Se a mercadoria já está na loja, lance as linhas abaixo com o número da nota.` };
  }
  function lerTextoNota({ texto, fornecedor_id }) {
    const L = lerTexto(texto);
    if (!L.length) throw new Erro('Não achei produto nesse texto. Escreva uma linha por produto, com a quantidade (ex.: 2 fardos Skol lata 350 76,80).');
    return { linhas: prepararLinhas(L, fornecedor_id ? Number(fornecedor_id) : null, 'texto') };
  }
  // A leitura da foto (no servidor) devolve itens no mesmo formato do texto
  const linhasDaFoto = (itens, fid) => prepararLinhas(itens.map((i) => ({ descricao: String(i.descricao || '').slice(0, 80), qtd: Number(i.qtd) || 1, unidade: ['un', 'pacote', 'caixa', 'fardo', 'duzia'].includes(i.unidade) ? i.unidade : 'un', valores: [i.valor_unit, i.total].filter((v) => Number(v) > 0).map(Number) })), fid ? Number(fid) : null, 'texto');

  /* ---------- ordem de compra com o preço combinado ---------- */
  function ordemFicha(id) {
    const o = b.um('select o.*, f.nome fornecedor, f.fone, l.nome loja from ordens o join fornecedores f on f.id = o.fornecedor_id join lojas l on l.id = o.loja_id where o.id = ?', Number(id));
    if (!o) throw new Erro('Ordem de compra não encontrada.', 404);
    o.itens = b.todos('select oi.*, p.nome, p.fardo, p.unidade_compra, p.unidade, p.custo_cent from ordem_itens oi join produtos p on p.id = oi.produto_id where oi.ordem_id = ? order by p.nome', o.id);
    o.total_cent = o.itens.reduce((s, i) => s + i.qtd * i.preco_cent, 0);
    return o;
  }
  function ordens({ loja, status } = {}) {
    const w = [], p = [];
    if (loja) { w.push('o.loja_id = ?'); p.push(Number(loja)); }
    if (status === 'abertas') w.push("o.status in ('aberta','enviada')");
    return b.todos(`select o.*, f.nome fornecedor, f.fone, l.nome loja, (select count(*) from ordem_itens i where i.ordem_id = o.id) itens, (select coalesce(sum(qtd * preco_cent), 0) from ordem_itens i where i.ordem_id = o.id) total_cent
      from ordens o join fornecedores f on f.id = o.fornecedor_id join lojas l on l.id = o.loja_id ${w.length ? 'where ' + w.join(' and ') : ''} order by o.id desc limit 40`, ...p);
  }
  function criarOrdem({ loja, fornecedor_id, itens, obs }, u) {
    const l = G.loja(loja), f = fornecedor(fornecedor_id);
    if (!Array.isArray(itens) || !itens.length) throw new Erro('A ordem está sem produto.');
    const m = new Map();
    for (const i of itens) {
      const p = G.produto(i.produto_id), q = inteiro(i.qtd, 'Quantidade inválida.'), pr = i.preco_cent != null && i.preco_cent !== '' ? Math.round(Number(i.preco_cent)) : centavos(i.preco);
      if (q <= 0 || q > 100000) throw new Erro('Quantidade inválida.');
      if (!(pr > 0)) throw new Erro(`${p.nome}: coloque o preço combinado.`);
      const x = m.get(p.id); if (x) x.q += q; else m.set(p.id, { p, q, pr });
    }
    return b.tx(() => {
      const id = Number(b.faz('insert into ordens (loja_id, fornecedor_id, status, obs, usuario, criado_em) values (?, ?, ?, ?, ?, ?)', l.id, f.id, 'aberta', txt(obs, 200) || null, u, t()).lastInsertRowid);
      for (const x of m.values()) b.faz('insert into ordem_itens (ordem_id, produto_id, qtd, preco_cent) values (?, ?, ?, ?)', id, x.p.id, x.q, x.pr);
      return { id, total_cent: [...m.values()].reduce((s, x) => s + x.q * x.pr, 0) };
    });
  }
  const NOME_UN = { un: ['unidade', 'unidades'], pacote: ['pacote', 'pacotes'], caixa: ['caixa', 'caixas'], fardo: ['fardo', 'fardos'], duzia: ['dúzia', 'dúzias'] };
  function textoOrdem(o) {
    const linhas = o.itens.map((i) => {
      const f = i.unidade_compra === 'un' ? 1 : i.unidade_compra === 'duzia' ? 12 : i.fardo || 1, emb = f > 1 && i.qtd % f === 0 ? i.qtd / f : null, nu = NOME_UN[f > 1 ? i.unidade_compra : 'un'];
      return emb ? `${emb} ${nu[emb === 1 ? 0 : 1]} ${i.nome} a ${brl(i.preco_cent * f)} cada` : `${i.qtd} ${i.qtd === 1 ? 'unidade' : 'unidades'} ${i.nome} a ${brl(i.preco_cent)} cada`;
    });
    return `Pedido de compra nº ${o.id} · ${o.loja}\n\n${linhas.join('\n')}\n\nTotal: ${brl(o.total_cent)}\nPreço combinado. Pode confirmar, por favor?${o.obs ? '\n\n' + o.obs : ''}`;
  }
  function enviarOrdem(id, u) {
    const o = ordemFicha(id);
    if (o.status === 'cancelada' || o.status === 'recebida') throw new Erro('Essa ordem já foi ' + (o.status === 'cancelada' ? 'cancelada.' : 'recebida.'), 409);
    if (o.status === 'aberta') b.faz("update ordens set status = 'enviada', enviada_em = ? where id = ?", t(), o.id);
    const texto = textoOrdem(o);
    return { texto, fone: o.fone, link: o.fone ? `https://wa.me/55${o.fone}?text=${encodeURIComponent(texto)}` : null, u };
  }
  function cancelarOrdem(id) { const o = ordemFicha(id); if (o.status === 'recebida') throw new Erro('Ordem já recebida não se cancela.', 409); b.faz("update ordens set status = 'cancelada' where id = ?", o.id); return { ok: true }; }
  // nota contra a ordem: preço e quantidade de cada item
  function conferir(o, linhas) {
    const L = new Map();
    for (const x of linhas) { const k = Number(x.produto_id); if (!k) continue; const a = L.get(k) || { qtd: 0, valor: 0 }; const q = Number(x.qtd) || 0; a.qtd += q; a.valor += q * centDe(x); L.set(k, a); }
    const itens = o.itens.map((oi) => {
      const v = L.get(oi.produto_id); L.delete(oi.produto_id);
      const nota = v && v.qtd ? Math.round(v.valor / v.qtd) : null;
      return { produto_id: oi.produto_id, nome: oi.nome, pedido: oi.qtd, veio: v?.qtd || 0, combinado_cent: oi.preco_cent, nota_cent: nota,
        dif_cent: nota != null && Math.abs(nota - oi.preco_cent) >= 1 ? (nota - oi.preco_cent) * v.qtd : 0, faltou: Math.max(0, oi.qtd - (v?.qtd || 0)), sobrou: Math.max(0, (v?.qtd || 0) - oi.qtd) };
    });
    for (const [pid, v] of L) itens.push({ produto_id: pid, nome: G.produto(pid).nome, pedido: 0, veio: v.qtd, combinado_cent: null, nota_cent: Math.round(v.valor / Math.max(1, v.qtd)), dif_cent: 0, faltou: 0, sobrou: v.qtd, fora: true });
    const problemas = itens.filter((i) => i.dif_cent || i.faltou || i.sobrou).length;
    return { ordem_id: o.id, itens, diferenca_cent: itens.reduce((s, i) => s + i.dif_cent, 0), problemas };
  }
  function conferirOrdem(id, linhas) { return conferir(ordemFicha(id), linhas || []); }

  /* ---------- dar entrada: a nota vira lote, aprende a conversão e confere com a ordem ---------- */
  function lancarNota({ loja, fornecedor_id, fornecedor: nomeF, nota, chave, nota_id, ordem_id, linhas }, u) {
    const f = fornecedor_id ? fornecedor(fornecedor_id) : null;
    const nome = f?.nome || txt(nomeF, 60, 'Escolha o fornecedor.');
    if (!Array.isArray(linhas) || !linhas.length) throw new Erro('A nota está sem produto.');
    const semProduto = linhas.filter((x) => !x.produto_id);
    if (semProduto.length) throw new Erro(`Ligue cada linha a um produto do Giro: falta "${String(semProduto[0].descricao || 'linha').slice(0, 40)}".`);
    const o = ordem_id ? ordemFicha(ordem_id) : null;
    if (o && (o.status === 'recebida' || o.status === 'cancelada')) throw new Erro('Essa ordem já foi ' + (o.status === 'recebida' ? 'recebida.' : 'cancelada.'), 409);
    const conf = o ? conferir(o, linhas) : null;
    const ch = chave ? lerChave(chave)?.chave || null : null;
    return b.tx(() => {
      const r = G.comprar({ loja, fornecedor: nome, nota, itens: linhas.map((x) => ({ produto_id: Number(x.produto_id), qtd: Number(x.qtd), custo: centDe(x) / 100, validade: x.validade })) }, u.login);
      b.faz('update compras set fornecedor_id = ?, chave = ?, ordem_id = ?, divergencias = ? where id = ?', f?.id ?? null, ch, o?.id ?? null, conf && conf.problemas ? JSON.stringify(conf) : null, r.id);
      if (f) for (const x of linhas) if (x.codigo) aprender(f.id, x.codigo, x.produto_id, x.fator);
      if (nota_id) b.faz('update notas set compra_id = ?, loja_id = coalesce(loja_id, ?) where id = ?', r.id, Number(loja), Number(nota_id));
      else if (ch) b.faz('update notas set compra_id = ? where chave = ? and compra_id is null', r.id, ch);
      if (o) b.faz("update ordens set status = 'recebida', compra_id = ? where id = ?", r.id, o.id);
      if (conf && conf.problemas) {
        const l = G.loja(loja), partes = [];
        if (conf.diferenca_cent) partes.push(`${conf.diferenca_cent > 0 ? 'veio ' + brl(conf.diferenca_cent) + ' acima' : 'veio ' + brl(-conf.diferenca_cent) + ' abaixo'} do preço combinado`);
        const q = conf.itens.filter((i) => i.faltou || i.sobrou).length; if (q) partes.push(`${q} ${q === 1 ? 'item veio' : 'itens vieram'} em quantidade diferente`);
        avisar({ loja: l.id, tipo: 'nota-divergente', txt: `Nota ${nota || ''} de ${nome} em ${l.nome}: ${partes.join(' e ')} (ordem nº ${o.id}, recebida por ${u.nome || u.login}).`, ref: 'compra:' + r.id });
      }
      for (const x of linhas) zeChecar(Number(x.produto_id));
      return { ...r, conferencia: conf };
    });
  }

  /* ---------- Zé Delivery: códigos, preço do Zé, margem e o que vale ativar ---------- */
  function zeAcharCodigo(codigo, lojaId) { return codigo ? b.um('select * from ze_codigos where codigo = ? and loja_id in (?, 0) order by loja_id desc limit 1', String(codigo), Number(lojaId) || 0) : null; }
  // o pedido do Zé chegou com esse código e esse preço: guarda o preço (o preço é do Zé) e aprende o código novo
  function zeVisto(codigo, lojaId, produtoId, precoCent, promo = false) {
    if (!codigo || !produtoId) return;
    const c = zeAcharCodigo(codigo, lojaId);
    if (c) { b.faz('update ze_codigos set visto_em = ?, preco_cent = case when ? > 0 and promo = 0 then ? else preco_cent end where id = ?', t(), precoCent || 0, precoCent || 0, c.id); if (precoCent > 0 && !c.promo && precoCent !== c.preco_cent) zeChecar(produtoId); return; }
    b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo, visto_em) values (?, 0, ?, ?, ?, 1, ?) on conflict do nothing', String(codigo).slice(0, 40), produtoId, precoCent || null, promo ? 1 : 0, t());
  }
  const zeCodigos = (produtoId) => b.todos('select z.*, l.nome loja from ze_codigos z left join lojas l on l.id = z.loja_id where ' + (produtoId ? 'z.produto_id = ? ' : '1 = 1 ') + 'order by z.produto_id, z.loja_id, z.promo, z.codigo', ...(produtoId ? [Number(produtoId)] : []));
  function zeSalvarCodigo(d) {
    const codigo = txt(d.codigo, 40, 'Escreva o código do produto no Zé.'), p = G.produto(d.produto_id), loja = d.loja ? G.loja(d.loja).id : 0;
    const preco = d.preco === '' || d.preco == null ? null : centavos(d.preco), promo = sim(d.promo) ? 1 : 0, ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    if (preco != null && preco <= 0) throw new Erro('Preço do Zé inválido.');
    const ja = d.id ? b.um('select * from ze_codigos where id = ?', Number(d.id)) : null;
    const dup = b.um('select id from ze_codigos where codigo = ? and loja_id = ? and id <> ?', codigo, loja, ja?.id || 0);
    if (dup) throw new Erro('Esse código já está ligado a outro produto nessa loja.', 409);
    if (ja) b.faz('update ze_codigos set codigo = ?, loja_id = ?, produto_id = ?, preco_cent = ?, promo = ?, ativo = ? where id = ?', codigo, loja, p.id, preco, promo, ativo, ja.id);
    else b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo) values (?, ?, ?, ?, ?, ?)', codigo, loja, p.id, preco, promo, ativo);
    // pedido parado esperando esse código: liga agora
    let ligados = 0;
    for (const x of b.todos("select id, itens from pedidos where canal = 'ze' and status = 'novo' and itens like ?", `%"codigo":"${codigo.replace(/[%_"]/g, '')}"%`)) {
      const it = JSON.parse(x.itens).map((i) => (i.codigo === codigo && !i.produto_id ? (ligados++, { ...i, produto_id: p.id, nome_ze: i.nome_ze }) : i));
      b.faz('update pedidos set itens = ? where id = ?', JSON.stringify(it), x.id);
    }
    zeChecar(p.id);
    return { ok: true, ligados };
  }
  // liga ou desliga o produto no Zé numa loja (todos os códigos dele ali)
  function zeAtivar({ produto_id, loja, ativo }) {
    const p = G.produto(produto_id), l = G.loja(loja), on = sim(ativo) ? 1 : 0;
    const cods = b.todos('select * from ze_codigos where produto_id = ? and loja_id in (?, 0)', p.id, l.id);
    if (!cods.length) throw new Erro('Cadastre antes o código desse produto no Zé.');
    for (const c of cods) {
      if (c.loja_id === l.id) b.faz('update ze_codigos set ativo = ? where id = ?', on, c.id);
      else if (!b.um('select 1 from ze_codigos where codigo = ? and loja_id = ?', c.codigo, l.id)) b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo) values (?, ?, ?, ?, ?, ?)', c.codigo, l.id, p.id, c.preco_cent, c.promo, on);
    }
    return { ok: true };
  }
  function precoZe(produtoId, lojaId) {
    const c = b.um('select preco_cent from ze_codigos where produto_id = ? and loja_id in (?, 0) and promo = 0 and preco_cent > 0 order by loja_id desc, visto_em desc limit 1', produtoId, Number(lojaId) || 0);
    if (c) return c.preco_cent;
    const v = b.um(`select i.preco_cent from venda_itens i join vendas v on v.id = i.venda_id where v.canal = 'ze' and i.produto_id = ? and v.loja_id = ? and v.criado_em >= ? order by v.id desc limit 1`, produtoId, Number(lojaId) || 0, iso(somarDias(G.agora(), -28)));
    return v ? v.preco_cent : null;
  }
  const ativoNoZe = (produtoId, lojaId) => {
    const loja = b.todos('select ativo from ze_codigos where produto_id = ? and loja_id = ?', produtoId, lojaId), geral = b.todos('select ativo from ze_codigos where produto_id = ? and loja_id = 0', produtoId);
    if (loja.length) return loja.some((c) => c.ativo); if (geral.length) return geral.some((c) => c.ativo); return null;
  };
  function margemZe(lojaId) {
    const taxa = G.taxas().ze / 100, tb = G.taxas().balcao / 100, min = zeCfg().margemMin / 100, d28 = iso(somarDias(inicioDoDia(G.agora()), -28));
    const ls = lojaId ? [G.loja(lojaId)] : G.lojas();
    const vend = new Map(b.todos(`select v.loja_id || ':' || i.produto_id k, sum(i.qtd) q from venda_itens i join vendas v on v.id = i.venda_id where v.canal = 'ze' and v.cancelada_em is null and v.criado_em >= ? group by k`, d28).map((r) => [r.k, r.q]));
    const balc = new Map(b.todos(`select v.loja_id || ':' || i.produto_id k, sum(i.qtd) q from venda_itens i join vendas v on v.id = i.venda_id where v.canal in ('balcao','zap') and v.cancelada_em is null and v.criado_em >= ? group by k`, d28).map((r) => [r.k, r.q]));
    const linhas = [];
    for (const l of ls) for (const p of G.produtos()) {
      const at = ativoNoZe(p.id, l.id), preco = precoZe(p.id, l.id), k = `${l.id}:${p.id}`;
      if (at == null && !vend.get(k)) continue;
      const lucro = preco ? preco - p.custo_cent - Math.round(preco * taxa) : null, margem = preco ? lucro / preco : null;
      const situacao = preco == null ? 'sem_preco' : at ? (margem < min ? 'desativar' : 'ok') : margem >= min ? 'ativar' : 'deixar';
      linhas.push({ loja_id: l.id, loja: l.nome, produto_id: p.id, nome: p.nome, categoria: p.categoria, ativo: !!at, preco_ze_cent: preco, custo_cent: p.custo_cent, lucro_cent: lucro, margem,
        preco_loja_cent: p.preco_cent, margem_balcao: p.preco_cent ? (p.preco_cent - p.custo_cent) / p.preco_cent - tb : null, semana_ze: Math.round((vend.get(k) || 0) / 4), semana_balcao: Math.round((balc.get(k) || 0) / 4),
        lucroSemana_cent: lucro != null ? Math.round(lucro * (vend.get(k) || 0) / 4) : null, codigos: b.um('select count(*) n from ze_codigos where produto_id = ? and loja_id in (?, 0)', p.id, l.id).n, situacao });
    }
    const ordem = { desativar: 0, ativar: 1, sem_preco: 2, ok: 3, deixar: 4 };
    linhas.sort((a, z) => ordem[a.situacao] - ordem[z.situacao] || (a.margem ?? 0) - (z.margem ?? 0));
    return { taxa: G.taxas().ze, margemMin: zeCfg().margemMin, linhas, desativar: linhas.filter((x) => x.situacao === 'desativar').length, ativar: linhas.filter((x) => x.situacao === 'ativar').length };
  }
  // custo ou preço do Zé mudou: confere na hora se a margem no Zé passou do limite
  function zeChecar(produtoId) {
    try {
      const p = G.produto(produtoId), taxa = G.taxas().ze / 100, min = zeCfg().margemMin / 100, dia = G.hoje();
      for (const l of G.lojas()) {
        const at = ativoNoZe(p.id, l.id), preco = precoZe(p.id, l.id); if (at == null || !preco) continue;
        const m = (preco - p.custo_cent - Math.round(preco * taxa)) / preco;
        if (at && m < min) avisar({ loja: l.id, tipo: 'ze-margem', txt: `${p.nome} no Zé em ${l.nome}: o Zé vende a ${brl(preco)} e sobra ${(m * 100).toFixed(1).replace('.', ',')}% depois da taxa e do custo (${brl(p.custo_cent)}). Vale desativar.`, ref: `ze-margem:${p.id}:${l.id}:${dia}` });
        if (!at && m >= min + 0.05) avisar({ loja: l.id, tipo: 'ze-ativar', txt: `${p.nome} está desativado no Zé em ${l.nome}, mas dá ${(m * 100).toFixed(1).replace('.', ',')}% de margem no preço do Zé (${brl(preco)}). Vale ativar.`, ref: `ze-ativar:${p.id}:${l.id}:${dia.slice(0, 7)}` });
      }
    } catch {}
  }

  /* ---------- indicadores da Ambev (semana de segunda a domingo) ---------- */
  const segunda = (d) => { const x = inicioDoDia(d); return somarDias(x, -((x.getDay() + 6) % 7)); };
  const ativosZe = (lojaId) => b.todos('select distinct produto_id from ze_codigos z where (z.loja_id = ? and z.ativo = 1) or (z.loja_id = 0 and z.ativo = 1 and not exists (select 1 from ze_codigos y where y.produto_id = z.produto_id and y.loja_id = ?))', lojaId, lojaId).map((r) => r.produto_id);
  const temValido = (lojaId, pid) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', lojaId, pid, G.hoje()).q > 0;
  function fotoAgora(lojaId) {
    const cfg = zeCfg(), A = ativosZe(lojaId);
    const disp = A.length ? A.filter((pid) => temValido(lojaId, pid)).length / A.length : null;
    const port = cfg.portfolio.length ? cfg.portfolio.filter((pid) => A.includes(Number(pid)) && temValido(lojaId, Number(pid))).length / cfg.portfolio.length : null;
    return { disp, port };
  }
  // tirada de hora em hora, no horário combinado com o Zé
  function fotografarIndicadores() {
    const cfg = zeCfg(), a = G.agora(), h = a.getHours();
    if (h < cfg.horario.de || h > cfg.horario.ate) return 0;
    let n = 0;
    for (const l of G.lojas()) {
      const chave = `ind:${l.id}:${diaDe(a)}:${h}`;
      if (b.um('select 1 from envios where chave = ?', chave)) continue;
      const { disp, port } = fotoAgora(l.id), dia = diaDe(a), x = b.um('select * from indicadores where loja_id = ? and dia = ?', l.id, dia);
      const med = (velho, novo, k) => (novo == null ? velho : velho == null ? novo : (velho * k + novo) / (k + 1));
      if (x) b.faz('update indicadores set disponibilidade = ?, portfolio = ?, amostras = amostras + 1 where loja_id = ? and dia = ?', med(x.disponibilidade, disp, x.amostras), med(x.portfolio, port, x.amostras), l.id, dia);
      else b.faz('insert into indicadores (loja_id, dia, disponibilidade, portfolio, amostras) values (?, ?, ?, ?, 1)', l.id, dia, disp, port);
      b.faz('insert into envios (chave, tipo, em) values (?, ?, ?)', chave, 'indicador', t()); n++;
    }
    return n;
  }
  function semanaIndicadores(l, seg0) {
    const cfg = zeCfg(), fim = somarDias(seg0, 7), metas = cfg.metas;
    const P = b.todos("select * from pedidos where canal = 'ze' and loja_id = ? and chegou_em >= ? and chegou_em < ?", l.id, iso(seg0), iso(fim));
    const decididos = P.filter((p) => p.aceito_em || p.status === 'recusado' || (p.status === 'cancelado' && !p.aceito_em));
    const saidos = P.filter((p) => p.aceito_em && p.saiu_em), entregues = P.filter((p) => p.entregue_em);
    const I = b.todos('select * from indicadores where loja_id = ? and dia >= ? and dia < ?', l.id, diaDe(seg0), diaDe(fim));
    const media = (k) => { const v = I.filter((x) => x[k] != null); return v.length ? v.reduce((s, x) => s + x[k], 0) / v.length : null; };
    let disp = media('disponibilidade'), port = media('portfolio');
    if (G.hoje() >= diaDe(seg0) && G.hoje() < diaDe(fim) && disp == null) { const f = fotoAgora(l.id); disp = f.disp; port = port ?? f.port; }
    const fr = (L, ok) => (L.length ? L.filter(ok).length / L.length : null);
    const lista = [
      { k: 'disponibilidade', nome: 'Disponibilidade', como: 'produto ativo no Zé com estoque, no horário combinado', valor: disp },
      { k: 'aceitacao', nome: 'Aceitação', como: 'pedidos aceitos entre os que chegaram', valor: fr(decididos, (p) => p.aceito_em) },
      { k: 'portfolio', nome: 'Portfólio ideal', como: 'itens do portfólio da Ambev ativos e com estoque', valor: port },
      { k: 'liberacao', nome: 'Liberação em até 10 min', como: 'do aceite até sair para entrega', valor: fr(saidos, (p) => seg(p.aceito_em, p.saiu_em) <= 600) },
      { k: 'entrega', nome: 'Entrega em até 35 min', como: 'do pedido até a entrega', valor: fr(entregues, (p) => seg(p.chegou_em, p.entregue_em) <= 2100) },
    ].map((x) => { const meta = metas[x.k]; return { ...x, meta: meta == null || meta === '' ? null : Number(meta), bateu: x.valor == null || meta == null || meta === '' ? null : x.valor * 100 >= Number(meta) }; });
    const pedidos = entregues.length, valor = Number(cfg.valorIndicador_cent) || 0, batidos = lista.filter((x) => x.bateu === true).length;
    return { loja_id: l.id, loja: l.nome, pedidos, chegaram: P.length, indicadores: lista, batidos, semMeta: lista.filter((x) => x.meta == null).length,
      ganho_cent: pedidos * valor * batidos, possivel_cent: pedidos * valor * lista.length, perdido_cent: pedidos * valor * lista.filter((x) => x.bateu === false).length };
  }
  function indicadores(lojaId, ref) {
    const seg0 = segunda(diaValido(ref) ? dataLocal(ref) : G.agora());
    const ls = lojaId ? [G.loja(lojaId)] : G.lojas();
    return { semana: diaDe(seg0), ate: diaDe(somarDias(seg0, 6)), valor_cent: Number(zeCfg().valorIndicador_cent) || 0, metas: zeCfg().metas,
      lojas: ls.map((l) => ({ ...semanaIndicadores(l, seg0), historico: [5, 4, 3, 2, 1].map((n) => { const s = somarDias(seg0, -7 * n), x = semanaIndicadores(l, s); return { semana: diaDe(s), batidos: x.batidos, ganho_cent: x.ganho_cent, possivel_cent: x.possivel_cent, pedidos: x.pedidos }; }) })) };
  }

  /* ---------- caixa da loja: abertura com troco, sangria, despesa, suprimento e fechamento por forma ---------- */
  const FORMAS_GAVETA = ['dinheiro', 'pix', 'debito', 'credito'];
  function gaveta(lojaId, dia) {
    const l = G.loja(lojaId), d = diaValido(dia) ? dia : G.hoje(), ini = d + ' 00:00:00', fim = iso(somarDias(dataLocal(d), 1));
    const g = b.um('select * from gavetas where loja_id = ? and dia = ?', l.id, d);
    const vend = Object.fromEntries(b.todos(`select vp.forma, sum(vp.valor_cent) v from venda_pagamentos vp join vendas v on v.id = vp.venda_id where v.loja_id = ? and v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ? group by vp.forma`, l.id, ini, fim).map((r) => [r.forma, r.v]));
    const est = Object.fromEntries(b.todos(`select coalesce(e.forma, 'dinheiro') forma, sum(e.valor_cent) v from estornos e join vendas v on v.id = e.venda_id where e.loja_id = ? and e.criado_em >= ? and e.criado_em < ? and v.criado_em < ? group by 1`, l.id, ini, fim, ini).map((r) => [r.forma, r.v]));
    const movs = g ? b.todos('select * from gaveta_movs where gaveta_id = ? order by id', g.id) : [];
    const soma = (tipo) => movs.filter((m) => m.tipo === tipo).reduce((s, m) => s + m.valor_cent, 0);
    const formas = FORMAS_GAVETA.map((f) => {
      const extra = f === 'dinheiro' ? (g?.troco_cent || 0) + soma('suprimento') - soma('sangria') - soma('despesa') : 0;
      const fx = g ? b.um('select * from gaveta_formas where gaveta_id = ? and forma = ?', g.id, f) : null;
      return { forma: f, nome: FORMAS[f], vendido_cent: vend[f] || 0, estornado_cent: est[f] || 0, sistema_cent: (vend[f] || 0) - (est[f] || 0) + extra,
        fechado: fx ? { sistema_cent: fx.sistema_cent, informado_cent: fx.informado_cent, diferenca_cent: fx.informado_cent - fx.sistema_cent } : null };
    });
    return { dia: d, loja_id: l.id, loja: l.nome, aberta: !!g, fechada: !!g?.fechado_em, gaveta: g, movs, formas, troco_cent: g?.troco_cent || 0,
      sangria_cent: soma('sangria'), despesa_cent: soma('despesa'), suprimento_cent: soma('suprimento'), app_cent: vend.app || 0, cashback_cent: vend.cashback || 0 };
  }
  function abrirGaveta({ loja, troco }, u) {
    const l = G.loja(loja), d = G.hoje(), v = centavos(troco ?? 0);
    if (v < 0 || v > 1e6) throw new Erro('Troco inválido.');
    if (b.um('select 1 from gavetas where loja_id = ? and dia = ?', l.id, d)) throw new Erro('O caixa de hoje já foi aberto.', 409);
    b.faz('insert into gavetas (loja_id, dia, troco_cent, aberto_por, aberto_em) values (?, ?, ?, ?, ?)', l.id, d, v, u, t());
    return gaveta(l.id, d);
  }
  const NOME_MOV = { sangria: 'Sangria', despesa: 'Despesa', suprimento: 'Suprimento' };
  function movGaveta({ loja, tipo, valor, motivo }, u) {
    const l = G.loja(loja), g = b.um('select * from gavetas where loja_id = ? and dia = ?', l.id, G.hoje());
    if (!g) throw new Erro('Abra o caixa de hoje com o troco antes.');
    if (g.fechado_em) throw new Erro('O caixa de hoje já foi fechado.', 409);
    if (!NOME_MOV[tipo]) throw new Erro('Escolha sangria, despesa ou suprimento.');
    const v = centavos(valor); if (v <= 0) throw new Erro('Coloque o valor.');
    const m = txt(motivo, 120, tipo === 'despesa' ? 'Escreva com o que foi a despesa.' : 'Escreva o motivo.');
    if (tipo !== 'suprimento') { const din = gaveta(l.id).formas[0].sistema_cent; if (v > din) throw new Erro(`No caixa deve ter ${brl(din)} em dinheiro: não dá para tirar ${brl(v)}.`); }
    const id = Number(b.faz('insert into gaveta_movs (gaveta_id, tipo, valor_cent, motivo, usuario, em) values (?, ?, ?, ?, ?, ?)', g.id, tipo, v, m, u, t()).lastInsertRowid);
    return { id, tipo, nome: NOME_MOV[tipo], valor_cent: v, motivo: m, loja: l.nome, usuario: u, em: t() };
  }
  function fecharGaveta({ loja, dia, informado, obs }, u) {
    const G0 = gaveta(loja, dia);
    if (!G0.aberta) throw new Erro('Esse caixa não foi aberto.');
    if (G0.fechada) throw new Erro('Esse caixa já foi fechado.', 409);
    const inf = {}; let dif = 0;
    for (const f of G0.formas) { const v = centavos(informado?.[f.forma] ?? 0); if (v < 0) throw new Erro('Valor inválido.'); inf[f.forma] = v; dif += Math.abs(v - f.sistema_cent); }
    if (dif && !String(obs ?? '').trim()) throw new Erro('Deu diferença: escreva o motivo antes de fechar.');
    b.tx(() => {
      for (const f of G0.formas) b.faz('insert into gaveta_formas (gaveta_id, forma, sistema_cent, informado_cent) values (?, ?, ?, ?)', G0.gaveta.id, f.forma, f.sistema_cent, inf[f.forma]);
      b.faz('update gavetas set fechado_por = ?, fechado_em = ?, obs = ? where id = ?', u, t(), obs ? String(obs).slice(0, 200) : null, G0.gaveta.id);
    });
    return { ok: true, diferenca_cent: G0.formas.reduce((s, f) => s + inf[f.forma] - f.sistema_cent, 0) };
  }

  /* ---------- acerto do entregador: troco que saiu, dinheiro recebido, maquininha e o que voltou ---------- */
  const levou = (p) => (p.pagamento === 'dinheiro' && p.troco_cent ? p.troco_cent - p.total_cent : 0);
  function acertoDe(e, lojaId, d) {
    const ini = d + ' 00:00:00', fim = iso(somarDias(dataLocal(d), 1));
    const P = b.todos('select * from pedidos where entregador_id = ? and loja_id = ? and saiu_em >= ? and saiu_em < ? order by saiu_em', e.id, lojaId, ini, fim);
    const ent = P.filter((p) => p.status === 'entregue'), soma = (L, f) => L.reduce((s, p) => s + f(p), 0);
    const troco = soma(P, levou), dinheiro = soma(ent.filter((p) => p.pagamento === 'dinheiro'), (p) => p.total_cent);
    const maquina = soma(ent.filter((p) => ['debito', 'credito', 'cartao'].includes(p.pagamento)), (p) => p.total_cent), pix = soma(ent.filter((p) => p.pagamento === 'pix'), (p) => p.total_cent);
    const voltou = P.filter((p) => p.status === 'cancelado').map((p) => ({ ref: p.ref, itens: JSON.parse(p.itens).map((i) => `${i.qtd}× ${G.produto(i.produto_id).nome}`).join(', '), motivo: p.motivo }));
    const f = b.um('select * from acertos where entregador_id = ? and dia = ?', e.id, d);
    return { entregador_id: e.id, nome: e.nome, saidas: P.length, entregues: ent.length, naRua: P.filter((p) => p.status === 'saiu').length, troco_cent: troco, dinheiro_cent: dinheiro, maquina_cent: maquina, pix_cent: pix,
      esperado_cent: troco + dinheiro, voltou, pedidos: P.map((p) => ({ id: p.id, ref: p.ref, status: p.status, pagamento: p.pagamento, total_cent: p.total_cent, levou_cent: levou(p), cliente: p.cliente_nome, bairro: p.bairro })),
      fechado: f ? { informado_cent: f.informado_cent, esperado_cent: f.esperado_cent, diferenca_cent: f.informado_cent - f.esperado_cent, obs: f.obs, usuario: f.usuario, em: f.em } : null };
  }
  function acertos(lojaId, dia) {
    const l = G.loja(lojaId), d = diaValido(dia) ? dia : G.hoje();
    const ents = b.todos(`select * from entregadores e where (e.ativo = 1 and (e.loja_id = ? or e.loja_id is null)) or exists (select 1 from pedidos p where p.entregador_id = e.id and p.loja_id = ? and p.saiu_em >= ? and p.saiu_em < ?) order by e.nome`,
      l.id, l.id, d + ' 00:00:00', iso(somarDias(dataLocal(d), 1)));
    return { dia: d, loja_id: l.id, loja: l.nome, entregadores: ents.map((e) => acertoDe(e, l.id, d)).filter((x) => x.saidas || x.fechado) };
  }
  function fecharAcerto({ loja, entregador, dia, informado, obs }, u) {
    const l = G.loja(loja), d = diaValido(dia) ? dia : G.hoje(), e = b.um('select * from entregadores where id = ?', Number(entregador));
    if (!e) throw new Erro('Entregador não encontrado.', 404);
    const a = acertoDe(e, l.id, d);
    if (a.fechado) throw new Erro('O acerto desse entregador hoje já foi feito.', 409);
    if (a.naRua) throw new Erro(`${e.nome} ainda tem ${a.naRua} ${a.naRua === 1 ? 'pedido' : 'pedidos'} na rua. Marque como entregue ou cancelado antes do acerto.`);
    const v = centavos(informado ?? 0); if (v < 0) throw new Erro('Valor inválido.');
    if (v !== a.esperado_cent && !String(obs ?? '').trim()) throw new Erro('Deu diferença: escreva o motivo antes de fechar o acerto.');
    b.faz('insert into acertos (loja_id, entregador_id, dia, troco_cent, dinheiro_cent, maquina_cent, esperado_cent, informado_cent, voltou, obs, usuario, em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      l.id, e.id, d, a.troco_cent, a.dinheiro_cent, a.maquina_cent, a.esperado_cent, v, a.voltou.length ? JSON.stringify(a.voltou) : null, obs ? String(obs).slice(0, 200) : null, u, t());
    return { ok: true, diferenca_cent: v - a.esperado_cent };
  }

  /* ---------- entregas: o que está com cada entregador, em ordem de rota ---------- */
  function entregas({ entregador, loja } = {}) {
    const w = ["p.status = 'saiu'"], p = [];
    if (entregador) { w.push('p.entregador_id = ?'); p.push(Number(entregador)); }
    if (loja) { w.push('p.loja_id = ?'); p.push(Number(loja)); }
    const naRua = b.todos(`select p.*, l.nome loja, l.lat loja_lat, l.lon loja_lon, l.cidade, e.nome entregador from pedidos p join lojas l on l.id = p.loja_id left join entregadores e on e.id = p.entregador_id where ${w.join(' and ')} order by p.saiu_em`, ...p);
    // rota: do mais perto da loja para o mais longe, sempre o mais perto do ponto anterior
    const grupos = new Map();
    for (const x of naRua) { const k = x.entregador_id || 0; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(x); }
    const ordenados = [];
    for (const L of grupos.values()) {
      const com = L.filter((x) => x.lat != null), sem = L.filter((x) => x.lat == null);
      let at = { lat: L[0].loja_lat, lon: L[0].loja_lon }; const fila = [];
      while (com.length) { let i = 0; if (at.lat != null) { let m = Infinity; com.forEach((x, j) => { const dd = Math.hypot((x.lat - at.lat) * 111, (x.lon - at.lon) * 104); if (dd < m) { m = dd; i = j; } }); } const x = com.splice(i, 1)[0]; fila.push(x); at = x; }
      [...fila, ...sem].forEach((x, i) => ordenados.push({ ...x, parada: i + 1, itens: JSON.parse(x.itens).map((i2) => ({ ...i2, nome: G.produto(i2.produto_id).nome })), levou_cent: levou(x) }));
    }
    const hoje0 = G.hoje() + ' 00:00:00';
    const feitas = b.todos(`select p.id, p.ref, p.cliente_nome, p.bairro, p.total_cent, p.pagamento, p.entregue_em, p.status, e.nome entregador from pedidos p left join entregadores e on e.id = p.entregador_id where p.status in ('entregue','cancelado') and p.saiu_em >= ? ${entregador ? 'and p.entregador_id = ' + Number(entregador) : ''} ${loja ? 'and p.loja_id = ' + Number(loja) : ''} order by p.entregue_em desc limit 40`, hoje0);
    const acerto = entregador ? (() => { const e = b.um('select * from entregadores where id = ?', Number(entregador)); const lj = e?.loja_id || naRua[0]?.loja_id || G.lojas()[0].id; return e ? acertoDe(e, lj, G.hoje()) : null; })() : null;
    return { pedidos: ordenados, feitas, acerto };
  }

  /* ---------- cupom fiscal: a loja pede, a contabilidade emite e marca ---------- */
  function pedirCupom(vendaId, { cpf } = {}, u) {
    const v = b.um('select * from vendas where id = ?', Number(vendaId)); if (!v) throw new Erro('Venda não encontrada.', 404);
    if (v.cancelada_em) throw new Erro('Venda cancelada não tem cupom.', 409);
    const doc = String(cpf ?? '').replace(/\D/g, '');
    if (doc && doc.length !== 11 && doc.length !== 14) throw new Erro('CPF com 11 números ou CNPJ com 14.');
    if (b.um('select 1 from cupons where venda_id = ?', v.id)) throw new Erro('O cupom dessa venda já foi pedido.', 409);
    const id = Number(b.faz('insert into cupons (venda_id, loja_id, cpf, pedido_por, pedido_em) values (?, ?, ?, ?, ?)', v.id, v.loja_id, doc || null, u, t()).lastInsertRowid);
    return { id };
  }
  function cupons({ loja, status = 'pendentes' } = {}) {
    const linhas = b.todos(`select c.*, v.total_cent, v.canal, v.criado_em venda_em, v.pagamento, l.nome loja from cupons c join vendas v on v.id = c.venda_id join lojas l on l.id = c.loja_id
      where ${status === 'emitidos' ? 'c.emitido_em is not null' : 'c.emitido_em is null'} ${loja ? 'and c.loja_id = ' + Number(loja) : ''} order by c.id ${status === 'emitidos' ? 'desc' : 'asc'} limit 200`);
    for (const c of linhas) {
      c.itens = b.todos('select i.qtd, i.preco_cent, p.nome, p.ean from venda_itens i join produtos p on p.id = i.produto_id where i.venda_id = ?', c.venda_id);
      c.pagamentos = b.todos('select forma, valor_cent from venda_pagamentos where venda_id = ?', c.venda_id);
    }
    return { linhas, pendentes: b.um(`select count(*) n from cupons where emitido_em is null ${loja ? 'and loja_id = ' + Number(loja) : ''}`).n };
  }
  function emitirCupom(id, { numero } = {}, u) {
    const c = b.um('select * from cupons where id = ?', Number(id)); if (!c) throw new Erro('Pedido de cupom não encontrado.', 404);
    if (c.emitido_em) throw new Erro('Esse cupom já foi marcado como emitido.', 409);
    const n = txt(numero, 30, 'Coloque o número do cupom emitido.');
    // depois de emitido o CPF não fica guardado no Giro
    b.faz('update cupons set emitido_por = ?, emitido_em = ?, numero = ?, cpf = null where id = ?', u, t(), n, c.id);
    return { ok: true };
  }

  /* ---------- custos fixos item a item (energia, aluguel, equipe...) ---------- */
  function custosFixos() {
    return G.lojas().map((l) => { const itens = b.todos('select * from custos_fixos where loja_id = ? and ativo = 1 order by valor_cent desc, nome', l.id); return { loja_id: l.id, loja: l.nome, itens, total_cent: itens.reduce((s, i) => s + i.valor_cent, 0) }; });
  }
  function salvarCustosFixos({ loja, itens }) {
    const l = G.loja(loja);
    if (!Array.isArray(itens)) throw new Erro('Lista de custos inválida.');
    const L = itens.map((i) => ({ nome: txt(i.nome, 40), v: i.valor != null && i.valor !== '' ? centavos(i.valor) : Math.round(Number(i.valor_cent) || 0) })).filter((i) => i.nome || i.v);
    for (const i of L) { if (!i.nome) throw new Erro('Dê um nome a cada custo (energia, aluguel...).'); if (i.v < 0) throw new Erro(`${i.nome}: valor inválido.`); }
    b.tx(() => { b.faz('delete from custos_fixos where loja_id = ?', l.id); for (const i of L) b.faz('insert into custos_fixos (loja_id, nome, valor_cent, ativo) values (?, ?, ?, 1)', l.id, i.nome, i.v); });
    return custosFixos().find((x) => x.loja_id === l.id);
  }

  /* ---------- cliente do balcão: cadastro rápido (F3), aniversário e cashback ---------- */
  function nascimentoDe(s) {
    const v = String(s ?? '').trim(); if (!v) return null;
    let m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(v);
    if (m) { const d = Number(m[1]), mm = Number(m[2]); if (d < 1 || d > 31 || mm < 1 || mm > 12) throw new Erro('Aniversário: dia/mês, como 15/08.'); return (m[3] ? m[3] + '-' : '') + String(mm).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (m) return v;
    throw new Erro('Aniversário: dia/mês, como 15/08.');
  }
  function salvarCliente(d, lojaId) {
    const f = limparFone(d.fone); if (!f) throw new Erro('Telefone do cliente: DDD e número.');
    const nome = txt(d.nome, 60), nasc = nascimentoDe(d.nascimento), bairro = txt(d.bairro, 40), end = txt(d.endereco, 120) || null, ap = d.aceita_promo === undefined ? 1 : sim(d.aceita_promo) ? 1 : 0;
    const c = b.um('select * from clientes where fone = ?', f);
    if (c) { b.faz('update clientes set nome = case when ? <> \'\' then ? else nome end, nascimento = coalesce(?, nascimento), bairro = case when ? <> \'\' then ? else bairro end, endereco = coalesce(?, endereco), aceita_promo = ? where id = ?', nome, nome, nasc, bairro, bairro, end, ap, c.id); return { id: c.id, novo: false }; }
    return { id: Number(b.faz('insert into clientes (nome, fone, bairro, endereco, nascimento, loja_id, aceita_promo, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?)', nome, f, bairro, end, nasc, lojaId ? Number(lojaId) : null, ap, t()).lastInsertRowid), novo: true };
  }
  function clientePorFone(f) {
    const k = limparFone(f); if (!k) return null;
    const c = b.um('select id, nome, fone, bairro, endereco, nascimento, aceita_promo from clientes where fone = ?', k); if (!c) return null;
    return { ...c, cashback_cent: saldoCashback(c.id) };
  }
  const aniversariantes = (dia = G.hoje()) => b.todos("select c.*, l.nome loja from clientes c left join lojas l on l.id = c.loja_id where c.aceita_promo = 1 and c.nascimento is not null and substr(c.nascimento, -5) = ?", dia.slice(5));
  const saldoCashback = (cid) => b.um('select coalesce(sum(valor_cent), 0) v from cashback where cliente_id = ?', Number(cid)).v;

  /* ---------- contabilidade: o que vai para o contador ---------- */
  function periodoContador(quando, ref = G.agora()) {
    const hj = inicioDoDia(ref);
    if (quando === 'semanal') { const s = somarDias(segunda(hj), -7); return [diaDe(s), diaDe(somarDias(s, 6))]; }
    const o = somarDias(hj, -1); return [diaDe(o), diaDe(o)];
  }
  function contabil({ de, ate, loja } = {}) {
    const d1 = diaValido(de) ? de : G.hoje(), d2 = diaValido(ate) ? ate : d1, ini = d1 + ' 00:00:00', fim = iso(somarDias(dataLocal(d2), 1));
    const ls = loja ? [G.loja(loja)] : G.lojas();
    const lojas = ls.map((l) => {
      const linhas = b.todos(`select substr(v.criado_em, 1, 10) dia, v.canal, coalesce(vp.forma, 'sem forma') forma, count(distinct v.id) vendas, sum(coalesce(vp.valor_cent, v.total_cent)) valor
        from vendas v left join venda_pagamentos vp on vp.venda_id = v.id where v.loja_id = ? and v.cancelada_em is null and v.criado_em >= ? and v.criado_em < ? group by 1, 2, 3 order by 1, 2, 3`, l.id, ini, fim);
      const est = b.um('select count(*) n, coalesce(sum(valor_cent), 0) v from estornos where loja_id = ? and criado_em >= ? and criado_em < ?', l.id, ini, fim);
      const porForma = {}; for (const x of linhas) porForma[x.forma] = (porForma[x.forma] || 0) + x.valor;
      const porCanal = {}; for (const x of linhas) porCanal[x.canal] = (porCanal[x.canal] || 0) + x.valor;
      return { loja_id: l.id, loja: l.nome, cnpj: l.cnpj, linhas, porForma, porCanal, estornos: est, total_cent: linhas.reduce((s, x) => s + x.valor, 0) };
    });
    const cp = b.todos(`select c.*, v.total_cent from cupons c join vendas v on v.id = c.venda_id where c.pedido_em >= ? and c.pedido_em < ? ${loja ? 'and c.loja_id = ' + Number(loja) : ''}`, ini, fim);
    return { de: d1, ate: d2, lojas, cupons: { pedidos: cp.length, emitidos: cp.filter((c) => c.emitido_em).length, pendentes: cp.filter((c) => !c.emitido_em).length, pendentes_cent: cp.filter((c) => !c.emitido_em).reduce((s, c) => s + c.total_cent, 0) }, formas: FORMAS, canais: CANAIS };
  }
  function csvContabil(x) {
    const r = (c) => (c / 100).toFixed(2).replace('.', ',');
    const L = [['Loja', 'CNPJ', 'Dia', 'Canal', 'Forma de pagamento', 'Vendas', 'Valor (R$)']];
    for (const l of x.lojas) for (const y of l.linhas) L.push([l.loja, l.cnpj || '', y.dia.split('-').reverse().join('/'), CANAIS[y.canal] || y.canal, FORMAS[y.forma] || y.forma, y.vendas, r(y.valor)]);
    return '﻿' + L.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  }
  function textoContabil(x) {
    const per = x.de === x.ate ? x.de.split('-').reverse().join('/') : `${x.de.split('-').reverse().join('/')} a ${x.ate.split('-').reverse().join('/')}`;
    const partes = x.lojas.map((l) => `${l.loja}: ${brl(l.total_cent)}\n${Object.entries(l.porForma).map(([f, v]) => `  ${FORMAS[f] || f}: ${brl(v)}`).join('\n')}`);
    return `Vendas de ${per}\n\n${partes.join('\n\n')}\n\nCupons pedidos pelos clientes: ${x.cupons.pedidos} (${x.cupons.pendentes} a emitir).\nA planilha com o detalhe por dia, canal e forma de pagamento vai junto.`;
  }

  return { zeCfg, atendCfg, contadorCfg, cashCfg, regrasCfg, avisar, avisos, visto, registrar, registros,
    fornecedores, fornecedor, salvarFornecedor, fornecedorPorCnpj, aprender, prepararLinhas, receberXml, notasPendentes, abrirNota, porChave, lerTextoNota, linhasDaFoto,
    ordens, ordemFicha, criarOrdem, enviarOrdem, cancelarOrdem, conferirOrdem, lancarNota,
    zeAcharCodigo, zeVisto, zeCodigos, zeSalvarCodigo, zeAtivar, precoZe, margemZe, zeChecar, fotografarIndicadores, indicadores,
    gaveta, abrirGaveta, movGaveta, fecharGaveta, acertos, fecharAcerto, entregas,
    pedirCupom, cupons, emitirCupom, custosFixos, salvarCustosFixos, salvarCliente, clientePorFone, aniversariantes, saldoCashback, nascimentoDe,
    periodoContador, contabil, csvContabil, textoContabil };
}
