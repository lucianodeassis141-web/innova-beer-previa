// Giro · telas de 10/12 (pedidos do Warley): Vender com pagamento, troco, F3 e cashback; caixa da loja (gaveta e acerto
// do entregador); quebras com foto; Zé (margem, códigos, indicadores); compras e notas (XML, chave, foto, texto, e-mail,
// ordem de compra); entregas; cupons fiscais; contabilidade; registro de quem fez o quê; ajustes do dono.
// JS puro. As ajudas (api, diálogo, foto, câmera, impressão) vêm do app.js.
import {
  $, $$, esc, nf, nf1, brl, brl0, sinal, pct, dataBR, diaSemana, diaMais, api, avisar, comLoja, nomeLoja, prod, recarregarBase, pode, centDe, reais, foneTxt,
  fotoComprimida, escanear, PAPEL, imprimir, nomeUC, EU, BASE, LOJA, TELA, titulo, dialogo, opcoesLojas, abrirTela, acaoCancelar, acaoDevolver, acaoCupom,
  campoFoto, TEMAS, aplicarTema, tocar, vigiarPedidos,
} from './app.js';

const qs = () => new URLSearchParams(location.hash.split('?')[1] || '');
const lojaAtual = () => LOJA || EU.loja_id || null;
const hora = (s) => String(s || '').slice(11, 16);
const quando = (s) => (s ? `${dataBR(s)} ${hora(s)}` : '–');
const vazio = (msg, cols) => (cols ? `<tr><td colspan="${cols}"><div class="empty">${msg}</div></td></tr>` : `<div class="empty">${msg}</div>`);
const abas = (lista, atual) => `<div class="tabs" role="tablist">${lista.map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === atual}" data-aba="${k}">${n}</button>`).join('')}</div>`;
const ligarAbas = (tela, base) => { const t = $('.tabs', tela); if (t) t.onclick = (e) => { const b = e.target.closest('[data-aba]'); if (b) location.hash = `#/${base}?aba=${b.dataset.aba}`; }; };
const plural = (n, um, varios) => `${nf.format(n)} ${n === 1 ? um : varios}`;
// janela só de leitura (sem Confirmar)
function janela(html, montar) {
  const d = $('#caixa');
  d.innerHTML = `<div class="form">${html}<div class="fim-dialogo"><button type="button" class="btn primary" data-fechar>Fechar</button></div></div>`;
  $('[data-fechar]', d).onclick = () => d.close();
  d.showModal(); montar?.(d);
}
const copiar = async (txt) => { try { await navigator.clipboard.writeText(txt); avisar('Texto copiado.'); } catch { avisar('Não deu para copiar. Selecione o texto e copie.', true); } };

/* ======================================================================= */
/* Vender: o caixa do balcão e do WhatsApp. Pagamento em uma ou mais formas, troco, cashback, F3 e cupom fiscal. */
const CARRINHO = { itens: new Map(), canal: 'balcao', cliente: null };
const ATALHO = {};
document.addEventListener('keydown', (e) => {
  if (!location.hash.startsWith('#/vender') || $('#caixa').open) return;
  if (e.key === 'F3') { e.preventDefault(); ATALHO.f3?.(); }
  if (e.key === 'F4') { e.preventDefault(); ATALHO.f4?.(); }
});
TELA.vender = async (tela) => {
  const loja = LOJA || EU.loja_id || BASE.lojas[0].id, pronto = !(!LOJA && !EU.loja_id);
  const vendas = (await api(comLoja('/api/vendas/lista'))).vendas.slice(0, 30);
  if (!BASE.canais[CARRINHO.canal]) CARRINHO.canal = 'balcao';
  tela.innerHTML = titulo('Vender', `Caixa do balcão e dos pedidos do WhatsApp. O estoque baixa na hora, pelo lote que vence primeiro. ${pronto ? esc(nomeLoja(loja)) : '<b>Escolha a loja no topo para vender.</b>'}`, `<span class="atalhos">F3 cliente · F4 fechar a venda</span>${pode('pdv') ? '<a class="btn" href="#/pdv">Frente de caixa em tela cheia</a>' : ''}`) + `
  <div class="grid">
    <section class="panel s7">
      <div class="linha-form">
        <div class="field"><label>Canal</label><div class="segmented" id="canal" role="group" aria-label="Canal">${Object.entries(BASE.canais).map(([k, n]) => `<button type="button" data-c="${k}" aria-pressed="${k === CARRINHO.canal}">${n}</button>`).join('')}</div></div>
        <div class="field" id="campoRef"><label for="ref">Número do pedido no app</label><input class="input" id="ref" autocomplete="off" inputmode="numeric"></div>
      </div>
      <div class="field mt"><label for="busca">Produto</label><div class="com-botao"><input class="input" id="busca" placeholder="Nome, código ou código de barras" autocomplete="off"><button type="button" class="btn" id="camera">Câmera</button></div></div>
      <div class="achados" id="achados"></div>
    </section>
    <section class="panel s5">
      <header><h2>Venda</h2><span class="meta">${esc(nomeLoja(loja))}</span></header>
      <table class="carrinho"><thead><tr><th>Produto</th><th class="n">Qtd</th><th class="n">Total</th></tr></thead><tbody id="itens"></tbody></table>
      <div id="cliente" class="mt">
        <div class="linha-form"><div class="field"><label for="cf">Telefone do cliente</label><input class="input" id="cf" inputmode="tel" placeholder="(37) 9..." autocomplete="off"></div><div class="field"><label for="cn">Nome</label><input class="input" id="cn" autocomplete="off" placeholder="Digite para achar"></div><button type="button" class="btn" id="f3">Cadastrar (F3)</button></div>
        <div class="sugestoes" id="sugCli" role="listbox" aria-label="Clientes achados"></div><div id="cartaoCli"></div>
        <p class="hint">Com telefone, o cliente entra em Clientes${BASE.cashback ? `, ganha ${nf1.format(BASE.cashback)}% de cashback` : ''} e recebe promoção. Sem telefone, a venda baixa o estoque mas não entra na base.</p></div>
      <div class="total-venda"><span class="cinza" id="qtdItens"></span><span class="valor" id="totalVenda">R$ 0,00</span></div>
      <p class="erro" id="erroVenda" role="alert"></p>
      <button type="button" class="btn primary grande" id="fechar" ${pronto ? '' : 'disabled'}>Fechar venda</button>
    </section>
    <section class="panel s12"><header><h2>Vendas de hoje</h2><a class="card-link" href="#/vendas">Trocar, devolver ou achar uma venda antiga</a></header><div class="table-wrap"><table><thead><tr><th>Hora</th><th>Loja</th><th>Canal</th><th>Pedido</th><th>Cliente</th><th class="n">Total</th><th></th></tr></thead><tbody id="vendasHoje">
      ${vendas.map((v) => `<tr><td class="num">${hora(v.criado_em)}</td><td>${esc(v.loja)}</td><td>${BASE.canais[v.canal]}</td><td class="num">${esc(v.ref || '–')}</td><td>${esc(v.cliente || (v.fone ? foneTxt(v.fone) : '–'))}</td>
        <td class="n">${v.cancelada_em ? `<s class="cinza">${brl(v.total_cent)}</s>` : brl(v.total_cent)}${v.pagamentos?.length ? `<span class="sub">${v.pagamentos.map((p) => esc(BASE.formas[p.forma] || p.forma)).join(' + ')}</span>` : ''}</td>
        <td class="acao">${v.cancelada_em ? '<span class="pill">Cancelada</span>' : `${!v.cupom_id && ['balcao', 'zap'].includes(v.canal) ? `<button type="button" class="btn ghost" data-cupom="${v.id}">Cupom fiscal</button> ` : v.cupom_id ? `<span class="pill">${v.cupom_numero ? 'Cupom ' + esc(v.cupom_numero) : 'Cupom pedido'}</span> ` : ''}<button type="button" class="btn ghost" data-devolver="${v.id}">Devolver item</button> <button type="button" class="btn ghost" data-cancelar="${v.id}">Cancelar</button>`}</td></tr>`).join('') || vazio('Nenhuma venda hoje ainda.', 7)}
    </tbody></table></div></section>
  </div>`;
  const comCliente = () => ['balcao', 'zap'].includes(CARRINHO.canal);
  const total = () => [...CARRINHO.itens].reduce((s, [id, q]) => s + (prod(id)?.preco_agora || 0) * q, 0);
  const desenhar = () => {
    let n = 0;
    $('#itens').innerHTML = [...CARRINHO.itens].map(([id, q]) => { const p = prod(id); if (!p) return ''; n += q; return `<tr><td>${esc(p.nome)}${p.promo ? ' <span class="pill pos">Promoção</span>' : ''}<span class="sub">${brl(p.preco_agora)} cada</span></td>
      <td class="n"><span class="qtd"><button type="button" data-menos="${id}" aria-label="Tirar um">−</button><input data-q="${id}" value="${q}" inputmode="numeric" aria-label="Quantidade de ${esc(p.nome)}"><button type="button" data-mais="${id}" aria-label="Pôr mais um">+</button></span></td><td class="n">${brl(p.preco_agora * q)}</td></tr>`; }).join('') || '<tr><td colspan="3"><div class="empty">Busque o produto ao lado, bipe o código de barras ou use a câmera.</div></td></tr>';
    $('#totalVenda').textContent = brl(total()); $('#qtdItens').textContent = n ? plural(n, 'item', 'itens') : '';
  };
  const ajustarCanal = () => { $('#campoRef').hidden = comCliente(); $('#cliente').hidden = !comCliente(); };
  const achar = () => {
    const q = $('#busca').value.trim().toLowerCase();
    const lista = (q ? BASE.produtos.filter((p) => p.nome.toLowerCase().includes(q) || p.sku.toLowerCase() === q || p.ean === q) : BASE.produtos.filter((p) => ['Cerveja', 'Gelo e carvão'].includes(p.categoria))).slice(0, 12);
    $('#achados').innerHTML = lista.map((p) => `<button type="button" class="achado" data-add="${p.id}"><span>${esc(p.nome)}</span><span class="p"><b>${brl(p.preco_agora)}</b>${p.fardo > 1 ? ` · fardo de ${p.fardo}` : ''}${p.promo ? ' · promoção' : ''}</span></button>`).join('') || '<div class="empty">Nenhum produto com esse nome.</div>';
  };
  const por = (id, q) => { const v = Math.max(0, Math.min(2000, q)); if (v) CARRINHO.itens.set(Number(id), v); else CARRINHO.itens.delete(Number(id)); desenhar(); };
  const peloCodigo = (c) => { const p = BASE.produtos.find((x) => x.ean === c || x.sku.toLowerCase() === String(c).toLowerCase()); if (p) por(p.id, (CARRINHO.itens.get(p.id) || 0) + 1); else avisar(`O código ${c} não está em nenhum produto. Cadastre em Cadastros.`, true); return !!p; };
  $('#canal').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; CARRINHO.canal = b.dataset.c; $$('#canal button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); ajustarCanal(); };
  $('#busca').oninput = achar;
  $('#busca').onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const v = e.target.value.trim(); if (v && peloCodigo(v)) { e.target.value = ''; achar(); } };
  $('#camera').onclick = async () => { const c = await escanear(); if (c) peloCodigo(c); };
  $('#achados').onclick = (e) => { const b = e.target.closest('[data-add]'); if (!b) return; const p = prod(b.dataset.add); por(p.id, (CARRINHO.itens.get(p.id) || 0) + (p.categoria === 'Cerveja' && p.fardo === 12 ? 12 : 1)); };
  $('#itens').onclick = (e) => { const m = e.target.closest('[data-menos]'), s = e.target.closest('[data-mais]'); if (m) por(m.dataset.menos, CARRINHO.itens.get(Number(m.dataset.menos)) - 1); if (s) por(s.dataset.mais, CARRINHO.itens.get(Number(s.dataset.mais)) + 1); };
  $('#itens').onchange = (e) => { const i = e.target.closest('[data-q]'); if (i) por(i.dataset.q, parseInt(i.value, 10) || 0); };
  // cliente: pelo telefone acha o cadastro, o cashback e o aniversário
  const mostrarCli = (c) => {
    CARRINHO.cliente = c || null;
    if (!c) { $('#cartaoCli').innerHTML = ''; return; }
    const niver = c.nascimento && String(c.nascimento).slice(-5) === BASE.hoje.slice(5);
    $('#cartaoCli').innerHTML = `<div class="cli-achado"><b>${esc(c.nome || 'Sem nome')}</b><span>${foneTxt(c.fone)}${c.bairro ? ' · ' + esc(c.bairro) : ''}</span>${c.cashback_cent ? `<span class="pos">Cashback para usar: <b>${brl(c.cashback_cent)}</b></span>` : ''}${niver ? '<span class="pill pos">Aniversário hoje</span>' : ''}</div>`;
  };
  const acharFone = async () => { const f = $('#cf').value.replace(/\D/g, ''); if (f.length < 10) return mostrarCli(null); try { const { cliente } = await api('/api/clientes/fone?fone=' + f); mostrarCli(cliente); if (cliente && !$('#cn').value) $('#cn').value = cliente.nome || ''; } catch {} };
  $('#cf').onchange = acharFone;
  const sug = async (e) => { const q = e.target.value.trim(); if (q.length < 2) { $('#sugCli').innerHTML = ''; return; } const L = await api('/api/clientes/achar?q=' + encodeURIComponent(q)).catch(() => []);
    $('#sugCli').innerHTML = L.map((c) => `<button type="button" class="achado" data-cli="${c.fone}" data-n="${esc(c.nome)}"><span>${esc(c.nome || 'Sem nome')}</span><span class="p">${foneTxt(c.fone)}${c.bairro ? ' · ' + esc(c.bairro) : ''}</span></button>`).join('') || (e.target.id === 'cn' ? '<p class="hint">Cliente novo: aperte F3 para cadastrar.</p>' : ''); };
  $('#cn').oninput = sug; $('#cf').oninput = sug;
  $('#sugCli').onclick = (e) => { const b = e.target.closest('[data-cli]'); if (!b) return; $('#cf').value = b.dataset.cli; $('#cn').value = b.dataset.n; $('#sugCli').innerHTML = ''; acharFone(); };
  const cadastro = () => dialogo(`<h2 id="caixaTitulo">Cliente no balcão</h2><p class="lead">Cadastro rápido. O aniversário vira a mensagem do dia${BASE.cashback ? ' e o telefone junta o cashback' : ''}.</p>
    <div class="linha-form"><div class="field"><label for="rn">Nome</label><input class="input" id="rn" name="nome" required maxlength="60" value="${esc($('#cn').value)}"></div><div class="field"><label for="rf">Telefone (WhatsApp)</label><input class="input" id="rf" name="fone" inputmode="tel" required value="${esc($('#cf').value)}"></div></div>
    <div class="linha-form"><div class="field"><label for="rd">Aniversário (dia/mês)</label><input class="input" id="rd" name="nascimento" placeholder="15/08" maxlength="10" inputmode="numeric"></div><div class="field larga"><label for="re">Endereço (para entrega)</label><input class="input" id="re" name="endereco" maxlength="120"></div></div>
    <label class="chk"><input type="checkbox" name="aceita_promo" checked> Aceita receber promoção pelo WhatsApp</label>`,
  async (v) => { const r = await api('/api/clientes/rapido', { ...v, aceita_promo: !!v.aceita_promo, loja }); $('#cf').value = v.fone; $('#cn').value = v.nome; await acharFone(); avisar(r.novo ? 'Cliente cadastrado.' : 'Cadastro do cliente atualizado.'); });
  $('#f3').onclick = cadastro;
  ATALHO.f3 = () => { if (comCliente()) cadastro(); };
  ATALHO.f4 = () => $('#fechar').click();
  const enviar = async (corpo, pg = {}) => {
    const r = await api('/api/vendas', corpo);
    if (pg.cpf != null) await api(`/api/vendas/${r.id}/cupom`, { cpf: pg.cpf }).catch((e) => avisar('A venda fechou, mas o cupom não foi pedido: ' + e.message, true));
    const semCli = comCliente() && !$('#cf').value.trim();
    CARRINHO.itens.clear(); CARRINHO.cliente = null;
    avisar(`Venda fechada: ${brl(r.total_cent)}.${pg.troco ? ` Troco: ${brl(pg.troco)}.` : ''}${r.cashback_cent ? ` O cliente ganhou ${brl(r.cashback_cent)} de cashback.` : ''}${semCli ? ' Sem telefone, ela não entra em Clientes.' : ''}`);
    abrirTela();
  };
  $('#fechar').onclick = async () => {
    $('#erroVenda').textContent = '';
    if (!CARRINHO.itens.size) { $('#erroVenda').textContent = 'Ponha pelo menos um produto.'; return; }
    const corpo = { loja, canal: CARRINHO.canal, ref: $('#ref').value, fone: comCliente() ? $('#cf').value : '', nome: comCliente() ? $('#cn').value : '', itens: [...CARRINHO.itens].map(([produto_id, qtd]) => ({ produto_id, qtd })) };
    if (!comCliente()) { try { await enviar(corpo); } catch (e) { $('#erroVenda').textContent = e.message; } return; }
    pagamento(total(), CARRINHO.cliente, (pg) => enviar({ ...corpo, ...pg.corpo }, pg));
  };
  $('#vendasHoje').addEventListener('click', (e) => {
    const cp = e.target.closest('[data-cupom]'); if (cp) return acaoCupom(vendas.find((x) => x.id === Number(cp.dataset.cupom)), () => abrirTela());
    const c = e.target.closest('[data-cancelar]'), d = e.target.closest('[data-devolver]'); if (!c && !d) return;
    const v = vendas.find((x) => x.id === Number((c || d).dataset.cancelar || (c || d).dataset.devolver)); (c ? acaoCancelar : acaoDevolver)(v, () => abrirTela());
  });
  ajustarCanal(); achar(); desenhar(); $('#busca').focus();
};
// pagamento: uma forma (com troco no dinheiro) ou dividido; cashback do cliente; cupom fiscal com CPF
function pagamento(total, cli, ok) {
  const formas = ['dinheiro', 'pix', 'debito', 'credito'], saldo = Math.min(cli?.cashback_cent || 0, total);
  let modo = 'dinheiro';
  dialogo(`<h2 id="caixaTitulo">Pagamento · ${brl(total)}</h2>
    <div class="segmented formas-pg" id="pgModo" role="group" aria-label="Forma de pagamento">${formas.map((f, i) => `<button type="button" data-f="${f}" aria-pressed="${i === 0}">${esc(BASE.formas[f])}</button>`).join('')}<button type="button" data-f="dividir" aria-pressed="false">Dividir</button></div>
    ${saldo ? `<label class="chk mt"><input type="checkbox" name="usaCash" id="usaCash"> Usar o cashback do cliente (${brl(saldo)})</label>` : ''}
    <div id="pgUma" class="mt"><div class="field" id="campoRecebido"><label for="pgRec">Recebido em dinheiro (para calcular o troco)</label><input class="input" id="pgRec" name="recebido" inputmode="decimal" placeholder="${reais(total)}" autocomplete="off"></div></div>
    <div id="pgDiv" class="mt pg-div" hidden>${formas.map((f) => `<div class="field"><label for="pg-${f}">${esc(BASE.formas[f])}</label><input class="input" id="pg-${f}" name="v-${f}" inputmode="decimal" placeholder="0,00" autocomplete="off"></div>`).join('')}</div>
    <p class="troco" id="pgConta" aria-live="polite"></p>
    <label class="chk"><input type="checkbox" name="cupom" id="pgCupom"> Cliente quer cupom fiscal</label>
    <div class="field" id="campoCpf" hidden><label for="pgCpf">CPF ou CNPJ na nota (se quiser)</label><input class="input" id="pgCpf" name="cpf" inputmode="numeric" maxlength="18" autocomplete="off"></div>`,
  async (v) => {
    const cash = v.usaCash ? saldo : 0, resto = total - cash;
    let pags;
    if (modo === 'dividir') {
      pags = formas.map((f) => ({ forma: f, valor_cent: centDe(v['v-' + f]) })).filter((x) => x.valor_cent > 0);
      const soma = pags.reduce((s, x) => s + x.valor_cent, 0);
      if (soma !== resto) throw new Error(`As formas somam ${brl(soma)} e a venda pede ${brl(resto)}. Confira os valores.`);
    } else pags = resto ? [{ forma: modo, valor_cent: resto }] : [];
    if (cash) pags.unshift({ forma: 'cashback', valor_cent: cash });
    const rec = modo === 'dinheiro' && v.recebido ? centDe(v.recebido) : 0;
    if (rec && rec < resto) throw new Error(`Recebido ${brl(rec)} é menos que ${brl(resto)}.`);
    await ok({ corpo: pags.length === 1 && pags[0].forma !== 'cashback' ? { pagamento: pags[0].forma } : { pagamentos: pags }, troco: rec ? rec - resto : 0, cpf: v.cupom ? v.cpf || '' : null });
  });
  const d = $('#caixa'), f = $('form', d);
  const conta = () => {
    const cash = $('#usaCash')?.checked ? saldo : 0, resto = total - cash, el = $('#pgConta');
    if (modo === 'dividir') { const soma = formas.reduce((s, x) => s + centDe($('#pg-' + x).value), 0); el.textContent = soma === resto ? 'Fechou certinho.' : soma < resto ? `Falta ${brl(resto - soma)}` : `Passou ${brl(soma - resto)}`; return; }
    const rec = centDe($('#pgRec').value);
    el.textContent = modo === 'dinheiro' && rec ? (rec >= resto ? `Troco: ${brl(rec - resto)}` : `Faltam ${brl(resto - rec)}`) : cash ? `Fica ${brl(resto)} no ${BASE.formas[modo]}` : '';
  };
  $('#pgModo').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; modo = b.dataset.f; $$('#pgModo button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('#pgUma').hidden = modo === 'dividir'; $('#pgDiv').hidden = modo !== 'dividir'; $('#campoRecebido').hidden = modo !== 'dinheiro'; conta(); };
  $('#pgCupom').onchange = (e) => { $('#campoCpf').hidden = !e.target.checked; };
  f.oninput = conta; conta(); $('#pgRec').focus();
}

/* ======================================================================= */
/* Frente de caixa (10/12): tela cheia para o monitor do balcão, que o cliente também vê. Fundo na cor da marca, três
   caixotes (produto, quantidade, valor total) e, do lado, a lista do que está sendo bipado. Teclado: código e Enter,
   "6*código" põe seis, F2 quantidade, F3 cliente, F4 fechar, F6 ou Delete tira item, F8 cancela a venda.
   O visor do cliente (#/pdv?visor=1, num segundo monitor) mostra a mesma coisa, sem os controles. */
const PDV = { itens: new Map(), ultimo: null, cliente: null, fim: null, estado: null };
const ATALHO_PDV = {};
const PDV_CANAL = typeof BroadcastChannel === 'function' ? new BroadcastChannel('giro-pdv') : null;
const naPdv = () => location.hash.startsWith('#/pdv');
const ehVisor = () => naPdv() && qs().get('visor') === '1';
document.addEventListener('keydown', (e) => {
  if (!naPdv() || ehVisor() || $('#caixa').open) return;
  const k = { F2: 'qtd', F3: 'cli', F4: 'fechar', F6: 'tirar', F8: 'cancelar' }[e.key];
  if (k) { e.preventDefault(); ATALHO_PDV[k]?.(); return; }
  if (e.key === 'Delete' && !$('#pdvCod')?.value) { e.preventDefault(); ATALHO_PDV.tirar?.(); }
});
window.addEventListener('hashchange', () => { if (!naPdv()) document.body.classList.remove('pdv-cheio', 'pdv-visor'); });
$('#caixa').addEventListener('close', () => { if (naPdv()) setTimeout(() => $('#pdvCod')?.focus(), 0); });
PDV_CANAL?.addEventListener('message', ({ data }) => {
  if (data?.pedir) { if (naPdv() && !ehVisor() && PDV.estado) PDV_CANAL.postMessage(PDV.estado); return; }
  if (!ehVisor() || !data) return;
  PDV.estado = data; const t = $('#tela'); if ($('.pdv', t)) pintarPdv(t, data);
});
// bipe curto quando o produto entra, grave quando o código não existe (o leitor USB às vezes não apita)
const BIPE = {};
function bipe(ok = true) {
  try {
    const c = (BIPE.ctx ||= new AudioContext()), o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime, dur = ok ? 0.09 : 0.3;
    o.type = ok ? 'sine' : 'square'; o.frequency.value = ok ? 1760 : 220;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(ok ? 0.12 : 0.06, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  } catch {}
}
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const acharProd = (txt) => { const w = semAcento(txt).split(/\s+/).filter(Boolean); return w.length ? BASE.produtos.filter((p) => { const n = semAcento(p.nome); return w.every((x) => n.includes(x)); }).slice(0, 8) : []; };
const lerCodigo = (txt) => { const m = String(txt).match(/^(\d{1,4})\s*[*xX]\s*(.+)$/); return m ? { q: Number(m[1]), c: m[2].trim() } : { q: 1, c: String(txt).trim() }; };
const pdvEstado = (loja) => ({
  loja, logo: $('#menu .logo-cliente')?.getAttribute('src') || '',
  itens: [...PDV.itens].map(([id, q]) => { const p = prod(id); return { id, nome: p?.nome || 'Produto', preco: p?.preco_agora || 0, q, promo: !!p?.promo }; }),
  ultimo: PDV.ultimo, cliente: PDV.cliente ? { nome: PDV.cliente.nome || foneTxt(PDV.cliente.fone), cashback_cent: PDV.cliente.cashback_cent || 0 } : null, fim: PDV.fim,
});
const pdvHtml = (E, visor) => `<div class="pdv${visor ? ' visor' : ''}">
  <header class="pdv-topo">
    ${E.logo ? `<img class="pdv-logo" src="${esc(E.logo)}" alt="" width="52" height="52">` : ''}
    <div class="pdv-loja"><b id="pdvLoja">${esc(E.loja || 'Frente de caixa')}</b><span>${visor ? 'Confira os produtos da sua compra' : `Caixa: ${esc(EU.nome)}`}</span></div>
    ${visor ? '' : '<p class="pdv-status" id="pdvStatus"></p>'}
    <p class="pdv-hora" id="pdvHora"></p>
    ${visor ? '' : '<div class="pdv-botoes"><button type="button" class="btn" id="pdvVisor">Visor do cliente</button><button type="button" class="btn" id="pdvCheia">Tela cheia</button><a class="btn" href="#/vender">Sair</a></div>'}
  </header>
  <div class="pdv-corpo">
    <section class="pdv-esq" aria-label="Produto da vez">
      <div class="caixote produto"><span class="cx-rot">Produto</span><b class="cx-val" id="cxNome"></b><span class="cx-sub" id="cxPreco"></span></div>
      <div class="pdv-dois">
        <div class="caixote"><span class="cx-rot">Quantidade</span><b class="cx-val" id="cxQ"></b><span class="cx-sub" id="cxQsub"></span></div>
        <div class="caixote total"><span class="cx-rot" id="cxTrot">Valor total</span><b class="cx-val" id="cxT" aria-live="polite"></b><span class="cx-sub" id="cxTsub"></span></div>
      </div>
      ${visor ? '' : `<div class="pdv-codigo">
        <label for="pdvCod">Código de barras ou nome do produto</label>
        <div class="com-botao"><input class="input" id="pdvCod" autocomplete="off" spellcheck="false" placeholder="Bipe ou digite. 6*código põe seis."><button type="button" class="btn" id="pdvCam">Câmera</button></div>
        <div class="pdv-sug" id="pdvSug" role="listbox" aria-label="Produtos achados"></div>
        <p class="pdv-erro" id="pdvErro" role="alert"></p>
      </div>`}
    </section>
    <section class="pdv-lista" aria-label="Itens da venda">
      <header><h2>Itens da venda</h2><span id="pdvCli"></span></header>
      <ol id="pdvItens"></ol>
      <footer><span id="pdvN"></span><b id="pdvSub"></b></footer>
    </section>
  </div>
  ${visor ? '' : `<footer class="pdv-teclas">
    <button type="button" data-k="qtd"><kbd>F2</kbd> Quantidade</button><button type="button" data-k="cli"><kbd>F3</kbd> Cliente</button><button type="button" data-k="tirar"><kbd>F6</kbd> Tirar item</button><button type="button" data-k="cancelar"><kbd>F8</kbd> Cancelar venda</button><button type="button" data-k="fechar" class="fechar"><kbd>F4</kbd> Fechar venda</button>
  </footer>`}
</div>`;
function pintarPdv(raiz, E) {
  const q = (s) => $(s, raiz), itens = E.itens || [], tot = itens.reduce((s, i) => s + i.preco * i.q, 0), n = itens.reduce((s, i) => s + i.q, 0);
  const u = itens.find((i) => i.id === E.ultimo) || itens[itens.length - 1], fim = !u && E.fim;
  let v = ['Caixa livre', 'Pode passar o próximo', '0', '', 'Valor total', brl(0), ''];
  if (u) v = [u.nome, `${brl(u.preco)} cada${u.promo ? ' · promoção' : ''}`, nf.format(u.q), `${brl(u.preco * u.q)} neste item`, 'Valor total', brl(tot), plural(n, 'item', 'itens')];
  else if (fim) v = ['Venda fechada', E.fim.cashback ? `Ganhou ${brl(E.fim.cashback)} de cashback` : 'Obrigado e volte sempre', nf.format(E.fim.n), E.fim.n === 1 ? 'item' : 'itens',
    E.fim.troco ? 'Troco' : 'Total pago', brl(E.fim.troco || E.fim.total), E.fim.troco ? `Total ${brl(E.fim.total)}` : ''];
  ['#cxNome', '#cxPreco', '#cxQ', '#cxQsub', '#cxTrot', '#cxT', '#cxTsub'].forEach((s, i) => { q(s).textContent = v[i]; });
  q('.pdv').classList.toggle('fechou', !!fim);
  q('#pdvLoja').textContent = E.loja || 'Frente de caixa';
  q('#pdvCli').textContent = E.cliente ? `Cliente: ${E.cliente.nome}${E.cliente.cashback_cent ? ` · cashback ${brl(E.cliente.cashback_cent)}` : ''}` : '';
  q('#pdvItens').innerHTML = itens.map((i, k) => `<li${i === u ? ' class="agora"' : ''}><span class="n">${k + 1}</span><span class="nm">${esc(i.nome)}<small>${nf.format(i.q)} × ${brl(i.preco)}${i.promo ? ' · promoção' : ''}</small></span><b>${brl(i.preco * i.q)}</b></li>`).join('')
    || `<li class="vazio-pdv">${fim ? 'Venda fechada. Pode passar o próximo.' : 'Os produtos aparecem aqui conforme são bipados.'}</li>`;
  q('#pdvN').textContent = n ? plural(n, 'item', 'itens') : 'Nenhum item';
  q('#pdvSub').textContent = brl(tot);
  q('#pdvItens .agora')?.scrollIntoView({ block: 'nearest' });
}
TELA.pdv = async (tela) => {
  const visor = ehVisor(), loja = lojaAtual();
  document.body.classList.add('pdv-cheio'); document.body.classList.toggle('pdv-visor', visor);
  const relogio = () => { const el = $('#pdvHora', tela); if (!el?.isConnected) return clearInterval(TELA.pdv.t); el.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  clearInterval(TELA.pdv.t); TELA.pdv.t = setInterval(relogio, 10e3);
  if (visor) {
    const E = PDV.estado || { loja: '', logo: $('#menu .logo-cliente')?.getAttribute('src') || '', itens: [] };
    tela.innerHTML = pdvHtml(E, true); pintarPdv(tela, E); relogio(); PDV_CANAL?.postMessage({ pedir: 1 });
    return;
  }
  if (!loja) {
    tela.innerHTML = `<div class="pdv pdv-escolha"><h1>Frente de caixa</h1><p>Em qual loja fica este caixa?</p><div class="pdv-lojas">${BASE.lojas.map((l) => `<button type="button" class="btn" data-pl="${l.id}">${esc(l.nome)}</button>`).join('')}</div><a class="btn ghost" href="#/hoje">Voltar</a></div>`;
    $('.pdv-lojas', tela).onclick = (e) => { const b = e.target.closest('[data-pl]'); if (b) $(`#lojas [data-loja="${b.dataset.pl}"]`)?.click(); };
    return;
  }
  const nomeL = nomeLoja(loja), Gv = await api(`/api/gaveta?loja=${loja}`).catch(() => null);
  if (PDV.fim && Date.now() - PDV.fim.em > 120e3) PDV.fim = null;
  tela.innerHTML = pdvHtml(pdvEstado(nomeL), false); relogio();
  const cod = $('#pdvCod', tela), sug = $('#pdvSug', tela), erroEl = $('#pdvErro', tela);
  const erro = (m) => { erroEl.textContent = m; if (m) bipe(false); };
  const pintar = () => { PDV.estado = pdvEstado(nomeL); pintarPdv(tela, PDV.estado); PDV_CANAL?.postMessage(PDV.estado); };
  const status = (g) => {
    const el = $('#pdvStatus', tela); if (!el) return;
    el.className = 'pdv-status' + (g && !g.aberta ? ' alerta' : '');
    el.innerHTML = !g ? '' : !g.aberta ? 'Caixa não aberto hoje <button type="button" class="btn" id="pdvAbrir">Abrir o caixa</button>' : g.fechada ? 'Caixa de hoje já fechado' : `Caixa aberto · troco ${brl(g.troco_cent)}`;
    const b = $('#pdvAbrir', tela); if (b) b.onclick = () => dialogo(`<h2 id="caixaTitulo">Abrir o caixa</h2><p class="lead">Conte o troco que está na gaveta. Daí para a frente o Giro soma cada venda por forma de pagamento.</p><div class="field"><label for="pdvTroco">Troco na gaveta (R$)</label><input class="input" id="pdvTroco" name="troco" inputmode="decimal" placeholder="150,00" required></div>`,
      async (v) => { status(await api('/api/gaveta/abrir', { loja, troco: v.troco })); avisar('Caixa aberto.'); });
  };
  status(Gv);
  // pôr ou tirar quantidade; o último mexido fica nos caixotes e marcado na lista
  const por = (id, q, somar = true) => {
    id = Number(id); const v = Math.max(0, Math.min(2000, (somar ? PDV.itens.get(id) || 0 : 0) + q));
    PDV.fim = null;
    if (v) { PDV.itens.set(id, v); PDV.ultimo = id; } else { PDV.itens.delete(id); if (PDV.ultimo === id) PDV.ultimo = [...PDV.itens.keys()].pop() ?? null; }
    pintar();
  };
  const sugerir = () => {
    const { c } = lerCodigo(cod.value), L = /\D/.test(c) && c.length >= 2 ? acharProd(c) : [];
    sug.innerHTML = L.map((p, i) => `<button type="button" role="option" data-p="${p.id}" aria-selected="${i === 0}"><span>${esc(p.nome)}</span><b>${brl(p.preco_agora)}</b></button>`).join('')
      || (/\D/.test(c) && c.length >= 2 ? '<p class="pdv-nada">Nenhum produto com esse nome.</p>' : '');
  };
  const entrar = (escolhido) => {
    const { q, c } = lerCodigo(cod.value);
    if (!c && !escolhido) return;
    let p = escolhido ? prod(escolhido) : BASE.produtos.find((x) => x.ean === c || x.sku.toLowerCase() === c.toLowerCase());
    if (!p) { const s = $('[aria-selected="true"]', sug); if (s) p = prod(s.dataset.p); }
    if (!p) return erro(/^\d{6,}$/.test(c) ? `O código ${c} não está em nenhum produto. Cadastre em Cadastros.` : 'Escolha o produto na lista ou bipe o código.');
    if (q < 1 || q > 2000) return erro('Quantidade entre 1 e 2000.');
    erro(''); por(p.id, q); bipe(); cod.value = ''; sugerir(); cod.focus();
  };
  cod.oninput = () => { erroEl.textContent = ''; sugerir(); };
  cod.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); entrar(); return; }
    if (e.key === 'Escape') { e.preventDefault(); cod.value = ''; sugerir(); erroEl.textContent = ''; return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const B = $$('[data-p]', sug); if (!B.length) return; e.preventDefault();
      const i = B.findIndex((b) => b.getAttribute('aria-selected') === 'true'), j = (i + (e.key === 'ArrowDown' ? 1 : -1) + B.length) % B.length;
      B.forEach((b, k) => b.setAttribute('aria-selected', String(k === j)));
    }
  };
  sug.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) entrar(b.dataset.p); };
  $('#pdvCam', tela).onclick = async () => { const c = await escanear(); if (!c) return; cod.value = (cod.value.match(/^\d{1,4}\s*[*xX]\s*/)?.[0] || '') + c; entrar(); };
  // o campo do código fica sempre pronto para o leitor
  cod.onblur = () => setTimeout(() => { if (cod.isConnected && !$('#caixa').open && (document.activeElement === document.body || !document.activeElement)) cod.focus(); }, 60);
  tela.addEventListener('click', (e) => { if (!e.target.closest('button, a, input, select, textarea, label')) cod.focus(); });
  $('#pdvVisor', tela).onclick = () => { window.open(location.href.split('#')[0] + '#/pdv?visor=1', 'giro-visor', 'popup,width=1280,height=800'); };
  $('#pdvCheia', tela).onclick = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => avisar('O navegador não deixou abrir em tela cheia. Aperte F11.', true)); };
  $('.pdv-teclas', tela).onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) ATALHO_PDV[b.dataset.k]?.(); };
  const ultimoItem = () => (PDV.itens.has(PDV.ultimo) ? PDV.ultimo : [...PDV.itens.keys()].pop());
  ATALHO_PDV.qtd = () => {
    const id = ultimoItem(); if (!id) return erro('Bipe um produto primeiro.');
    dialogo(`<h2 id="caixaTitulo">Quantidade</h2><p class="lead">${esc(prod(id)?.nome || '')}</p><div class="field"><label for="pdvQ">Quantas unidades</label><input class="input" id="pdvQ" name="q" inputmode="numeric" value="${PDV.itens.get(id)}" required></div><p class="hint">Zero tira o produto da venda.</p>`,
      async (v) => { const n = parseInt(v.q, 10); if (!(n >= 0 && n <= 2000)) throw new Error('Quantidade entre 0 e 2000.'); por(id, n, false); });
    $('#pdvQ').select();
  };
  ATALHO_PDV.tirar = () => {
    if (!PDV.itens.size) return erro('A venda não tem item para tirar.');
    const id0 = ultimoItem();
    dialogo(`<h2 id="caixaTitulo">Tirar item</h2><div class="escolha pdv-tirar">${[...PDV.itens].map(([id, q], k) => `<label class="opcao"><input type="radio" name="item" value="${id}" ${id === id0 ? 'checked' : ''} required><span><b>${k + 1}. ${esc(prod(id)?.nome || '')}</b><small>${nf.format(q)} × ${brl(prod(id)?.preco_agora || 0)}</small></span></label>`).join('')}</div>
      <div class="field mt"><label for="pdvTq">Quantas tirar</label><input class="input" id="pdvTq" name="q" inputmode="numeric" placeholder="Todas"></div>`,
    async (v) => { const id = Number(v.item), tem = PDV.itens.get(id) || 0, n = v.q ? parseInt(v.q, 10) : tem; if (!(n >= 1)) throw new Error('Coloque quantas tirar, ou deixe em branco para tirar todas.'); por(id, -Math.min(n, tem)); });
  };
  ATALHO_PDV.cancelar = () => {
    if (!PDV.itens.size) return erro('Não tem venda aberta para cancelar.');
    dialogo(`<h2 id="caixaTitulo">Cancelar a venda</h2><p class="lead">Os ${plural([...PDV.itens.values()].reduce((s, q) => s + q, 0), 'item sai', 'itens saem')} da tela e nada é gravado. O estoque não muda.</p>`,
      async () => { PDV.itens.clear(); PDV.ultimo = null; PDV.cliente = null; PDV.fim = null; pintar(); avisar('Venda cancelada.'); });
  };
  ATALHO_PDV.cli = () => {
    const c0 = PDV.cliente;
    dialogo(`<h2 id="caixaTitulo">Cliente</h2><p class="lead">Com o telefone, a venda entra em Clientes${BASE.cashback ? ` e o cliente ganha ${nf1.format(BASE.cashback)}% de cashback` : ''}. O aniversário vira a mensagem do dia.</p>
      <div class="linha-form"><div class="field"><label for="pcF">Telefone (WhatsApp)</label><input class="input" id="pcF" name="fone" inputmode="tel" required autocomplete="off" value="${esc(c0?.fone || '')}"></div><div class="field"><label for="pcN">Nome</label><input class="input" id="pcN" name="nome" maxlength="60" autocomplete="off" value="${esc(c0?.nome || '')}"></div></div>
      <div class="linha-form"><div class="field"><label for="pcD">Aniversário (dia/mês)</label><input class="input" id="pcD" name="nascimento" placeholder="15/08" maxlength="10" inputmode="numeric"></div></div>
      <label class="chk"><input type="checkbox" name="aceita_promo" id="pcP" ${c0 && !c0.aceita_promo ? '' : 'checked'}> <span>Aceita receber promoção pelo WhatsApp</span></label>
      <div id="pcAchado" class="mt"></div>${c0 ? '<button type="button" class="btn ghost mt" id="pcTirar">Tirar o cliente da venda</button>' : ''}`,
    async (v) => {
      const f = String(v.fone).replace(/\D/g, ''); if (f.length < 10) throw new Error('Telefone com DDD e número.');
      let { cliente } = await api('/api/clientes/fone?fone=' + f);
      const mudou = !cliente || (v.nome.trim() && v.nome.trim() !== (cliente.nome || '')) || v.nascimento.trim() || !!v.aceita_promo !== !!cliente.aceita_promo;
      if (mudou) { const r = await api('/api/clientes/rapido', { fone: f, nome: v.nome, nascimento: v.nascimento, aceita_promo: !!v.aceita_promo, loja }); ({ cliente } = await api('/api/clientes/fone?fone=' + f)); avisar(r.novo ? 'Cliente cadastrado.' : 'Cadastro do cliente atualizado.'); }
      PDV.cliente = cliente; pintar();
    });
    const achar = async () => {
      const f = $('#pcF').value.replace(/\D/g, ''), box = $('#pcAchado'); if (f.length < 10) { box.innerHTML = ''; return; }
      try { const { cliente: c } = await api('/api/clientes/fone?fone=' + f);
        box.innerHTML = c ? `<div class="cli-achado"><b>${esc(c.nome || 'Sem nome')}</b><span>${foneTxt(c.fone)}${c.bairro ? ' · ' + esc(c.bairro) : ''}</span>${c.cashback_cent ? `<span class="pos">Cashback para usar: <b>${brl(c.cashback_cent)}</b></span>` : ''}</div>` : '<p class="hint">Telefone novo: coloque o nome e confirme para cadastrar.</p>';
        if (c && !$('#pcN').value) $('#pcN').value = c.nome || ''; if (c) $('#pcP').checked = !!c.aceita_promo; } catch {}
    };
    $('#pcF').oninput = achar; achar(); $('#pcF').focus();
    const t = $('#pcTirar'); if (t) t.onclick = () => { PDV.cliente = null; $('#caixa').close(); pintar(); };
  };
  ATALHO_PDV.fechar = () => {
    if (!PDV.itens.size) return erro('Bipe pelo menos um produto.');
    const n = [...PDV.itens.values()].reduce((s, q) => s + q, 0), cli = PDV.cliente;
    const corpo = { loja, canal: 'balcao', ref: '', fone: cli?.fone || '', nome: cli?.nome || '', itens: [...PDV.itens].map(([produto_id, qtd]) => ({ produto_id, qtd })) };
    pagamento(pdvTotal(), cli, async (pg) => {
      const r = await api('/api/vendas', { ...corpo, ...pg.corpo });
      if (pg.cpf != null) await api(`/api/vendas/${r.id}/cupom`, { cpf: pg.cpf }).catch((e) => avisar('A venda fechou, mas o cupom não foi pedido: ' + e.message, true));
      PDV.fim = { total: r.total_cent, troco: pg.troco || 0, cashback: r.cashback_cent || 0, n, em: Date.now() };
      PDV.itens.clear(); PDV.ultimo = null; PDV.cliente = null; pintar(); // o caixote mostra o troco: sem aviso por cima dos botões
    });
  };
  pintar(); cod.focus();
};
const pdvTotal = () => [...PDV.itens].reduce((s, [id, q]) => s + (prod(id)?.preco_agora || 0) * q, 0);

/* ======================================================================= */
/* Caixa: a gaveta do balcão (troco, sangria, despesa, suprimento, fechamento por forma), o acerto dos entregadores
   e o repasse do Zé e do iFood. */
const NOME_MOV = { sangria: 'Sangria', despesa: 'Despesa', suprimento: 'Suprimento' };
const recibo = (m, loja) => imprimir(`<div class="comanda w${PAPEL()}"><p class="c-loja">${esc(loja)}</p><p class="c-canal">Recibo de ${esc(NOME_MOV[m.tipo] || m.nome || '')}</p><p>${quando(m.em)}</p><hr><p class="c-total">${brl(m.valor_cent)}</p><p>${esc(m.motivo)}</p><hr><p>Feito por ${esc(m.usuario)}</p><p class="assina">Assinatura</p></div>`);
TELA.caixa = async (tela) => {
  const dia = qs().get('dia') || BASE.hoje, loja = lojaAtual(), vende = pode('vender'), hoje = dia === BASE.hoje;
  const [C, Gv, A] = await Promise.all([api(comLoja('/api/caixa?dia=' + dia)), loja ? api(`/api/gaveta?loja=${loja}&dia=${dia}`) : null, loja ? api(`/api/acertos?loja=${loja}&dia=${dia}`) : null]);
  const apps = C.lojas.map((l) => ({ ...l, canais: l.canais.filter((c) => !['balcao', 'zap'].includes(c.canal)) }));
  let gav = '';
  if (!loja) gav = '<section class="panel s12"><div class="empty">Escolha a loja no topo para ver a gaveta do balcão e o acerto dos entregadores.</div></section>';
  else if (!Gv.aberta) gav = `<section class="panel s7"><header><div><h2>Gaveta do balcão</h2><p>${esc(Gv.loja)}</p></div></header>${hoje && vende ? `<p class="lead">Abra o caixa com o troco que está na gaveta. Daí para a frente o Giro soma cada venda por forma de pagamento.</p><div class="linha-form mt"><div class="field"><label for="gTroco">Troco na gaveta (R$)</label><input class="input" id="gTroco" inputmode="decimal" placeholder="150,00"></div><button type="button" class="btn primary" id="gAbrir">Abrir o caixa</button></div>` : '<div class="empty">O caixa não foi aberto nesse dia.</div>'}</section>`;
  else {
    const din = Gv.formas.find((f) => f.forma === 'dinheiro');
    const k = [['Troco inicial', brl(Gv.troco_cent)], ['Vendas em dinheiro', brl(din.vendido_cent - din.estornado_cent)], ['Sangria', brl(Gv.sangria_cent)], ['Despesa', brl(Gv.despesa_cent)], ['Suprimento', brl(Gv.suprimento_cent)], ['Dinheiro na gaveta', `<b>${brl(din.sistema_cent)}</b>`]];
    const fech = Gv.fechada
      ? `<table><thead><tr><th>Forma</th><th class="n">Sistema</th><th class="n">Contado</th><th class="n">Diferença</th></tr></thead><tbody>${Gv.formas.map((f) => `<tr><td>${esc(f.nome)}</td><td class="n">${brl(f.fechado?.sistema_cent)}</td><td class="n">${brl(f.fechado?.informado_cent)}</td><td class="n ${f.fechado?.diferenca_cent < 0 ? 'neg' : f.fechado?.diferenca_cent > 0 ? 'pos' : 'zero'}">${f.fechado?.diferenca_cent ? sinal(f.fechado.diferenca_cent / 100, (v) => brl(v * 100)) : brl(0)}</td></tr>`).join('')}</tbody></table>
        <p class="rodape"><span>Fechado por ${esc(Gv.gaveta.fechado_por)} às ${hora(Gv.gaveta.fechado_em)}${Gv.gaveta.obs ? ' · ' + esc(Gv.gaveta.obs) : ''}</span></p>`
      : vende ? `<table><thead><tr><th>Forma</th><th class="n">Vendido</th><th class="n">Esperado</th><th class="n">Contado</th><th class="n">Diferença</th></tr></thead><tbody>${Gv.formas.map((f) => `<tr data-forma="${f.forma}" data-sis="${f.sistema_cent}"><td>${esc(f.nome)}</td><td class="n">${brl(f.vendido_cent)}${f.estornado_cent ? `<span class="sub">${MENOS_TXT}${brl(f.estornado_cent)} devolvido</span>` : ''}</td><td class="n">${brl(f.sistema_cent)}</td><td class="n"><input class="input curto" data-inf inputmode="decimal" placeholder="0,00" aria-label="Quanto tem de ${esc(f.nome)}"></td><td class="n" data-dif>–</td></tr>`).join('')}</tbody></table>
        <div class="linha-form mt"><div class="field larga"><label for="gObs">Se deu diferença, o motivo</label><input class="input" id="gObs" maxlength="200"></div><button type="button" class="btn primary" id="gFechar">Fechar o caixa</button></div>` : '<div class="empty">Caixa aberto.</div>';
    gav = `<section class="panel s7"><header><div><h2>Gaveta do balcão</h2><p>${esc(Gv.loja)} · aberta por ${esc(Gv.gaveta.aberto_por)} às ${hora(Gv.gaveta.aberto_em)}${Gv.fechada ? ' · fechada' : ''}</p></div>${!Gv.fechada && vende && hoje ? '<span class="acoes-l"><button type="button" class="btn" data-mov="sangria">Sangria</button><button type="button" class="btn" data-mov="despesa">Despesa</button><button type="button" class="btn" data-mov="suprimento">Suprimento</button></span>' : ''}</header>
      <div class="kpis simples gaveta-k">${k.map(([l, v]) => `<div class="kpi"><p class="kpi-label">${l}</p><p class="kpi-value num">${v}</p></div>`).join('')}</div>
      ${Gv.app_cent || Gv.cashback_cent ? `<p class="hint">${Gv.app_cent ? `Pago no app: ${brl(Gv.app_cent)} (não entra na gaveta). ` : ''}${Gv.cashback_cent ? `Cashback usado: ${brl(Gv.cashback_cent)}.` : ''}</p>` : ''}
      ${Gv.movs.length ? `<h3 class="sub-h">Movimentos</h3><div class="table-wrap"><table><thead><tr><th>Hora</th><th>Tipo</th><th class="n">Valor</th><th>Motivo</th><th></th></tr></thead><tbody>${Gv.movs.map((m, i) => `<tr><td class="num">${hora(m.em)}</td><td>${NOME_MOV[m.tipo]}</td><td class="n">${brl(m.valor_cent)}</td><td>${esc(m.motivo)}<span class="sub">${esc(m.usuario)}</span></td><td class="acao"><button type="button" class="btn ghost" data-recibo="${i}">Recibo</button></td></tr>`).join('')}</tbody></table></div>` : ''}
      <h3 class="sub-h">Fechamento por forma de pagamento</h3><div class="table-wrap">${fech}</div></section>`;
  }
  const ac = !loja ? '' : `<section class="panel s5"><header><div><h2>Acerto dos entregadores</h2><p>Troco que saiu mais o dinheiro recebido. Maquininha e Pix só conferem.</p></div></header>${A.entregadores.map((e) => `<div class="acerto" data-ent="${e.entregador_id}">
      <p class="acerto-nome"><b>${esc(e.nome)}</b><span class="cinza">${plural(e.entregues, 'entrega', 'entregas')} de ${e.saidas}${e.naRua ? ` · <span class="neg">${e.naRua} na rua</span>` : ''}</span></p>
      <div class="lista">${[['Troco que levou', e.troco_cent], ['Dinheiro recebido', e.dinheiro_cent], ['Maquininha', e.maquina_cent], ['Pix', e.pix_cent]].map(([n, v]) => `<div class="item"><span>${n}</span><span class="n num">${brl(v)}</span></div>`).join('')}<div class="item total"><span>Tem que devolver</span><span class="n num"><b>${brl(e.esperado_cent)}</b></span></div></div>
      ${e.voltou.length ? `<p class="hint">Voltou: ${e.voltou.map((x) => `${esc(x.ref)} (${esc(x.itens)})`).join('; ')}</p>` : ''}
      ${e.fechado ? `<p class="rodape"><span>Acerto feito por ${esc(e.fechado.usuario)}: devolveu ${brl(e.fechado.informado_cent)}${e.fechado.diferenca_cent ? ` · <b class="neg">${sinal(e.fechado.diferenca_cent / 100, (v) => brl(v * 100))}</b>${e.fechado.obs ? ' · ' + esc(e.fechado.obs) : ''}` : ' · bateu'}</span></p>`
        : e.naRua ? '<p class="hint">O acerto sai quando todas as entregas dele forem marcadas como entregues ou canceladas.</p>'
        : vende && hoje ? `<div class="linha-form"><div class="field"><label for="ai${e.entregador_id}">Devolveu (R$)</label><input class="input curto" id="ai${e.entregador_id}" data-ainf inputmode="decimal" value="${reais(e.esperado_cent)}"></div><div class="field larga"><label for="ao${e.entregador_id}">Se deu diferença, o motivo</label><input class="input" id="ao${e.entregador_id}" data-aobs maxlength="200"></div><button type="button" class="btn primary" data-acerto="${e.entregador_id}">Fechar acerto</button></div>` : ''}</div>`).join('') || vazio('Nenhum entregador saiu nesse dia.')}</section>`;
  tela.innerHTML = titulo(`Caixa de ${diaSemana(dia)}, ${dataBR(dia)}`, 'A gaveta do balcão fecha por forma de pagamento, com sangria, despesa e suprimento com recibo. O entregador acerta o troco e o dinheiro. O Zé e o iFood fecham pelo repasse do app.', `<label class="cinza" for="dia">Dia</label><input class="input" type="date" id="dia" value="${dia}" max="${BASE.hoje}">`) +
    `<div class="grid">${gav}${ac}
    <section class="panel s12"><header><div><h2>Repasse dos apps</h2><p>O que o sistema vendeu no Zé e no iFood contra o que o app repassou</p></div></header>${apps.map((l) => `<h3 class="sub-h">${esc(l.loja)}</h3><div class="table-wrap"><table><thead><tr><th>Canal</th><th class="n">Pedidos</th><th class="n">Sistema</th><th class="n">Entrou</th><th class="n">Diferença</th><th>Motivo</th><th></th></tr></thead><tbody>${l.canais.map((c) => c.fechado
      ? `<tr><td>${c.nome}</td><td class="n">${nf.format(c.pedidos)}</td><td class="n">${brl(c.fechado.sistemaNoFechamento_cent)}</td><td class="n">${brl(c.fechado.informado_cent)}</td><td class="n ${c.fechado.diferenca_cent < 0 ? 'neg' : c.fechado.diferenca_cent > 0 ? 'pos' : 'zero'}">${c.fechado.diferenca_cent ? sinal(c.fechado.diferenca_cent / 100, (v) => brl(v * 100)) : brl(0)}</td><td class="cinza">${esc(c.fechado.obs || '–')}</td><td class="acao"><span class="pill pos">Fechado</span></td></tr>`
      : `<tr data-l="${l.loja_id}" data-c="${c.canal}"><td>${c.nome}</td><td class="n">${nf.format(c.pedidos)}</td><td class="n">${brl(c.sistema_cent)}</td><td class="n">${vende ? `<input class="input curto" name="inf" inputmode="decimal" aria-label="Quanto entrou no ${c.nome}" placeholder="0,00">` : '–'}</td><td class="n" data-dif>–</td><td>${vende ? '<input class="input" name="obs" aria-label="Motivo da diferença" placeholder="Se deu diferença">' : ''}</td><td class="acao">${vende ? '<button type="button" class="btn" data-fechar>Fechar</button>' : '<span class="pill warn">Aberto</span>'}</td></tr>`).join('')}</tbody></table></div>`).join('')}</section></div>`;
  $('#dia').onchange = (e) => { location.hash = '#/caixa?dia=' + e.target.value; };
  const dif = (inp, sis, td) => { const v = centDe(inp.value), d = v - sis; td.textContent = inp.value ? (d ? sinal(d / 100, (x) => brl(x * 100)) : brl(0)) : '–'; td.className = 'n ' + (!inp.value ? '' : d < 0 ? 'neg' : d > 0 ? 'pos' : 'zero'); };
  if ($('#gAbrir')) $('#gAbrir').onclick = async () => { try { await api('/api/gaveta/abrir', { loja, troco: $('#gTroco').value || '0' }); avisar('Caixa aberto.'); abrirTela(); } catch (e) { avisar(e.message, true); } };
  $$('[data-mov]', tela).forEach((b) => { b.onclick = () => { const t = b.dataset.mov; dialogo(`<h2 id="caixaTitulo">${NOME_MOV[t]}</h2><p class="lead">${t === 'sangria' ? 'Dinheiro que sai da gaveta para o cofre ou para o dono.' : t === 'despesa' ? 'Conta paga com o dinheiro da gaveta (gelo, entrega, limpeza).' : 'Dinheiro que entra na gaveta (mais troco).'} Sai um recibo para assinar.</p>
    <div class="linha-form"><div class="field"><label for="mv">Valor (R$)</label><input class="input" id="mv" name="valor" inputmode="decimal" required></div><div class="field larga"><label for="mm">${t === 'despesa' ? 'Com o que foi' : 'Motivo'}</label><input class="input" id="mm" name="motivo" maxlength="120" required></div></div>`,
    async (v) => { const m = await api('/api/gaveta/mov', { loja, tipo: t, valor: v.valor, motivo: v.motivo }); avisar(`${m.nome} de ${brl(m.valor_cent)} lançada.`); recibo(m, m.loja); abrirTela(); }); }; });
  $$('[data-recibo]', tela).forEach((b) => { b.onclick = () => recibo(Gv.movs[b.dataset.recibo], Gv.loja); });
  $$('tr[data-forma]', tela).forEach((tr) => { $('[data-inf]', tr).oninput = (e) => dif(e.target, Number(tr.dataset.sis), $('[data-dif]', tr)); });
  if ($('#gFechar')) $('#gFechar').onclick = async () => {
    const informado = Object.fromEntries($$('tr[data-forma]', tela).map((tr) => [tr.dataset.forma, $('[data-inf]', tr).value || '0']));
    try { const r = await api('/api/gaveta/fechar', { loja, dia, informado, obs: $('#gObs').value }); avisar(r.diferenca_cent ? `Caixa fechado com diferença de ${brl(r.diferenca_cent)}.` : 'Caixa fechado. Bateu certinho.'); abrirTela(); } catch (e) { avisar(e.message, true); }
  };
  $$('[data-acerto]', tela).forEach((b) => { b.onclick = async () => { const box = b.closest('.acerto'); try { const r = await api('/api/acertos', { loja, dia, entregador: Number(b.dataset.acerto), informado: $('[data-ainf]', box).value, obs: $('[data-aobs]', box).value }); avisar(r.diferenca_cent ? `Acerto fechado com diferença de ${brl(r.diferenca_cent)}.` : 'Acerto fechado. Bateu.'); abrirTela(); } catch (e) { avisar(e.message, true); } }; });
  $$('tr[data-c]', tela).forEach((tr) => {
    const c = C.lojas.find((l) => l.loja_id === Number(tr.dataset.l)).canais.find((x) => x.canal === tr.dataset.c), inp = $('[name=inf]', tr);
    if (!inp) return;
    inp.oninput = (e) => dif(e.target, c.sistema_cent, $('[data-dif]', tr));
    $('[data-fechar]', tr).onclick = async () => { try { const r = await api('/api/caixa', { loja: Number(tr.dataset.l), dia, canal: c.canal, informado: inp.value || '0', obs: $('[name=obs]', tr).value }); avisar(r.diferenca_cent ? `Fechado com diferença de ${brl(r.diferenca_cent)}.` : 'Fechado. Bateu certinho.'); abrirTela(); } catch (e) { avisar(e.message, true); } };
  });
};
const MENOS_TXT = '−';

/* ======================================================================= */
/* Quebras: com foto (regra do dono para a equipe) */
TELA.quebras = async (tela) => {
  const Q = EU.papel === 'dono' ? await api('/api/quebras?dias=30') : null;
  const form = `<section class="panel ${Q ? 's5' : 's12'}"><header><h2>Lançar quebra</h2></header><div class="form">
    <div class="field"><label for="ql">Loja</label><select class="input" id="ql" ${EU.papel !== 'dono' ? 'disabled' : ''}>${opcoesLojas(LOJA || EU.loja_id)}</select></div>
    <div class="field"><label for="qp">Produto</label><select class="input" id="qp">${BASE.produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></div>
    <div class="linha-form"><div class="field"><label for="qn">Quantidade</label><input class="input" id="qn" type="number" min="1" value="1"></div><div class="field"><label for="qmo">Motivo</label><select class="input" id="qmo">${BASE.motivos.map((m) => `<option>${m}</option>`).join('')}</select></div></div>
    ${campoFoto()}
    <p class="erro" id="qErro" role="alert"></p><button type="button" class="btn primary" id="qOk">Lançar</button></div></section>`;
  const sub = 'Garrafa quebrada, lata amassada, vencido: lançou, saiu do estoque e entra no custo do mês.' + (BASE.quebraComFoto ? ' A foto é obrigatória: é a prova do que quebrou.' : '');
  if (!Q) tela.innerHTML = titulo('Quebras', sub) + `<div class="grid">${form}</div>`;
  else {
    const max = Math.max(1, ...Q.porMotivo.map((x) => x.valor_cent)), maxL = Math.max(1, ...Q.porLoja.map((x) => x.valor_cent));
    tela.innerHTML = titulo('Quebras', `<b>${brl(Q.total_cent)}</b> perdidos em 30 dias, pelo custo. ${Q.porMotivo[0] ? `O maior motivo é ${esc(Q.porMotivo[0].nome.toLowerCase())}.` : ''} ${Q.total ? `${nf.format(Q.comFoto)} de ${nf.format(Q.total)} com foto.` : ''}`) + `<div class="grid">${form}
      <section class="panel s7"><header><h2>Por motivo</h2><p>últimos 30 dias</p></header><div class="lista">${Q.porMotivo.map((x) => `<div class="item"><span>${esc(x.nome)}</span><span class="n num">${brl(x.valor_cent)}</span><span class="sub barra" aria-hidden="true"><span data-w="${Math.round((x.valor_cent / max) * 100)}"></span></span></div>`).join('')}</div>
        <header class="mt"><h2>Por loja</h2></header><div class="lista">${Q.porLoja.map((x) => `<div class="item"><span>${esc(x.nome)}</span><span class="n num">${brl(x.valor_cent)}</span><span class="sub barra" aria-hidden="true"><span data-w="${Math.round((x.valor_cent / maxL) * 100)}"></span></span></div>`).join('')}</div></section>
      <section class="panel s12"><header><h2>Lançamentos</h2></header><div class="table-wrap"><table><thead><tr><th>Quando</th><th>Loja</th><th>Produto</th><th>Motivo</th><th class="n">Qtd</th><th class="n">Custo</th><th>Foto</th></tr></thead><tbody>${Q.linhas.slice(0, 30).map((x) => `<tr><td class="num">${quando(x.criado_em)}</td><td>${esc(x.loja)}</td><td>${esc(x.nome)}</td><td>${esc(x.motivo)}</td><td class="n">${nf.format(Math.abs(x.qtd))}</td><td class="n">${brl(x.valor_cent)}</td><td class="acao">${x.foto ? `<button type="button" class="btn ghost" data-foto="${esc(x.ref)}">Ver foto</button>` : '<span class="zero">sem foto</span>'}</td></tr>`).join('')}</tbody></table></div></section></div>`;
    $$('.barra span[data-w]', tela).forEach((s) => { s.style.width = s.dataset.w + '%'; });
    $$('[data-foto]', tela).forEach((b) => { b.onclick = async () => { try { const r = await api('/api/quebras/foto?ref=' + encodeURIComponent(b.dataset.foto)); janela(`<h2 id="caixaTitulo">Foto da quebra</h2><img class="foto-grande" src="${esc(r.src)}" alt="Foto do que quebrou">`); } catch (e) { avisar(e.message, true); } }; });
  }
  $('#qOk').onclick = async () => {
    $('#qErro').textContent = '';
    try {
      const foto = await fotoComprimida($('#qf').files[0]);
      if (BASE.quebraComFoto && !foto) throw new Error('Tire a foto do que quebrou: é a regra da loja.');
      const r = await api('/api/quebras', { loja: Number($('#ql').value), produto_id: Number($('#qp').value), qtd: Number($('#qn').value), motivo: $('#qmo').value, foto: foto || undefined });
      avisar(`Quebra lançada: ${brl(r.valor_cent)}.`); abrirTela();
    } catch (e) { $('#qErro').textContent = e.message; }
  };
};

/* ======================================================================= */
/* Zé Delivery: margem com o preço do Zé (vale ativar ou desativar), os códigos de cada produto e os indicadores da semana */
const SIT_ZE = { desativar: '<span class="pill neg">Vale desativar</span>', ativar: '<span class="pill pos">Vale ativar</span>', sem_preco: '<span class="pill warn">Sem preço do Zé</span>', ok: '<span class="pill">Ativo</span>', deixar: '<span class="pill">Desligado</span>' };
TELA.ze = async (tela) => {
  const q = qs(), dono = EU.papel === 'dono', lista = [['margem', 'Margem no Zé'], ['codigos', 'Códigos'], ['indicadores', 'Indicadores da semana'], ...(dono ? [['ajustes', 'Ajustes do Zé']] : [])];
  const aba = lista.some((x) => x[0] === q.get('aba')) ? q.get('aba') : 'margem';
  const seuZe = BASE.seuZe ? `<a class="btn" href="${esc(BASE.seuZe)}" target="_blank" rel="noopener">Abrir o Seu Zé</a>` : dono ? '<a class="btn" href="#/ze?aba=ajustes">Ligar o botão do Seu Zé</a>' : '';
  const topo = (sub, acoes = '') => titulo('Zé Delivery', sub, acoes + seuZe) + abas(lista, aba);
  if (aba === 'margem') {
    const Z = await api(comLoja('/api/ze')), M = Z.margem, filtro = q.get('f') || '';
    tela.innerHTML = topo(`${esc(nomeLoja(Z.loja))}${!LOJA && dono ? ' (escolha a loja no topo para ver outra)' : ''} · taxa do Zé ${nf1.format(M.taxa)}% · margem mínima ${M.margemMin ? nf1.format(M.margemMin) + '%' : 'não definida'}. <b>${M.desativar}</b> ${M.desativar === 1 ? 'produto vale' : 'produtos valem'} desativar e <b>${M.ativar}</b> vale${M.ativar === 1 ? '' : 'm'} ativar.`) + `
      <div class="filtros"><div class="segmented" id="zf" role="group" aria-label="Filtro">${[['', 'Todos'], ['desativar', 'Vale desativar'], ['ativar', 'Vale ativar'], ['ok', 'Ativos'], ['deixar', 'Desligados'], ['sem_preco', 'Sem preço']].map(([k, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === filtro}">${n}</button>`).join('')}</div></div>
      <div class="table-wrap"><table><thead><tr><th>Produto</th><th>Situação</th><th class="n">Preço no Zé</th><th class="n">Custo</th><th class="n">Sobra por un</th><th class="n">Margem no Zé</th><th class="n">No Zé por semana</th><th></th></tr></thead><tbody>
      ${M.linhas.filter((x) => !filtro || x.situacao === filtro).map((x) => `<tr><td>${esc(x.nome)}<span class="sub">${esc(x.categoria)} · ${plural(x.codigos, 'código', 'códigos')}</span></td><td>${SIT_ZE[x.situacao] || ''}</td><td class="n">${x.preco_ze_cent ? brl(x.preco_ze_cent) : '–'}${x.preco_ze_cent && x.preco_ze_cent !== x.preco_loja_cent ? `<span class="sub">loja ${brl(x.preco_loja_cent)}</span>` : ''}</td><td class="n">${brl(x.custo_cent)}</td><td class="n ${x.lucro_cent < 0 ? 'neg' : ''}">${x.lucro_cent != null ? brl(x.lucro_cent) : '–'}</td><td class="n ${x.margem != null && x.margem * 100 < M.margemMin ? 'neg' : ''}">${x.margem != null ? pct(x.margem) : '–'}${x.margem_balcao != null ? `<span class="sub">balcão ${pct(x.margem_balcao)}</span>` : ''}</td><td class="n">${nf.format(x.semana_ze)} un${x.lucroSemana_cent != null ? `<span class="sub">${brl0(x.lucroSemana_cent)} de lucro</span>` : ''}</td>
        <td class="acao"><button type="button" class="btn ${['desativar', 'ativar'].includes(x.situacao) ? '' : 'ghost'}" data-at="${x.produto_id}" data-v="${x.ativo ? 0 : 1}">${x.ativo ? 'Desligar no Zé' : 'Ligar no Zé'}</button></td></tr>`).join('') || vazio('Nada com esse filtro.', 8)}</tbody></table></div>
      <p class="hint mt">Sobra por un = preço do Zé ${MENOS_TXT} custo ${MENOS_TXT} taxa do Zé. Ligar ou desligar aqui muda o Giro (disponibilidade e aviso). No app do Zé, mude também no Seu Zé.</p>`;
    $('#zf').onclick = (e) => { const b = e.target.closest('[data-f]'); if (b) location.hash = '#/ze?' + new URLSearchParams({ aba, f: b.dataset.f }); };
    $$('[data-at]', tela).forEach((b) => { b.onclick = async () => { try { await api('/api/ze/ativar', { produto_id: Number(b.dataset.at), ativo: b.dataset.v === '1', loja: Z.loja }); avisar(b.dataset.v === '1' ? 'Produto ligado no Zé desta loja. Ligue no Seu Zé também.' : 'Produto desligado no Zé desta loja. Desligue no Seu Zé também.'); abrirTela(); } catch (e) { avisar(e.message, true); } }; });
  }
  if (aba === 'codigos') {
    const Z = await api(comLoja('/api/ze')), cods = Z.codigos.map((c) => ({ ...c, nome: prod(c.produto_id)?.nome || 'Produto ' + c.produto_id }));
    const form = (c = {}) => dialogo(`<h2 id="caixaTitulo">${c.id ? 'Editar código' : 'Ligar código do Zé'}</h2><p class="lead">Um produto pode ter mais de um código no Zé (a promoção costuma vir com outro). O pedido que chega com esse código vira esse produto.</p>
      <div class="linha-form"><div class="field"><label for="zc">Código no Zé</label><input class="input" id="zc" name="codigo" value="${esc(c.codigo || '')}" required maxlength="40"></div><div class="field larga"><label for="zp">Produto do Giro</label><select class="input" id="zp" name="produto_id" required><option value="">Escolha</option>${BASE.produtos.map((p) => `<option value="${p.id}" ${p.id === c.produto_id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div></div>
      <div class="linha-form"><div class="field"><label for="zl">Vale em</label><select class="input" id="zl" name="loja">${dono ? `<option value="0" ${!c.loja_id ? 'selected' : ''}>As 3 lojas</option>` : ''}${opcoesLojas(c.loja_id || (dono ? null : EU.loja_id))}</select></div><div class="field"><label for="zpr">Preço no Zé (R$, se for diferente da loja)</label><input class="input" id="zpr" name="preco" inputmode="decimal" value="${c.preco_cent ? reais(c.preco_cent) : ''}"></div></div>
      <label class="chk"><input type="checkbox" name="promo" ${c.promo ? 'checked' : ''}> É o código da promoção</label>${c.id ? `<label class="chk"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Ativo</label>` : ''}`,
    async (v) => { const r = await api('/api/ze/codigo', { ...v, id: c.id, produto_id: Number(v.produto_id), loja: Number(v.loja) || 0, promo: !!v.promo, ...(c.id ? { ativo: !!v.ativo } : {}) }); avisar(r.ligados ? `Código ligado. ${plural(r.ligados, 'item de pedido parado foi ligado', 'itens de pedidos parados foram ligados')}.` : 'Código salvo.'); abrirTela(); });
    tela.innerHTML = topo(`${plural(cods.length, 'código ligado', 'códigos ligados')} a ${plural(new Set(cods.map((c) => c.produto_id)).size, 'produto', 'produtos')}. Pedido do Zé com código novo para na tela de Pedidos até alguém ligar o código.`, '<button type="button" class="btn primary" id="novoCod">Ligar código</button>') + `
      <div class="filtros"><input class="input busca" id="zb" placeholder="Buscar produto ou código" aria-label="Buscar"><span class="conta" id="zconta"></span></div>
      <div class="table-wrap"><table><thead><tr><th>Produto</th><th>Código no Zé</th><th>Vale em</th><th class="n">Preço no Zé</th><th>Tipo</th><th>Último pedido</th><th>Situação</th><th></th></tr></thead><tbody id="ztb"></tbody></table></div>`;
    const desenhar = () => {
      const b = $('#zb').value.trim().toLowerCase(), L = cods.filter((c) => !b || c.nome.toLowerCase().includes(b) || String(c.codigo).toLowerCase().includes(b)).sort((a, z) => a.nome.localeCompare(z.nome, 'pt-BR'));
      $('#zconta').textContent = plural(L.length, 'código', 'códigos');
      $('#ztb').innerHTML = L.map((c) => `<tr><td>${esc(c.nome)}</td><td class="num">${esc(c.codigo)}</td><td>${c.loja_id ? esc(c.loja) : 'As 3 lojas'}</td><td class="n">${c.preco_cent ? brl(c.preco_cent) : '<span class="cinza">o da loja</span>'}</td><td>${c.promo ? '<span class="pill warn">Promoção</span>' : 'Normal'}</td><td class="num">${c.visto_em ? quando(c.visto_em) : '<span class="zero">nunca</span>'}</td><td>${c.ativo ? '<span class="pill pos">Ativo</span>' : '<span class="pill">Desligado</span>'}</td><td class="acao"><button type="button" class="btn ghost" data-ed="${c.id}">Editar</button></td></tr>`).join('') || vazio('Nenhum código com essa busca.', 8);
    };
    $('#zb').oninput = desenhar; desenhar();
    $('#novoCod').onclick = () => form();
    $('#ztb').onclick = (e) => { const b = e.target.closest('[data-ed]'); if (b) form(cods.find((c) => c.id === Number(b.dataset.ed))); };
  }
  if (aba === 'indicadores') {
    const sem = q.get('semana') || '';
    const I = await api(comLoja('/api/ze/indicadores' + (sem ? '?semana=' + sem : '')));
    const prox = diaMais(I.semana, 7), podeProx = prox <= BASE.hoje;
    const ganho = I.lojas.reduce((s, l) => s + l.ganho_cent, 0), poss = I.lojas.reduce((s, l) => s + l.possivel_cent, 0);
    tela.innerHTML = topo(`Semana de ${dataBR(I.semana)} a ${dataBR(I.ate)}. Cada indicador batido vale ${brl(I.valor_cent)} por pedido entregue: <b>${brl(ganho)}</b> de ${brl(poss)} possíveis${LOJA ? '' : ' nas 3 lojas'}.`,
      `<a class="btn" href="#/ze?${new URLSearchParams({ aba, semana: diaMais(I.semana, -7) })}">Semana anterior</a>${podeProx ? `<a class="btn" href="#/ze?${new URLSearchParams({ aba, semana: prox })}">Próxima semana</a>` : ''}`) + `
      <div class="grid">${I.lojas.map((l) => { const maxH = Math.max(1, ...l.historico.map((h) => h.possivel_cent), l.possivel_cent); return `<section class="panel ${I.lojas.length > 1 ? 's4' : 's12'} indicadores"><header><div><h2>${esc(l.loja)}</h2><p>${plural(l.pedidos, 'pedido entregue', 'pedidos entregues')} de ${l.chegaram} que chegaram</p></div><span class="meta num"><b>${brl(l.ganho_cent)}</b> de ${brl(l.possivel_cent)}</span></header>
        <div class="lista">${l.indicadores.map((x) => `<div class="item"><span>${esc(x.nome)}</span><span class="n num">${x.valor == null ? '–' : pct(x.valor)}<small>${x.meta == null ? 'sem meta' : 'meta ' + nf.format(x.meta) + '%'}</small></span><span class="sub">${x.bateu === true ? '<span class="pill pos">Bateu</span>' : x.bateu === false ? '<span class="pill neg">Não bateu</span>' : '<span class="pill">Sem meta</span>'} ${esc(x.como)}</span></div>`).join('')}</div>
        <h3 class="sub-h">Semanas anteriores</h3><div class="lista">${l.historico.map((h) => `<div class="item"><span>${dataBR(h.semana)}</span><span class="n num">${brl(h.ganho_cent)}<small>${h.batidos} de 5</small></span><span class="sub barra" aria-hidden="true"><span data-w="${Math.round((h.ganho_cent / maxH) * 100)}"></span></span></div>`).join('')}</div>
        ${l.perdido_cent ? `<p class="rodape"><span>Ficou na mesa: <b class="neg">${brl(l.perdido_cent)}</b> nos indicadores que não bateram.</span></p>` : ''}</section>`; }).join('')}</div>
      <p class="hint mt">Disponibilidade e portfólio o Giro mede sozinho: produto ligado no Zé, com estoque dentro da validade, no horário combinado. Aceitação, liberação e entrega saem dos pedidos. O valor final é o que a Ambev paga.${I.lojas.some((l) => l.semMeta) && dono ? ' Coloque as metas que faltam em Ajustes do Zé.' : ''}</p>`;
    $$('.barra span[data-w]', tela).forEach((s) => { s.style.width = s.dataset.w + '%'; });
  }
  if (aba === 'ajustes') {
    const CF = await api('/api/config'), z = CF.ze, port = new Set(z.portfolio || []), m = z.metas || {};
    tela.innerHTML = topo('Vale para as 3 lojas. Mudou, já vale na margem, nos avisos e nos indicadores.') + `<form class="grid" id="fz">
      <section class="panel s6"><header><h2>Margem e faturamento</h2></header><div class="form">
        <div class="field"><label for="zm">Margem mínima no Zé (%)</label><input class="input" id="zm" name="margemMin" inputmode="decimal" value="${String(z.margemMin ?? 0).replace('.', ',')}"><p class="hint">Abaixo disso o Giro avisa "vale desativar". Custo subiu na nota, ele confere na hora.</p></div>
        <label class="chk"><input type="checkbox" name="faturarSozinho" ${z.faturarSozinho ? 'checked' : ''}> Pedido aceito no Seu Zé vira venda sozinho (quando o Zé liberar o aviso de aceite)</label>
        <div class="field"><label>Onde aceitar o pedido do Zé</label><select class="input" name="aceite"><option value="seu_ze" ${CF.aceite?.ze !== 'giro' ? 'selected' : ''}>No Seu Zé e confirmar no Giro</option><option value="giro" ${CF.aceite?.ze === 'giro' ? 'selected' : ''}>Direto no Giro</option></select></div>
        <div class="field"><label for="zu">Endereço do Seu Zé (o botão "Abrir o Seu Zé")</label><input class="input" id="zu" name="seuZeUrl" value="${esc(z.seuZeUrl || '')}" placeholder="https://..." maxlength="200"><p class="hint">Copie da barra do navegador quando o Seu Zé estiver aberto. Precisa começar com https://.</p></div>
      </div></section>
      <section class="panel s6"><header><h2>Indicadores da Ambev</h2></header><div class="form">
        <div class="linha-form"><div class="field"><label for="zv">Valor por indicador, por pedido (R$)</label><input class="input" id="zv" name="valorIndicador" inputmode="decimal" value="${reais(z.valorIndicador_cent)}"></div><div class="field"><label for="zh1">Horário: de</label><input class="input" id="zh1" name="hde" type="number" min="0" max="23" value="${z.horario?.de ?? 10}"></div><div class="field"><label for="zh2">até</label><input class="input" id="zh2" name="hate" type="number" min="0" max="23" value="${z.horario?.ate ?? 23}"></div></div>
        <div class="linha-form">${[['disponibilidade', 'Disponibilidade'], ['aceitacao', 'Aceitação'], ['portfolio', 'Portfólio'], ['liberacao', 'Liberação'], ['entrega', 'Entrega']].map(([k, n]) => `<div class="field"><label for="zmeta-${k}">${n} (%)</label><input class="input" id="zmeta-${k}" name="meta-${k}" inputmode="decimal" value="${m[k] ?? ''}" placeholder="sem meta"></div>`).join('')}</div>
        <p class="hint">Coloque as metas que a Ambev passou. Em branco, o indicador aparece sem meta.</p>
      </div></section>
      <section class="panel s12"><header><div><h2>Portfólio ideal da Ambev</h2><p>Marque os produtos que a Ambev cobra no portfólio. O Giro mede se estão ligados no Zé e com estoque.</p></div><span class="meta" id="zpc"></span></header>
        <div class="filtros"><input class="input busca" id="zpb" placeholder="Buscar produto" aria-label="Buscar produto"></div>
        <div class="portfolio" id="zport">${CF.produtos.map((p) => `<label class="chk" data-n="${esc(p.nome.toLowerCase())}"><input type="checkbox" name="port" value="${p.id}" ${port.has(p.id) ? 'checked' : ''}> ${esc(p.nome)}</label>`).join('')}</div></section>
      <div class="s12"><p class="erro" id="zErro" role="alert"></p><button class="btn primary grande" type="submit">Salvar os ajustes do Zé</button></div></form>`;
    const conta = () => { $('#zpc').textContent = `${$$('#zport input:checked').length} no portfólio`; };
    $('#zport').onchange = conta; conta();
    $('#zpb').oninput = (e) => { const b = e.target.value.trim().toLowerCase(); $$('#zport [data-n]').forEach((l) => { l.hidden = !!b && !l.dataset.n.includes(b); }); };
    $('#fz').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
      try {
        await api('/api/config/ze', { margemMin: v.margemMin, seuZeUrl: v.seuZeUrl, valorIndicador: v.valorIndicador, faturarSozinho: !!v.faturarSozinho, aceite: v.aceite, horario: { de: Number(v.hde), ate: Number(v.hate) },
          metas: Object.fromEntries(['disponibilidade', 'aceitacao', 'portfolio', 'liberacao', 'entrega'].map((k) => [k, v['meta-' + k]])), portfolio: $$('#zport input:checked').map((i) => Number(i.value)) });
        await recarregarBase(); avisar('Ajustes do Zé salvos.'); $('#zErro').textContent = '';
      } catch (er) { $('#zErro').textContent = er.message; }
    };
  }
  ligarAbas(tela, 'ze');
};

/* ======================================================================= */
/* Compras e notas: entrada por XML, chave, foto, texto, e-mail ou à mão; ordem de compra com o preço combinado; fornecedores */
TELA.compras = async (tela) => {
  const q = qs(), lista = [['notas', 'Notas e entrada'], ['ordens', 'Ordens de compra'], ['fornecedores', 'Fornecedores']];
  const aba = lista.some((x) => x[0] === q.get('aba')) ? q.get('aba') : 'notas';
  const F = await api('/api/fornecedores');
  if (aba === 'notas') {
    const [N, compras, O] = await Promise.all([api(comLoja('/api/notas')), api('/api/compras'), api(comLoja('/api/ordens?status=abertas'))]);
    tela.innerHTML = titulo('Compras e notas', `${esc(nomeLoja(LOJA))} · ${plural(N.notas.length, 'nota esperando entrada', 'notas esperando entrada')} · ${plural(O.length, 'ordem de compra aberta', 'ordens de compra abertas')}. O Giro converte fardo e dúzia em unidade e lembra a conversão de cada fornecedor.`) + abas(lista, aba) + `
      <div id="editor"></div>
      <div class="grid">
        <section class="panel s7"><header><div><h2>Dar entrada na nota</h2><p>Escolha como a nota chegou</p></div></header><div class="jeitos">
          <div class="jeito"><h3>Arquivo XML</h3><p>O XML que o fornecedor manda por e-mail.</p><label class="btn" for="nxml">Escolher o XML</label><input id="nxml" type="file" accept=".xml,text/xml,application/xml" hidden></div>
          <div class="jeito"><h3>Chave de acesso</h3><p>Os 44 números do DANFE, digitados ou pela câmera.</p><div class="com-botao"><input class="input" id="nchave" inputmode="numeric" maxlength="60" placeholder="44 números" autocomplete="off"><button type="button" class="btn" id="nchaveCam">Câmera</button></div><button type="button" class="btn mt-s" id="nchaveOk">Buscar a nota</button></div>
          <div class="jeito"><h3>Foto da nota</h3><p>${N.foto ? 'Foto do DANFE inteiro, bem reto. O Giro lê os itens e você confere.' : 'Desligada: falta ligar a leitura de foto no computador do Giro.'}</p>${N.foto ? '<label class="btn" for="nfoto">Tirar a foto</label><input id="nfoto" type="file" accept="image/*" capture="environment" hidden>' : ''}</div>
          <div class="jeito"><h3>Texto</h3><p>Uma linha por produto: "2 fardos Skol lata 350 67,20".</p><textarea class="input" id="ntexto" rows="3" aria-label="Texto da nota"></textarea><button type="button" class="btn mt-s" id="ntextoOk">Ler o texto</button></div>
          <div class="jeito"><h3>E-mail</h3><p>${N.email.configurado ? `Lê sozinho a caixa ${esc(N.email.usuario)} a cada 10 minutos. Só lê: nada é apagado nem marcado como lido.` : 'Desligado: falta ligar o e-mail das notas no computador do Giro.'}</p>${N.email.configurado ? '<button type="button" class="btn" id="nemail">Buscar agora</button>' : ''}</div>
          <div class="jeito"><h3>À mão</h3><p>Nota de papel ou sem nota: produto por produto.</p><button type="button" class="btn" id="nmao">Lançar à mão</button></div>
        </div></section>
        <section class="panel s5"><header><div><h2>Notas esperando entrada</h2><p>Chegaram pelo e-mail ou pelo XML</p></div></header><div class="lista">${N.notas.map((n) => `<div class="item"><span>${esc(n.fornecedor || 'Fornecedor')} · nota ${esc(n.numero || '')}</span><span class="n num">${brl(n.total_cent)}<small>${dataBR(n.emitida_em)}</small></span><span class="sub">${esc(n.loja || 'loja a escolher')} · chegou por ${n.origem === 'email' ? 'e-mail' : esc(n.origem)} · <button type="button" class="card-link" data-nota="${n.id}">Dar entrada</button></span></div>`).join('') || vazio('Nenhuma nota esperando.')}</div>
          <header class="mt"><h2>Últimas entradas</h2></header><div class="lista">${compras.slice(0, 8).map((c) => `<div class="item"><span>${esc(c.fornecedor_nome || c.fornecedor)}</span><span class="n num">${brl(c.total_cent)}</span><span class="sub">${esc(c.loja)} · nota ${esc(c.nota || '–')} · ${dataBR(c.criado_em)}${c.divergencias ? ' · <span class="neg">diferente da ordem</span>' : ''}</span></div>`).join('') || vazio('Nenhuma entrada ainda.')}</div></section>
      </div>`;
    const editor = (X) => {
      const box = $('#editor'), fid0 = X.fornecedor?.id || '';
      const L = (X.linhas || []).map((x) => ({ ...x, data: '' }));
      const nova = () => ({ descricao: '', produto_id: null, qtd: 1, fator: 1, custo_cent: null, data: '' });
      if (!L.length) L.push(nova());
      box.innerHTML = `<section class="panel editor-nota mb"><header><div><h2>Conferir e dar entrada</h2><p>${X.aviso ? esc(X.aviso) : 'Confira se cada linha virou o produto certo e a quantidade em unidades. O que o Giro já aprendeu deste fornecedor vem certo.'}</p></div><button type="button" class="btn ghost" id="edFechar">Fechar</button></header>
        <div class="linha-form">
          ${EU.papel === 'dono' ? `<div class="field"><label for="edLoja">Loja</label><select class="input" id="edLoja">${opcoesLojas(X.nota?.loja_id || LOJA || BASE.lojas[0].id)}</select></div>` : ''}
          <div class="field"><label for="edForn">Fornecedor</label><select class="input" id="edForn"><option value="">Escolha</option>${F.map((f) => `<option value="${f.id}" ${f.id === fid0 ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}<option value="novo" ${!fid0 && (X.nota?.fornecedor || X.lido?.fornecedor) ? 'selected' : ''}>Outro (escrever o nome)</option></select></div>
          <div class="field" id="edNovoC"><label for="edNovo">Nome do fornecedor</label><input class="input" id="edNovo" maxlength="60" value="${esc(!fid0 ? X.nota?.fornecedor || X.lido?.fornecedor || '' : '')}"></div>
          <div class="field"><label for="edNum">Número da nota</label><input class="input" id="edNum" value="${esc(X.nota?.numero || X.chave?.numero || X.lido?.numero || '')}" maxlength="20"></div>
          <div class="field"><label for="edOrdem">Ordem de compra</label><select class="input" id="edOrdem"></select></div>
        </div>
        <div class="table-wrap mt"><table class="tab-nota"><thead><tr><th>Na nota</th><th>Produto no Giro</th><th class="n">Unidades</th><th class="n">Custo de cada</th><th>Validade</th><th></th></tr></thead><tbody id="edL"></tbody></table></div>
        <div class="linha-form mt"><button type="button" class="btn" id="edMais">Mais uma linha</button><span class="cinza" id="edTot"></span></div>
        <div id="edConf"></div><p class="erro" id="edErro" role="alert"></p>
        <div class="linha-form"><button type="button" class="btn" id="edConferir">Conferir com a ordem</button><button type="button" class="btn primary grande" id="edLancar">Dar entrada</button></div></section>`;
      const linha = (x, i) => { const p = prod(x.produto_id); return `<tr data-i="${i}"><td>${x.descricao ? esc(x.descricao) : '<span class="cinza">à mão</span>'}${x.qtd_nota ? `<span class="sub">${nf.format(x.qtd_nota)} ${esc(String(x.unidade_nota || '').toLowerCase())}${x.fator > 1 ? ` × ${x.fator} = ${nf.format(x.qtd)} un` : ''}${x.como ? ' · achado por ' + esc(x.como) : ''}</span>` : ''}${x.alerta ? `<span class="sub neg">${esc(x.alerta)}</span>` : ''}</td>
        <td><select class="input" data-k="produto_id" aria-label="Produto"><option value="">Escolha o produto</option>${BASE.produtos.map((o) => `<option value="${o.id}" ${o.id === x.produto_id ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></td>
        <td class="n"><input class="input curto" data-k="qtd" type="number" min="0" value="${x.qtd || ''}" aria-label="Unidades"></td>
        <td class="n"><input class="input curto" data-k="custo" inputmode="decimal" value="${x.custo_cent != null ? reais(x.custo_cent) : ''}" aria-label="Custo de cada"></td>
        <td><input class="input" data-k="data" type="date" value="${esc(x.data || '')}" ${p && !p.validade ? 'disabled' : ''} aria-label="Validade"></td>
        <td class="acao"><button type="button" class="btn ghost" data-tirar="${i}">Tirar</button></td></tr>`; };
      const ler = () => $$('#edL tr').forEach((tr) => { const x = L[tr.dataset.i]; x.produto_id = Number($('[data-k=produto_id]', tr).value) || null; x.qtd = Number($('[data-k=qtd]', tr).value) || 0; const c = $('[data-k=custo]', tr).value; x.custo_cent = c ? centDe(c) : null; x.data = $('[data-k=data]', tr).value; });
      const somar = () => { ler(); const t = L.reduce((s, x) => s + x.qtd * (x.custo_cent || 0), 0); $('#edTot').textContent = `Total: ${brl(t)}${X.nota?.total_cent ? ` · na nota: ${brl(X.nota.total_cent)}` : ''}`; };
      const desenhar = () => { $('#edL').innerHTML = L.map(linha).join(''); somar(); };
      const ordens = () => { const fid = $('#edForn').value, os = O.filter((o) => fid && fid !== 'novo' && o.fornecedor_id === Number(fid)); $('#edOrdem').innerHTML = '<option value="">Sem ordem</option>' + os.map((o) => `<option value="${o.id}" ${o.id === X.ordem_id ? 'selected' : ''}>Nº ${o.id} · ${esc(o.loja)} · ${brl(o.total_cent)}</option>`).join(''); $('#edNovoC').hidden = fid !== 'novo'; };
      $('#edForn').onchange = ordens; ordens(); desenhar();
      $('#edL').onchange = (e) => { if (e.target.dataset.k === 'produto_id') { const p = prod(e.target.value), d = $('[data-k=data]', e.target.closest('tr')); d.disabled = !!p && !p.validade; } somar(); };
      $('#edL').oninput = somar;
      $('#edL').onclick = (e) => { const b = e.target.closest('[data-tirar]'); if (!b) return; ler(); L.splice(Number(b.dataset.tirar), 1); if (!L.length) L.push(nova()); desenhar(); };
      $('#edMais').onclick = () => { ler(); L.push(nova()); desenhar(); };
      $('#edFechar').onclick = () => { box.innerHTML = ''; };
      const linhasEnvio = () => { ler(); return L.filter((x) => x.qtd > 0).map((x) => ({ produto_id: x.produto_id, qtd: x.qtd, custo_cent: x.custo_cent, validade: x.data || undefined, codigo: x.codigo, fator: x.fator, descricao: x.descricao })); };
      $('#edConferir').onclick = async () => {
        const oid = Number($('#edOrdem').value); if (!oid) { avisar('Escolha a ordem de compra deste fornecedor.', true); return; }
        try { const c = await api(`/api/ordens/${oid}/conferir`, { linhas: linhasEnvio().filter((x) => x.produto_id) }); $('#edConf').innerHTML = conferenciaHtml(c); } catch (e) { avisar(e.message, true); }
      };
      $('#edLancar').onclick = async () => {
        $('#edErro').textContent = ''; const fs = $('#edForn').value;
        try {
          const r = await api('/api/notas/lancar', { loja: $('#edLoja') ? Number($('#edLoja').value) : undefined, fornecedor_id: fs && fs !== 'novo' ? Number(fs) : null, fornecedor: fs === 'novo' ? $('#edNovo').value : undefined, nota: $('#edNum').value,
            chave: X.nota?.chave || X.chave?.chave || undefined, nota_id: X.nota?.id || undefined, ordem_id: Number($('#edOrdem').value) || undefined, linhas: linhasEnvio() });
          avisar(`Entrada lançada: ${brl(r.total_cent)}. O estoque já subiu.${r.conferencia?.problemas ? ` Veio diferente da ordem em ${plural(r.conferencia.problemas, 'item', 'itens')}: ficou um aviso.` : ''}`);
          await recarregarBase(); abrirTela();
        } catch (e) { $('#edErro').textContent = e.message; }
      };
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const tentar = (fn) => async (...a) => { try { await fn(...a); } catch (e) { avisar(e.message, true); } };
    $('#nxml').onchange = tentar(async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const r = await api('/api/notas/xml', { xml: await f.text(), loja: lojaAtual() || undefined }); if (r.lancada) return avisar(`A nota ${r.numero} de ${r.fornecedor} já teve entrada.`, true); editor({ ...r, aviso: r.repetida ? 'Essa nota já estava no Giro esperando entrada. Confira e dê entrada.' : null }); });
    const porChave = tentar(async () => { const ch = $('#nchave').value.replace(/\D/g, ''); const r = await api('/api/notas/chave', { chave: ch }); editor(r.aguardando ? { chave: r.chave, fornecedor: r.fornecedor, aviso: r.aviso, linhas: [] } : r); });
    $('#nchaveOk').onclick = porChave;
    $('#nchave').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); porChave(); } };
    $('#nchaveCam').onclick = async () => { const c = await escanear('Ler o código de barras do DANFE'); if (c) { $('#nchave').value = c; porChave(); } };
    if ($('#nfoto')) $('#nfoto').onchange = tentar(async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; avisar('Lendo a foto da nota. Leva alguns segundos.'); const img = await fotoComprimida(f, 1600, 0.85); const r = await api('/api/notas/foto', { b64: img.split(',')[1], mime: 'image/jpeg' }); editor({ fornecedor: r.fornecedor, lido: r.lido, linhas: r.linhas, aviso: `Lido da foto${r.lido.fornecedor ? ': ' + r.lido.fornecedor : ''}${r.lido.numero ? ', nota ' + r.lido.numero : ''}. Confira cada linha com a nota na mão: foto pode errar.` }); });
    $('#ntextoOk').onclick = tentar(async () => { const r = await api('/api/notas/texto', { texto: $('#ntexto').value }); editor({ linhas: r.linhas, aviso: 'Lido do texto. Escolha o fornecedor e confira cada linha.' }); });
    if ($('#nemail')) $('#nemail').onclick = tentar(async (e) => { e.target.disabled = true; try { const r = await api('/api/notas/email', {}); avisar(r.configurado === false ? 'O e-mail das notas não está ligado.' : `${plural(r.lidas || 0, 'e-mail lido', 'e-mails lidos')}, ${plural(r.notas || 0, 'nota nova', 'notas novas')}.${r.erros?.length ? ' Com erro: ' + r.erros.slice(0, 2).join('; ') : ''}`, !!r.erros?.length); if (r.notas) abrirTela(); } finally { e.target.disabled = false; } });
    $('#nmao').onclick = () => editor({ linhas: [] });
    $$('[data-nota]', tela).forEach((b) => { b.onclick = tentar(async () => editor(await api('/api/notas/' + b.dataset.nota))); });
    if (q.get('nota')) tentar(async () => editor(await api('/api/notas/' + Number(q.get('nota')))))();
  }
  if (aba === 'ordens') {
    const O = await api(comLoja('/api/ordens'));
    const SIT = { aberta: '<span class="pill">Aberta</span>', enviada: '<span class="pill warn">Enviada</span>', recebida: '<span class="pill pos">Recebida</span>', cancelada: '<span class="pill neg">Cancelada</span>' };
    tela.innerHTML = titulo('Compras e notas', 'A ordem guarda o preço combinado com o fornecedor. Quando a nota chega, o Giro confere o que veio e o preço, e avisa o que vier diferente.', '<button type="button" class="btn primary" id="novaOrdem">Nova ordem de compra</button>') + abas(lista, aba) + `
      <div class="table-wrap"><table><thead><tr><th>Nº</th><th>Fornecedor</th><th>Loja</th><th class="n">Itens</th><th class="n">Total combinado</th><th>Situação</th><th>Feita</th><th></th></tr></thead><tbody>
      ${O.map((o) => `<tr><td class="num">${o.id}</td><td>${esc(o.fornecedor)}${o.fone ? '' : '<span class="sub">sem WhatsApp no cadastro</span>'}</td><td>${esc(o.loja)}</td><td class="n">${nf.format(o.itens)}</td><td class="n">${brl(o.total_cent)}</td><td>${SIT[o.status] || esc(o.status)}</td><td class="num">${quando(o.criado_em)}<span class="sub">${esc(o.usuario || '')}</span></td>
        <td class="acao"><button type="button" class="btn ghost" data-ver="${o.id}">Ver</button>${['aberta', 'enviada'].includes(o.status) ? `<button type="button" class="btn ghost" data-mandar="${o.id}">Mandar ao fornecedor</button><button type="button" class="btn ghost" data-cancelar="${o.id}">Cancelar</button>` : ''}</td></tr>`).join('') || vazio('Nenhuma ordem de compra ainda.', 8)}</tbody></table></div>`;
    const mandar = async (id) => {
      const r = await api(`/api/ordens/${id}/enviar`, {});
      janela(`<h2 id="caixaTitulo">Mandar a ordem nº ${id}</h2><p class="lead">${r.link ? 'Abre o WhatsApp do fornecedor com o texto pronto. Confira e envie por lá.' : 'O fornecedor está sem WhatsApp no cadastro: copie o texto e mande por onde costuma mandar.'}</p><pre class="texto-ordem">${esc(r.texto)}</pre>
        <div class="linha-form">${r.link ? `<a class="btn primary" href="${esc(r.link)}" target="_blank" rel="noopener">Abrir no WhatsApp</a>` : ''}<button type="button" class="btn" data-copiar>Copiar o texto</button></div>`, (d) => { $('[data-copiar]', d).onclick = () => copiar(r.texto); d.addEventListener('close', () => abrirTela(), { once: true }); });
    };
    tela.onclick = async (e) => {
      const v = e.target.closest('[data-ver]'), m = e.target.closest('[data-mandar]'), c = e.target.closest('[data-cancelar]');
      try {
        if (v) { const o = await api('/api/ordens/' + v.dataset.ver); janela(`<h2 id="caixaTitulo">Ordem nº ${o.id} · ${esc(o.fornecedor)}</h2><p class="lead">${esc(o.loja)} · ${esc(o.status)} · feita por ${esc(o.usuario)} em ${quando(o.criado_em)}${o.obs ? '<br>' + esc(o.obs) : ''}</p>
          <table class="carrinho"><thead><tr><th>Produto</th><th class="n">Quantidade</th><th class="n">Preço combinado</th><th class="n">Total</th></tr></thead><tbody>${o.itens.map((i) => { const f = i.unidade_compra === 'un' ? 1 : i.unidade_compra === 'duzia' ? 12 : i.fardo || 1; return `<tr><td>${esc(i.nome)}</td><td class="n">${f > 1 && i.qtd % f === 0 ? `${nf.format(i.qtd / f)} ${esc(nomeUC(i, i.qtd / f))}` : nf.format(i.qtd) + ' un'}</td><td class="n">${brl(i.preco_cent)} cada${f > 1 ? `<span class="sub">${brl(i.preco_cent * f)} ${esc(nomeUC(i))}</span>` : ''}</td><td class="n">${brl(i.preco_cent * i.qtd)}</td></tr>`; }).join('')}</tbody></table><p class="rodape"><span>Total</span><b class="num">${brl(o.total_cent)}</b></p>`); }
        if (m) await mandar(Number(m.dataset.mandar));
        if (c && confirm('Cancelar essa ordem de compra?')) { await api(`/api/ordens/${c.dataset.cancelar}/cancelar`, {}); avisar('Ordem cancelada.'); abrirTela(); }
      } catch (er) { avisar(er.message, true); }
    };
    $('#novaOrdem').onclick = () => novaOrdem(F, LOJA || EU.loja_id, mandar);
    if (q.get('nova')) novaOrdem(F, Number(q.get('nova')), mandar);
  }
  if (aba === 'fornecedores') {
    const form = (f = {}) => dialogo(`<h2 id="caixaTitulo">${f.id ? 'Editar ' + esc(f.nome) : 'Novo fornecedor'}</h2><p class="lead">O WhatsApp é para onde a ordem de compra vai. O CNPJ liga a nota que chega pelo e-mail a este fornecedor.</p>
      <div class="field"><label for="fn">Nome</label><input class="input" id="fn" name="nome" value="${esc(f.nome || '')}" required maxlength="60"></div>
      <div class="linha-form"><div class="field"><label for="fc">CNPJ</label><input class="input" id="fc" name="cnpj" value="${esc(f.cnpj || '')}" inputmode="numeric" maxlength="18"></div><div class="field"><label for="ff">WhatsApp</label><input class="input" id="ff" name="fone" value="${esc(f.fone ? foneTxt(f.fone) : '')}" inputmode="tel"></div></div>
      <div class="linha-form"><div class="field"><label for="fct">Vendedor ou contato</label><input class="input" id="fct" name="contato" value="${esc(f.contato || '')}" maxlength="60"></div><div class="field larga"><label for="fo">Observação</label><input class="input" id="fo" name="obs" value="${esc(f.obs || '')}" maxlength="200" placeholder="Dia de entrega, pedido mínimo"></div></div>
      ${f.id ? `<label class="chk"><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''}> Ativo</label>` : ''}`,
    async (v) => { await api('/api/fornecedores', { ...v, id: f.id, ...(f.id ? { ativo: !!v.ativo } : {}) }); avisar('Fornecedor salvo.'); abrirTela(); });
    tela.innerHTML = titulo('Compras e notas', 'Fornecedores: para onde vai a ordem de compra e de quem é a nota que chega. Cada fornecedor guarda a conversão dos produtos dele (caixa com 12, fardo com 6).', '<button type="button" class="btn primary" id="novoForn">Novo fornecedor</button>') + abas(lista, aba) + `
      <div class="table-wrap"><table><thead><tr><th>Fornecedor</th><th>CNPJ</th><th>WhatsApp</th><th>Contato</th><th class="n">Produtos</th><th>Última compra</th><th>Situação</th><th></th></tr></thead><tbody>
      ${F.map((f) => `<tr><td>${esc(f.nome)}${f.obs ? `<span class="sub">${esc(f.obs)}</span>` : ''}</td><td class="num">${esc(f.cnpj || '–')}</td><td class="num">${f.fone ? esc(foneTxt(f.fone)) : '<span class="zero">sem</span>'}</td><td>${esc(f.contato || '–')}</td><td class="n">${nf.format(f.produtos || 0)}</td><td class="num">${f.ultima ? dataBR(f.ultima) : '–'}</td><td>${f.ativo ? '<span class="pill pos">Ativo</span>' : '<span class="pill">Inativo</span>'}</td><td class="acao"><button type="button" class="btn ghost" data-ed="${f.id}">Editar</button></td></tr>`).join('') || vazio('Nenhum fornecedor ainda.', 8)}</tbody></table></div>`;
    $('#novoForn').onclick = () => form();
    tela.onclick = (e) => { const b = e.target.closest('[data-ed]'); if (b) form(F.find((f) => f.id === Number(b.dataset.ed))); };
  }
  ligarAbas(tela, 'compras');
};
function conferenciaHtml(c) {
  return `<div class="conferencia ${c.problemas ? 'com-problema' : ''}"><h3 class="sub-h">${c.problemas ? `${plural(c.problemas, 'diferença', 'diferenças')} com a ordem nº ${c.ordem_id}${c.diferenca_cent ? ` · ${c.diferenca_cent > 0 ? brl(c.diferenca_cent) + ' acima' : brl(-c.diferenca_cent) + ' abaixo'} do preço combinado` : ''}` : `Bateu com a ordem nº ${c.ordem_id}`}</h3>
    <div class="table-wrap"><table><thead><tr><th>Produto</th><th class="n">Pedido</th><th class="n">Veio</th><th class="n">Combinado</th><th class="n">Na nota</th><th class="n">Diferença</th></tr></thead><tbody>${c.itens.map((i) => `<tr class="${i.dif_cent || i.faltou || i.sobrou ? 'linha-alerta' : ''}"><td>${esc(i.nome)}${i.fora ? '<span class="sub">fora da ordem</span>' : ''}</td><td class="n">${nf.format(i.pedido)}</td><td class="n">${nf.format(i.veio)}${i.faltou ? `<span class="sub neg">faltou ${nf.format(i.faltou)}</span>` : i.sobrou ? `<span class="sub">veio ${nf.format(i.sobrou)} a mais</span>` : ''}</td><td class="n">${i.combinado_cent != null ? brl(i.combinado_cent) : '–'}</td><td class="n">${i.nota_cent != null ? brl(i.nota_cent) : '–'}</td><td class="n ${i.dif_cent > 0 ? 'neg' : i.dif_cent < 0 ? 'pos' : 'zero'}">${i.dif_cent ? sinal(i.dif_cent / 100, (v) => brl(v * 100)) : '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
}
// ordem de compra: quantidade na unidade de compra (fardo, caixa, dúzia) e o preço combinado dela
function novaOrdem(F, loja0, mandar) {
  const fator = (p) => (!p || p.unidade_compra === 'un' ? 1 : p.unidade_compra === 'duzia' ? 12 : p.fardo || 1);
  const linha = (pid = '', q = '', pr = '') => `<div class="linha-ord"><select class="input" name="produto" aria-label="Produto"><option value="">Escolha o produto</option>${BASE.produtos.map((p) => `<option value="${p.id}" ${p.id === Number(pid) ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select><input class="input" name="q" type="number" min="1" value="${q}" aria-label="Quantidade"><span class="un cinza"></span><input class="input" name="pr" inputmode="decimal" value="${pr}" placeholder="Preço" aria-label="Preço combinado"><button type="button" class="btn ghost tirar" data-tirar aria-label="Tirar">Tirar</button></div>`;
  dialogo(`<h2 id="caixaTitulo">Nova ordem de compra</h2><p class="lead">A quantidade vai na unidade de compra do produto (fardo, caixa, dúzia) e o preço é o combinado por essa unidade.</p>
    <div class="linha-form"><div class="field"><label for="of">Fornecedor</label><select class="input" id="of" name="fornecedor_id" required><option value="">Escolha</option>${F.filter((f) => f.ativo).map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select></div>
    ${EU.papel === 'dono' ? `<div class="field"><label for="ol">Loja</label><select class="input" id="ol" name="loja">${opcoesLojas(loja0 || BASE.lojas[0].id)}</select></div>` : ''}<button type="button" class="btn" id="oSug">Puxar a compra sugerida</button></div>
    <div class="field"><label>Produtos</label><div id="oItens">${linha()}</div><button type="button" class="card-link" id="oMais">Mais um produto</button></div>
    <p class="cinza" id="oTot"></p>
    <div class="field"><label for="oo">Observação para o fornecedor</label><input class="input" id="oo" name="obs" maxlength="200" placeholder="Entrega até sexta"></div>`,
  async (v, f) => {
    const itens = $$('.linha-ord', f).map((l) => { const p = prod($('select', l).value), k = fator(p); return p ? { produto_id: p.id, qtd: (Number($('[name=q]', l).value) || 0) * k, preco_cent: Math.round(centDe($('[name=pr]', l).value) / k) } : null; }).filter((x) => x && x.qtd > 0);
    if (!itens.length) throw new Error('Ponha pelo menos um produto com quantidade.');
    const r = await api('/api/ordens', { fornecedor_id: Number(v.fornecedor_id), loja: v.loja ? Number(v.loja) : undefined, itens, obs: v.obs });
    avisar(`Ordem nº ${r.id} feita: ${brl(r.total_cent)}.`);
    setTimeout(() => mandar(r.id).catch((e) => avisar(e.message, true)), 50);
  });
  const d = $('#caixa'), caixaItens = $('#oItens', d);
  const atualizar = () => { let t = 0; $$('.linha-ord', d).forEach((l) => { const p = prod($('select', l).value), k = fator(p); $('.un', l).textContent = p ? (k > 1 ? `${nomeUC(p, 2)} de ${k}` : 'unidades') : ''; t += (Number($('[name=q]', l).value) || 0) * centDe($('[name=pr]', l).value); }); $('#oTot', d).textContent = t ? `Total: ${brl(t)}` : ''; };
  caixaItens.onchange = (e) => { if (e.target.name === 'produto') { const l = e.target.closest('.linha-ord'), p = prod(e.target.value); if (p && !$('[name=pr]', l).value && p.custo_cent != null) $('[name=pr]', l).value = reais(p.custo_cent * fator(p)); } atualizar(); };
  caixaItens.oninput = atualizar;
  caixaItens.onclick = (e) => { const b = e.target.closest('[data-tirar]'); if (b && $$('.linha-ord', d).length > 1) { b.closest('.linha-ord').remove(); atualizar(); } };
  $('#oMais', d).onclick = () => { caixaItens.insertAdjacentHTML('beforeend', linha()); };
  $('#oSug', d).onclick = async () => {
    const fid = Number($('#of', d).value); if (!fid) { avisar('Escolha o fornecedor primeiro.', true); return; }
    const lj = $('#ol', d) ? Number($('#ol', d).value) : loja0;
    try {
      const E = await api('/api/estoque' + (lj ? '?loja=' + lj : '')), L = E.linhas.filter((x) => x.sugerido > 0 && (!lj || x.loja_id === lj) && prod(x.produto_id)?.fornecedor_id === fid);
      if (!L.length) { avisar('Nada para comprar desse fornecedor agora.', true); return; }
      caixaItens.innerHTML = L.map((x) => { const p = prod(x.produto_id), k = fator(p); return linha(p.id, Math.max(1, Math.round(x.sugerido / k)), p.custo_cent != null ? reais(p.custo_cent * k) : ''); }).join(''); atualizar();
    } catch (e) { avisar(e.message, true); }
  };
  atualizar();
}

/* ======================================================================= */
/* Entregas: a rota de cada entregador, o mapa de cada parada e o acerto */
TELA.entregas = async (tela) => {
  const E = await api(comLoja('/api/entregas')), ent = EU.papel === 'entregador';
  const grupos = new Map(); for (const p of E.pedidos) { const k = p.entregador || 'Sem entregador'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); }
  const ponto = (p) => (p.lat != null ? `${p.lat},${p.lon}` : encodeURIComponent([p.endereco, p.bairro, p.cidade, 'MG'].filter(Boolean).join(', ')));
  const rota = (L) => `https://www.google.com/maps/dir/${[L[0].loja_lat != null ? `${L[0].loja_lat},${L[0].loja_lon}` : '', ...L.map(ponto)].filter(Boolean).join('/')}`;
  const mapa = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat != null ? `${p.lat},${p.lon}` : encodeURIComponent([p.endereco, p.bairro, p.cidade, 'MG'].filter(Boolean).join(', '))}`;
  const a = E.acerto;
  tela.innerHTML = titulo(ent ? 'Minhas entregas' : 'Entregas', `${plural(E.pedidos.length, 'pedido na rua', 'pedidos na rua')}. A ordem da rota vai do mais perto da loja para o mais longe, sempre o mais perto do anterior.`) + `
    <div class="grid"><div class="${a ? 's8' : 's12'}">${[...grupos].map(([nome, L]) => `<section class="panel mb"><header><div><h2>${esc(nome)}</h2><p>${plural(L.length, 'parada', 'paradas')}</p></div><a class="btn" href="${rota(L)}" target="_blank" rel="noopener">Abrir a rota no mapa</a></header>
      ${L.map((p) => `<article class="parada"><span class="num-parada" aria-label="Parada ${p.parada}">${p.parada}</span><div class="parada-corpo"><p class="cli"><b>${esc(p.cliente_nome || 'Cliente')}</b>${p.cliente_fone ? ` · <a href="tel:+55${esc(String(p.cliente_fone).replace(/\D/g, ''))}">${esc(foneTxt(p.cliente_fone))}</a>` : ''} <span class="cinza">${esc(p.ref)}</span></p><p>${esc(p.endereco || 'sem endereço')}${p.bairro ? ' · ' + esc(p.bairro) : ''}</p>
        <ul class="itens-ped">${p.itens.map((i) => `<li><b class="num">${nf.format(i.qtd)}×</b><span>${esc(i.nome)}</span></li>`).join('')}</ul>
        <p class="pg">${esc(BASE.pagamentos?.[p.pagamento] || p.pagamento || '')} · <b class="num">${brl(p.total_cent)}</b>${p.levou_cent ? ` · troco: levar <b>${brl(p.levou_cent)}</b>` : ''}</p>${p.obs ? `<p class="obs">${esc(p.obs)}</p>` : ''}</div>
        <div class="acoes-ped"><a class="btn" href="${mapa(p)}" target="_blank" rel="noopener">Mapa</a><button type="button" class="btn primary" data-ent="${p.id}">Entregue</button></div></article>`).join('')}</section>`).join('') || '<section class="panel"><div class="empty">Nenhuma entrega na rua agora.</div></section>'}
      <section class="panel"><header><h2>Feitas hoje</h2></header><div class="lista">${E.feitas.map((p) => `<div class="item"><span>${esc(p.cliente_nome || 'Cliente')} · ${esc(p.ref)}</span><span class="n num">${brl(p.total_cent)}<small>${p.status === 'entregue' ? 'entregue ' + hora(p.entregue_em) : 'cancelado'}</small></span><span class="sub">${esc(p.bairro || '')}${p.entregador && !ent ? ' · ' + esc(p.entregador) : ''}</span></div>`).join('') || vazio('Nenhuma entrega feita hoje ainda.')}</div></section></div>
    ${a ? `<section class="panel s4"><header><div><h2>Meu acerto de hoje</h2><p>${plural(a.entregues, 'entrega', 'entregas')} de ${a.saidas}${a.naRua ? `, ${a.naRua} na rua` : ''}</p></div></header><div class="lista">${[['Troco que levei', a.troco_cent], ['Dinheiro que recebi', a.dinheiro_cent], ['Maquininha', a.maquina_cent], ['Pix', a.pix_cent]].map(([n, v]) => `<div class="item"><span>${n}</span><span class="n num">${brl(v)}</span></div>`).join('')}<div class="item total"><span>Devolver no caixa</span><span class="n num"><b>${brl(a.esperado_cent)}</b></span></div></div>
      ${a.fechado ? `<p class="rodape"><span>Acerto feito: ${brl(a.fechado.informado_cent)}${a.fechado.diferenca_cent ? ` (${sinal(a.fechado.diferenca_cent / 100, (v) => brl(v * 100))})` : ', bateu'}.</span></p>` : '<p class="hint">O acerto é feito no caixa da loja, no fim do turno.</p>'}</section>` : ''}</div>`;
  tela.onclick = async (e) => { const b = e.target.closest('[data-ent]'); if (!b) return; b.disabled = true; try { await api(`/api/entregas/${b.dataset.ent}/entregue`, {}); avisar('Entrega marcada.'); vigiarPedidos(); abrirTela(); } catch (er) { b.disabled = false; avisar(er.message, true); } };
  clearInterval(TELA.entregas.t); TELA.entregas.t = setInterval(() => { if (location.hash.startsWith('#/entregas') && !$('#caixa').open) abrirTela(); else if (!location.hash.startsWith('#/entregas')) clearInterval(TELA.entregas.t); }, 30000);
};

/* ======================================================================= */
/* Registro: quem fez o quê (só o dono vê) */
TELA.registro = async (tela) => {
  const q = qs(), f = { usuario: q.get('usuario') || '', dia: q.get('dia') || '', busca: q.get('busca') || '', ...(LOJA ? { loja: String(LOJA) } : {}) };
  const R = await api('/api/registro?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v)));
  const ir = (mud) => { const p = new URLSearchParams(Object.entries({ usuario: f.usuario, dia: f.dia, busca: f.busca, ...mud }).filter(([, v]) => v)); location.hash = '#/registro' + (p.size ? '?' + p : ''); };
  tela.innerHTML = titulo('Quem fez o quê', `${esc(nomeLoja(LOJA))} · tudo que muda alguma coisa no Giro fica aqui: quem, quando, em qual loja e o quê. Nada se apaga e senha nunca aparece.`) + `
    <div class="filtros"><select class="input" id="rp" aria-label="Pessoa"><option value="">Todas as pessoas</option>${R.pessoas.map((p) => `<option value="${esc(p.usuario)}" ${p.usuario === f.usuario ? 'selected' : ''}>${esc(p.nome || p.usuario)}</option>`).join('')}</select>
      <input class="input" type="date" id="rd" value="${esc(f.dia)}" max="${BASE.hoje}" aria-label="Dia"><input class="input busca" id="rb" type="search" placeholder="Buscar: venda, caixa, nota, preço" value="${esc(f.busca)}" aria-label="Buscar"><span class="conta">${plural(R.linhas.length, 'linha', 'linhas')}${R.linhas.length >= 300 ? ' (as 300 mais novas)' : ''}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Quando</th><th>Quem</th><th>Loja</th><th>O que fez</th><th>Detalhe</th></tr></thead><tbody>${R.linhas.map((r) => `<tr><td class="num">${quando(r.em)}</td><td>${esc(r.nome || r.usuario)}<span class="sub">${esc(r.usuario)}</span></td><td>${esc(r.loja || '–')}</td><td>${esc(r.acao)}</td><td class="cinza">${esc(r.detalhe || '')}</td></tr>`).join('') || vazio('Nada com esse filtro.', 5)}</tbody></table></div>`;
  $('#rp').onchange = (e) => ir({ usuario: e.target.value });
  $('#rd').onchange = (e) => ir({ dia: e.target.value });
  let t; $('#rb').oninput = (e) => { clearTimeout(t); t = setTimeout(() => ir({ busca: e.target.value.trim() }), 400); };
  if (f.busca) { const i = $('#rb'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
};

/* ======================================================================= */
/* Contabilidade: vendas por loja, CNPJ, forma e canal; estornos; cupons; planilha e envio ao contador */
TELA.contabil = async (tela) => {
  const q = qs(), hj = BASE.hoje, de = q.get('de') || hj.slice(0, 8) + '01', ate = q.get('ate') || hj;
  const X = await api('/api/contabil?' + new URLSearchParams({ de, ate, ...(LOJA ? { loja: LOJA } : {}) }));
  const par = new URLSearchParams({ de: X.de, ate: X.ate, ...(LOJA ? { loja: LOJA } : {}) });
  const mesPassado = (() => { const d = new Date(hj.slice(0, 8) + '01T12:00'); d.setDate(0); const f = d.toISOString().slice(0, 10); return [f.slice(0, 8) + '01', f]; })();
  const atalhos = [['Hoje', hj, hj], ['Ontem', diaMais(hj, -1), diaMais(hj, -1)], ['Este mês', hj.slice(0, 8) + '01', hj], ['Mês passado', ...mesPassado]];
  const tot = X.lojas.reduce((s, l) => s + l.total_cent, 0), est = X.lojas.reduce((s, l) => s + l.estornos.v, 0);
  const cnpj = (c) => { const x = String(c || ''); return x.length === 14 ? `${x.slice(0, 2)}.${x.slice(2, 5)}.${x.slice(5, 8)}/${x.slice(8, 12)}-${x.slice(12)}` : 'CNPJ não cadastrado'; };
  tela.innerHTML = titulo('Contabilidade', `${esc(nomeLoja(LOJA))} · de ${dataBR(X.de)} a ${dataBR(X.ate)}. Vendas por loja, forma de pagamento e canal, com as devoluções. Só leitura.`,
    `<a class="btn" href="/api/contabil.csv?${par}">Baixar planilha</a>${EU.papel === 'dono' ? '<button type="button" class="btn" id="mandarCont">Mandar ao contador</button>' : ''}`) + `
    <div class="filtro-data"><div class="segmented" role="group" aria-label="Período">${atalhos.map(([n, a, z]) => `<button type="button" data-de="${a}" data-ate="${z}" aria-pressed="${a === X.de && z === X.ate}">${n}</button>`).join('')}</div>
      <div class="datas"><label for="cde">De</label><input class="input" type="date" id="cde" value="${X.de}" max="${hj}"><label for="cate">até</label><input class="input" type="date" id="cate" value="${X.ate}" max="${hj}"></div></div>
    <div class="kpis mt">${[['Vendido', brl(tot), 'sem as canceladas'], ['Devoluções e estornos', brl(est), plural(X.lojas.reduce((s, l) => s + l.estornos.n, 0), 'lançamento', 'lançamentos')], ['Cupons a emitir', nf.format(X.cupons.pendentes), brl(X.cupons.pendentes_cent)], ['Cupons emitidos', nf.format(X.cupons.emitidos), `de ${X.cupons.pedidos} pedidos no período`]].map(([l, v, s]) => `<div class="kpi"><p class="kpi-label">${l}</p><p class="kpi-value num">${v}</p><p class="delta">${s}</p></div>`).join('')}</div>
    <div class="grid mt">${X.lojas.map((l) => `<section class="panel ${X.lojas.length > 1 ? 's4' : 's12'}"><header><div><h2>${esc(l.loja)}</h2><p class="num">${cnpj(l.cnpj)}</p></div><span class="meta num"><b>${brl(l.total_cent)}</b></span></header>
      <h3 class="sub-h">Por forma de pagamento</h3><div class="lista">${Object.entries(l.porForma).sort((a, z) => z[1] - a[1]).map(([k, v]) => `<div class="item"><span>${esc(X.formas[k] || k)}</span><span class="n num">${brl(v)}</span></div>`).join('') || vazio('Sem venda.')}</div>
      <h3 class="sub-h">Por canal</h3><div class="lista">${Object.entries(l.porCanal).sort((a, z) => z[1] - a[1]).map(([k, v]) => `<div class="item"><span>${esc(X.canais[k] || k)}</span><span class="n num">${brl(v)}</span></div>`).join('') || vazio('Sem venda.')}</div>
      ${l.estornos.n ? `<p class="rodape"><span>${plural(l.estornos.n, 'devolução ou cancelamento', 'devoluções ou cancelamentos')}: ${brl(l.estornos.v)}</span></p>` : ''}</section>`).join('')}</div>
    <section class="panel mt"><header><h2>Dia a dia</h2></header><div class="table-wrap"><table><thead><tr><th>Dia</th><th>Loja</th><th>Canal</th><th>Forma</th><th class="n">Vendas</th><th class="n">Valor</th></tr></thead><tbody>${X.lojas.flatMap((l) => l.linhas.map((x) => ({ ...x, loja: l.loja }))).sort((a, z) => a.dia.localeCompare(z.dia) || a.loja.localeCompare(z.loja)).slice(0, 400).map((x) => `<tr><td class="num">${dataBR(x.dia)}</td><td>${esc(x.loja)}</td><td>${esc(X.canais[x.canal] || x.canal)}</td><td>${esc(X.formas[x.forma] || x.forma)}</td><td class="n">${nf.format(x.vendas)}</td><td class="n">${brl(x.valor)}</td></tr>`).join('') || vazio('Sem venda no período.', 6)}</tbody></table></div></section>`;
  const ir = (a, z) => { if (a > z) [a, z] = [z, a]; location.hash = '#/contabil?' + new URLSearchParams({ de: a, ate: z }); };
  $$('[data-de]', tela).forEach((b) => { b.onclick = () => ir(b.dataset.de, b.dataset.ate); });
  const mudou = () => { const a = $('#cde').value, z = $('#cate').value; if (a && z) ir(a, z); };
  $('#cde').onchange = mudou; $('#cate').onchange = mudou;
  if ($('#mandarCont')) $('#mandarCont').onclick = async () => {
    if (!confirm('Mandar agora para o WhatsApp do contador o relatório e a planilha do período combinado nos ajustes?')) return;
    try { const r = await api('/api/contabil/enviar', {}); avisar(`Relatório de ${dataBR(r.de)} a ${dataBR(r.ate)} mandado ao contador.`); } catch (e) { avisar(e.message, true); }
  };
};

/* ======================================================================= */
/* Cupons fiscais: a loja pede na venda, a contabilidade (ou a loja) emite no emissor e marca com o número */
TELA.cupons = async (tela) => {
  const aba = qs().get('aba') === 'emitidos' ? 'emitidos' : 'pendentes';
  const C = await api(comLoja('/api/cupons?status=' + aba));
  tela.innerHTML = titulo('Cupons fiscais', `${esc(nomeLoja(LOJA))} · <b>${plural(C.pendentes, 'cupom', 'cupons')}</b> para emitir. O pedido do cupom vem da venda, com os itens e a forma de pagamento. Emitiu no emissor da loja, marque aqui com o número.`) + abas([['pendentes', 'Para emitir'], ['emitidos', 'Emitidos']], aba) + `
    <div class="cupons">${C.linhas.map((c) => `<article class="panel cupom"><header><div><h2>Venda #${c.venda_id} · ${brl(c.total_cent)}</h2><p>${esc(c.loja)} · ${esc(BASE.canais[c.canal] || c.canal)} · ${quando(c.venda_em)}${c.cpf ? ` · CPF/CNPJ <b class="num">${esc(c.cpf)}</b>` : ' · sem CPF'}</p></div>${aba === 'pendentes' ? `<button type="button" class="btn primary" data-emitir="${c.id}">Marcar emitido</button>` : `<span class="pill pos">Cupom ${esc(c.numero)}</span>`}</header>
      <div class="table-wrap"><table class="carrinho"><thead><tr><th>Produto</th><th>Código de barras</th><th class="n">Qtd</th><th class="n">Preço</th><th class="n">Total</th></tr></thead><tbody>${c.itens.map((i) => `<tr><td>${esc(i.nome)}</td><td class="num">${esc(i.ean || '–')}</td><td class="n">${nf.format(i.qtd)}</td><td class="n">${brl(i.preco_cent)}</td><td class="n">${brl(i.preco_cent * i.qtd)}</td></tr>`).join('')}</tbody></table></div>
      <p class="rodape"><span>${c.pagamentos.map((p) => `${esc(BASE.formas[p.forma] || p.forma)} ${brl(p.valor_cent)}`).join(' · ') || esc(c.pagamento || '')}</span><span class="cinza">${aba === 'pendentes' ? `pedido por ${esc(c.pedido_por)} em ${quando(c.pedido_em)}` : `emitido por ${esc(c.emitido_por)} em ${quando(c.emitido_em)}`}</span></p></article>`).join('') || `<section class="panel">${vazio(aba === 'pendentes' ? 'Nenhum cupom para emitir.' : 'Nenhum cupom emitido ainda.')}</section>`}</div>`;
  ligarAbas(tela, 'cupons');
  tela.onclick = (e) => { const b = e.target.closest('[data-emitir]'); if (!b) return; const c = C.linhas.find((x) => x.id === Number(b.dataset.emitir));
    dialogo(`<h2 id="caixaTitulo">Cupom da venda #${c.venda_id}</h2><p class="lead">${brl(c.total_cent)} · ${esc(c.loja)}. Depois de marcar, o CPF sai do Giro.</p><div class="field"><label for="cnum">Número do cupom emitido</label><input class="input" id="cnum" name="numero" required maxlength="30" autocomplete="off"></div>`,
    async (v) => { await api(`/api/cupons/${c.id}/emitido`, { numero: v.numero }); avisar('Cupom marcado como emitido.'); vigiarPedidos(); abrirTela(); }); };
};

/* ======================================================================= */
/* Integrações e ajustes (dono): cor, integrações, mensagens automáticas, cashback, foto da quebra, contador, custos fixos, taxas */
const NOMES_CUSTO = ['Aluguel', 'Funcionários', 'Energia', 'Água', 'Internet', 'Telefone', 'Contador', 'Sistema', 'Gás', 'Manutenção', 'Impostos', 'Segurança'];
TELA.integracoes = async (tela) => {
  const [A, CF, eu] = await Promise.all([api('/api/ajustes'), api('/api/config'), api('/api/eu')]);
  const at = CF.atendimento, ct = CF.contador, aceiteZe = CF.aceite?.ze || 'seu_ze';
  const card = (nome, cor, itens, precisa) => `<section class="panel s6"><header><h2>${nome}</h2><span class="pill">Não conectado</span></header>
    <p class="lead">O que entra sozinho no Giro quando conectar:</p><ul class="pontos">${itens.map((i) => `<li>${i}</li>`).join('')}</ul>
    <p class="lead mt">O que precisa:</p><ul class="pontos">${precisa.map((i) => `<li>${i}</li>`).join('')}</ul>
    ${eu.demo ? `<div class="rodape"><span>Na demonstração dá para ver um pedido chegando.</span><button type="button" class="btn primary" data-simular="${cor}">Simular pedido</button></div>` : ''}</section>`;
  const linhaCusto = (i = {}) => `<div class="cf-linha"><input class="input" name="nome" value="${esc(i.nome || '')}" placeholder="Energia" maxlength="40" list="nomesCusto" aria-label="Nome do custo"><input class="input" name="valor" inputmode="decimal" value="${i.valor_cent != null ? reais(i.valor_cent) : ''}" placeholder="0,00" aria-label="Valor por mês"><button type="button" class="btn ghost tirar" data-tirar aria-label="Tirar">Tirar</button></div>`;
  tela.innerHTML = titulo('Integrações e ajustes', 'O que liga o Giro ao Zé e ao iFood, as mensagens que saem sozinhas pelo WhatsApp, o cashback, o contador e os custos de cada loja.') + `
    <section class="panel"><header><div><h2>Cor do sistema</h2><p>Vale para todo mundo que entra no Giro, na hora.</p></div></header>
      <div class="temas" role="radiogroup" aria-label="Cor do sistema">${TEMAS.map(([k, n, a, b]) => `<button type="button" role="radio" class="tema" data-tema="${k}" aria-checked="${(document.documentElement.dataset.tema || 'amarelo') === k}"><span class="amostra"><i data-cor="${a}"></i><i data-cor="${b}"></i></span>${n}</button>`).join('')}</div></section>
    <section class="panel mt"><header><div><h2>Zé Delivery</h2><p>Margem mínima, botão do Seu Zé, metas dos indicadores e portfólio ficam em Zé Delivery, Ajustes do Zé.</p></div><a class="btn" href="#/ze?aba=ajustes">Ajustes do Zé</a></header>
      <p class="lead">Onde aceitar o pedido do Zé. Hoje a API do Zé só libera ler o pedido. Quando o Zé ou a Ambev liberarem o aceite, troque aqui e o botão Aceitar do Giro passa a responder o Zé direto.</p>
      <div class="segmented" id="aceiteZe" role="group" aria-label="Onde aceitar">${[['seu_ze', 'No Seu Zé e confirmar no Giro'], ['giro', 'Direto no Giro']].map(([k, n]) => `<button type="button" data-ac="${k}" aria-pressed="${k === aceiteZe}">${n}</button>`).join('')}</div></section>
    <div class="grid mt">${card('Zé Delivery', 'ze', ['Cada pedido com os itens, o preço cobrado e o número do pedido', 'Endereço da entrega (vai para o mapa)', 'Cancelamento feito no app', 'Preço e disponibilidade dos produtos, se o Zé liberar a escrita'], ['Acesso à API do Zé (Seller Public API), liberado pelo Zé ou pela Ambev para a loja', 'ID de cada loja no Seu Zé e o código dos produtos ligado ao cadastro do Giro', 'O aceite do pedido continua no Seu Zé'])}
      ${card('iFood', 'ifood', ['Cada pedido com os itens, o valor e o número do pedido', 'Endereço da entrega (vai para o mapa)', 'Avisos de pedido novo, confirmado, cancelado e entregue', 'Cardápio e preços, se ligarmos o módulo de catálogo'], ['Conta no Portal do Desenvolvedor do iFood com CNPJ', 'Homologação do iFood (o teste deles antes de ligar nas lojas)', 'Autorização de cada loja no Portal do Parceiro'])}</div>
    <form class="panel mt" id="fAt"><header><div><h2>Mensagens automáticas no WhatsApp</h2><p>Saem sozinhas pelo número de cada loja. {loja}, {nome} e {minutos} se completam sozinhos.</p></div></header>
      <div class="grid">
        <div class="s4 form"><label class="chk"><input type="checkbox" name="bvLigada" ${at.boasVindas.ligada ? 'checked' : ''}> <span><b>Boas-vindas</b>: uma vez por conversa por dia</span></label><textarea class="input" name="bvTexto" rows="4" maxlength="400" aria-label="Texto de boas-vindas">${esc(at.boasVindas.texto)}</textarea></div>
        <div class="s4 form"><p><b>Movimento alto</b>: a loja liga no dia, em Pedidos</p><div class="field"><label for="maMin">Tempo padrão (minutos)</label><input class="input" id="maMin" name="maMin" type="number" min="10" max="240" value="${at.movimentoAlto.minutos}"></div><textarea class="input" name="maTexto" rows="3" maxlength="300" aria-label="Texto do movimento alto">${esc(at.movimentoAlto.texto)}</textarea></div>
        <div class="s4 form"><label class="chk"><input type="checkbox" name="anLigado" ${at.aniversario.ligado ? 'checked' : ''}> <span><b>Aniversário</b> do cliente que aceita promoção</span></label><div class="field"><label for="anHora">Hora do envio</label><input class="input" id="anHora" name="anHora" type="number" min="6" max="21" value="${at.aniversario.hora}"></div><textarea class="input" name="anTexto" rows="3" maxlength="400" aria-label="Texto de aniversário">${esc(at.aniversario.texto)}</textarea></div>
      </div><p class="erro" role="alert"></p><button class="btn primary" type="submit">Salvar as mensagens</button></form>
    <div class="grid mt">
      <form class="panel s4" id="fCash"><header><div><h2>Cashback</h2><p>Parte de cada compra no balcão e no WhatsApp volta como crédito para o cliente com telefone.</p></div></header>
        <div class="field"><label for="cbPct">Porcentagem (0 desliga)</label><input class="input" id="cbPct" name="pct" inputmode="decimal" value="${String(CF.cashback.pct || 0).replace('.', ',')}"></div><p class="hint">Combinado: entre 1% e 1,5%. O cliente usa o saldo na próxima compra, no Vender.</p><p class="erro" role="alert"></p><button class="btn primary" type="submit">Salvar</button></form>
      <form class="panel s4" id="fReg"><header><div><h2>Foto na quebra</h2><p>Com a regra ligada, a equipe só lança quebra com a foto do que quebrou. O dono pode lançar sem.</p></div></header>
        <label class="chk"><input type="checkbox" name="quebraComFoto" ${CF.regras.quebraComFoto ? 'checked' : ''}> Foto obrigatória para a equipe</label><p class="erro" role="alert"></p><button class="btn primary" type="submit">Salvar</button></form>
      <form class="panel s4" id="fCont"><header><div><h2>Contador</h2><p>Relatório de vendas e planilha pelo WhatsApp da loja.</p></div></header>
        <div class="linha-form"><div class="field"><label for="ctN">Nome</label><input class="input" id="ctN" name="nome" value="${esc(ct.nome)}" maxlength="60"></div><div class="field"><label for="ctF">WhatsApp</label><input class="input" id="ctF" name="fone" value="${esc(ct.fone ? foneTxt(ct.fone) : '')}" inputmode="tel"></div></div>
        <div class="linha-form"><div class="field"><label for="ctQ">Quando</label><select class="input" id="ctQ" name="quando">${[['desligado', 'Desligado'], ['diario', 'Todo dia (o dia anterior)'], ['semanal', 'Toda segunda (a semana anterior)']].map(([k, n]) => `<option value="${k}" ${k === ct.quando ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div class="field"><label for="ctH">Hora</label><input class="input" id="ctH" name="hora" type="number" min="6" max="21" value="${ct.hora}"></div></div>
        <p class="erro" role="alert"></p><button class="btn primary" type="submit">Salvar</button></form>
    </div>
    <section class="panel mt"><header><div><h2>Custos fixos por mês</h2><p>Item por item. O Giro tira do lucro para mostrar o que sobra em Faturamento e lucro.</p></div></header><datalist id="nomesCusto">${NOMES_CUSTO.map((n) => `<option>${n}</option>`).join('')}</datalist>
      <div class="grid">${CF.custos.map((c) => `<div class="s4 custos" data-cf="${c.loja_id}"><h3 class="sub-h">${esc(c.loja)} <span class="cinza num" data-tot>${brl(c.total_cent)}</span></h3><div class="cf-linhas">${c.itens.map(linhaCusto).join('')}${c.itens.length ? '' : linhaCusto()}</div><button type="button" class="card-link" data-mais>Mais um custo</button><p class="erro" role="alert"></p><button type="button" class="btn primary" data-salvar>Salvar ${esc(c.loja)}</button></div>`).join('')}</div></section>
    <section class="panel mt"><header><div><h2>Taxas e estoque</h2><p>A taxa de cada canal entra no lucro. Troque pelos números do contrato de cada loja.</p></div></header>
      <div class="linha-form">${Object.entries(BASE.canais).map(([k, n]) => `<div class="field"><label for="tx-${k}">${n} (%)</label><input class="input" id="tx-${k}" data-tx="${k}" inputmode="decimal" value="${String(A.taxas[k] ?? 0).replace('.', ',')}"></div>`).join('')}
        <div class="field"><label for="alvo">Teto do estoque (dias de venda)</label><input class="input" id="alvo" type="number" min="1" max="60" value="${A.regras.alvoDias}"></div></div>
      <p class="erro" id="ajErro" role="alert"></p><button type="button" class="btn primary" id="salvarAj">Salvar</button></section>
    <section class="panel mt"><header><div><h2>Leitura das notas</h2><p>Ligado no computador do Giro. Senha e chave ficam só lá: não aparecem em tela nenhuma.</p></div></header>
      <div class="lista"><div class="item"><span>E-mail das notas (XML)</span><span class="n">${CF.email.configurado ? '<span class="pill pos">Ligado</span>' : '<span class="pill">Desligado</span>'}</span><span class="sub">${CF.email.configurado ? `Lê a caixa ${esc(CF.email.usuario)} a cada 10 minutos. Só lê: nada é apagado nem marcado como lido.` : 'Para ligar: o arquivo dados/email.json com o servidor, o usuário e a senha de app do e-mail.'}</span></div>
        <div class="item"><span>Foto da nota (Claude)</span><span class="n">${CF.foto ? '<span class="pill pos">Ligada</span>' : '<span class="pill">Desligada</span>'}</span><span class="sub">${CF.foto ? 'A foto do DANFE vira linhas para conferir.' : 'Para ligar: a chave do Claude no computador do Giro (ANTHROPIC_API_KEY ou dados/claude.json).'}</span></div></div></section>`;
  $$('[data-simular]', tela).forEach((b) => { b.onclick = async () => { b.disabled = true; try { const r = await api('/api/integracoes/simular', { canal: b.dataset.simular }); tocar(); vigiarPedidos(); avisar(`Pedido ${r.ref} do ${BASE.canais[r.canal]} chegou na ${r.loja}: ${brl(r.total_cent)}. Está em Pedidos esperando aceite.`); } catch (e) { avisar(e.message, true); } finally { b.disabled = false; } }; });
  $$('.amostra i', tela).forEach((i) => { i.style.background = i.dataset.cor; });
  $('.temas', tela).onclick = async (e) => { const b = e.target.closest('[data-tema]'); if (!b) return; try { await api('/api/tema', { tema: b.dataset.tema }); aplicarTema(b.dataset.tema); $$('.tema', tela).forEach((x) => x.setAttribute('aria-checked', String(x === b))); avisar('Cor trocada para todo mundo.'); } catch (er) { avisar(er.message, true); } };
  $('#aceiteZe').onclick = async (e) => { const b = e.target.closest('[data-ac]'); if (!b) return; try { await api('/api/aceite', { ze: b.dataset.ac }); $$('#aceiteZe button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); avisar(b.dataset.ac === 'giro' ? 'Pedidos do Zé agora são aceitos direto no Giro.' : 'Pedidos do Zé: aceitar no Seu Zé e confirmar no Giro.'); } catch (er) { avisar(er.message, true); } };
  const salvarForm = (id, fn, msg) => { const f = $(id); f.onsubmit = async (e) => { e.preventDefault(); $('.erro', f).textContent = ''; try { await fn(Object.fromEntries(new FormData(f))); avisar(msg); } catch (er) { $('.erro', f).textContent = er.message; } }; };
  salvarForm('#fAt', (v) => api('/api/config/atendimento', { boasVindas: { ligada: !!v.bvLigada, texto: v.bvTexto }, movimentoAlto: { minutos: Number(v.maMin), texto: v.maTexto }, aniversario: { ligado: !!v.anLigado, hora: Number(v.anHora), texto: v.anTexto } }), 'Mensagens automáticas salvas.');
  salvarForm('#fCash', async (v) => { await api('/api/config/cashback', { pct: v.pct || '0' }); await recarregarBase(); }, 'Cashback salvo.');
  salvarForm('#fReg', async (v) => { await api('/api/config/regras', { quebraComFoto: !!v.quebraComFoto }); await recarregarBase(); }, 'Regra da foto salva.');
  salvarForm('#fCont', (v) => api('/api/config/contador', { ...v, hora: Number(v.hora) }), 'Ajustes do contador salvos.');
  $$('[data-cf]', tela).forEach((box) => {
    const somar = () => { $('[data-tot]', box).textContent = brl($$('.cf-linha', box).reduce((s, l) => s + centDe($('[name=valor]', l).value), 0)); };
    box.oninput = somar;
    box.onclick = async (e) => {
      if (e.target.closest('[data-mais]')) { $('.cf-linhas', box).insertAdjacentHTML('beforeend', linhaCusto()); $('.cf-linha:last-child input', box).focus(); return; }
      if (e.target.closest('[data-tirar]')) { e.target.closest('.cf-linha').remove(); somar(); return; }
      if (e.target.closest('[data-salvar]')) {
        $('.erro', box).textContent = '';
        try { const r = await api('/api/custos-fixos', { loja: Number(box.dataset.cf), itens: $$('.cf-linha', box).map((l) => ({ nome: $('[name=nome]', l).value, valor: $('[name=valor]', l).value })) }); $('[data-tot]', box).textContent = brl(r.total_cent); avisar(`Custos fixos salvos: ${brl(r.total_cent)} por mês.`); } catch (er) { $('.erro', box).textContent = er.message; }
      }
    };
  });
  $('#salvarAj').onclick = async () => {
    try { await api('/api/ajustes', { taxas: Object.fromEntries($$('[data-tx]', tela).map((i) => [i.dataset.tx, i.value])), alvoDias: $('#alvo').value }); $('#ajErro').textContent = ''; avisar('Salvo. O lucro e a compra sugerida já usam os números novos.'); }
    catch (e) { $('#ajErro').textContent = e.message; }
  };
};
