// Giro · telas. JS puro, sem biblioteca de fora (o gráfico vem de /charts.js, dentro do projeto).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = new Intl.NumberFormat('pt-BR'), nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const brlF = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (c) => brlF.format((c || 0) / 100);
const brl0 = (c) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format((c || 0) / 100);
const MENOS = '−';
const sinal = (v, f = (x) => nf.format(x)) => (v > 0 ? '+' : v < 0 ? MENOS : '') + f(Math.abs(v));
const pct = (v, d = 1) => `${nf1.format(v * 100).replace(/,0$/, d ? ',0' : '')}%`;
const dataBR = (s) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '–';
const diaSemana = (s) => ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(s.slice(0, 10) + 'T12:00').getDay()];

let EU = null, BASE = null, LOJA = null; // LOJA null = as 3

async function api(caminho, dados) {
  const r = await fetch(caminho, dados === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/api/entrar') { mostrarEntrada(); throw new Error(j.erro || 'Entre de novo.'); }
  if (!r.ok) throw new Error(j.erro || 'Algo deu errado.');
  return j;
}
function avisar(msg, mal = false) {
  const a = $('#aviso'); a.textContent = msg; a.className = 'aviso on' + (mal ? ' mal' : '');
  clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.className = 'aviso'; }, mal ? 5200 : 3000);
}
const comLoja = (url) => (LOJA ? url + (url.includes('?') ? '&' : '?') + 'loja=' + LOJA : url);
const nomeLoja = (id) => BASE.lojas.find((l) => l.id === Number(id))?.nome || 'As 3 lojas';
const prod = (id) => BASE.produtos.find((p) => p.id === Number(id));
const recarregarBase = async () => { BASE = await api('/api/base'); };
// unidade de compra no plural certo: 2 fardos, 1 caixa, 3 dúzias
const nomeUC = (p, n = 1) => { const u = (BASE.unidades || {})[p?.unidade_compra] || (p?.fardo > 1 ? 'Fardo' : 'Unidade'); const x = u.toLowerCase(); return n === 1 ? x : x === 'dúzia' ? 'dúzias' : x + 's'; };

/* ---------- acessos (10/12): cada papel vê só as telas dele; o servidor manda a lista ---------- */
let TELAS_OK = [], PAPEIS = {}, SOBRE_PAPEL = {};
// a frente de caixa (tela cheia, 10/12) é a mesma permissão do Vender
const pode = (id) => { if (id === 'pdv') id = 'vender'; return TELAS_OK === 'todas' || (Array.isArray(TELAS_OK) && TELAS_OK.includes(id)); };
const INICIO = { dono: 'hoje', gerente: 'pedidos', caixa: 'vender', atendente: 'pedidos', entregador: 'entregas', contabil: 'contabil' };
const inicio = () => (EU && pode(INICIO[EU.papel]) ? INICIO[EU.papel] : TELAS_OK === 'todas' ? 'hoje' : TELAS_OK[0] || 'pedidos');

/* ---------- ajudas (10/12): dinheiro digitado, telefone, foto, câmera, código de barras, impressão ---------- */
const centDe = (v) => Math.round((Number(String(v ?? '').trim().replace(/\./g, '').replace(',', '.')) || 0) * 100);
const reais = (c) => ((c || 0) / 100).toFixed(2).replace('.', ',');
const foneTxt = (f) => { const x = String(f || '').replace(/\D/g, ''); return x.length >= 10 ? `(${x.slice(0, 2)}) ${x.slice(2, x.length - 4)}-${x.slice(-4)}` : f || ''; };
// foto tirada no celular: reduz para no máximo 1280 px e JPEG, para subir rápido e ocupar pouco
async function fotoComprimida(arq, max = 1280, q = 0.8) {
  if (!arq || !arq.size) return null;
  if (!/^image\//.test(arq.type || '')) throw new Error('Escolha uma foto.');
  const img = await createImageBitmap(arq);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
// câmera do celular como leitor de código de barras (Chrome no Android); sem suporte, avisa e segue no leitor ou digitando
async function escanear(tit = 'Ler o código de barras') {
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) { avisar('Este navegador não lê código pela câmera. Use o leitor ou digite os números.', true); return null; }
  let det;
  try { const ok = await BarcodeDetector.getSupportedFormats(); det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'itf', 'upc_a', 'upc_e', 'qr_code'].filter((f) => ok.includes(f)) }); } catch { avisar('Este navegador não lê código pela câmera. Use o leitor ou digite os números.', true); return null; }
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch { avisar('A câmera não abriu. Libere a câmera para o Giro no navegador.', true); return null; }
  const d = $('#caixa');
  d.innerHTML = `<div class="form"><h2 id="caixaTitulo">${esc(tit)}</h2><p class="lead">Aponte a câmera para o código. Ele lê sozinho.</p><video class="scanner" playsinline muted></video><div class="fim-dialogo"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`;
  const v = $('video', d); v.srcObject = fluxo;
  return new Promise((ok) => {
    let fim = false;
    const parar = (r) => { if (fim) return; fim = true; fluxo.getTracks().forEach((t) => t.stop()); d.onclose = null; if (d.open) d.close(); ok(r); };
    $('[data-fechar]', d).onclick = () => parar(null);
    d.onclose = () => parar(null);
    const ler = async () => { if (fim) return; try { const r = await det.detect(v); if (r[0]?.rawValue) return parar(r[0].rawValue); } catch {} setTimeout(ler, 250); };
    d.showModal(); v.play().catch(() => {}); ler();
  });
}
// código de barras EAN-13 desenhado em SVG (etiqueta da prateleira)
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN_P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function eanSvg(c) {
  if (!/^\d{13}$/.test(c || '')) return `<p class="sem-ean">${esc(c || 'sem código de barras')}</p>`;
  let b = '101'; const p = EAN_P[c[0]];
  for (let i = 1; i <= 6; i++) b += (p[i - 1] === 'L' ? EAN_L : EAN_G)[c[i]];
  b += '01010'; for (let i = 7; i <= 12; i++) b += EAN_R[c[i]]; b += '101';
  const guarda = (i) => i < 3 || (i >= 45 && i < 50) || i >= 92;
  let r = ''; for (let i = 0; i < b.length; i++) if (b[i] === '1') r += `<rect x="${i + 9}" y="0" width="1" height="${guarda(i) ? 56 : 50}"/>`;
  return `<svg class="ean" viewBox="0 0 113 64" role="img" aria-label="Código ${c}">${r}<text x="2" y="63">${c[0]}</text><text x="33" y="63" text-anchor="middle">${c.slice(1, 7)}</text><text x="80" y="63" text-anchor="middle">${c.slice(7)}</text></svg>`;
}
// impressora térmica: 58 ou 80 mm, escolhido em cada computador (Pedidos > Som e impressora)
const PAPEL = () => { try { return localStorage.getItem('giro-papel') === '58' ? '58' : '80'; } catch { return '80'; } };
function imprimir(html) { const el = $('#impressao'); el.innerHTML = html; window.print(); }

/* ---------- entrada e moldura ---------- */
function mostrarEntrada() { $('#app').hidden = true; $('#entrada').hidden = false; $('#login').focus(); }
$('#formEntrada').addEventListener('submit', async (e) => {
  e.preventDefault(); $('#erroEntrada').textContent = '';
  try { await api('/api/entrar', { login: $('#login').value, senha: $('#senha').value }); $('#senha').value = ''; await iniciar(); }
  catch (er) { $('#erroEntrada').textContent = er.message; }
});
$('#minhaSenha').addEventListener('click', () => minhaSenha());
$('#verComo').addEventListener('click', async () => {
  const L = await api('/api/ver-como');
  dialogo(`<h2 id="caixaTitulo">Ver como</h2><p class="lead">Entra no Giro como outra pessoa da equipe, para ver e testar exatamente o que ela vê. Para sair, é só clicar em "Voltar a ser o dono".</p>
    <div class="escolha">${L.map((u, i) => `<label class="opcao"><input type="radio" name="usuario_id" value="${u.id}" ${i ? '' : 'checked'} required><span><b>${esc(u.nome)}</b><small>${esc(PAPEIS[u.papel] || '')}${u.loja ? ' · ' + esc(u.loja) : ''} · login ${esc(u.login)}</small></span></label>`).join('') || '<div class="empty">Ninguém da equipe cadastrado.</div>'}</div>`,
    async (v) => { const r = await api('/api/ver-como', { usuario_id: Number(v.usuario_id) }); location.hash = '#/pedidos'; await iniciar(); avisar(`Agora você está vendo como ${r.nome}.`); });
});
$('#sair').addEventListener('click', async () => { await api('/api/sair', {}).catch(() => {}); location.hash = ''; mostrarEntrada(); });
$('#abrirMenu').addEventListener('click', () => { const m = $('#menu'), on = !m.classList.contains('open'); m.classList.toggle('open', on); $('#abrirMenu').setAttribute('aria-expanded', on); });

const TELAS = [
  ['Dia a dia', [['hoje', 'Hoje'], ['pedidos', 'Pedidos'], ['entregas', 'Entregas'], ['atendimento', 'Atendimento'], ['vender', 'Vender'], ['pdv', 'Frente de caixa'], ['vendas', 'Vendas e devoluções'], ['caixa', 'Caixa'], ['cupons', 'Cupons fiscais']]],
  ['Dinheiro', [['lucro', 'Faturamento e lucro'], ['relatorios', 'Relatórios'], ['precos', 'Preços e margem'], ['contabil', 'Contabilidade']]],
  ['Estoque', [['estoque', 'Estoque'], ['compras', 'Compras e notas'], ['validade', 'Validade'], ['inventario', 'Inventário'], ['quebras', 'Quebras']]],
  ['Zé Delivery', [['ze', 'Margem e indicadores']]],
  ['Clientes', [['clientes', 'Clientes'], ['mapa', 'Mapa das cidades']]],
  ['Sistema', [['cadastros', 'Cadastros'], ['integracoes', 'Integrações e ajustes'], ['registro', 'Quem fez o quê']]],
];
function montarMenu() {
  $('#nav').innerHTML = TELAS.map(([g, itens]) => {
    const vis = itens.filter(([id]) => pode(id));
    return vis.length ? `<p class="grupo">${g}</p>` + vis.map(([id, nome]) => `<a class="nav-item" href="#/${id}" data-tela="${id}">${nome}${id === 'pedidos' ? '<span class="cont" id="contPedidos"></span>' : id === 'atendimento' ? '<span class="cont" id="contZap"></span>' : id === 'entregas' ? '<span class="cont" id="contEnt"></span>' : id === 'cupons' ? '<span class="cont" id="contCup"></span>' : ''}</a>`).join('') : '';
  }).join('');
  $('#quem').textContent = EU.papel === 'dono' ? `${EU.nome} · dono` : `${EU.nome} · ${PAPEIS[EU.papel] || EU.papel}${EU.loja_id ? ' · ' + nomeLoja(EU.loja_id) : ''}`;
  $('#verComo').hidden = EU.papel !== 'dono' || !!EU.como;
  let fx = $('#faixaComo'); if (!fx) { fx = document.createElement('div'); fx.id = 'faixaComo'; fx.className = 'faixa-como'; $('#app').prepend(fx); }
  fx.hidden = !EU.como;
  fx.innerHTML = EU.como ? `<span>Você (${esc(EU.como.nome)}) está vendo o Giro como <b>${esc(EU.nome)}</b>, do jeito que essa pessoa vê. O que fizer aqui fica gravado como "${esc(EU.login)}".</span><button type="button" class="btn" id="voltarDono">Voltar a ser o dono</button>` : '';
  if (EU.como) $('#voltarDono').onclick = async () => { await api('/api/ver-como', {}); location.hash = '#/hoje'; LOJA = null; await iniciar(); avisar('De volta como dono.'); };
  const seg = $('#lojas');
  if (EU.papel === 'dono' || EU.papel === 'contabil') {
    seg.hidden = false;
    seg.innerHTML = [[null, 'As 3 lojas'], ...BASE.lojas.map((l) => [l.id, l.nome.replace('Loja ', '')])].map(([id, n]) => `<button type="button" data-loja="${id ?? ''}" aria-pressed="${String((id ?? null) === LOJA)}">${esc(n)}</button>`).join('');
  } else { seg.hidden = true; LOJA = EU.loja_id; }
}
$('#lojas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-loja]'); if (!b) return;
  LOJA = b.dataset.loja ? Number(b.dataset.loja) : null;
  $$('#lojas button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  VIGIA.n = VIGIA.wa = null; vigiarPedidos();
  abrirTela();
});
const hojeLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function relogio() { const d = new Date(); $('#relogio').textContent = `${diaSemana(hojeLocal(d))}, ${d.toLocaleDateString('pt-BR')} · ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; }

async function iniciar() {
  const r = await api('/api/eu');
  aplicarTema(r.tema);
  if (!r.eu) return mostrarEntrada();
  EU = r.eu; TELAS_OK = r.telas || []; PAPEIS = r.papeis || {}; SOBRE_PAPEL = r.sobrePapel || {}; BASE = await api('/api/base');
  $('#entrada').hidden = true; $('#app').hidden = false;
  montarMenu(); relogio(); clearInterval(iniciar.r); iniciar.r = setInterval(relogio, 30e3);
  VIGIA.n = VIGIA.wa = null; vigiarPedidos(); clearInterval(VIGIA.t); VIGIA.t = setInterval(vigiarPedidos, 8000);
  if (!location.hash) location.hash = '#/' + inicio();
  abrirTela();
}
window.addEventListener('hashchange', abrirTela);
async function abrirTela() {
  if (!EU) return;
  let id = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'hoje';
  if (!pode(id) || !TELA[id]) id = inicio();
  $$('#nav .nav-item').forEach((a) => (a.dataset.tela === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('#menu').classList.remove('open'); $('#abrirMenu').setAttribute('aria-expanded', 'false');
  // cada abertura ganha uma folha nova: a tela lenta (Hoje) que termina depois não escreve por cima da que a pessoa abriu
  const velha = $('#tela'), tela = velha.cloneNode(false), vez = ++abrirTela.vez;
  velha.replaceWith(tela);
  tela.innerHTML = '<p class="nota">Carregando</p>';
  try { await TELA[id](tela); } catch (e) { if (vez === abrirTela.vez) tela.innerHTML = `<div class="empty">Não deu para abrir esta tela: ${esc(e.message)}</div>`; }
  if (vez === abrirTela.vez) tela.focus?.();
}
abrirTela.vez = 0;
const titulo = (h1, sub = '', acoes = '') => `<div class="title-row"><div><h1>${h1}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${acoes ? `<div class="acoes">${acoes}</div>` : ''}</div>`;
const pilula = (s) => ({ ruptura: '<span class="pill neg">Acabou</span>', abaixo: '<span class="pill warn">Abaixo do mínimo</span>', comprar: '<span class="pill">Comprar</span>', parado: '<span class="pill">Parado</span>', ok: '<span class="pill pos">Ok</span>' })[s] || '';
const cobre = (d) => (d == null ? '<span class="zero">–</span>' : d < 1 ? 'menos de 1 dia' : `${nf.format(Math.floor(d))} ${Math.floor(d) === 1 ? 'dia' : 'dias'}`);

/* ---------- diálogo ---------- */
function dialogo(html, aoEnviar) {
  const d = $('#caixa'); d.innerHTML = `<form method="dialog" class="form">${html}<p class="erro" role="alert"></p><div class="fim-dialogo"><button type="button" class="btn" value="cancel" data-fechar>Cancelar</button><button class="btn primary" type="submit">Confirmar</button></div></form>`;
  const f = $('form', d);
  $('[data-fechar]', d).onclick = () => d.close();
  f.onsubmit = async (e) => { e.preventDefault(); const bt = $('[type=submit]', f); bt.disabled = true; try { await aoEnviar(Object.fromEntries(new FormData(f)), f); d.close(); } catch (er) { $('.erro', f).textContent = er.message; } finally { bt.disabled = false; } };
  d.showModal(); $('input, select, textarea', f)?.focus();
}
const opcoesLojas = (sel, sem) => BASE.lojas.filter((l) => l.id !== sem).map((l) => `<option value="${l.id}" ${l.id === Number(sel) ? 'selected' : ''}>${esc(l.nome)}</option>`).join('');

function acaoPromo(l, depois) {
  // preço que ainda paga o custo e chama atenção: 8% acima do custo, arredondado para ,49 ou ,99
  const alvo = Math.max(l.custo_cent * 1.08, l.custo_cent + 30), sug = Math.min(l.preco_cent - 10, Math.ceil(alvo / 50) * 50 - 1);
  const dias = Math.max(1, Math.min(30, (l.dias ?? 10) - 1));
  dialogo(`<h2 id="caixaTitulo">Promoção de ${esc(l.nome)}</h2><p class="lead">${esc(l.loja)} · ${nf.format(l.qtd)} ${esc(l.unidade)} no lote que vence em ${dataBR(l.validade)}. Hoje sai a ${brl(l.preco_cent)} e custa ${brl(l.custo_cent)}.</p>
    <div class="linha-form"><div class="field"><label for="pp">Preço na promoção</label><input class="input" id="pp" name="preco" inputmode="decimal" value="${(sug / 100).toFixed(2).replace('.', ',')}" required></div>
    <div class="field"><label for="pd">Por quantos dias</label><input class="input" id="pd" name="dias" type="number" min="1" max="60" value="${dias}" required></div>
    <div class="field"><label for="pl">Onde</label><select class="input" id="pl" name="loja"><option value="${l.loja_id}">Só na ${esc(l.loja)}</option><option value="">Nas 3 lojas</option></select></div></div>`,
  async (v) => { await api('/api/promocoes', { produto_id: l.produto_id, loja: v.loja ? Number(v.loja) : null, preco: v.preco, dias: v.dias, motivo: `Lote vence em ${dataBR(l.validade)}` }); avisar('Promoção ligada. Ela já vale no Vender.'); depois?.(); });
}
function acaoTransferir(l, depois) {
  const d = l.destino;
  dialogo(`<h2 id="caixaTitulo">Mandar ${esc(l.nome)} para outra loja</h2><p class="lead">${d ? `A ${esc(d.loja)} vende esse item mais rápido e daria conta de uns ${nf.format(d.livre)} antes de ${dataBR(l.validade)}.` : 'Escolha a loja que recebe.'}</p>
    <div class="linha-form"><div class="field"><label for="tp">Para</label><select class="input" id="tp" name="para">${opcoesLojas(d?.loja_id, l.loja_id)}</select></div>
    <div class="field"><label for="tq">Quantidade (${esc(l.unidade)})</label><input class="input" id="tq" name="qtd" type="number" min="1" max="${l.qtd}" value="${d ? d.qtd : l.sobra || l.qtd}" required></div></div>`,
  async (v) => { await api('/api/transferencias', { de: l.loja_id, para: Number(v.para), produto_id: l.produto_id, qtd: Number(v.qtd), lote_id: l.lote_id }); avisar('Transferência lançada. O estoque das duas lojas já mudou.'); depois?.(); });
}
const campoFoto = () => `<div class="field"><label for="qf">Foto do que quebrou${BASE.quebraComFoto ? ' (obrigatória)' : ' (se quiser)'}</label><input class="input" id="qf" name="foto" type="file" accept="image/*" capture="environment" ${BASE.quebraComFoto ? 'required' : ''}></div>`;
function acaoQuebra(l, depois) {
  dialogo(`<h2 id="caixaTitulo">Lançar quebra</h2><p class="lead">${esc(l.nome)} · ${esc(l.loja || nomeLoja(l.loja_id))}${l.validade ? ` · lote de ${dataBR(l.validade)}` : ''}</p>
    <div class="linha-form"><div class="field"><label for="qq">Quantidade</label><input class="input" id="qq" name="qtd" type="number" min="1" ${l.qtd ? `max="${l.qtd}"` : ''} value="${l.risco === 'vencido' ? l.qtd : 1}" required></div>
    <div class="field"><label for="qm">Motivo</label><select class="input" id="qm" name="motivo">${BASE.motivos.map((m) => `<option ${l.risco === 'vencido' && m === 'Vencido' ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>${campoFoto()}`,
  async (v) => { const foto = await fotoComprimida(v.foto); if (BASE.quebraComFoto && !foto) throw new Error('Tire a foto do que quebrou: é a regra da loja.'); const r = await api('/api/quebras', { loja: l.loja_id, produto_id: l.produto_id, qtd: Number(v.qtd), motivo: v.motivo, lote_id: l.lote_id, foto: foto || undefined }); avisar(`Quebra lançada: ${brl(r.valor_cent)} no custo.`); depois?.(); });
}

/* ---------- cancelar e devolver venda (motivo obrigatório, com motivos prontos) ---------- */
const MOTIVOS_CANCELAR = ['Cliente desistiu', 'Venda lançada errada', 'Pedido cancelado no app', 'Pagamento não passou'];
const MOTIVOS_DEVOLVER = ['Produto com defeito', 'Produto vencido', 'Veio errado', 'Cliente trocou', 'Cliente desistiu'];
const camposMotivo = (lista) => `<div class="field"><label for="mtv">Motivo</label><div class="chips" data-chips>${lista.map((m) => `<button type="button" class="chip" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div><input class="input mt-s" id="mtv" name="motivo" placeholder="Escolha acima ou escreva" required maxlength="160"></div>`;
const ligarChips = () => { const c = $('#caixa [data-chips]'); if (c) c.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; $('#mtv').value = b.dataset.m; $$('.chip', c).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }; };
const resumoVenda = (v) => `#${v.id} · ${dataBR(v.criado_em)} ${v.criado_em.slice(11, 16)} · ${esc(v.loja)} · ${BASE.canais[v.canal]}${v.ref ? ' ' + esc(v.ref) : ''} · ${brl(v.total_cent)}`;
function acaoCancelar(v, depois) {
  dialogo(`<h2 id="caixaTitulo">Cancelar a venda inteira</h2><p class="lead">${resumoVenda(v)}<br>Todo o produto volta para o estoque, no lote de onde saiu, e ${brl(v.total_cent)} saem do caixa${v.criado_em.slice(0, 10) === BASE.hoje ? ' de hoje' : ' de hoje, como estorno'}.</p>${camposMotivo(MOTIVOS_CANCELAR)}`,
    async (x) => { const r = await api(`/api/vendas/${v.id}/cancelar`, { motivo: x.motivo }); avisar(`Venda cancelada: ${nf.format(r.itens)} ${r.itens === 1 ? 'item voltou' : 'itens voltaram'} para o estoque e ${brl(r.valor_cent)} saíram do caixa.`); depois?.(); });
  ligarChips();
}
function acaoDevolver(v, depois) {
  dialogo(`<h2 id="caixaTitulo">Troca ou devolução</h2><p class="lead">${resumoVenda(v)}<br>Marque só o que voltou. Volta para o estoque e o valor desses itens sai do caixa de hoje. O resto da venda continua.</p>
    <table class="carrinho devolver"><thead><tr><th>Produto</th><th class="n">Vendido</th><th class="n">Voltou</th><th class="n">Valor</th></tr></thead><tbody>${v.itens.map((i, k) => `<tr><td>${esc(i.nome)}<span class="sub">${brl(i.preco_cent)} cada</span></td><td class="n num">${nf.format(i.qtd)}</td>
      <td class="n"><span class="qtd"><button type="button" data-dm="${k}" aria-label="Menos">${MENOS}</button><input name="q${k}" data-dq="${k}" value="0" inputmode="numeric" aria-label="Quantos ${esc(i.nome)} voltaram"><button type="button" data-dp="${k}" aria-label="Mais">+</button></span></td><td class="n num" data-dv="${k}">${brl(0)}</td></tr>`).join('')}</tbody></table>
    <div class="total-venda"><span class="cinza">Sai do caixa</span><span class="valor" id="totDev">${brl(0)}</span></div>${camposMotivo(MOTIVOS_DEVOLVER)}`,
    async (x) => { const itens = v.itens.map((i, k) => ({ produto_id: i.produto_id, qtd: Number(x['q' + k]) || 0 })); const r = await api(`/api/vendas/${v.id}/devolver`, { itens, motivo: x.motivo }); avisar(r.cancelada ? `Voltou tudo: ${brl(r.valor_cent)} saíram do caixa e a venda ficou cancelada.` : `Devolução lançada: ${brl(r.valor_cent)} saíram do caixa. A venda agora é de ${brl(r.total_cent)}.`); depois?.(); });
  const d = $('#caixa');
  const conta = () => { let t = 0; v.itens.forEach((i, k) => { const inp = $(`[data-dq="${k}"]`, d); const q = Math.max(0, Math.min(i.qtd, parseInt(inp.value, 10) || 0)); inp.value = q; t += q * i.preco_cent; $(`[data-dv="${k}"]`, d).textContent = brl(q * i.preco_cent); }); $('#totDev', d).textContent = brl(t); };
  $('.devolver', d).onclick = (e) => { const m = e.target.closest('[data-dm]'), p = e.target.closest('[data-dp]'); const k = (m || p)?.dataset.dm ?? (m || p)?.dataset.dp; if (k == null) return; const inp = $(`[data-dq="${k}"]`, d); inp.value = (parseInt(inp.value, 10) || 0) + (p ? 1 : -1); conta(); };
  $('.devolver', d).oninput = conta;
  ligarChips(); $(`[data-dp="0"]`, d)?.focus();
}

/* ---------- a corrida contra a validade (o que vence antes de vender) ---------- */
let GRUPO = 0;
function corrida(lotes, depois, { escala = 30, vazio = 'Nenhum lote vai vencer antes de vender, no ritmo das últimas 4 semanas.' } = {}) {
  const g = 'c' + ++GRUPO;
  if (!lotes.length) return `<div class="empty">${vazio}</div>`;
  const W = 300, x = (d) => Math.max(0, Math.min(W, (d / escala) * W));
  const linhas = lotes.map((l, i) => {
    const vence = l.dias, vende = l.diasParaVender;
    const xv = x(vence), xd = vende == null ? W : x(vende), passa = vende == null || vende > escala;
    const risco = l.risco !== 'ok';
    const svg = `<svg class="trilha" viewBox="-4 0 ${W + 8} 34" preserveAspectRatio="none" role="img" aria-label="Vence em ${vence} dias; no ritmo atual acaba em ${vende == null ? 'nunca' : Math.round(vende) + ' dias'}">
      <line class="base" x1="0" x2="${W}" y1="17" y2="17"/>
      ${risco ? `<line class="sobra" x1="${Math.max(xv, 0)}" x2="${xd}" y1="17" y2="17"/>` : `<line class="ok" x1="0" x2="${xd}" y1="17" y2="17"/>`}
      ${vence >= 0 ? `<line class="vence" x1="${xv}" x2="${xv}" y1="6" y2="28"/>` : ''}
      <circle class="ponto" cx="${xd}" cy="17" r="${passa ? 0 : 4.5}"/>
      ${passa ? `<path class="ponto" d="M${W - 7} 11 L${W} 17 L${W - 7} 23 Z"/>` : ''}
    </svg>`;
    const acao = !risco ? '' : l.risco === 'vencido' ? `<button type="button" class="card-link" data-acao="quebra" data-g="${g}" data-i="${i}">Lançar quebra</button>`
      : l.promo ? `<span class="cinza">Promoção até ${dataBR(l.promo.fim)}</span>`
      : l.destino ? `<button type="button" class="card-link" data-acao="transferir" data-g="${g}" data-i="${i}">Mandar para a ${esc(l.destino.loja)}</button>`
      : `<button type="button" class="card-link" data-acao="promo" data-g="${g}" data-i="${i}">Fazer promoção</button>`;
    const quando = vence < 0 ? `<span class="neg">venceu há ${-vence} ${-vence === 1 ? 'dia' : 'dias'}</span>` : vence === 0 ? '<span class="neg">vence hoje</span>' : `vence em ${vence} ${vence === 1 ? 'dia' : 'dias'} (${dataBR(l.validade)})`;
    const ritmo = l.porDia > 0 ? `vende ${nf1.format(l.porDia * 7)} por semana` : 'sem venda em 4 semanas';
    return `<div class="lote"><div><span class="nome">${esc(l.nome)}</span><span class="onde">${esc(l.loja)} · ${nf.format(l.qtd)} ${esc(l.unidade)} · ${quando}</span></div>
      <div class="trilha-box">${vence < 0 ? '<p class="vencido">Fora da validade: o Vender já não deixa sair. Tire da geladeira e lance a quebra.</p>' : svg}</div>
      <div class="fim">${risco ? `sobram ${nf.format(l.sobra)} · <b>${brl(l.sobra_cent)}</b>` : 'vende a tempo'}<small>${ritmo}</small>${acao}</div></div>`;
  }).join('');
  setTimeout(() => $$(`[data-acao][data-g="${g}"]`).forEach((b) => { b.onclick = () => { const l = lotes[b.dataset.i]; ({ promo: acaoPromo, transferir: acaoTransferir, quebra: acaoQuebra })[b.dataset.acao](l, depois); }; }));
  return `<div class="escala"><span>hoje</span><span>${escala / 2} dias</span><span>${escala} dias</span></div><div class="corrida">${linhas}</div>`;
}
const legendaCorrida = `<p class="leg-corrida"><span><svg width="4" height="14"><line x1="2" x2="2" y1="0" y2="14" stroke="#c4242a" stroke-width="2"/></svg>vence</span><span><svg width="10" height="10"><circle cx="5" cy="5" r="4.5" fill="#121516"/></svg>acaba no ritmo de hoje</span><span><svg width="16" height="6"><line x1="0" x2="16" y1="3" y2="3" stroke="#c4242a" stroke-opacity=".28" stroke-width="4"/></svg>o que não vende a tempo</span></p>`;

/* ======================================================================= */
const TELA = {};

// filtro de data da tela inicial (04/12): um dia (Hoje, Ontem ou a data) ou um período (De e até)
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const diaMais = (s, n) => { const d = new Date(s.slice(0, 10) + 'T12:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

TELA.hoje = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), qDe = qs.get('de');
  const H = await api('/api/hoje' + (qDe ? '?' + new URLSearchParams({ de: qDe, ate: qs.get('ate') || qDe }) : '')), R = H.resumo;
  const sel = R.porLoja.find((x) => x.loja_id === LOJA) || R.porLoja[0];
  const hora = R.agora.slice(11, 16), hojeTxt = R.agora.slice(0, 10), ontem = diaMais(hojeTxt, -1);
  // o período escolhido: título, contra o que compara e o nome das duas linhas do gráfico
  const um = R.dias === 1, ds = diaSemana(R.de), dsA = diaSemana(R.comparadoDe);
  const nomeTitulo = um ? (R.hoje ? `Hoje, ${ds} ${dataBR(R.de)}` : R.de === ontem ? `Ontem, ${ds} ${dataBR(R.de)}` : `${maiuscula(ds)}, ${dataBR(R.de)}`) : `De ${dataBR(R.de)} a ${dataBR(R.ate)}`;
  const contra = um ? (R.hoje ? `que ${ds} passada até ${hora}` : `que ${dsA} ${dataBR(R.comparadoDe)}`) : R.mes ? `que os mesmos dias de ${MESES[Number(R.comparadoDe.slice(5, 7)) - 1]}` : `que os ${R.dias} dias antes`;
  const linhaAtual = um ? (R.hoje ? 'hoje' : `${ds} ${dataBR(R.de)}`) : `${dataBR(R.de)} a ${dataBR(R.ate)}`;
  const linhaAntes = um ? (R.hoje ? `${ds} passada` : `${dsA} ${dataBR(R.comparadoDe)}`) : `${dataBR(R.comparadoDe)} a ${dataBR(R.comparadoAte)}`;
  const tituloGrafico = (x) => `${um ? 'Vendido no dia, hora a hora' : 'Vendido por dia'} · ${x.loja}`;
  const atalhos = [['Hoje', hojeTxt, hojeTxt], ['Ontem', ontem, ontem], ['7 dias', diaMais(hojeTxt, -6), hojeTxt], ['30 dias', diaMais(hojeTxt, -29), hojeTxt], ['Este mês', hojeTxt.slice(0, 8) + '01', hojeTxt]];
  const marcado = atalhos.findIndex(([, de, ate]) => de === R.de && ate === R.ate);
  const filtro = `<div class="filtro-data"><div class="segmented" role="group" aria-label="Período">${atalhos.map(([n, de, ate], i) => `<button type="button" data-de="${de}" data-ate="${ate}" aria-pressed="${i === marcado}">${n}</button>`).join('')}</div>
    <div class="datas"><label for="fde">De</label><input class="input" type="date" id="fde" value="${R.de}" max="${hojeTxt}"><label for="fate">até</label><input class="input" type="date" id="fate" value="${R.ate}" max="${hojeTxt}"></div></div>`;
  const val = H.validade, top = val.lotes[0];
  const achado = top ? `No ritmo das últimas 4 semanas, <b>${brl0(val.emRisco_cent)}</b> em produto vence antes de vender. O maior é ${esc(top.nome)} na ${esc(top.loja)}.` : 'Nenhum lote vence antes de vender.';
  const kpis = R.porLoja.map((x) => { const d = x.atual.total - x.comparado.total, d28 = x.atual.total - (x.antes28?.total ?? 0); return `<button type="button" class="kpi" role="tab" aria-selected="${x.loja_id === sel.loja_id}" data-k="${x.loja_id ?? ''}">
    <span class="kpi-label">${esc(x.loja)}</span><span class="kpi-value num">${brl0(x.atual.total)}</span>
    <span class="delta num"><span class="${d >= 0 ? 'up' : 'down'}">${sinal(d / 100, (v) => brl0(v * 100))}</span> ${contra}</span>
    ${R.comparado28De && x.antes28 ? `<span class="delta num d28"><span class="${d28 >= 0 ? 'up' : 'down'}">${sinal(d28 / 100, (v) => brl0(v * 100))}</span> que ${um ? `${diaSemana(R.comparado28De)} ${dataBR(R.comparado28De)}` : `${dataBR(R.comparado28De)} a ${dataBR(R.comparado28Ate)}`}, 4 semanas antes</span>` : ''}</button>`; }).join('');
  const cx = H.caixaOntem.lojas.map((l) => {
    const cs = l.canais.filter((c) => !['balcao', 'zap'].includes(c.canal)), abertos = cs.filter((c) => !c.fechado), dif = cs.filter((c) => c.fechado).reduce((s, c) => s + c.fechado.diferenca_cent, 0);
    const txt = abertos.length ? `<span class="pill warn">Falta fechar</span>` : dif ? `<span class="neg num">${sinal(dif / 100, (v) => brl(v * 100))}</span>` : '<span class="pill pos">Bateu</span>';
    return `<div class="item"><span>${esc(l.loja)}</span><span class="n">${txt}</span><span class="sub">${abertos.length ? abertos.map((c) => c.nome).join(', ') + ' sem fechamento' : dif ? esc(cs.find((c) => c.fechado?.diferenca_cent)?.fechado.obs || '') : 'Repasse do Zé e do iFood conferido'}</span></div>`;
  }).join('');
  const mg = H.margem.slice(0, 3).map((m) => `<div class="item"><span>${esc(m.nome)}</span><span class="n num">${pct(m.margemAntes)} → <b class="neg">${pct(m.margem)}</b><small>${brl0(m.perdaSemana_cent)} a menos por semana</small></span><span class="sub">vende <b>${nf.format(m.semana)}</b> por semana · custo ${brl(m.custoAntes_cent)} → ${brl(m.custo_cent)} · preço ${brl(m.preco_cent)}</span></div>`).join('');
  const maxQ = Math.max(1, ...H.quebras.porMotivo.map((x) => x.valor_cent));
  const qb = H.quebras.porMotivo.map((x) => `<div class="item"><span>${esc(x.nome)}</span><span class="n num">${brl(x.valor_cent)}</span><span class="sub barra" aria-hidden="true"><span data-w="${Math.round((x.valor_cent / maxQ) * 100)}"></span></span></div>`).join('');
  const comprar = (LOJA ? H.comprar.filter((c) => c.loja_id === LOJA) : H.comprar).slice(0, 6);
  const comp = comprar.map((c) => `<div class="item"><span>${esc(c.nome)}</span><span class="n num">${c.sugerido ? `${nf.format(c.sugerido / c.fardo)} ${c.fardo > 1 ? (c.sugerido / c.fardo === 1 ? 'fardo' : 'fardos') : esc(c.unidade)}` : '–'}<small>${c.fardo > 1 ? `${nf.format(c.sugerido)} un` : ''}</small></span>
    <span class="sub">${esc(c.loja)} · tem ${nf.format(c.estoque)} · ${c.situacao === 'ruptura' ? '<span class="neg">acabou</span>' : 'cobre ' + cobre(c.cobertura)} · vende ${nf.format(c.semana)} por semana</span></div>`).join('');
  const lotes = LOJA ? val.lotes.filter((l) => l.loja_id === LOJA) : val.lotes;
  const avisos = (LOJA ? H.avisos.filter((a) => !a.loja_id || a.loja_id === LOJA) : H.avisos).slice(0, 8);
  const avs = avisos.map((a) => `<div class="item aviso-item"><span>${esc(a.txt)}</span><span class="n"><button type="button" class="btn ghost" data-visto="${a.id}">Visto</button></span><span class="sub">${esc(a.loja || 'Todas as lojas')} · ${dataBR(a.criado_em)} ${String(a.criado_em || '').slice(11, 16)}</span></div>`).join('');
  const paradoL = (LOJA ? H.parado.linhas.filter((l) => l.loja_id === LOJA) : H.parado.linhas).slice(0, 6);
  const parado = paradoL.map((l) => `<div class="item"><span>${esc(l.nome)}</span><span class="n num">${brl0(l.acima_cent)}<small>${nf.format(l.acima)} acima do teto</small></span><span class="sub">${esc(l.loja)} · tem ${nf.format(l.estoque)}, vende ${nf.format(l.semana)} por semana, o teto é ${nf.format(l.teto)}</span></div>`).join('');

  tela.innerHTML = titulo(nomeTitulo, achado, '<a class="btn primary" href="#/vender">Nova venda</a>') + `
  <section class="panel painel-hoje" aria-label="Vendas do período">
    ${filtro}
    <div class="kpis entities" role="tablist">${kpis}</div>
    <div class="grafico"><div class="chart-head"><h3>${esc(tituloGrafico(sel))}</h3><p class="legenda"><span><i></i>${esc(linhaAtual)}</span><span><i class="antes"></i>${esc(linhaAntes)}</span></p></div><div class="chart" id="gHoje"></div></div>
  </section>
  <div class="grid mt">
    <section class="panel s7"><header><div><h2>O que vence antes de vender</h2><p>Validade de cada lote contra o ritmo de venda da loja nas últimas 4 semanas</p></div><a class="card-link" href="#/validade">Ver os ${val.total}</a></header>
      ${legendaCorrida}${corrida(lotes, () => abrirTela())}</section>
    <section class="panel s5"><header><div><h2>Comprar esta semana</h2><p>Para cobrir ${H.alvoDias} dias de venda mais o mínimo de cada loja</p></div><a class="card-link" href="#/estoque?aba=comprar">Pedido completo</a></header>
      <div class="lista">${comp || '<div class="empty">Nada para comprar agora.</div>'}</div></section>
    <section class="panel s4"><header><h2>Caixa de ontem</h2><a class="card-link" href="#/caixa">Abrir caixa</a></header><div class="lista">${cx}</div></section>
    <section class="panel s4"><header><h2>Custo subiu, preço não</h2><a class="card-link" href="#/precos">Preços</a></header><div class="lista">${mg || '<div class="empty">Nenhum custo subiu sem o preço acompanhar.</div>'}</div></section>
    <section class="panel s4"><header><h2>Quebras em 30 dias</h2><a class="card-link" href="#/quebras">${brl(H.quebras.total_cent)}</a></header><div class="lista">${qb || '<div class="empty">Nenhuma quebra lançada.</div>'}</div>${H.quebras.total ? `<p class="rodape"><span>${nf.format(H.quebras.comFoto)} de ${nf.format(H.quebras.total)} com foto</span></p>` : ''}</section>
    <section class="panel s5"><header><div><h2>Dinheiro parado</h2><p>Estoque acima do teto de ${H.alvoDias} dias de venda, pelo custo</p></div><a class="card-link" href="#/estoque?situacao=acima">${brl0(H.parado.acima_cent)}</a></header><div class="lista">${parado || '<div class="empty">Nada acima do teto.</div>'}</div></section>
    <section class="panel s7"><header><div><h2>Avisos</h2><p>Nota para dar entrada, nota diferente da ordem, código novo no Zé, margem do Zé</p></div></header><div class="lista">${avs || '<div class="empty">Nenhum aviso em aberto.</div>'}</div></section>
  </div>`;
  $$('.barra span[data-w]', tela).forEach((s) => { s.style.width = s.dataset.w + '%'; });
  const desenhar = (x) => Charts.line($('#gHoje'), { labels: R.rotulos, series: [{ name: maiuscula(linhaAtual), values: x.serie.map((v) => (v == null ? null : v / 100)) }, { name: maiuscula(linhaAntes), values: x.antes.map((v) => v / 100), colour: getComputedStyle(document.documentElement).getPropertyValue('--chart-muted').trim() }], format: (v) => brl0(v * 100), height: 230 });
  desenhar(sel);
  $$('.painel-hoje .kpi', tela).forEach((k) => { k.onclick = () => { $$('.painel-hoje .kpi', tela).forEach((o) => o.setAttribute('aria-selected', String(o === k))); const x = R.porLoja.find((p) => String(p.loja_id ?? '') === k.dataset.k); $('#gHoje').innerHTML = ''; $('.chart-head h3', tela).textContent = tituloGrafico(x); desenhar(x); }; });
  // filtro: atalho ou De/até; hoje volta para o endereço limpo
  const irPara = (de, ate) => { if (de > ate) [de, ate] = [ate, de]; location.hash = de === hojeTxt && ate === hojeTxt ? '#/hoje' : '#/hoje?' + new URLSearchParams({ de, ate }); };
  $$('.filtro-data [data-de]', tela).forEach((b) => { b.onclick = () => irPara(b.dataset.de, b.dataset.ate); });
  const mudouData = () => { const de = $('#fde').value, ate = $('#fate').value; if (de && ate) irPara(de, ate); };
  $('#fde').onchange = mudouData; $('#fate').onchange = mudouData;
  $$('[data-visto]', tela).forEach((b) => { b.onclick = async () => { try { await api(`/api/avisos/${b.dataset.visto}/visto`, {}); b.closest('.item').remove(); } catch (e) { avisar(e.message, true); } }; });
};

/* ---------- vendas e devoluções: achar qualquer venda, cancelar ou devolver parte ---------- */
TELA.vendas = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), busca = qs.get('q') || '', dia = qs.get('dia') || BASE.hoje, canal = qs.get('canal') || '', de = qs.get('de') || '', ate = qs.get('ate') || de;
  const pr = new URLSearchParams(busca ? { busca } : de ? { de, ate } : { dia }); if (canal) pr.set('canal', canal);
  const V = await api(comLoja('/api/vendas/lista?' + pr));
  const vende = pode('vender'), irV = (mud) => { const p = new URLSearchParams({ ...(de ? { de, ate } : { dia }), ...(canal ? { canal } : {}), ...(busca ? { q: busca } : {}), ...mud }); for (const [k, v] of [...p]) if (!v) p.delete(k); location.hash = '#/vendas?' + p; };
  const ativas = V.vendas.filter((v) => !v.cancelada_em), est = V.vendas.flatMap((v) => v.estornos);
  const sub = busca ? `${nf.format(V.vendas.length)} ${V.vendas.length === 1 ? 'venda achada' : 'vendas achadas'} nos últimos 90 dias.`
    : `${nf.format(ativas.length)} vendas, ${brl(ativas.reduce((s, v) => s + v.total_cent, 0))}.${est.length ? ` ${nf.format(est.length)} ${est.length === 1 ? 'estorno' : 'estornos'}: ${brl(est.reduce((s, e) => s + e.valor_cent, 0))}.` : ''}`;
  tela.innerHTML = titulo('Vendas e devoluções', `${esc(nomeLoja(LOJA))}${canal ? ' · ' + esc(BASE.canais[canal] || canal) : ''} · ${busca ? '' : de ? `De ${dataBR(de)} a ${dataBR(ate)}. ` : `${diaSemana(V.dia)}, ${dataBR(V.dia)}. `}${sub} Cancelar devolve tudo; devolver item devolve só o que voltou. Os dois pedem motivo e ficam no histórico.`,
    `<label class="cinza" for="vdia">Dia</label><input class="input" type="date" id="vdia" value="${V.dia}" max="${BASE.hoje}">`) +
    `<div class="filtros"><input class="input busca" id="vb" type="search" placeholder="Cliente, telefone, número do pedido do app ou #número da venda" aria-label="Buscar venda" value="${esc(busca)}"><div class="segmented" id="vcanal" role="group" aria-label="Canal">${[['', 'Todos'], ...Object.entries(BASE.canais)].map(([k, n]) => `<button type="button" data-vc="${k}" aria-pressed="${k === canal}">${n}</button>`).join('')}</div>${busca || de || canal ? '<a class="card-link" href="#/vendas">Limpar filtros</a>' : ''}</div>
    <div class="table-wrap"><table class="vendas-lista"><thead><tr><th>Venda</th><th>Quando</th><th>Loja e canal</th><th>Cliente</th><th>Itens</th><th class="n">Total</th><th></th></tr></thead><tbody>${V.vendas.map((v) => `<tr class="${v.cancelada_em ? 'cancelada' : ''}">
      <td class="num">#${v.id}</td><td class="num">${dataBR(v.criado_em)} ${v.criado_em.slice(11, 16)}</td><td>${esc(v.loja)}<span class="sub">${BASE.canais[v.canal]}${v.ref ? ' · ' + esc(v.ref) : ''}</span></td>
      <td>${v.cliente != null || v.fone ? `${esc(v.cliente || 'Sem nome')}<span class="sub num">(${v.fone.slice(0, 2)}) ${v.fone.slice(2, 7)}-${v.fone.slice(7)}</span>` : '<span class="cinza">sem cliente</span>'}</td>
      <td>${v.itens.map((i) => `${nf.format(i.qtd)}× ${esc(i.nome)}`).join('<br>') || '<span class="cinza">nada (voltou tudo)</span>'}${v.estornos.map((e) => `<span class="estorno">${e.tipo === 'cancelamento' ? 'Cancelada' : 'Devolveu ' + e.itens.map((i) => `${nf.format(i.qtd)}× ${esc(i.nome)}`).join(', ')} em ${dataBR(e.criado_em)} ${e.criado_em.slice(11, 16)} por ${esc(e.usuario)} · ${brl(e.valor_cent)} · ${esc(e.motivo)}</span>`).join('')}</td>
      <td class="n">${v.cancelada_em ? `<s class="cinza">${brl(v.estornos.reduce((s, e) => s + e.valor_cent, 0) || v.total_cent)}</s>` : brl(v.total_cent)}${v.pagamentos?.length ? `<span class="sub">${v.pagamentos.map((p) => `${esc(BASE.formas[p.forma] || p.forma)} ${brl(p.valor_cent)}`).join(' · ')}</span>` : ''}${v.cupom_numero ? `<span class="sub">Cupom ${esc(v.cupom_numero)}</span>` : v.cupom_id ? '<span class="sub">Cupom pedido</span>' : ''}</td>
      <td class="acao">${v.cancelada_em ? '<span class="pill">Cancelada</span>' : vende ? `${!v.cupom_id && ['balcao', 'zap'].includes(v.canal) ? `<button type="button" class="btn ghost" data-cupom="${v.id}">Cupom fiscal</button> ` : ''}<button type="button" class="btn ghost" data-devolver="${v.id}">Devolver item</button> <button type="button" class="btn ghost" data-cancelar="${v.id}">Cancelar</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="7"><div class="empty">${busca ? 'Nenhuma venda com essa busca nos últimos 90 dias.' : 'Nenhuma venda nesse dia.'}</div></td></tr>`}</tbody></table></div>`;
  $('#vdia').onchange = (e) => { location.hash = '#/vendas?' + new URLSearchParams({ dia: e.target.value, ...(canal ? { canal } : {}) }); };
  $('#vcanal').onclick = (e) => { const b = e.target.closest('[data-vc]'); if (b) irV({ canal: b.dataset.vc }); };
  let tb; $('#vb').oninput = (e) => { clearTimeout(tb); tb = setTimeout(() => { const q = e.target.value.trim(); location.hash = '#/vendas' + (q ? '?q=' + encodeURIComponent(q) : ''); }, 400); };
  if (busca) { const i = $('#vb'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  tela.onclick = (e) => {
    const cp = e.target.closest('[data-cupom]');
    if (cp) return acaoCupom(V.vendas.find((x) => x.id === Number(cp.dataset.cupom)), () => abrirTela());
    const c = e.target.closest('[data-cancelar]'), d = e.target.closest('[data-devolver]'); if (!c && !d) return; const v = V.vendas.find((x) => x.id === Number((c || d).dataset.cancelar || (c || d).dataset.devolver)); (c ? acaoCancelar : acaoDevolver)(v, () => abrirTela());
  };
};
// o cliente pediu o cupom fiscal: entra na lista "cupons a emitir" da contabilidade
function acaoCupom(v, depois) {
  dialogo(`<h2 id="caixaTitulo">Cupom fiscal da venda #${v.id}</h2><p class="lead">${brl(v.total_cent)} · ${esc(BASE.canais[v.canal])}. O pedido vai para a lista de cupons a emitir. O CPF só fica guardado até o cupom sair.</p>
    <div class="field"><label for="ccpf">CPF ou CNPJ na nota (se o cliente quiser)</label><input class="input" id="ccpf" name="cpf" inputmode="numeric" maxlength="18" autocomplete="off"></div>`,
  async (x) => { await api(`/api/vendas/${v.id}/cupom`, { cpf: x.cpf }); avisar('Cupom pedido. Ele aparece em Cupons fiscais para emitir.'); depois?.(); });
}

/* ---------- estoque e compras ---------- */
TELA.estoque = async (tela) => {
  const qsE = new URLSearchParams(location.hash.split('?')[1] || ''), aba = qsE.get('aba') || 'estoque';
  if (aba === 'nota') { location.hash = '#/compras'; return; }
  const E = await api(comLoja('/api/estoque'));
  const abas = [['estoque', 'Estoque'], ['comprar', 'Pedido de compra'], ...(pode('compras') ? [['nota', 'Entrada de nota']] : []), ...(EU.papel === 'dono' ? [['transferir', 'Transferir']] : [])];
  const contar = (s) => E.linhas.filter((l) => l.situacao === s).length;
  const valor = E.linhas.reduce((s, l) => s + l.valor_cent, 0);
  tela.innerHTML = titulo('Estoque e compras', `${esc(nomeLoja(LOJA))} · ${brl0(valor)} parado em estoque, pelo custo. <b>${contar('ruptura')}</b> ${contar('ruptura') === 1 ? 'item acabou' : 'itens acabaram'} e <b>${contar('abaixo')}</b> ${contar('abaixo') === 1 ? 'está' : 'estão'} abaixo do mínimo.${E.acima_cent ? ` <b>${brl0(E.acima_cent)}</b> parado acima do teto de ${E.alvoDias} dias.` : ''}`) +
    `<div class="tabs" role="tablist">${abas.map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === aba}" data-aba="${k}">${n}</button>`).join('')}</div><div id="corpo"></div>`;
  $('.tabs', tela).onclick = (e) => { const b = e.target.closest('[data-aba]'); if (b) location.hash = b.dataset.aba === 'nota' ? '#/compras' : '#/estoque?aba=' + b.dataset.aba; };
  const corpo = $('#corpo');
  const varias = !LOJA;
  if (aba === 'estoque') {
    const desenhar = () => {
      const q = $('#fb').value.trim().toLowerCase(), s = $('#fs').value, c = $('#fc').value;
      const ordem = { ruptura: 0, abaixo: 1, comprar: 2, parado: 3, ok: 4 };
      const L = E.linhas.filter((l) => (!q || l.nome.toLowerCase().includes(q) || l.sku.toLowerCase().includes(q)) && (!s || (s === 'acima' ? l.acima > 0 : l.situacao === s)) && (!c || l.categoria === c)).sort((a, z) => ordem[a.situacao] - ordem[z.situacao] || z.semana - a.semana);
      $('#conta').textContent = `${nf.format(L.length)} ${L.length === 1 ? 'linha' : 'linhas'}`;
      $('#tb').innerHTML = L.map((l, i) => `<tr><td>${esc(l.nome)}<span class="sub">${esc(l.sku)}${varias ? ' · ' + esc(l.loja) : ''}</span></td><td class="n">${l.estoque ? nf.format(l.estoque) : '<span class="zero">0</span>'}</td><td class="n">${nf.format(l.minimo)}</td><td class="n">${l.semana ? nf.format(l.semana) : '<span class="zero">0</span>'}</td><td class="n">${cobre(l.cobertura)}</td><td class="n">${nf.format(l.teto)}</td><td class="n">${l.acima ? `<span class="warn-txt">${nf.format(l.acima)}</span><span class="sub">${brl0(l.acima_cent)}</span>` : '<span class="zero">–</span>'}</td><td><span class="abc abc-${esc(l.abc)}" title="Curva ${esc(l.abc)}">${esc(l.abc || '–')}</span></td><td>${pilula(l.situacao)}</td><td class="acao">${pode('quebras') ? `<button type="button" class="btn ghost" data-q="${i}">Quebra</button>` : ''}${EU.papel === 'dono' ? `<button type="button" class="btn ghost" data-m="${i}">Mínimo</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="10"><div class="empty">Nada com esse filtro.</div></td></tr>';
      $$('#tb [data-q]').forEach((b) => { b.onclick = () => acaoQuebra({ ...L[b.dataset.q], qtd: L[b.dataset.q].estoque }, abrirTela); });
      $$('#tb [data-m]').forEach((b) => { b.onclick = () => { const l = L[b.dataset.m]; dialogo(`<h2 id="caixaTitulo">Mínimo de ${esc(l.nome)}</h2><p class="lead">${esc(l.loja)} · vende ${nf.format(l.semana)} por semana. Abaixo disso o Giro avisa.</p><div class="field"><label for="mm">Mínimo (${esc(l.unidade)})</label><input class="input" id="mm" name="minimo" type="number" min="0" value="${l.minimo}"></div>`, async (v) => { await api('/api/minimos', { loja: l.loja_id, produto_id: l.produto_id, minimo: Number(v.minimo) }); avisar('Mínimo salvo.'); abrirTela(); }); }; });
    };
    const cats = [...new Set(E.linhas.map((l) => l.categoria))];
    corpo.innerHTML = `<div class="filtros"><input class="input busca" id="fb" placeholder="Buscar produto" aria-label="Buscar produto"><select class="input" id="fs" aria-label="Situação"><option value="">Todas as situações</option><option value="ruptura">Acabou</option><option value="abaixo">Abaixo do mínimo</option><option value="comprar">Comprar</option><option value="parado">Parado</option><option value="ok">Ok</option><option value="acima">Acima do teto (dinheiro parado)</option></select><select class="input" id="fc" aria-label="Categoria"><option value="">Todas as categorias</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select><span class="conta" id="conta"></span></div>
      <div class="table-wrap"><table><thead><tr><th>Produto</th><th class="n">Estoque</th><th class="n">Mínimo</th><th class="n">Vende por semana</th><th class="n">Cobre</th><th class="n">Teto</th><th class="n">Acima do teto</th><th>Curva</th><th>Situação</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>
      <p class="hint mt">Teto: o que a loja vende em ${E.alvoDias} dias (ou o mínimo, se for maior). O que passa disso é dinheiro parado. Curva A: os itens que fazem 80% do faturamento; B: os 15% seguintes; C: o resto.</p>`;
    if (qsE.get('situacao')) $('#fs').value = qsE.get('situacao');
    ['#fb', '#fs', '#fc'].forEach((s) => { $(s).oninput = desenhar; });
    desenhar();
  }
  if (aba === 'comprar') {
    const grupos = BASE.lojas.filter((l) => !LOJA || l.id === LOJA).map((l) => ({ l, itens: E.linhas.filter((x) => x.loja_id === l.id && x.sugerido > 0).sort((a, z) => (a.cobertura ?? 0) - (z.cobertura ?? 0)) }));
    corpo.innerHTML = `<p class="lead">Conta: venda média das últimas ${E.janelaDias / 7} semanas × ${E.alvoDias} dias + o mínimo da loja − o que tem. Arredondado para baixo no fardo, para não passar do teto.</p><div class="grid mt">${grupos.map(({ l, itens }) => {
      const tot = itens.reduce((s, x) => s + x.sugerido * x.custo_cent, 0);
      return `<section class="panel ${grupos.length > 1 ? 's4' : 's12'}"><header><h2>${esc(l.nome)}</h2><span class="acoes-l">${pode('compras') && itens.length ? `<a class="card-link" href="#/compras?aba=ordens&nova=${l.id}">Fazer ordem</a>` : ''}<button type="button" class="card-link" data-copiar="${l.id}">Copiar pedido</button></span></header><div class="lista">${itens.map((x) => `<div class="item"><span>${esc(x.nome)}</span><span class="n num">${x.fardo > 1 ? `${nf.format(x.sugerido / x.fardo)} ${esc(nomeUC(prod(x.produto_id), x.sugerido / x.fardo))} de ${x.fardo}` : nf.format(x.sugerido)}<small>${brl(x.sugerido * x.custo_cent)}</small></span><span class="sub">tem ${nf.format(x.estoque)} · vende ${nf.format(x.semana)} por semana</span></div>`).join('') || '<div class="empty">Nada para comprar.</div>'}</div><p class="rodape"><span>${itens.length} itens</span><b class="num">${brl(tot)}</b></p></section>`;
    }).join('')}</div>`;
    $$('[data-copiar]', corpo).forEach((b) => { b.onclick = async () => { const g = grupos.find((x) => x.l.id === Number(b.dataset.copiar)); const txt = `Pedido ${g.l.nome}\n` + g.itens.map((x) => `${x.fardo > 1 ? `${x.sugerido / x.fardo} ${nomeUC(prod(x.produto_id), x.sugerido / x.fardo)} de ${x.fardo}` : x.sugerido + ' un'} · ${x.nome}`).join('\n'); try { await navigator.clipboard.writeText(txt); avisar('Pedido copiado. É só colar no WhatsApp do fornecedor.'); } catch { avisar('Não deu para copiar.', true); } }; });
  }
  if (aba === 'transferir') {
    corpo.innerHTML = `<section class="panel"><header><div><h2>Transferir entre lojas</h2><p>Sai pelo lote que vence primeiro e chega na outra loja com a mesma validade.</p></div></header>
      <div class="linha-form"><div class="field"><label for="td">De</label><select class="input" id="td">${opcoesLojas(LOJA)}</select></div><div class="field"><label for="tp2">Para</label><select class="input" id="tp2">${opcoesLojas(BASE.lojas[1].id)}</select></div>
      <div class="field"><label for="tpr">Produto</label><select class="input" id="tpr">${BASE.produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></div><div class="field"><label for="tq2">Quantidade</label><input class="input" id="tq2" type="number" min="1"></div>
      <button type="button" class="btn primary" id="tOk">Transferir</button></div><p class="erro" id="tErro" role="alert"></p></section>`;
    $('#tOk').onclick = async () => { try { await api('/api/transferencias', { de: Number($('#td').value), para: Number($('#tp2').value), produto_id: Number($('#tpr').value), qtd: Number($('#tq2').value) }); avisar('Transferência lançada.'); $('#tq2').value = ''; $('#tErro').textContent = ''; } catch (e) { $('#tErro').textContent = e.message; } };
  }
};

/* ---------- validade ---------- */
TELA.validade = async (tela) => {
  const V = await api(comLoja('/api/validade'));
  const risco = V.lotes.filter((l) => l.risco !== 'ok');
  tela.innerHTML = titulo('Validade', `${esc(nomeLoja(LOJA))} · <b>${brl0(V.emRisco_cent)}</b> em ${risco.length} ${risco.length === 1 ? 'lote' : 'lotes'} não vende a tempo no ritmo das últimas ${V.janelaDias / 7} semanas. Os outros lotes que vencem em até 45 dias aparecem embaixo.`) +
    `<section class="panel"><header><h2>Vence antes de vender</h2>${legendaCorrida}</header>${corrida(risco, abrirTela, { escala: 30 })}</section>
     <section class="panel mt"><header><h2>Vence em até 45 dias e vende a tempo</h2></header>${corrida(V.lotes.filter((l) => l.risco === 'ok'), abrirTela, { escala: 45, vazio: 'Nenhum outro lote vence nos próximos 45 dias.' })}</section>`;
};

/* ---------- inventário ---------- */
TELA.inventario = async (tela) => {
  const lista = await api('/api/inventarios'), aberto = lista.find((i) => !i.fechado_em && (!LOJA || i.loja_id === LOJA));
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), ver = qs.get('ver');
  if (aberto || ver) {
    const I = await api('/api/inventarios/' + (ver || aberto.id));
    const fechado = !!I.fechado_em;
    const linhas = () => I.itens.map((x) => `<tr><td>${esc(x.nome)}<span class="sub">${esc(x.categoria)} · ${esc(x.ean || x.sku)}</span></td>
      <td class="n">${fechado ? (x.contado == null ? '<span class="zero">não contou</span>' : nf.format(x.contado)) : `<input class="input" data-p="${x.produto_id}" value="${x.contado ?? ''}" inputmode="numeric" aria-label="Contado de ${esc(x.nome)}">`}</td>
      ${fechado ? `<td class="n">${nf.format(x.sistema)}</td><td class="n ${x.contado != null && x.contado !== x.sistema ? (x.contado < x.sistema ? 'neg' : 'pos') : 'zero'}">${x.contado == null ? '–' : sinal(x.contado - x.sistema)}</td><td class="n">${x.contado == null || x.contado === x.sistema ? '–' : sinal((x.contado - x.sistema) * x.custo_cent / 100, (v) => brl(v * 100))}</td>` : ''}</tr>`).join('');
    tela.innerHTML = titulo(`Contagem da ${esc(I.loja)}`, fechado ? `Fechada em ${dataBR(I.fechado_em)} às ${I.fechado_em.slice(11, 16)}. Diferença no custo: <b class="${I.diferenca_cent < 0 ? 'neg' : ''}">${sinal(I.diferenca_cent / 100, (v) => brl(v * 100))}</b>. O estoque já foi ajustado.` : `Aberta às ${I.aberto_em.slice(11, 16)} · ${I.contados} de ${I.itens.length} contados. Contagem cega: o que o sistema tem só aparece no fim, para não puxar o número.`,
      fechado ? '<a class="btn" href="#/inventario">Voltar</a>' : '<button type="button" class="btn primary" id="fecharInv">Fechar contagem</button>') +
      (fechado ? '' : `<div class="filtros"><input class="input busca" id="bip" placeholder="Bipe o código de barras" aria-label="Código de barras" autocomplete="off"><span class="conta" id="ultimo"></span></div>`) +
      `<div class="table-wrap"><table><thead><tr><th>Produto</th><th class="n">Contado</th>${fechado ? '<th class="n">Sistema</th><th class="n">Diferença</th><th class="n">No custo</th>' : ''}</tr></thead><tbody>${linhas()}</tbody></table></div>`;
    if (!fechado) {
      $('#bip').onkeydown = async (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const v = e.target.value.trim(); if (!v) return; try { const r = await api(`/api/inventarios/${I.id}/contar`, { ean: v, somar: 1 }); const inp = $(`[data-p="${r.produto_id}"]`); if (inp) inp.value = r.contado; $('#ultimo').textContent = `${r.nome}: ${r.contado}`; } catch (er) { avisar(er.message, true); } e.target.value = ''; };
      $$('[data-p]', tela).forEach((i) => { i.onchange = async () => { try { await api(`/api/inventarios/${I.id}/contar`, { produto_id: Number(i.dataset.p), contado: i.value }); } catch (er) { avisar(er.message, true); } }; });
      $('#fecharInv').onclick = async () => { if (!confirm('Fechar a contagem? O estoque dos itens contados vai ser ajustado.')) return; try { const r = await api(`/api/inventarios/${I.id}/fechar`, {}); location.hash = '#/inventario?ver=' + r.id; } catch (er) { avisar(er.message, true); } };
      $('#bip').focus();
    }
    return;
  }
  tela.innerHTML = titulo('Inventário', 'Conte pelo celular ou pelo leitor: cada bipe soma um. No fim, o Giro mostra físico contra sistema e ajusta o estoque.', `${EU.papel === 'dono' ? `<select class="input" id="il" aria-label="Loja">${opcoesLojas(LOJA)}</select>` : ''}<button type="button" class="btn primary" id="novoInv">Começar contagem</button>`) +
    `<section class="panel"><header><h2>Contagens anteriores</h2></header><div class="table-wrap"><table><thead><tr><th>Loja</th><th>Aberta</th><th>Fechada</th><th class="n">Itens contados</th><th></th></tr></thead><tbody>${lista.map((i) => `<tr><td>${esc(i.loja)}</td><td class="num">${dataBR(i.aberto_em)} ${i.aberto_em.slice(11, 16)}</td><td class="num">${i.fechado_em ? dataBR(i.fechado_em) + ' ' + i.fechado_em.slice(11, 16) : '<span class="pill warn">Aberta</span>'}</td><td class="n">${nf.format(i.contados)} de ${nf.format(i.itens)}</td><td class="acao"><a class="card-link" href="#/inventario?ver=${i.id}">Ver</a></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty">Nenhuma contagem ainda. A primeira é a que mostra quanto o estoque do sistema está longe do físico.</div></td></tr>'}</tbody></table></div></section>`;
  $('#novoInv').onclick = async () => { try { await api('/api/inventarios', { loja: Number($('#il')?.value || EU.loja_id) }); abrirTela(); } catch (e) { avisar(e.message, true); } };
};

/* ---------- preços e margem ---------- */
TELA.precos = async (tela) => {
  const [M, P] = await Promise.all([api('/api/margens'), api('/api/promocoes')]);
  const subiu = M.filter((m) => m.subiu), perda = subiu.reduce((s, m) => s + m.perdaSemana_cent, 0);
  tela.innerHTML = titulo('Preços e margem', subiu.length ? `${subiu.length} ${subiu.length === 1 ? 'produto teve' : 'produtos tiveram'} o custo aumentado sem o preço acompanhar: <b>${brl0(perda)}</b> a menos de margem por semana, no volume de hoje.` : 'Todos os preços acompanharam o custo.') +
    `<section class="panel explica"><header><h2>Como a margem é calculada</h2></header><div class="explica-corpo">
      <p class="formula"><b>Margem</b> = (preço de venda ${MENOS} custo da última nota) ÷ preço de venda</p>
      <p>${(() => { const ex = M.find((m) => m.subiu) || M[0]; if (!ex) return ''; return `Exemplo: ${esc(ex.nome)} sai a ${brl(ex.preco_cent)} e a última nota veio a ${brl(ex.custo_cent)}. Sobram ${brl(ex.preco_cent - ex.custo_cent)} em cada um, que são ${pct(ex.margem)} do preço.${ex.subiu ? ` Há 30 dias o custo era ${brl(ex.custoAntes_cent)}, a margem era ${pct(ex.margemAntes)} e o preço não mudou.` : ''}`; })()}</p>
      <p>O <b>custo</b> muda sozinho quando entra nota nova em Estoque e compras. "Custo subiu, preço não" é quando a nota veio mais cara (mais de 2%) e o preço ficou igual. A perda por semana é a diferença do custo vezes o que vende por semana.</p>
      <p>Esta margem é a da prateleira, igual nos três canais. No Zé e no iFood ainda sai a taxa do app (${nf1.format(BASE.taxas.ze)}% e ${nf1.format(BASE.taxas.ifood)}% hoje), que aparece embaixo de cada margem e já está descontada em Faturamento e lucro.</p></div></section>
    <div class="filtros"><input class="input busca" id="pb" placeholder="Buscar produto" aria-label="Buscar produto"><label class="cinza"><input type="checkbox" id="ps" ${subiu.length ? 'checked' : ''}> Só custo que subiu</label><span class="conta" id="pc"></span></div>
    <div class="table-wrap"><table><thead><tr><th>Produto</th><th class="n">Custo há 30 dias</th><th class="n">Custo hoje</th><th class="n">Preço</th><th class="n">Margem</th><th class="n">Vende por semana</th><th></th></tr></thead><tbody id="ptb"></tbody></table></div>
    <section class="panel mt"><header><h2>Promoções ligadas</h2></header><div class="table-wrap"><table><thead><tr><th>Produto</th><th>Onde</th><th class="n">Normal</th><th class="n">Promoção</th><th>Até</th><th>Motivo</th><th></th></tr></thead><tbody>${P.map((p) => `<tr><td>${esc(p.nome)}</td><td>${esc(p.loja || 'As 3 lojas')}</td><td class="n">${brl(p.normal_cent)}</td><td class="n">${brl(p.preco_cent)}</td><td class="num">${dataBR(p.fim)}</td><td class="cinza">${esc(p.motivo || '–')}</td><td class="acao"><button type="button" class="btn ghost" data-enc="${p.id}">Encerrar</button></td></tr>`).join('') || '<tr><td colspan="7"><div class="empty">Nenhuma promoção ligada.</div></td></tr>'}</tbody></table></div></section>`;
  const desenhar = () => {
    const q = $('#pb').value.trim().toLowerCase(), so = $('#ps').checked;
    const L = M.filter((m) => (!so || m.subiu) && (!q || m.nome.toLowerCase().includes(q)));
    $('#pc').textContent = `${L.length} ${L.length === 1 ? 'produto' : 'produtos'}`;
    $('#ptb').innerHTML = L.map((m) => { const sug = Math.ceil((m.custo_cent / (1 - m.margemAntes)) / 10) * 10 - 1; return `<tr><td>${esc(m.nome)}<span class="sub">${esc(m.categoria)}</span></td><td class="n">${brl(m.custoAntes_cent)}</td><td class="n ${m.subiu ? 'neg' : ''}">${brl(m.custo_cent)}</td><td class="n">${brl(m.preco_cent)}</td><td class="n">${m.subiu ? `<span class="cinza">${pct(m.margemAntes)} →</span> <b class="neg">${pct(m.margem)}</b>` : pct(m.margem)}<span class="sub">Zé ${pct(m.margem - BASE.taxas.ze / 100)} · iFood ${pct(m.margem - BASE.taxas.ifood / 100)}</span></td><td class="n">${nf.format(m.semana)}</td><td class="acao"><button type="button" class="btn ${m.subiu ? '' : 'ghost'}" data-preco="${m.produto_id}" data-sug="${m.subiu ? sug : m.preco_cent}">Mudar preço</button></td></tr>`; }).join('') || '<tr><td colspan="7"><div class="empty">Nada com esse filtro.</div></td></tr>';
  };
  $('#pb').oninput = desenhar; $('#ps').onchange = desenhar; desenhar();
  tela.onclick = async (e) => {
    const b = e.target.closest('[data-preco]'), en = e.target.closest('[data-enc]');
    if (en) { await api(`/api/promocoes/${en.dataset.enc}/encerrar`, {}); avisar('Promoção encerrada.'); BASE = await api('/api/base'); return abrirTela(); }
    if (!b) return;
    const m = M.find((x) => x.produto_id === Number(b.dataset.preco));
    dialogo(`<h2 id="caixaTitulo">Preço de ${esc(m.nome)}</h2><p class="lead">Custo hoje ${brl(m.custo_cent)}.${m.subiu ? ` Para voltar à margem de ${pct(m.margemAntes)}, o preço fica em ${brl(Number(b.dataset.sug))}.` : ''}</p><div class="field"><label for="np">Preço novo</label><input class="input" id="np" name="preco" inputmode="decimal" value="${(Number(b.dataset.sug) / 100).toFixed(2).replace('.', ',')}"></div>`,
      async (v) => { await api('/api/precos', { produto_id: m.produto_id, preco: v.preco }); avisar('Preço salvo. As 3 lojas já vendem no preço novo.'); BASE = await api('/api/base'); abrirTela(); });
  };
};

/* ---------- faturamento e lucro ---------- */
TELA.lucro = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), tipo = qs.get('tipo') || 'mes';
  const F = await api(comLoja('/api/financeiro?tipo=' + tipo));
  const T = F.total, A = F.antes, nomes = { dia: 'Hoje', semana: 'Esta semana', mes: 'Este mês', ano: 'Este ano' };
  const porPed = (x) => (x.pedidos ? x.lucro / x.pedidos : 0);
  const comp = (a, b, f) => { const v = a - b; return `<span class="${v >= 0 ? 'up' : 'down'}">${sinal(v, f)}</span> que ${F.rotuloAntes}`; };
  const cs = F.canais.filter((c) => c.pedidos), maior = [...cs].sort((a, z) => z.total - a.total)[0], melhor = [...cs].sort((a, z) => porPed(z) - porPed(a))[0];
  const achado = maior && melhor && maior.canal !== melhor.canal
    ? `O ${esc(maior.nome)} traz <b>${pct(maior.total / T.total)}</b> do faturamento, mas o ${esc(melhor.nome.toLowerCase())} dá mais lucro por pedido: <b>${brl(porPed(melhor))}</b> contra ${brl(porPed(maior))}.`
    : maior ? `O ${esc(maior.nome)} traz ${pct(maior.total / T.total)} do faturamento.` : 'Sem venda no período.';
  const sobra = T.lucro - F.fixo_cent;
  const kp = [
    ['Faturamento', brl0(T.total), comp(T.total, A.total, (v) => brl0(v))],
    ['Taxas dos canais', brl0(T.taxa), `${T.total ? pct(T.taxa / T.total) : '–'} do faturamento`],
    ['Lucro depois das taxas', brl0(T.lucro), `${T.total ? pct(T.lucro / T.total) : '–'} · ${comp(T.lucro, A.lucro, (v) => brl0(v))}`],
    ['Lucro por pedido', brl(porPed(T)), comp(porPed(T), porPed(A), (v) => brl(v))],
    ...(F.temFixo ? [['Custos fixos', brl0(F.fixo_cent), 'aluguel, equipe e energia, no período'], ['Sobra', `<span class="${sobra < 0 ? 'neg' : ''}">${brl0(sobra)}</span>`, 'lucro menos os custos fixos']] : []),
  ];
  tela.innerHTML = titulo(`Faturamento e lucro · ${nomes[F.tipo]}`, `${esc(nomeLoja(LOJA))} · ${achado}`, `<div class="segmented" role="group" aria-label="Período">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano']].map(([k, n]) => `<button type="button" data-t="${k}" aria-pressed="${k === F.tipo}">${n}</button>`).join('')}</div>${pode('integracoes') ? '<a class="btn" href="#/integracoes">Taxas e custos</a>' : ''}`) + `
    <div class="kpis">${kp.map(([l, v, s]) => `<div class="kpi"><p class="kpi-label">${l}</p><p class="kpi-value num">${v}</p><p class="delta num">${s}</p></div>`).join('')}</div>
    <section class="panel mt"><header><div><h2>Por canal</h2><p>Lucro = venda − custo da mercadoria − taxa do canal</p></div></header><div class="table-wrap"><table><thead><tr><th>Canal</th><th class="n">Pedidos</th><th class="n">Faturamento</th><th class="n">Parte</th><th class="n">Custo da mercadoria</th><th class="n">Taxa</th><th class="n">Lucro</th><th class="n">Margem</th><th class="n">Lucro por pedido</th></tr></thead><tbody>
      ${F.canais.map((c) => `<tr><td><a class="nome-cli" href="#/vendas?${new URLSearchParams({ canal: c.canal, de: F.de.slice(0, 10), ate: (F.ateDia || F.ate).slice(0, 10) })}">${esc(c.nome)}</a><span class="sub">${comp(c.total, c.antes.total, (v) => brl0(v))}</span></td><td class="n">${nf.format(c.pedidos)}</td><td class="n">${brl0(c.total)}</td><td class="n">${T.total ? pct(c.total / T.total) : '–'}</td><td class="n">${brl0(c.custo)}</td><td class="n">${brl0(c.taxa)}<span class="sub">${nf1.format(F.taxas[c.canal])}%</span></td><td class="n"><b>${brl0(c.lucro)}</b></td><td class="n">${c.total ? pct(c.lucro / c.total) : '–'}</td><td class="n">${c.pedidos ? brl(porPed(c)) : '–'}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td class="n">${nf.format(T.pedidos)}</td><td class="n">${brl0(T.total)}</td><td class="n">100%</td><td class="n">${brl0(T.custo)}</td><td class="n">${brl0(T.taxa)}</td><td class="n"><b>${brl0(T.lucro)}</b></td><td class="n">${T.total ? pct(T.lucro / T.total) : '–'}</td><td class="n">${brl(porPed(T))}</td></tr>
    </tbody></table></div></section>
    <div class="grid mt"><section class="panel s7"><div class="chart-head"><h3>Lucro depois das taxas, por ${F.tipo === 'dia' ? 'hora' : F.tipo === 'ano' ? 'mês' : 'dia'}</h3></div><div class="chart" id="gLucro"></div></section>
      <section class="panel s5"><header><h2>Por loja</h2></header><div class="lista">${F.lojas.map((l) => `<div class="item"><span>${esc(l.nome)}</span><span class="n num">${brl0(l.lucro)}${F.temFixo ? `<small>sobra ${brl0(l.lucro - l.fixo_cent)}</small>` : ''}</span><span class="sub">${brl0(l.total)} vendido · margem ${l.total ? pct(l.lucro / l.total) : '–'}${F.temFixo ? ` · fixos ${brl0(l.fixo_cent)}` : ''}</span></div>`).join('')}</div></section></div>`;
  $$('.segmented [data-t]', tela).forEach((b) => { b.onclick = () => { location.hash = '#/lucro?tipo=' + b.dataset.t; }; });
  const rot = F.serie.map((s) => (F.tipo === 'ano' ? ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(s.k.slice(5, 7)) - 1] : F.tipo === 'dia' ? s.k.slice(11, 13) + 'h' : dataBR(s.k)));
  if (F.serie.length) Charts.bars($('#gLucro'), { labels: rot, values: F.serie.map((s) => s.lucro / 100), highlight: F.serie.length - 1, format: (v) => brl0(v * 100), height: 220 });
  else $('#gLucro').innerHTML = '<div class="empty">Sem venda no período.</div>';
};

/* ---------- CRM ---------- */
const GRUPOS = { fieis: ['Fiéis', 'Compram toda semana ou quase'], novos: ['Novos', 'Primeira compra nos últimos 30 dias'], risco: ['Em risco', 'Compravam e estão há 3 a 6 semanas sem voltar'], sumidos: ['Sumidos', 'Mais de 45 dias sem comprar'], ocasionais: ['Ocasionais', 'Compram de vez em quando'] };
const TEXTOS_GRUPO = {
  fieis: 'Oi, {nome}! Aqui é da {loja}. Você é dos nossos clientes de sempre, então separamos um desconto só para você nesta semana. Quer que eu mande a lista?',
  novos: 'Oi, {nome}! Aqui é da {loja}. Obrigado pela primeira compra! Salva esse número: pedido por aqui a gente entrega gelado.',
  risco: 'Oi, {nome}! Aqui é da {loja}. Faz um tempinho que você não aparece. Esta semana tem promoção de cerveja gelada, quer que eu separe?',
  sumidos: 'Oi, {nome}! Aqui é da {loja}. Sentimos sua falta por aqui. Tem um desconto esperando você nesta semana, quer saber qual?',
  ocasionais: 'Oi, {nome}! Aqui é da {loja}. Esta semana tem promoção de cerveja e gelo. Quer que eu mande a lista?',
};
TELA.clientes = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), g = qs.get('g') || 'risco';
  const C = await api(comLoja('/api/crm'));
  const G = Object.fromEntries(C.grupos.map((x) => [x.grupo, x]));
  const busca = (qs.get('q') || '').trim(), qn = busca.toLowerCase(), qd = busca.replace(/\D/g, '');
  const casa = (c) => !busca || (c.nome || '').toLowerCase().includes(qn) || (qd.length >= 3 && c.fone.includes(qd)) || (c.bairro || '').toLowerCase().includes(qn);
  const lista = C.clientes.filter((c) => (busca || g === 'todos' || c.grupo === g) && casa(c));
  const r = G.risco || { clientes: 0, gasto90: 0 };
  tela.innerHTML = titulo('Clientes', `${nf.format(C.ativos)} compraram nos últimos 30 dias. <b>${nf.format(r.clientes)}</b> que compravam sempre estão sumindo: gastaram ${brl0(r.gasto90)} nos últimos 90 dias.`) + `
    <div class="kpis"><div class="kpi"><p class="kpi-label">Na base</p><p class="kpi-value num">${nf.format(C.total)}</p><p class="delta">com telefone, do balcão e do WhatsApp</p></div><div class="kpi"><p class="kpi-label">Ativos</p><p class="kpi-value num">${nf.format(C.ativos)}</p><p class="delta">compraram em 30 dias</p></div><div class="kpi"><p class="kpi-label">Ticket médio</p><p class="kpi-value num">${brl(C.ticket)}</p><p class="delta">dos clientes da base</p></div><div class="kpi"><p class="kpi-label">Voltam a cada</p><p class="kpi-value num">${C.intervalo ? nf.format(Math.round(C.intervalo)) + ' <small>dias</small>' : '–'}</p><p class="delta">quem comprou 2 vezes ou mais</p></div><div class="kpi"><p class="kpi-label">Parte do faturamento</p><p class="kpi-value num">${pct(C.parteDaBase)}</p><p class="delta">vem de cliente identificado</p></div></div>
    <div class="filtros mt"><input class="input busca" id="cb" type="search" placeholder="Buscar cliente pelo nome, telefone ou bairro" aria-label="Buscar cliente" value="${esc(busca)}">${busca ? `<span class="conta">${nf.format(lista.length)} ${lista.length === 1 ? 'cliente achado' : 'clientes achados'} em todos os grupos</span>` : ''}</div>
    <div class="tabs" role="tablist">${[...Object.keys(GRUPOS), 'todos'].map((k) => `<button type="button" role="tab" data-g="${k}" aria-selected="${k === g && !busca}">${k === 'todos' ? 'Todos' : GRUPOS[k][0]} <span class="cinza num">${nf.format(k === 'todos' ? C.clientes.length : G[k]?.clientes || 0)}</span></button>`).join('')}</div>
    <div class="grid"><section class="panel s8"><header><div><h2>${busca ? `Busca: ${esc(busca)}` : g === 'todos' ? 'Todos os clientes' : GRUPOS[g][0]}</h2><p>${busca ? 'Em todos os grupos' : g === 'todos' ? 'Do que mais gastou para o que menos gastou em 90 dias' : GRUPOS[g][1]}</p></div><span class="meta num">${nf.format(lista.length)} clientes · ${brl0(lista.reduce((s, c) => s + c.gasto90, 0))} em 90 dias</span></header>
      <div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Bairro</th><th class="n">Última compra</th><th class="n">Pedidos em 90 dias</th><th class="n">Gasto em 90 dias</th><th></th></tr></thead><tbody>${lista.slice(0, 40).map((c) => `<tr><td><button type="button" class="nome-cli" data-ficha="${c.id}">${esc(c.nome || 'Sem nome')}</button>${c.vip ? ' <span class="pill pos">Top 10%</span>' : ''}<span class="sub num">(${c.fone.slice(0, 2)}) ${c.fone.slice(2, 7)}-${c.fone.slice(7)} · ${esc(c.loja || '')}</span></td><td>${esc(c.bairro || '–')}</td><td class="n">${c.dias == null ? '–' : c.dias === 0 ? 'hoje' : `há ${c.dias} ${c.dias === 1 ? 'dia' : 'dias'}`}</td><td class="n">${nf.format(c.pedidos90)}</td><td class="n">${c.gasto90 ? brl(c.gasto90) : '<span class="zero">R$ 0,00</span>'}</td><td class="acao">${c.aceita_promo ? `<a class="card-link" data-wa="${c.fone}" data-nome="${esc((c.nome || '').split(' ')[0])}" data-loja="${esc(c.loja || '')}" href="#" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="cinza">não quer promoção</span>'}</td></tr>`).join('') || '<tr><td colspan="6"><div class="empty">Ninguém neste grupo.</div></td></tr>'}</tbody></table></div>${lista.length > 40 ? `<p class="rodape"><span>Mostrando 40 de ${nf.format(lista.length)}</span></p>` : ''}</section>
    <section class="panel s4"><header><h2>Mensagem para este grupo</h2></header><div class="field"><label for="msg">Texto ({nome} e {loja} se completam sozinhos)</label><textarea class="input" id="msg" rows="6">${esc(TEXTOS_GRUPO[g] || TEXTOS_GRUPO.ocasionais)}</textarea><p class="hint">Cada clique em WhatsApp abre a conversa com o texto pronto, um cliente por vez. Nada sai sozinho.</p></div>
      <p class="lead mt">O Zé Delivery e o iFood não passam o telefone do cliente para a loja. A base cresce no balcão e no WhatsApp: cada venda com telefone entra aqui e cai no grupo certo sozinha.</p></section></div>`;
  $$('.tabs [data-g]', tela).forEach((b) => { b.onclick = () => { location.hash = '#/clientes?g=' + b.dataset.g; }; });
  let tb; $('#cb').oninput = (e) => { clearTimeout(tb); tb = setTimeout(() => { const v = e.target.value.trim(); location.hash = '#/clientes?' + new URLSearchParams(v ? { g, q: v } : { g }); }, 350); };
  if (busca) { const i = $('#cb'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  const ligar = () => $$('[data-wa]', tela).forEach((a) => { a.href = `https://wa.me/55${a.dataset.wa}?text=${encodeURIComponent($('#msg').value.replaceAll('{nome}', a.dataset.nome || '').replaceAll('{loja}', a.dataset.loja || 'loja'))}`; });
  $('#msg').oninput = ligar; ligar();
  tela.onclick = async (e) => {
    const b = e.target.closest('[data-ficha]'); if (!b) return;
    const c = await api('/api/clientes/' + b.dataset.ficha);
    const d = $('#caixa');
    d.innerHTML = `<div class="form"><h2 id="caixaTitulo">${esc(c.nome || 'Sem nome')}</h2><p class="lead">(${c.fone.slice(0, 2)}) ${c.fone.slice(2, 7)}-${c.fone.slice(7)} · ${esc(c.bairro || 'sem bairro')} · ${esc(c.loja || '')}<br>Cliente desde ${dataBR(c.primeira || c.criado_em)} · ${nf.format(c.n)} pedidos · ${brl(c.total_cent)} no total</p>
      <h3 class="sub-h">O que mais compra</h3><div class="lista">${c.favoritos.map((f) => `<div class="item"><span>${esc(f.nome)}</span><span class="n num">${nf.format(f.vezes)}×<small>${nf.format(f.qtd)} un</small></span></div>`).join('') || '<div class="empty">Ainda não comprou.</div>'}</div>
      <h3 class="sub-h">Últimos pedidos</h3><div class="lista">${c.pedidos.slice(0, 6).map((p) => `<div class="item"><span>${dataBR(p.criado_em)} · ${BASE.canais[p.canal]}</span><span class="n num">${brl(p.total_cent)}</span></div>`).join('') || '<div class="empty">Nenhum pedido.</div>'}</div>
      <div class="fim-dialogo"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`;
    $('[data-fechar]', d).onclick = () => d.close(); d.showModal();
  };
};

/* ---------- mapa das 3 cidades ---------- */
let MAPA_CID = null;
TELA.mapa = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), dias = qs.get('dias') || '30', canal = qs.get('canal') || '', medida = qs.get('medida') || 'pedidos', cidQ = qs.get('cidade') || '';
  MAPA_CID = MAPA_CID || await (await fetch('mapa/cidades.json')).json();
  const M = await api(comLoja(`/api/mapa?${new URLSearchParams({ dias, canal, medida, cidade: cidQ })}`));
  const meta = MAPA_CID[M.cidade] || Object.values(MAPA_CID)[0];
  const { z, x0, y0, x1, y1 } = meta, nx = x1 - x0 + 1, ny = y1 - y0 + 1, W = nx * 256, H = ny * 256;
  const px = (lat, lon) => { const n = 2 ** z * 256; return [((lon + 180) / 360) * n - x0 * 256, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n - y0 * 256]; };
  // recorte: onde tem bairro, entrega e loja, com folga; sem nada, a cidade inteira
  const dentro = ([x, y]) => x > -128 && x < W + 128 && y > -128 && y < H + 128;
  const pts = [...M.bairros, ...M.lojas.filter((l) => l.lat != null)].map((b) => px(b.lat, b.lon)).filter(dentro);
  const vb = pts.length ? (() => { const mx = Math.max(0, Math.min(...pts.map((p) => p[0])) - 260), my = Math.max(0, Math.min(...pts.map((p) => p[1])) - 200); return [mx, my, Math.min(W, Math.max(...pts.map((p) => p[0])) + 260) - mx, Math.min(H, Math.max(...pts.map((p) => p[1])) + 200) - my]; })() : [0, 0, W, H];
  const val = (b) => (medida === 'total' ? b.total_cent : b.pedidos), tot = M.bairros.reduce((s, b) => s + val(b), 0);
  let acum = 0, metade = 0; for (const b of M.bairros) { if (acum >= tot / 2) break; acum += val(b); metade++; }
  const topTicket = [...M.bairros].filter((b) => b.pedidos >= 20).sort((a, z2) => z2.ticket_cent - a.ticket_cent)[0];
  const cresceu = [...M.bairros].filter((b) => b.antes > 10).map((b) => ({ ...b, var: val(b) / b.antes - 1 })).sort((a, z2) => z2.var - a.var)[0];
  const corCanal = { ze: 'var(--ponto-ze, var(--chart-1))', ifood: 'var(--chart-3)', balcao: 'var(--text)', zap: 'var(--ponto-zap)' };
  const tiles = []; for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) tiles.push(`<image href="mapa/${z}-${x0 + x}-${y0 + y}.png" x="${x * 256}" y="${y * 256}" width="256" height="256"/>`);
  // sem bolhas por bairro (27/11, o Luciano pediu): o mapa mostra cada entrega, o nome dos bairros que mais pedem e as lojas
  const nomes = M.bairros.filter((b) => val(b) > 0).slice(0, 9).map((b) => { const [x, y] = px(b.lat, b.lon); return `<text class="rotulo" x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle">${esc(b.nome)}</text>`; }).join('');
  const pontos = M.pontos.map((p) => { const [x, y] = px(p.lat, p.lon); return dentro([x, y]) ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${corCanal[p.canal] || 'var(--text)'}" class="ponto-ent"/>` : ''; }).join('');
  const lojas = M.lojas.filter((l) => l.lat != null).map((l) => { const [x, y] = px(l.lat, l.lon); return `<g class="loja-mapa"><rect x="${(x - 11).toFixed(1)}" y="${(y - 11).toFixed(1)}" width="22" height="22" rx="4"/><text x="${(x + 16).toFixed(1)}" y="${(y + 6).toFixed(1)}">${esc(l.nome)}</text></g>`; }).join('');
  const nomeMed = medida === 'total' ? 'faturamento' : 'pedidos';
  const ir = (k, v) => { const p = new URLSearchParams({ dias, canal, medida, cidade: M.cidade }); p.set(k, v); location.hash = '#/mapa?' + p; };
  const resumo = M.bairros.length && tot ? `Metade ${medida === 'total' ? 'do faturamento' : 'dos pedidos'} sai de <b>${metade} ${metade === 1 ? 'bairro' : 'bairros'}</b>: ${M.bairros.slice(0, Math.min(metade, 4)).map((b) => esc(b.nome)).join(', ')}.${topTicket ? ` O maior ticket é do ${esc(topTicket.nome)} (${brl(topTicket.ticket_cent)}).` : ''}` : 'Ainda não tem entrega com endereço nesta cidade no período.';
  tela.innerHTML = titulo(`Mapa de ${esc(M.cidade)}`, `${esc(nomeLoja(LOJA))} · últimos ${M.dias} dias. ${resumo}`,
    `<div class="segmented" role="group" aria-label="Período">${[['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias']].map(([k, n]) => `<button type="button" data-q="dias=${k}" aria-pressed="${k === String(M.dias)}">${n}</button>`).join('')}</div>`) + `
    <div class="filtros">${!LOJA && M.cidades.length > 1 ? `<div class="segmented" role="group" aria-label="Cidade">${M.cidades.map((c) => `<button type="button" data-q="cidade=${esc(c)}" aria-pressed="${c === M.cidade}">${esc(c)}</button>`).join('')}</div>` : ''}
      <div class="segmented" role="group" aria-label="Canal">${[['', 'Todos os canais'], ['ze', 'Zé Delivery'], ['ifood', 'iFood'], ['zap', 'WhatsApp'], ['balcao', 'Balcão']].map(([k, n]) => `<button type="button" data-q="canal=${k}" aria-pressed="${k === canal}">${n}</button>`).join('')}</div>
      <div class="segmented" role="group" aria-label="Medida">${[['pedidos', 'Pedidos'], ['total', 'Faturamento']].map(([k, n]) => `<button type="button" data-q="medida=${k}" aria-pressed="${k === medida}">${n}</button>`).join('')}</div>
      <label class="cinza"><input type="checkbox" id="verPontos" checked> Mostrar cada entrega</label></div>
    <div class="grid"><section class="panel s8 painel-mapa"><svg class="mapa" id="mapa" viewBox="${vb.map((v) => Math.round(v)).join(' ')}" role="img" aria-label="Mapa de ${esc(M.cidade)} com ${nomeMed} por bairro">${tiles.join('')}<g id="camadaPontos">${pontos}</g>${nomes}${lojas}</svg>
      <p class="leg-mapa">${canal ? '' : '<span><i class="lg-ponto ze"></i>Zé Delivery</span><span><i class="lg-ponto ifood"></i>iFood</span><span><i class="lg-ponto zap"></i>WhatsApp e telefone</span><span><i class="lg-ponto balcao"></i>Balcão (cliente com endereço)</span>'}<span><i class="lg-loja"></i>loja</span><span class="credito">Mapa © colaboradores do OpenStreetMap</span></p></section>
    <section class="panel s4"><header><div><h2>Bairros</h2><p>comparado com os ${M.dias} dias antes</p></div></header><div class="lista">${M.bairros.filter((b) => val(b) > 0).slice(0, 9).map((b) => { const v = b.antes ? val(b) / b.antes - 1 : null; return `<div class="item"><span>${esc(b.nome)}</span><span class="n num">${medida === 'total' ? brl0(b.total_cent) : nf.format(b.pedidos)}<small>${v == null ? 'novo' : `<span class="${v >= 0 ? 'up' : 'down'}">${sinal(Math.round(v * 100))}%</span>`}</small></span><span class="sub">${medida === 'total' ? nf.format(b.pedidos) + ' pedidos' : brl0(b.total_cent)} · ticket ${brl(b.ticket_cent)}</span></div>`; }).join('') || '<div class="empty">Sem bairro com pedido no período.</div>'}</div>
      ${cresceu && cresceu.var > 0.05 ? `<p class="rodape"><span>O que mais cresceu: <b>${esc(cresceu.nome)}</b>, ${sinal(Math.round(cresceu.var * 100))}%.</span></p>` : ''}${M.semEndereco ? `<p class="rodape"><span>${nf.format(M.semEndereco)} vendas sem endereço (balcão sem telefone) não entram no mapa.</span></p>` : ''}${M.lojas.some((l) => l.lat == null) ? '<p class="rodape"><span>Loja sem ponto no mapa: coloque o endereço em Cadastros, Lojas, e clique em Achar no mapa.</span></p>' : ''}</section></div>`;
  $$('[data-q]', tela).forEach((b) => { b.onclick = () => { const i = b.dataset.q.indexOf('='); ir(b.dataset.q.slice(0, i), b.dataset.q.slice(i + 1)); }; });
  $('#verPontos').onchange = (e) => { $('#camadaPontos').style.display = e.target.checked ? '' : 'none'; };
};

/* ---------- pedidos de entrega ---------- */
const tempo = (s) => { if (s == null) return '–'; const m = Math.round(s / 60); return m < 1 ? 'menos de 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const relogioTxt = (s) => { const x = Math.max(0, Math.ceil(s)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
const canalTag = (p) => `<span class="canal c-${p.canal}">${esc(p.nomeCanal)}</span>`;
const COLUNAS = [['novo', 'Chegando'], ['separando', 'Separando'], ['pronto', 'Pronto'], ['saiu', 'Na rua']];

// som de pedido novo: dois toques curtos, feitos no navegador (sem arquivo de fora)
const SOM = { ctx: null, ligado: (() => { try { return localStorage.getItem('giro-som') !== '0'; } catch { return true; } })() };
document.addEventListener('pointerdown', () => { if (!SOM.ctx) try { SOM.ctx = new AudioContext(); } catch {} }, { once: true });
const TOQUES = {
  duplo: ['Dois toques', 'sine', 0.25, [[880, 0], [1320, 0.18]]],
  campainha: ['Campainha', 'triangle', 0.3, [[1046, 0], [1318, 0.12], [1568, 0.24], [1046, 0.6], [1318, 0.72], [1568, 0.84]]],
  alarme: ['Alarme forte (loja barulhenta)', 'square', 0.12, [[988, 0], [740, 0.22], [988, 0.44], [740, 0.66], [988, 0.88], [740, 1.1]]],
  suave: ['Suave', 'sine', 0.22, [[523, 0], [659, 0.25], [784, 0.5]]],
};
const toqueEscolhido = () => { try { const t = localStorage.getItem('giro-toque'); return TOQUES[t] ? t : 'duplo'; } catch { return 'duplo'; } };
function tocar(nome, forcar = false) {
  if (!SOM.ctx) try { SOM.ctx = new AudioContext(); } catch { return; }
  if ((!SOM.ligado && !forcar) || !SOM.ctx) return;
  const [, tipo, vol, notas] = TOQUES[nome] || TOQUES[toqueEscolhido()], c = SOM.ctx, t0 = c.currentTime;
  notas.forEach(([f, d]) => { const o = c.createOscillator(), g = c.createGain(); o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(vol, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18); o.connect(g).connect(c.destination); o.start(t0 + d); o.stop(t0 + d + 0.2); });
}
// contador do menu e aviso em qualquer tela
const VIGIA = { n: null, t: null };
async function vigiarPedidos() {
  if (!EU || $("#app").hidden) return;
  try {
    const { n = 0, wa = 0, entregas, cupons } = await api(comLoja('/api/pedidos/contar'));
    const ee = $('#contEnt'); if (ee) { ee.textContent = entregas || ''; ee.classList.toggle('on', entregas > 0); }
    const ec = $('#contCup'); if (ec) { ec.textContent = cupons || ''; ec.classList.toggle('on', cupons > 0); }
    if (!pode('pedidos')) return;
    const el = $('#contPedidos'); if (el) { el.textContent = n || ''; el.classList.toggle('on', n > 0); }
    const ez = $('#contZap'); if (ez) { ez.textContent = wa || ''; ez.classList.toggle('on', wa > 0); }
    if (VIGIA.wa != null && wa > VIGIA.wa) { tocar(); if (!location.hash.startsWith('#/atendimento')) avisar('Mensagem nova no WhatsApp. Abra o Atendimento.'); }
    VIGIA.wa = wa;
    document.title = (n ? `(${n}) ` : '') + 'Giro · gestão das lojas';
    if (VIGIA.n != null && n > VIGIA.n) { tocar(); if (!location.hash.startsWith('#/pedidos')) avisar(n === 1 ? 'Pedido novo chegando. Abra Pedidos para aceitar.' : `${n} pedidos esperando aceite.`); }
    VIGIA.n = n;
  } catch {}
}

function cartaoPedido(p, D, varias) {
  const seuZe = p.canal === 'ze' && D.aceite.ze === 'seu_ze';
  const falta = p.itens.some((i) => i.falta), semCod = p.itens.some((i) => i.semCodigo);
  const levar = p.troco_cent ? p.troco_cent - p.total_cent : 0;
  const acoes = {
    novo: semCod ? `<button type="button" class="btn primary" data-a="ligar" data-id="${p.id}">Ligar o código</button><button type="button" class="btn" data-a="recusar" data-id="${p.id}">Recusar</button>`
      : seuZe ? `<button type="button" class="btn primary" data-a="aceitar" data-id="${p.id}">Aceitei no Seu Zé</button><button type="button" class="btn" data-a="recusar" data-id="${p.id}">Recusar</button>`
      : `<button type="button" class="btn primary" data-a="aceitar" data-id="${p.id}" ${falta ? 'disabled' : ''}>Aceitar</button><button type="button" class="btn" data-a="recusar" data-id="${p.id}">Recusar</button>`,
    separando: `<button type="button" class="btn primary" data-a="pronto" data-id="${p.id}">Pronto</button><button type="button" class="btn" data-a="comanda" data-id="${p.id}">Comanda</button><button type="button" class="btn ghost" data-a="recusar" data-id="${p.id}">Cancelar</button>`,
    pronto: `<button type="button" class="btn primary" data-a="saiu" data-id="${p.id}">Saiu para entrega</button><button type="button" class="btn" data-a="comanda" data-id="${p.id}">Comanda</button>`,
    saiu: `<button type="button" class="btn primary" data-a="entregue" data-id="${p.id}">Entregue</button><button type="button" class="btn ghost" data-a="recusar" data-id="${p.id}">Cancelar</button>`,
  }[p.status];
  return `<article class="ped${p.status === 'novo' && p.restam != null && p.restam < 120 ? ' urgente' : ''}" data-ped="${p.id}">
    <header>${canalTag(p)}<button type="button" class="ref num" data-a="ficha" data-id="${p.id}">${esc(p.ref)}</button><span class="ha num">${varias ? esc(p.loja.replace('Loja ', '')) + ' · ' : ''}${p.status === 'saiu' ? 'na rua há ' + tempo(p.naRua) : 'há ' + tempo(p.ha)}</span></header>
    ${p.status === 'novo' && p.restam != null ? `<div class="prazo"><span class="num tempo" data-restam="${p.restam}" data-total="${D.prazos[p.canal] * 60}">${relogioTxt(p.restam)}</span><span class="cinza">${seuZe ? 'para aceitar no Seu Zé' : 'para aceitar antes de o app cancelar'}</span><span class="dreno"><i></i></span></div>` : ''}
    <p class="cli"><b>${esc(p.cliente_nome || 'Cliente')}</b>${p.bairro ? ` · ${esc(p.bairro)}` : ''}</p>
    ${p.endereco ? `<p class="end">${esc(p.endereco)}</p>` : ''}
    <ul class="itens-ped">${p.itens.map((i) => `<li><b class="num">${nf.format(i.qtd)}×</b><span>${esc(i.nome)}</span>${i.falta ? `<span class="falta">falta ${nf.format(i.falta)}</span>` : ''}${i.semCodigo ? `<span class="falta">código ${esc(i.codigo || '')} sem produto</span>` : ''}</li>`).join('')}</ul>
    ${semCod ? '<p class="aviso-falta">Produto do Zé com código novo: ligue o código a um produto do Giro para aceitar. Depois disso, ele vem sozinho.</p>' : ''}
    ${p.obs ? `<p class="obs">${esc(p.obs)}</p>` : ''}
    ${falta && !seuZe ? '<p class="aviso-falta">A loja não tem tudo dentro da validade. Recuse com "Item em falta" ou mande da outra loja e aceite depois.</p>' : ''}
    <div class="pg"><span>${esc(p.nomePagamento)}${p.troco_cent ? ` · troco para ${brl(p.troco_cent)}, levar <b>${brl(levar)}</b>` : ''}</span><b class="num">${brl(p.total_cent)}</b></div>
    ${p.status === 'saiu' && p.entregador ? `<p class="ent">Com ${esc(p.entregador)}</p>` : ''}
    ${seuZe && p.status === 'novo' ? '<p class="nota-ze">A API do Zé ainda não libera o aceite: aceite no Seu Zé e confirme aqui. A venda entra na hora.</p>' : ''}
    <div class="acoes-ped">${acoes}</div></article>`;
}

let DPED = null;
TELA.pedidos = async (tela) => {
  const D = DPED = await api(comLoja('/api/pedidos')), R = D.resumo, varias = !LOJA && EU.papel === 'dono';
  const ativos = D.pedidos.filter((p) => ['novo', 'separando', 'pronto', 'saiu'].includes(p.status));
  const fechados = D.pedidos.filter((p) => !ativos.includes(p)).sort((a, z) => z.chegou_em.localeCompare(a.chegou_em));
  const verTodos = TELA.pedidos.todos, mostrar = verTodos ? fechados : fechados.slice(0, 10);
  const sub = `${esc(nomeLoja(LOJA))} · <b>${R.chegando}</b> ${R.chegando === 1 ? 'chegando' : 'chegando'} e <b>${R.andamento}</b> em andamento. Aceitou, vira venda: o estoque baixa pelo lote que vence primeiro e entra no caixa do canal, no lucro e no mapa.`;
  const mov = D.movimento;
  const acoes = `${BASE.seuZe ? `<a class="btn" href="${esc(BASE.seuZe)}" target="_blank" rel="noopener">Abrir o Seu Zé</a>` : ''}<button type="button" class="btn${mov?.ligado ? ' alerta' : ''}" id="movAlto">${mov?.ligado ? `Movimento alto: ${mov.minutos} min` : 'Movimento alto'}</button><button type="button" class="btn" id="som" aria-pressed="${SOM.ligado}">${SOM.ligado ? 'Som ligado' : 'Som desligado'}</button><button type="button" class="btn" id="ajSom">Som e impressora</button><button type="button" class="btn primary" id="novoPed">Pedido por WhatsApp ou telefone</button>`;
  const demo = D.demo ? `<div class="demo-ped"><span class="cinza">Demonstração:</span><div class="segmented" role="group" aria-label="Simular pedido">${[['ze', 'Chegar do Zé'], ['ifood', 'Chegar do iFood'], ['zap', 'Pedido do WhatsApp']].map(([k, n]) => `<button type="button" data-sim="${k}">${n}</button>`).join('')}</div>${EU.papel === 'dono' ? `<label class="chk"><input type="checkbox" id="auto" ${D.chegadaAuto ? 'checked' : ''}> Chegar sozinho a cada minuto</label>` : ''}</div>` : '';
  const kp = [['Chegaram hoje', nf.format(R.chegaram), `${brl0(R.vendido_cent)} aceitos`], ['Entregues', nf.format(R.entregues), `${R.andamento} em andamento`], ['Tempo para aceitar', tempo(R.aceitar_s), 'média de hoje'], ['Da chegada até sair', tempo(R.sair_s), 'média de hoje'], ['Na rua', tempo(R.entrega_s), 'saiu até entregar'], ['Perdidos', nf.format(R.perdidos), R.perdidos ? `<span class="neg">${brl(R.perdidos_cent)}</span> recusados ou vencidos` : 'nenhum hoje']];
  tela.innerHTML = titulo('Pedidos', sub, acoes) + demo + `
    <div class="kpis simples">${kp.map(([l, v, s]) => `<div class="kpi"><p class="kpi-label">${l}</p><p class="kpi-value num">${v}</p><p class="delta">${s}</p></div>`).join('')}</div>
    <div class="quadro mt">${COLUNAS.map(([st, n]) => { const L = ativos.filter((p) => p.status === st); return `<section class="coluna c-${st}" aria-label="${n}"><header><h2>${n}</h2><span class="n num">${L.length}</span></header><div class="pilha">${L.map((p) => cartaoPedido(p, D, varias)).join('') || `<p class="vazio">${st === 'novo' ? 'Nenhum pedido esperando.' : 'Nada aqui.'}</p>`}</div></section>`; }).join('')}</div>
    <section class="panel mt"><header><div><h2>Encerrados hoje</h2><p>Entregues, recusados e os que o app cancelou por falta de aceite</p></div>${fechados.length > 10 ? `<button type="button" class="card-link" id="verTodos">${verTodos ? 'Ver só os últimos 10' : `Ver os ${fechados.length}`}</button>` : ''}</header><div class="table-wrap"><table><thead><tr><th>Chegou</th><th>Canal</th><th>Pedido</th>${varias ? '<th>Loja</th>' : ''}<th>Cliente</th><th>Bairro</th><th>Como terminou</th><th class="n">Total</th></tr></thead><tbody>
      ${mostrar.map((p) => `<tr><td class="num">${p.chegou_em.slice(11, 16)}</td><td>${canalTag(p)}</td><td><button type="button" class="nome-cli num" data-a="ficha" data-id="${p.id}">${esc(p.ref)}</button></td>${varias ? `<td>${esc(p.loja)}</td>` : ''}<td>${esc(p.cliente_nome || '–')}</td><td>${esc(p.bairro || '–')}</td>
        <td>${p.status === 'entregue' ? `<span class="pill pos">Entregue</span> <span class="cinza">em ${tempo((new Date(p.entregue_em.replace(' ', 'T')) - new Date(p.chegou_em.replace(' ', 'T'))) / 1000)}${p.entregador ? ' · ' + esc(p.entregador) : ''}</span>` : `<span class="pill neg">${p.status === 'recusado' ? 'Recusado' : 'Cancelado'}</span> <span class="cinza">${esc(p.motivo || '')}</span>`}</td>
        <td class="n">${p.status === 'entregue' ? brl(p.total_cent) : `<s class="cinza">${brl(p.total_cent)}</s>`}</td></tr>`).join('') || `<tr><td colspan="8"><div class="empty">Nenhum pedido encerrado hoje.</div></td></tr>`}
    </tbody></table></div></section>`;

  // atualiza sozinho quando muda algo (outro caixa aceitou, pedido novo chegou)
  const assinatura = (x) => x.pedidos.map((p) => p.id + p.status).join();
  const recarregar = async () => { if (!location.hash.startsWith('#/pedidos') || $('#caixa').open) return; try { const N = await api(comLoja('/api/pedidos')); if (assinatura(N) !== assinatura(DPED)) TELA.pedidos(tela); } catch {} };
  // relógio de cada pedido chegando
  const marco = Date.now();
  const bater = () => {
    if (!document.body.contains(tela) || !location.hash.startsWith('#/pedidos')) return;
    let venceu = false;
    $$('.tempo[data-restam]', tela).forEach((t) => { const r = Number(t.dataset.restam) - (Date.now() - marco) / 1000, tot = Number(t.dataset.total) || 600; t.textContent = relogioTxt(r); const card = t.closest('.ped'); card.classList.toggle('urgente', r < 120); const i = $('.dreno i', card); if (i) i.style.width = Math.max(0, Math.min(100, (r / tot) * 100)) + '%'; if (r <= 0) venceu = true; });
    if (venceu) recarregar();
  };
  bater(); clearInterval(TELA.pedidos.relogio); TELA.pedidos.relogio = setInterval(bater, 1000);
  clearInterval(TELA.pedidos.busca); TELA.pedidos.busca = setInterval(recarregar, 5000);

  const depois = (msg) => { if (msg) avisar(msg); vigiarPedidos(); TELA.pedidos(tela); };
  tela.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const p = D.pedidos.find((x) => x.id === Number(b.dataset.id)); if (!p) return;
    const a = b.dataset.a;
    try {
      if (a === 'aceitar') { b.disabled = true; const r = await api(`/api/pedidos/${p.id}/aceitar`, {}); depois(`Pedido ${p.ref} aceito: ${brl(r.total_cent)} já entrou como venda e o estoque baixou.`); }
      if (a === 'pronto') { await api(`/api/pedidos/${p.id}/avancar`, { para: 'pronto' }); depois(); }
      if (a === 'entregue') { await api(`/api/pedidos/${p.id}/avancar`, { para: 'entregue' }); depois(`Pedido ${p.ref} entregue.`); }
      if (a === 'saiu') acaoSaiu(p, D, depois);
      if (a === 'recusar') acaoRecusar(p, D, depois);
      if (a === 'comanda') imprimirComanda(p);
      if (a === 'ficha') fichaPedido(p);
      if (a === 'ligar') ligarCodigo(p, depois);
    } catch (er) { b.disabled = false; avisar(er.message, true); }
  };
  $('#som').onclick = () => { SOM.ligado = !SOM.ligado; try { localStorage.setItem('giro-som', SOM.ligado ? '1' : '0'); } catch {} if (SOM.ligado) { if (!SOM.ctx) try { SOM.ctx = new AudioContext(); } catch {} tocar(); } $('#som').textContent = SOM.ligado ? 'Som ligado' : 'Som desligado'; $('#som').setAttribute('aria-pressed', String(SOM.ligado)); };
  $('#novoPed').onclick = () => novoPedidoLoja(depois);
  $('#ajSom').onclick = () => ajustarSom();
  $('#movAlto').onclick = () => movimentoAlto(mov, () => TELA.pedidos(tela));
  if ($('#verTodos')) $('#verTodos').onclick = () => { TELA.pedidos.todos = !TELA.pedidos.todos; TELA.pedidos(tela); };
  $$('[data-sim]', tela).forEach((b) => { b.onclick = async () => { b.disabled = true; try { const r = await api('/api/integracoes/simular', { canal: b.dataset.sim, loja: LOJA }); tocar(); depois(`Pedido ${r.ref} chegou na ${r.loja}: ${brl(r.total_cent)}.`); } catch (er) { avisar(er.message, true); } finally { b.disabled = false; } }; });
  if ($('#auto')) $('#auto').onchange = async (e) => { const r = await api('/api/demo/chegada', { ligada: e.target.checked }); avisar(r.ligada ? 'Pedidos vão chegar sozinhos a cada minuto, mais ou menos.' : 'Chegada automática desligada.'); };
};

function acaoRecusar(p, D, depois) {
  const aceito = p.status !== 'novo';
  dialogo(`<h2 id="caixaTitulo">${aceito ? 'Cancelar' : 'Recusar'} o pedido ${esc(p.ref)}</h2><p class="lead">${aceito ? 'A venda é cancelada e o produto volta para o estoque, no mesmo lote.' : 'O pedido ainda não virou venda: nada muda no estoque.'}${['ze', 'ifood'].includes(p.canal) ? ` Lembre de cancelar também no ${esc(p.nomeCanal)} enquanto a integração não estiver ligada.` : ''}</p>
    <div class="field"><label for="rm">Motivo</label><select class="input" id="rm" name="motivo">${D.motivos.map((m) => `<option ${m === 'Item em falta' && p.itens.some((i) => i.falta) ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    <div class="field"><label for="ro">Observação (obrigatória em "Outro")</label><input class="input" id="ro" name="obs" maxlength="120"></div>`,
  async (v) => { const r = await api(`/api/pedidos/${p.id}/recusar`, v); depois(r.estoqueVoltou ? `Pedido ${p.ref} cancelado. O produto voltou para o estoque.` : `Pedido ${p.ref} recusado.`); });
}
function acaoSaiu(p, D, depois) {
  const ents = D.entregadores.filter((e) => !e.loja_id || e.loja_id === p.loja_id);
  if (!ents.length) { api(`/api/pedidos/${p.id}/avancar`, { para: 'saiu' }).then(() => depois()).catch((e) => avisar(e.message, true)); return; }
  dialogo(`<h2 id="caixaTitulo">Quem vai levar o ${esc(p.ref)}?</h2><p class="lead">${esc(p.cliente_nome || 'Cliente')} · ${esc(p.endereco || p.bairro || '')}${p.troco_cent ? ` · levar <b>${brl(p.troco_cent - p.total_cent)}</b> de troco` : ''}</p>
    <div class="escolha">${ents.map((e, i) => `<label class="opcao"><input type="radio" name="entregador" value="${e.id}" ${i === Math.max(0, ents.findIndex((x) => !x.narua)) ? 'checked' : ''} required><span><b>${esc(e.nome)}</b><small>${e.narua ? `na rua com ${e.narua} ${e.narua === 1 ? 'pedido' : 'pedidos'}` : 'na loja'}</small></span></label>`).join('')}</div>`,
  async (v) => { await api(`/api/pedidos/${p.id}/avancar`, { para: 'saiu', entregador: Number(v.entregador) }); depois(`Pedido ${p.ref} saiu para entrega.`); });
}
async function fichaPedido(p) {
  const F = await api(`/api/pedidos/${p.id}`);
  const d = $('#caixa');
  d.innerHTML = `<div class="form"><h2 id="caixaTitulo">${esc(p.nomeCanal)} · ${esc(p.ref)}</h2><p class="lead">${esc(p.loja)} · ${esc(p.cliente_nome || 'Cliente')}${p.cliente_fone ? ' · ' + esc(p.cliente_fone) : ''} · ${esc(p.endereco || '')} ${p.bairro ? '(' + esc(p.bairro) + ')' : ''}</p>
    <ol class="linha-tempo">${F.eventos.map((x) => `<li><span class="num">${x.em.slice(11, 16)}</span><span>${esc(x.evento.charAt(0).toUpperCase() + x.evento.slice(1))}</span><span class="cinza">${esc(x.usuario)}</span></li>`).join('')}</ol>
    <div class="fim-dialogo"><button type="button" class="btn" data-a="comanda2">Imprimir comanda</button><button type="button" class="btn primary" data-fechar>Fechar</button></div></div>`;
  $('[data-fechar]', d).onclick = () => d.close();
  $('[data-a="comanda2"]', d).onclick = () => { d.close(); imprimirComanda(p); };
  d.showModal();
}
// pedido do Zé com código que o Giro ainda não conhece: liga o código ao produto e o pedido segue
function ligarCodigo(p, depois) {
  if (!pode('ze')) { avisar('Só o gerente ou o dono liga código do Zé. Chame quem estiver na loja.', true); return; }
  const its = p.itens.filter((i) => i.semCodigo);
  dialogo(`<h2 id="caixaTitulo">Ligar código do Zé</h2><p class="lead">O Zé mandou ${its.length === 1 ? 'um produto' : its.length + ' produtos'} com código que o Giro não conhece. Escolha o produto certo: daqui para a frente esse código entra sozinho.</p>
    ${its.map((i, k) => `<div class="field"><label for="lc${k}">${esc(i.nome)} · código ${esc(i.codigo)}</label><select class="input" id="lc${k}" name="p${k}" required><option value="">Escolha o produto</option>${BASE.produtos.map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select></div>`).join('')}
    <label class="chk"><input type="checkbox" name="todas" checked> Vale para as 3 lojas</label>`,
  async (v) => { for (const [k, i] of its.entries()) await api('/api/ze/codigo', { codigo: i.codigo, produto_id: Number(v['p' + k]), loja: v.todas ? 0 : p.loja_id }); depois('Código ligado. Agora o pedido pode ser aceito.'); });
}
// movimento alto: avisa no WhatsApp que a entrega vai demorar (vale só hoje)
function movimentoAlto(mov, depois) {
  const loja = LOJA || EU.loja_id;
  if (!loja) { avisar('Escolha a loja no topo para ligar o aviso de movimento alto.', true); return; }
  dialogo(`<h2 id="caixaTitulo">Movimento alto na ${esc(nomeLoja(loja))}</h2><p class="lead">Ligado, quem mandar mensagem no WhatsApp da loja recebe o aviso de que a entrega pode demorar. Vale só para hoje.</p>
    <label class="chk"><input type="checkbox" name="ligado" ${mov?.ligado ? 'checked' : ''}> Ligar o aviso</label>
    <div class="field"><label for="mmin">A entrega pode levar até (minutos)</label><input class="input" id="mmin" name="minutos" type="number" min="10" max="240" value="${mov?.minutos || 60}" required></div>`,
  async (v) => { const r = await api('/api/atendimento/movimento', { loja, ligado: !!v.ligado, minutos: Number(v.minutos) }); avisar(r.ligado ? `Aviso de movimento alto ligado: até ${r.minutos} minutos.` : 'Aviso de movimento alto desligado.'); depois?.(); });
}
// som do pedido e largura da impressora: escolha de cada computador
function ajustarSom() {
  const t = toqueEscolhido();
  dialogo(`<h2 id="caixaTitulo">Som e impressora</h2><p class="lead">Vale só para este computador ou celular.</p>
    <div class="field"><label>Som de pedido novo</label><div class="escolha">${Object.entries(TOQUES).map(([k, [n]]) => `<label class="opcao"><input type="radio" name="toque" value="${k}" ${k === t ? 'checked' : ''}><span><b>${esc(n)}</b></span><button type="button" class="btn ghost" data-ouvir="${k}">Ouvir</button></label>`).join('')}</div></div>
    <div class="field"><label>Impressora da comanda</label><div class="segmented" role="radiogroup">${['58', '80'].map((w) => `<label class="opcao-seg"><input type="radio" name="papel" value="${w}" ${PAPEL() === w ? 'checked' : ''}> ${w} mm</label>`).join('')}</div></div>`,
  async (v) => { try { localStorage.setItem('giro-toque', v.toque || 'duplo'); localStorage.setItem('giro-papel', v.papel || '80'); } catch {} avisar('Som e impressora salvos neste computador.'); });
  $$('#caixa [data-ouvir]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); tocar(b.dataset.ouvir, true); }; });
}
function imprimirComanda(p) {
  const el = $('#impressao');
  el.innerHTML = `<div class="comanda w${PAPEL()}"><p class="c-loja">${esc(p.loja)}</p><p class="c-canal">${esc(p.nomeCanal)} · ${esc(p.ref)}</p><p>${p.chegou_em.slice(8, 10)}/${p.chegou_em.slice(5, 7)} ${p.chegou_em.slice(11, 16)}</p><hr>
    <p><b>${esc(p.cliente_nome || 'Cliente')}</b>${p.cliente_fone ? '<br>' + esc(p.cliente_fone) : ''}<br>${esc(p.endereco || '')}${p.bairro ? '<br>' + esc(p.bairro) : ''}</p><hr>
    <table>${p.itens.map((i) => `<tr><td>${nf.format(i.qtd)}×</td><td>${esc(i.nome)}</td><td>${brl(i.preco_cent * i.qtd)}</td></tr>`).join('')}</table><hr>
    <p class="c-total">Total ${brl(p.total_cent)}</p><p>${esc(p.nomePagamento)}${p.troco_cent ? `<br>Troco para ${brl(p.troco_cent)}: levar ${brl(p.troco_cent - p.total_cent)}` : ''}</p>${p.obs ? `<hr><p>Obs.: ${esc(p.obs)}</p>` : ''}</div>`;
  window.print();
}
function novoPedidoLoja(depois, pre = {}) {
  const loja = pre.loja || LOJA || EU.loja_id || BASE.lojas[0].id;
  const linha = () => `<div class="linha-item"><select class="input" name="produto" aria-label="Produto">${BASE.produtos.map((p) => `<option value="${p.id}">${esc(p.nome)} · ${brl(p.preco_agora)}</option>`).join('')}</select><input class="input" name="qtd" type="number" min="1" value="1" aria-label="Quantidade"><button type="button" class="btn ghost tirar" data-tirar aria-label="Tirar este produto do pedido">Tirar</button></div>`;
  dialogo(`<h2 id="caixaTitulo">Pedido por telefone ou WhatsApp</h2><p class="lead">Entrega feita pela loja. Entra na coluna Chegando e vira venda quando aceitar.${pre.conversa ? ' Fica anotado na conversa do WhatsApp.' : ''}</p>
    ${EU.papel === 'dono' ? `<div class="field"><label for="pl">Loja</label><select class="input" id="pl" name="loja">${opcoesLojas(loja)}</select></div>` : ''}
    <div class="linha-form"><div class="field"><label for="pc">Cliente</label><input class="input" id="pc" name="cliente" maxlength="60" value="${esc(pre.cliente || '')}"></div><div class="field"><label for="pf">Telefone</label><input class="input" id="pf" name="fone" inputmode="tel" placeholder="(37) 9..." value="${esc(pre.fone || '')}"></div></div>
    <div class="linha-form"><div class="field larga"><label for="pe">Endereço</label><input class="input" id="pe" name="endereco" maxlength="120" required value="${esc(pre.endereco || '')}"></div><div class="field"><label for="pb">Bairro</label><input class="input" id="pb" name="bairro" list="bairrosPed" maxlength="40" autocomplete="off"><datalist id="bairrosPed">${(BASE.bairrosPorCidade?.[BASE.lojas.find((l) => l.id === Number(loja))?.cidade] || BASE.bairros).map((x) => `<option>${esc(x)}</option>`).join('')}</datalist></div></div><p class="hint" id="cliPed"></p>
    <div class="field"><label>Produtos</label><div id="itensPed">${linha()}</div><button type="button" class="card-link" id="maisItem">Mais um produto</button></div>
    <div class="linha-form"><div class="field"><label for="pp">Pagamento</label><select class="input" id="pp" name="pagamento"><option value="dinheiro">Dinheiro na entrega</option><option value="pix">Pix na entrega</option><option value="cartao">Cartão na entrega</option></select></div><div class="field"><label for="pt">Troco para (R$)</label><input class="input" id="pt" name="troco" inputmode="decimal"></div></div>
    <div class="field"><label for="po">Observação</label><input class="input" id="po" name="obs" maxlength="200"></div>`,
  async (v, f) => {
    const itens = $$('.linha-item', f).map((l) => ({ produto_id: Number($('select', l).value), qtd: Number($('input', l).value) })).filter((x) => x.qtd > 0);
    const r = await api('/api/pedidos', { ...v, loja: v.loja ? Number(v.loja) : loja, itens, conversa: pre.conversa || undefined });
    depois(`Pedido ${r.ref} lançado: ${brl(r.total_cent)}.`);
  });
  // com uma linha só, o Tirar some: pedido sempre tem pelo menos um produto
  const marcarTirar = () => { const ls = $$('#itensPed .linha-item'); ls.forEach((l) => { $('[data-tirar]', l).hidden = ls.length === 1; }); };
  $('#maisItem').onclick = () => { $('#itensPed').insertAdjacentHTML('beforeend', linha()); marcarTirar(); $('#itensPed .linha-item:last-child select').focus(); };
  // telefone de cliente que já comprou: nome, endereço e bairro vêm sozinhos
  $('#pf').onchange = async (e) => { const f = e.target.value.replace(/\D/g, ''); if (f.length < 10) return; try { const { cliente: c } = await api('/api/clientes/fone?fone=' + f); if (!c) { $('#cliPed').textContent = 'Cliente novo: fica salvo com o telefone e o endereço.'; return; } if (!$('#pc').value) $('#pc').value = c.nome || ''; if (!$('#pe').value && c.endereco) $('#pe').value = c.endereco; if (!$('#pb').value && c.bairro) $('#pb').value = c.bairro; $('#cliPed').textContent = `Cliente achado: ${c.nome || 'sem nome'}${c.cashback_cent ? `, com ${brl(c.cashback_cent)} de cashback` : ''}.`; } catch {} };
  $('#itensPed').onclick = (e) => { const b = e.target.closest('[data-tirar]'); if (!b) return; b.closest('.linha-item').remove(); marcarTirar(); };
  marcarTirar();
}

/* ---------- atendimento pelo WhatsApp (ideia da M7) ---------- */
// Lista de conversas, a conversa e o cartão do cliente. Foto, figurinha, vídeo, documento, localização e áudio (com o texto do áudio)
// aparecem na conversa. Daqui sai texto, foto, vídeo, documento e áudio gravado. Enter envia; a caixa nunca é recriada.
const ICO = {
  clipe: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5 12.6 20a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  enviar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-7-7-1Z"/></svg>',
  voltar: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>',
  local: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/></svg>',
};
const ZAP = { id: null, filtro: 'todas', busca: '', assinL: '', assinC: '', fila: [], saindo: false, gravando: null, D: null };
const iniciais = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const horaZap = (s) => { if (!s) return ''; const d = s.slice(0, 10); return d === BASE.hoje ? s.slice(11, 16) : d === diaDe2(-1) ? 'ontem' : dataBR(d); };
const diaDe2 = (n) => { const d = new Date(BASE.hoje + 'T12:00'); d.setDate(d.getDate() + n); return hojeLocal(d); };
const avatar = (c, cls = '') => c.foto ? `<img class="zav ${cls}" src="${esc(c.foto)}" alt="">` : `<span class="zav ${cls}" aria-hidden="true">${esc(iniciais(c.nome))}</span>`;
const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const RESPOSTAS = [
  '{saudacao}, {nome}! Em que posso ajudar?',
  'Qual o endereço para a entrega?',
  'Pagamento na entrega: dinheiro, Pix ou cartão. Qual prefere?',
  'Seu pedido saiu para entrega.',
  'Recebemos o seu comprovante, obrigado!',
  'Obrigado pela preferência, {nome}! Qualquer coisa é só chamar.',
];

function bolha(m) {
  const h = m.em.slice(11, 16);
  if (m.de === 'sis') return `<div class="zsis" data-m="${m.id}"><span>${esc(m.txt)} · ${horaZap(m.em)}${m.em.slice(0, 10) === BASE.hoje ? '' : ' ' + h}</span></div>`;
  let corpo = '';
  if (m.apagada_em) corpo = `<p class="zapag">Mensagem apagada${m.apagada_por ? ' por ' + esc(m.apagada_por) : ''}</p>${m.txt ? `<p class="zantes">${esc(m.txt)}</p>` : ''}`;
  else {
    const src = esc(m.midia || '');
    if ((m.tipo === 'foto' || m.tipo === 'figurinha') && m.midia) corpo += `<button type="button" class="zfoto ${m.tipo}" data-zoom="${src}" aria-label="Abrir ${m.tipo}"><img src="${src}" alt="${m.tipo === 'foto' ? 'Foto' : 'Figurinha'}" loading="lazy"></button>`;
    else if (m.tipo === 'video' && m.midia) corpo += `<video class="zvideo" src="${src}" controls preload="metadata"></video>`;
    else if (m.tipo === 'audio' && m.midia) corpo += `<audio class="zaudio" src="${src}" controls preload="metadata"></audio>${m.transcricao ? `<p class="ztrans"><span>Texto do áudio</span>${esc(m.transcricao)}</p>` : m.de === 'cli' ? '<p class="ztrans vazio">O texto do áudio aparece aqui quando a transcrição terminar.</p>' : ''}`;
    else if (m.tipo === 'doc') corpo += `<a class="zdoc" href="${src}" target="_blank" rel="noopener" download="${esc(m.nome_arq || 'arquivo')}">${ICO.doc}<span><b>${esc(m.nome_arq || 'Documento')}</b><small>Abrir o documento</small></span></a>`;
    else if (m.tipo === 'local') { const [la, lo] = String(m.txt).split(','); corpo += `<a class="zdoc" href="https://www.google.com/maps?q=${encodeURIComponent(la)},${encodeURIComponent(lo)}" target="_blank" rel="noopener">${ICO.local}<span><b>Localização</b><small>Abrir no mapa</small></span></a>`; }
    else if (m.tipo !== 'texto' && !m.midia) corpo += `<p class="cinza">${NOMES_TIPO[m.tipo] || 'Arquivo'} sem o arquivo</p>`;
    if (m.txt && m.tipo !== 'local') corpo += `<p class="ztxt">${esc(m.txt)}</p>`;
  }
  const menu = m.de === 'nos' && m.wa && !m.apagada_em ? `<button type="button" class="zmais" data-menu="${m.id}" aria-label="Editar ou apagar">···</button>` : '';
  return `<div class="zb ${m.de === 'nos' ? 'nos' : 'cli'}${m.tipo === 'figurinha' && !m.apagada_em ? ' sem-fundo' : ''}" data-m="${m.id}">${corpo}<p class="zmeta">${m.de === 'nos' ? esc(m.por || '') + ' · ' : ''}${h}${m.editada ? ' · editada' : ''}</p>${menu}</div>`;
}
const NOMES_TIPO = { foto: 'Foto', figurinha: 'Figurinha', video: 'Vídeo', audio: 'Áudio', doc: 'Documento' };
function bolhas(msgs) {
  let dia = '', h = '';
  for (const m of msgs) { const d = m.em.slice(0, 10); if (d !== dia) { dia = d; h += `<p class="zdia"><span>${d === BASE.hoje ? 'Hoje' : d === diaDe2(-1) ? 'Ontem' : `${diaSemana(d)}, ${dataBR(d)}`}</span></p>`; } h += bolha(m); }
  return h + ZAP.fila.filter((x) => x.conversa === ZAP.id).map((x) => `<div class="zb nos saindo"><p class="ztxt">${esc(x.texto || (x.tipo === 'audio' ? 'Áudio' : x.nome || 'Arquivo'))}</p><p class="zmeta">${x.erro ? `<span class="neg">Não saiu: ${esc(x.erro)}</span>` : 'saindo'}</p></div>`).join('');
}
function linhaConversa(c) {
  return `<button type="button" class="zl-item${c.id === ZAP.id ? ' on' : ''}" data-c="${c.id}">${avatar(c)}<span class="zl-meio"><b>${esc(c.nome)}</b><small>${c.ultima_de === 'nos' ? 'Você: ' : ''}${esc(c.ultima_txt || '')}</small></span>
    <span class="zl-fim"><small class="num">${horaZap(c.ultima_em)}</small>${c.nao_lidas ? `<i class="znl num">${c.nao_lidas}</i>` : c.status === 'resolvida' ? '<i class="zok">resolvida</i>' : ''}${!LOJA && EU.papel === 'dono' && c.loja ? `<em>${esc(c.loja.replace('Loja ', ''))}</em>` : ''}</span></button>`;
}
function cartaoCliente(D) {
  const c = D.conversa, k = D.cliente;
  const peds = D.pedidos.length ? `<div class="zk-bloco"><h3>Pedido em andamento</h3>${D.pedidos.map((p) => `<a class="zk-ped" href="#/pedidos"><b>${esc(p.ref)}</b><span>${{ novo: 'Chegando', separando: 'Separando', pronto: 'Pronto', saiu: 'Na rua' }[p.status]}</span><span class="num">${brl(p.total_cent)}</span></a>`).join('')}</div>` : '';
  if (!k) return `<div class="zk-topo">${avatar(c, 'g')}<h2>${esc(c.nome)}</h2><p class="num">${esc(c.fone ? `(${c.fone.slice(0, 2)}) ${c.fone.slice(2, 7)}-${c.fone.slice(7)}` : 'sem número')}</p></div>
    <p class="lead">Ainda não comprou com telefone no Giro. Lance o pedido por aqui: o telefone entra e a pessoa passa a aparecer em Clientes.</p>${peds}`;
  return `<div class="zk-topo">${avatar(c, 'g')}<h2>${esc(k.nome)}</h2><p class="num">(${k.fone.slice(0, 2)}) ${k.fone.slice(2, 7)}-${k.fone.slice(7)}${k.bairro ? ' · ' + esc(k.bairro) : ''}</p></div>
    <div class="zk-kpis"><div><small>Gasto em 90 dias</small><b class="num">${brl(k.gasto90)}</b></div><div><small>Pedidos em 90 dias</small><b class="num">${nf.format(k.pedidos90)}</b></div><div><small>Cliente desde</small><b class="num">${k.desde ? dataBR(k.desde) + '/' + k.desde.slice(2, 4) : '–'}</b></div><div><small>Última compra</small><b class="num">${k.ultima ? horaZap(k.ultima) : '–'}</b></div></div>
    ${peds}
    ${k.gosta.length ? `<div class="zk-bloco"><h3>O que mais compra</h3><ul>${k.gosta.map((g) => `<li><span>${esc(g.nome)}</span><b class="num">${nf.format(g.qtd)}</b></li>`).join('')}</ul></div>` : ''}
    ${k.ultimas.length ? `<div class="zk-bloco"><h3>Últimas compras</h3>${k.ultimas.map((v) => `<div class="zk-venda"><p><b class="num">${dataBR(v.criado_em)}</b> · ${esc(BASE.canais[v.canal])} · ${esc(v.loja.replace('Loja ', ''))}<span class="num">${brl(v.total_cent)}</span></p><small>${v.itens.map((i) => `${nf.format(i.qtd)} ${esc(i.nome)}`).join(', ')}</small></div>`).join('')}</div>` : ''}
    ${k.aceita_promo ? '' : '<p class="cinza mt">Pediu para não receber promoção.</p>'}`;
}

TELA.atendimento = async (tela) => {
  const E = await api('/api/whatsapp/estado').catch(() => ({ numeros: [], demo: false, configurado: false }));
  const fora = E.numeros.filter((x) => x.estado !== 'open' && (!LOJA || !x.loja_id || x.loja_id === LOJA));
  tela.innerHTML = titulo('Atendimento', 'O WhatsApp das lojas num lugar só. Cada conversa mostra quem é o cliente, o que ele compra e vira pedido com um clique.',
    `${E.demo ? '<button type="button" class="btn" id="zsim">Simular mensagem</button>' : ''}<button type="button" class="btn" id="znum">Números${fora.length ? ` <span class="pill neg">${fora.length} fora</span>` : ''}</button>`) + `
    ${!E.configurado ? '<p class="aviso-falta">O WhatsApp ainda não está ligado neste servidor. O LEIA-ME mostra como subir com o Docker (Giro e Evolution juntos).</p>' : ''}
    <div class="zap" id="zap"><aside class="zap-lista"><div class="zap-busca"><input class="input" id="zb" type="search" placeholder="Buscar nome, telefone ou mensagem" aria-label="Buscar conversa" value="${esc(ZAP.busca)}">
      <div class="zfiltros" role="group" aria-label="Filtro">${[['todas', 'Todas'], ['nao_lidas', 'Não lidas'], ['abertas', 'Abertas'], ['resolvidas', 'Resolvidas']].map(([k, n]) => `<button type="button" data-f="${k}" aria-pressed="${k === ZAP.filtro}">${n}</button>`).join('')}</div></div>
      <div class="zl" id="zl"></div></aside>
    <section class="zap-chat" id="zc"><div class="zvazio"><p>Escolha uma conversa.</p></div></section>
    <aside class="zap-card" id="zk"></aside></div>`;
  ZAP.assinL = ZAP.assinC = '';
  const lista = async () => {
    const L = await api(comLoja(`/api/atendimento?filtro=${ZAP.filtro}&busca=${encodeURIComponent(ZAP.busca)}`));
    const a = JSON.stringify(L.conversas.map((c) => [c.id, c.ultima_em, c.nao_lidas, c.status, c.nome, c.foto, c.ultima_txt]));
    if (a !== ZAP.assinL || !$('#zl').children.length) { ZAP.assinL = a; $('#zl').innerHTML = L.conversas.map(linhaConversa).join('') || `<div class="empty">${ZAP.busca ? 'Nada com essa busca.' : 'Nenhuma conversa aqui.'}</div>`; }
    return L;
  };
  const abrirConversa = async (id, forcar) => {
    const mudou = id !== ZAP.id; ZAP.id = id;
    $$('#zl .zl-item').forEach((x) => x.classList.toggle('on', Number(x.dataset.c) === id));
    $('#zap').classList.add('na-conversa');
    const D = ZAP.D = await api('/api/atendimento/' + id);
    const c = D.conversa;
    const a = JSON.stringify([D.msgs.map((m) => [m.id, m.txt, m.editada, m.apagada_em, m.transcricao]), c.nome, c.status, c.loja_id, c.foto, ZAP.fila.map((x) => x.erro), D.pedidos.length]);
    if (!mudou && !forcar && a === ZAP.assinC) return;
    ZAP.assinC = a;
    if (mudou || !$('#zform')) {
      $('#zc').innerHTML = `<header class="zch" id="zch"></header><div class="zmsgs" id="zm" tabindex="0" aria-label="Mensagens" aria-live="polite"></div>
        <form class="zcomp" id="zform" autocomplete="off"><input type="file" id="zfile" hidden accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.csv">
          <button type="button" class="zico" id="zclip" aria-label="Mandar foto, vídeo ou documento" title="Foto, vídeo ou documento">${ICO.clipe}</button>
          <div class="zprontas-w"><button type="button" class="zico txt" id="zpr" aria-expanded="false" title="Respostas prontas">Prontas</button><div class="zprontas" id="zprl" hidden>${RESPOSTAS.map((r, i) => `<button type="button" data-r="${i}">${esc(r.replace('{saudacao}', saudacao()))}</button>`).join('')}</div></div>
          <textarea class="input" id="zt" rows="1" placeholder="Mensagem" title="Enter envia. Shift+Enter pula linha." aria-label="Mensagem"></textarea>
          <button type="button" class="zico" id="zmic" aria-label="Gravar áudio" title="Gravar áudio">${ICO.mic}</button>
          <button class="zico env" id="zenv" aria-label="Enviar">${ICO.enviar}</button></form>`;
      ligarCaixa();
    }
    const fone = c.fone ? `(${c.fone.slice(0, 2)}) ${c.fone.slice(2, 7)}-${c.fone.slice(7)}` : '';
    $('#zch').innerHTML = `<button type="button" class="zico zvoltar" id="zvolta" aria-label="Voltar para a lista">${ICO.voltar}</button>${avatar(c)}
      <div class="zch-nome"><button type="button" class="zrenomear" id="zren" title="Trocar o nome">${esc(c.nome)}</button><small>${esc(fone)}${c.loja ? ' · número da ' + esc(c.loja) : ''}${c.atendente ? ' · atendido por ' + esc(c.atendente) : ''}</small></div>
      <div class="zch-acoes">${E.demo ? '<button type="button" class="btn ghost" id="zresp">Cliente responde</button>' : ''}<button type="button" class="btn primary" id="zped">Lançar pedido</button><button type="button" class="btn" id="zres">${c.status === 'resolvida' ? 'Reabrir' : 'Resolver'}</button></div>`;
    const zm = $('#zm'), noFim = zm.scrollHeight - zm.scrollTop - zm.clientHeight < 80;
    zm.innerHTML = bolhas(D.msgs);
    if (mudou || noFim) { zm.scrollTop = zm.scrollHeight; ZAP.colar = true; }
    if (!zm.dataset.ligado) { zm.dataset.ligado = 1; const fim = () => { if (ZAP.colar) zm.scrollTop = zm.scrollHeight; }; zm.addEventListener('load', fim, true); zm.addEventListener('loadedmetadata', fim, true); zm.addEventListener('scroll', () => { ZAP.colar = zm.scrollHeight - zm.scrollTop - zm.clientHeight < 80; }); }
    $('#zk').innerHTML = cartaoCliente(D);
    if (c.nao_lidas) { api(`/api/atendimento/${id}/lida`, {}).then(() => { vigiarPedidos(); lista(); }).catch(() => {}); }
    $('#zvolta').onclick = () => { $('#zap').classList.remove('na-conversa'); ZAP.id = null; $$('#zl .zl-item').forEach((x) => x.classList.remove('on')); };
    $('#zren').onclick = () => dialogo(`<h2 id="caixaTitulo">Nome do contato</h2><p class="lead">Vale aqui e em Clientes.</p><div class="field"><label for="zn">Nome</label><input class="input" id="zn" name="nome" maxlength="60" value="${esc(c.nome)}" required></div>`,
      async (v) => { await api(`/api/atendimento/${id}/nome`, v); avisar('Nome trocado.'); await abrirConversa(id, true); lista(); });
    $('#zres').onclick = async () => { await api(`/api/atendimento/${id}/resolver`, { reabrir: c.status === 'resolvida' }); avisar(c.status === 'resolvida' ? 'Conversa reaberta.' : 'Conversa resolvida.'); await abrirConversa(id, true); lista(); };
    $('#zped').onclick = () => novoPedidoLoja((msg) => { avisar(msg); vigiarPedidos(); abrirConversa(id, true); }, { cliente: c.nome, fone: c.fone ? c.fone : '', endereco: D.cliente?.bairro ? '' : '', conversa: id, loja: c.loja_id || undefined });
    if ($('#zresp')) $('#zresp').onclick = async () => { await api('/api/whatsapp/simular', { conversa: id }); await abrirConversa(id, true); lista(); };
  };
  // a caixa de texto é criada uma vez por conversa: o que se digita nunca some numa atualização
  function ligarCaixa() {
    const t = $('#zt');
    const crescer = () => { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight + 2) + 'px'; };
    t.addEventListener('input', crescer);
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#zform').requestSubmit(); } });
    $('#zform').onsubmit = (e) => { e.preventDefault(); const txt = t.value.trim(); if (!txt) return; t.value = ''; crescer(); t.focus(); mandar({ conversa: ZAP.id, texto: txt }); };
    $('#zclip').onclick = () => $('#zfile').click();
    $('#zfile').onchange = () => { const f = $('#zfile').files[0]; $('#zfile').value = ''; if (f) previaArquivo(f); };
    t.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); previaArquivo(f); } });
    const zc = $('#zc');
    zc.ondragover = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); zc.classList.add('soltar'); } };
    zc.ondragleave = () => zc.classList.remove('soltar');
    zc.ondrop = (e) => { e.preventDefault(); zc.classList.remove('soltar'); const f = e.dataTransfer.files[0]; if (f) previaArquivo(f); };
    $('#zpr').onclick = () => { const l = $('#zprl'), on = l.hidden; l.hidden = !on; $('#zpr').setAttribute('aria-expanded', String(on)); };
    $('#zprl').onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; const nome = (ZAP.D?.conversa.nome || '').split(' ')[0];
      t.value = RESPOSTAS[b.dataset.r].replace('{saudacao}', saudacao()).replace('{nome}', /^\(/.test(nome) ? '' : nome).replace(/, !/, '!').replace(/ ,/, ','); $('#zprl').hidden = true; $('#zpr').setAttribute('aria-expanded', 'false'); crescer(); t.focus(); };
    $('#zmic').onclick = () => gravar();
  }
  // fila de envio: aparece "saindo" na hora e as seguintes esperam a anterior
  async function mandar(x) {
    ZAP.fila.push(x); abrirConversa(ZAP.id, true);
    if (ZAP.saindo) return; ZAP.saindo = true;
    while (ZAP.fila.some((y) => !y.erro)) {
      const y = ZAP.fila.find((z) => !z.erro);
      try { await api(`/api/atendimento/${y.conversa}/${y.tipo ? 'arquivo' : 'enviar'}`, y.tipo ? { tipo: y.tipo, mime: y.mime, nome: y.nome, legenda: y.legenda, b64: y.b64 } : { texto: y.texto }); ZAP.fila.splice(ZAP.fila.indexOf(y), 1); }
      catch (e) { y.erro = e.message; setTimeout(() => { const i = ZAP.fila.indexOf(y); if (i >= 0) ZAP.fila.splice(i, 1); if (ZAP.id === y.conversa) abrirConversa(ZAP.id, true); }, 8000); avisar(e.message, true); }
      if (ZAP.id === y.conversa) await abrirConversa(ZAP.id, true).catch(() => {});
    }
    ZAP.saindo = false; lista();
  }
  const base64 = (f) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = falha; r.readAsDataURL(f); });
  // foto colada, arrastada ou anexada: mostra antes, com legenda, e só sai no Enviar
  function previaArquivo(f) {
    if (f.size > 16e6) return avisar('Arquivo grande demais (até 16 MB).', true);
    const tipo = f.type.startsWith('image/') ? 'foto' : f.type.startsWith('video/') ? 'video' : 'doc';
    const url = URL.createObjectURL(f);
    dialogo(`<h2 id="caixaTitulo">Mandar ${tipo === 'foto' ? 'foto' : tipo === 'video' ? 'vídeo' : 'documento'} para ${esc(ZAP.D?.conversa.nome || '')}</h2>
      <div class="zprev">${tipo === 'foto' ? `<img src="${url}" alt="Prévia">` : tipo === 'video' ? `<video src="${url}" controls></video>` : `<p class="zdoc">${ICO.doc}<span><b>${esc(f.name)}</b><small>${nf.format(Math.ceil(f.size / 1024))} KB</small></span></p>`}</div>
      <div class="field"><label for="zleg">Legenda</label><input class="input" id="zleg" name="legenda" maxlength="1000"></div>`,
    async (v) => { mandar({ conversa: ZAP.id, tipo, mime: f.type || 'application/octet-stream', nome: f.name, legenda: v.legenda, b64: await base64(f), texto: v.legenda || f.name }); });
    $('#caixa').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
    $('#caixa .btn.primary').textContent = 'Enviar';
  }
  // áudio gravado na tela sai como mensagem de voz
  async function gravar() {
    const b = $('#zmic');
    if (ZAP.gravando) { ZAP.gravando.stop(); return; }
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return avisar('O navegador não liberou o microfone.', true); }
    const tipo = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find((x) => window.MediaRecorder?.isTypeSupported?.(x)) || '';
    const r = new MediaRecorder(s, tipo ? { mimeType: tipo } : {}), partes = [], ini = Date.now(), conversa = ZAP.id;
    ZAP.gravando = r; b.classList.add('gravando'); b.setAttribute('aria-label', 'Parar e enviar o áudio');
    const rel = setInterval(() => { const x = Math.floor((Date.now() - ini) / 1000); b.dataset.t = `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; }, 250);
    r.ondataavailable = (e) => e.data.size && partes.push(e.data);
    r.onstop = async () => {
      clearInterval(rel); s.getTracks().forEach((x) => x.stop()); ZAP.gravando = null; b.classList.remove('gravando'); delete b.dataset.t; b.setAttribute('aria-label', 'Gravar áudio');
      if (Date.now() - ini < 800) return avisar('Áudio curto demais.', true);
      const blob = new Blob(partes, { type: (r.mimeType || 'audio/webm').split(';')[0] });
      mandar({ conversa, tipo: 'audio', mime: blob.type, nome: 'audio.webm', b64: await base64(blob), texto: 'Áudio' });
    };
    r.start();
  }
  // editar (até 15 min) e apagar para todos (até 2 dias): só o que nós mandamos
  $('#zc').addEventListener('click', (e) => {
    const z = e.target.closest('[data-zoom]');
    if (z) { const d = $('#caixa'); d.innerHTML = `<div class="form zoom"><img src="${esc(z.dataset.zoom)}" alt="Foto"><div class="fim-dialogo"><button type="button" class="btn primary" data-fechar>Fechar</button></div></div>`; $('[data-fechar]', d).onclick = () => d.close(); d.showModal(); return; }
    const mb = e.target.closest('[data-menu]'); if (!mb) return;
    const m = ZAP.D.msgs.find((x) => x.id === Number(mb.dataset.menu)); if (!m) return;
    const podeEditar = m.tipo === 'texto' && Date.now() - new Date(m.em.replace(' ', 'T')).getTime() < 15 * 60e3;
    dialogo(`<h2 id="caixaTitulo">Mensagem enviada às ${m.em.slice(11, 16)}</h2><p class="lead">${esc(resumo(m))}</p>
      <div class="escolha"><label class="opcao"><input type="radio" name="acao" value="editar" ${podeEditar ? 'checked' : 'disabled'}><span><b>Editar</b><small>${podeEditar ? 'O cliente vê a mensagem trocada, marcada como editada.' : 'O WhatsApp só deixa editar texto até 15 minutos depois.'}</small></span></label>
      <label class="opcao"><input type="radio" name="acao" value="apagar" ${podeEditar ? '' : 'checked'}><span><b>Apagar para todos</b><small>Some do WhatsApp do cliente. Aqui fica guardado como apagada.</small></span></label></div>
      ${podeEditar ? `<div class="field"><label for="zed">Texto novo</label><textarea class="input" id="zed" name="texto" rows="3">${esc(m.txt)}</textarea></div>` : ''}`,
    async (v) => { await api(`/api/atendimento/msg/${m.id}/${v.acao}`, v.acao === 'editar' ? { texto: v.texto } : {}); avisar(v.acao === 'editar' ? 'Mensagem editada.' : 'Mensagem apagada para todos.'); await abrirConversa(ZAP.id, true); });
  });
  const resumo = (m) => (m.tipo === 'texto' ? m.txt : NOMES_TIPO[m.tipo] + (m.txt ? ': ' + m.txt : ''));

  $('#zl').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) abrirConversa(Number(b.dataset.c)).catch((er) => avisar(er.message, true)); };
  $('#zb').oninput = () => { clearTimeout(ZAP.tb); ZAP.tb = setTimeout(() => { ZAP.busca = $('#zb').value.trim(); ZAP.assinL = ''; lista(); }, 250); };
  $('.zfiltros', tela).onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; ZAP.filtro = b.dataset.f; $$('.zfiltros button', tela).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); ZAP.assinL = ''; lista(); };
  if ($('#zsim')) $('#zsim').onclick = async () => { try { const r = await api('/api/whatsapp/simular', {}); tocar(); avisar(`Mensagem nova (${NOMES_TIPO[r.tipo] || 'texto'}) no número da ${r.loja}.`); await lista(); vigiarPedidos(); } catch (er) { avisar(er.message, true); } };
  $('#znum').onclick = () => numerosWhatsapp(E, () => TELA.atendimento(tela));

  const L = await lista();
  const alvo = ZAP.id && L.conversas.some((c) => c.id === ZAP.id) ? ZAP.id : innerWidth > 900 ? L.conversas.find((c) => c.status === 'aberta')?.id : null;
  ZAP.id = null; if (alvo) await abrirConversa(alvo);
  // conversa viva: confere a cada 4 segundos, sem recriar a caixa de texto
  clearInterval(TELA.atendimento.t);
  TELA.atendimento.t = setInterval(async () => {
    if (!location.hash.startsWith('#/atendimento')) return clearInterval(TELA.atendimento.t);
    if ($('#caixa').open || document.hidden) return;
    try { await lista(); if (ZAP.id && !ZAP.saindo) await abrirConversa(ZAP.id); } catch {}
  }, 4000);
};

function numerosWhatsapp(E, depois) {
  const nome = (x) => (x.loja_id ? nomeLoja(x.loja_id) : 'As 3 lojas');
  const est = { open: ['pos', 'Conectado'], connecting: ['warn', 'Esperando o QR'], close: ['neg', 'Desconectado'], 'sem-instancia': ['neg', 'Nunca conectado'], fora: ['neg', 'Servidor do WhatsApp fora'] };
  const d = $('#caixa');
  d.innerHTML = `<div class="form"><h2 id="caixaTitulo">Números do WhatsApp</h2><p class="lead">Cada loja tem o seu número. As conversas de cada número chegam com o nome da loja, e a equipe de cada loja vê só as dela.${E.demo ? ' Na demonstração os números são de mentira e já estão conectados.' : ''}</p>
    ${E.numeros.length ? `<div class="znums">${E.numeros.map((x) => `<div class="znum"><span><b>${esc(nome(x))}</b><small>${esc(x.numero || x.instancia)}</small></span><span class="pill ${est[x.estado]?.[0] || 'neg'}">${est[x.estado]?.[1] || x.estado}</span>
      ${EU.papel === 'dono' ? (x.estado === 'open' ? `<button type="button" class="btn" data-des="${esc(x.instancia)}">Desconectar</button>` : `<button type="button" class="btn primary" data-con="${esc(x.instancia)}">Conectar</button>`) : ''}</div>`).join('')}</div>`
      : '<div class="empty">Nenhum número configurado. O LEIA-ME mostra como ligar a Evolution pelo Docker e dizer qual número é de qual loja.</div>'}
    <div id="zqr"></div><div class="fim-dialogo"><button type="button" class="btn primary" data-fechar>Fechar</button></div></div>`;
  $('[data-fechar]', d).onclick = () => { d.close(); depois(); };
  $('.form', d).onclick = async (e) => {
    const c = e.target.closest('[data-con]'), x = e.target.closest('[data-des]');
    try {
      if (x) { await api('/api/whatsapp/desconectar', { instancia: x.dataset.des }); avisar('Número desconectado.'); d.close(); depois(); }
      if (c) {
        const r = await api('/api/whatsapp/conectar', { instancia: c.dataset.con });
        if (r.estado === 'open' || r.demo) { avisar('Número conectado.'); d.close(); return depois(); }
        $('#zqr').innerHTML = r.qr ? `<div class="zqr"><img src="${esc(r.qr)}" alt="QR para ler no celular"><p class="lead">No celular da loja: WhatsApp, Aparelhos conectados, Conectar aparelho, e leia este código.${r.codigo ? ` Ou use o código <b class="num">${esc(r.codigo)}</b>.` : ''}</p></div>` : '<p class="lead">O WhatsApp não mandou o QR. Tente de novo em alguns segundos.</p>';
      }
    } catch (er) { avisar(er.message, true); }
  };
  d.showModal();
}

/* ---------- cadastros ---------- */
TELA.cadastros = async (tela) => {
  const aba = new URLSearchParams(location.hash.split('?')[1] || '').get('aba') || 'produtos';
  const C = await api('/api/cadastros');
  const abas = [['produtos', 'Produtos'], ['equipe', 'Equipe e acessos'], ['entregadores', 'Entregadores'], ['lojas', 'Lojas'], ['fornecedores', 'Fornecedores']];
  if (aba === 'fornecedores') { location.hash = '#/compras?aba=fornecedores'; return; }
  tela.innerHTML = titulo('Cadastros', 'Nada se apaga: o que sai fica inativo, para as vendas e os relatórios antigos continuarem com o nome certo.', `<button type="button" class="btn primary" id="novoCad">${{ produtos: 'Novo produto', equipe: 'Nova pessoa', entregadores: 'Novo entregador', lojas: '' }[aba]}</button>`) +
    `<div class="tabs" role="tablist">${abas.map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === aba}" data-aba="${k}">${n}</button>`).join('')}</div><div id="corpo" class="mt"></div>`;
  $('.tabs', tela).onclick = (e) => { const b = e.target.closest('[data-aba]'); if (b) location.hash = '#/cadastros?aba=' + b.dataset.aba; };
  const corpo = $('#corpo'), novo = $('#novoCad');
  const recarregar = async (msg) => { avisar(msg); BASE = await api('/api/base'); abrirTela(); };
  const ativo = (a) => (a ? '<span class="pill pos">Ativo</span>' : '<span class="pill">Inativo</span>');
  const valor = (c) => (c / 100).toFixed(2).replace('.', ',');
  const cnpjTxt = (c) => { const x = String(c || '').replace(/\D/g, ''); return x.length === 14 ? `${x.slice(0, 2)}.${x.slice(2, 5)}.${x.slice(5, 8)}/${x.slice(8, 12)}-${x.slice(12)}` : x; };
  if (aba === 'produtos') {
    const cats = [...new Set(C.produtos.map((p) => p.categoria))];
    const form = (p = {}) => dialogo(`<h2 id="caixaTitulo">${p.id ? 'Editar ' + esc(p.nome) : 'Novo produto'}</h2><p class="lead">${p.id ? 'Trocar o preço aqui guarda o histórico; trocar o custo recalcula a margem.' : 'Depois de salvar, dê entrada da nota em Estoque e compras para o produto ter estoque.'}</p>
      <div class="field"><label for="cn">Nome</label><input class="input" id="cn" name="nome" value="${esc(p.nome || '')}" required maxlength="80"></div>
      <div class="linha-form"><div class="field"><label for="cs">SKU</label><input class="input" id="cs" name="sku" value="${esc(p.sku || '')}" required maxlength="20"></div><div class="field"><label for="ce">Código de barras</label><input class="input" id="ce" name="ean" value="${esc(p.ean || '')}" inputmode="numeric" maxlength="14"></div></div>
      <div class="linha-form"><div class="field"><label for="cc">Categoria</label><input class="input" id="cc" name="categoria" list="cats" value="${esc(p.categoria || '')}" required><datalist id="cats">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</datalist></div><div class="field"><label for="cu">Unidade</label><select class="input" id="cu" name="unidade">${['un', 'pct', 'cx', 'kg'].map((u) => `<option ${u === (p.unidade || 'un') ? 'selected' : ''}>${u}</option>`).join('')}</select></div><div class="field"><label for="cf">Fardo / caixa com</label><input class="input" id="cf" name="fardo" type="number" min="1" value="${p.fardo || 1}"></div></div>
      <div class="linha-form"><div class="field"><label for="cuc">Compra em</label><select class="input" id="cuc" name="unidade_compra">${Object.entries(BASE.unidades || {}).map(([k, n]) => `<option value="${k}" ${k === (p.unidade_compra || (p.fardo > 1 ? 'fardo' : 'un')) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div><div class="field"><label for="cfo">Fornecedor</label><select class="input" id="cfo" name="fornecedor_id"><option value="">Nenhum</option>${C.fornecedores.map((f) => `<option value="${f.id}" ${f.id === p.fornecedor_id ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></div></div>
      <p class="hint">Sem código de barras? Deixe em branco e use "Criar código interno" na lista: o Giro cria um código e imprime a etiqueta.</p>
      <div class="linha-form"><div class="field"><label for="cp">Preço de venda (R$)</label><input class="input" id="cp" name="preco" inputmode="decimal" value="${p.preco_cent ? valor(p.preco_cent) : ''}" required></div><div class="field"><label for="ck">Custo (R$)</label><input class="input" id="ck" name="custo" inputmode="decimal" value="${p.custo_cent ? valor(p.custo_cent) : ''}" required></div></div>
      <label class="chk"><input type="checkbox" name="validade" ${p.id == null || p.validade ? 'checked' : ''}> Controla validade (cada nota pede a data do lote)</label>
      ${p.id ? `<label class="chk"><input type="checkbox" name="ativo" ${p.ativo ? 'checked' : ''}> Ativo (aparece no Vender e nos pedidos)</label>` : ''}`,
    async (v) => { await api('/api/cadastros/produto', { ...v, id: p.id, validade: !!v.validade, ativo: p.id ? !!v.ativo : true, fornecedor_id: v.fornecedor_id ? Number(v.fornecedor_id) : null }); recarregar(p.id ? 'Produto salvo.' : 'Produto cadastrado.'); });
    const desenhar = () => {
      const q = $('#fb').value.trim().toLowerCase(), c = $('#fc').value;
      const L = C.produtos.filter((p) => (!q || p.nome.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.ean || '').includes(q)) && (!c || p.categoria === c));
      $('#conta').textContent = `${nf.format(L.length)} produtos`;
      FILTRADOS = L;
      $('#tb').innerHTML = L.map((p) => `<tr><td>${esc(p.nome)}<span class="sub">${esc(p.sku)} · ${esc(p.ean || 'sem código de barras')}${p.fornecedor ? ' · ' + esc(p.fornecedor) : ''}</span></td><td>${esc(p.categoria)}</td><td class="n">${p.fardo > 1 ? p.fardo : '–'}</td><td class="n">${brl(p.preco_cent)}</td><td class="n">${brl(p.custo_cent)}</td><td class="n">${pct((p.preco_cent - p.custo_cent) / p.preco_cent)}</td><td class="n">${nf.format(p.estoque)}</td><td>${ativo(p.ativo)}</td><td class="acao"><button type="button" class="btn ghost" data-ed="${p.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="9"><div class="empty">Nenhum produto com esse filtro.</div></td></tr>';
    };
    let FILTRADOS = [];
    const semEan = C.produtos.filter((p) => p.ativo && !p.ean);
    corpo.innerHTML = `<div class="filtros"><input class="input busca" id="fb" placeholder="Nome, SKU ou código de barras" aria-label="Buscar produto"><select class="input" id="fc" aria-label="Categoria"><option value="">Todas as categorias</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select><span class="conta" id="conta"></span>${semEan.length ? `<button type="button" class="btn" id="criarCod">Criar código interno (${semEan.length} sem código)</button>` : ''}<button type="button" class="btn" id="etiquetas">Imprimir etiquetas</button></div>
      <div class="table-wrap"><table><thead><tr><th>Produto</th><th>Categoria</th><th class="n">Fardo</th><th class="n">Preço</th><th class="n">Custo</th><th class="n">Margem</th><th class="n">Estoque (3 lojas)</th><th>Situação</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>`;
    $('#fb').oninput = desenhar; $('#fc').oninput = desenhar; desenhar();
    corpo.onclick = (e) => { const b = e.target.closest('[data-ed]'); if (b) form(C.produtos.find((p) => p.id === Number(b.dataset.ed))); };
    novo.onclick = () => form();
    if ($('#criarCod')) $('#criarCod').onclick = async () => { try { const r = await api('/api/cadastros/codigos', { ids: semEan.map((p) => p.id) }); recarregar(`${nf.format(r.gerados)} ${r.gerados === 1 ? 'código criado' : 'códigos criados'}. Imprima as etiquetas e cole na prateleira.`); } catch (er) { avisar(er.message, true); } };
    $('#etiquetas').onclick = () => {
      const L = FILTRADOS.filter((p) => p.ativo).slice(0, 120);
      if (!L.length) return avisar('Nenhum produto ativo na lista para imprimir.', true);
      imprimir(`<div class="etiquetas">${L.map((p) => `<div class="etq"><p class="etq-nome">${esc(p.nome)}</p><p class="etq-preco">${brl(p.preco_cent)}</p>${eanSvg(p.ean)}</div>`).join('')}</div>`);
    };
  }
  if (aba === 'equipe') {
    const form = (u = {}) => dialogo(`<h2 id="caixaTitulo">${u.id ? 'Editar ' + esc(u.nome) : 'Nova pessoa'}</h2><p class="lead">Cada acesso vê só o que precisa. O que cada um faz aparece embaixo da escolha.</p>
      <div class="linha-form"><div class="field"><label for="un">Nome</label><input class="input" id="un" name="nome" value="${esc(u.nome || '')}" required maxlength="60"></div>${u.id ? '' : '<div class="field"><label for="ul">Login</label><input class="input" id="ul" name="login" required maxlength="40" autocomplete="off"></div>'}</div>
      <div class="linha-form"><div class="field"><label for="up">Acesso</label><select class="input" id="up" name="papel">${Object.entries(PAPEIS).map(([k, n]) => `<option value="${k}" ${k === (u.papel || 'caixa') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div><div class="field"><label for="uj">Loja</label><select class="input" id="uj" name="loja"><option value="">As 3 lojas (dono e contabilidade)</option>${opcoesLojas(u.loja_id)}</select></div></div>
      <p class="hint" id="sobreP">${esc(SOBRE_PAPEL[u.papel || 'caixa'] || '')}</p>
      ${u.id ? `<label class="chk"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Acesso liberado</label>` : '<div class="field"><label for="us">Senha inicial (8 ou mais)</label><input class="input" id="us" name="senha" type="password" minlength="8" required autocomplete="new-password"></div>'}`,
    async (v) => { await api('/api/cadastros/usuario', { ...v, id: u.id, loja: v.loja ? Number(v.loja) : null, ativo: u.id ? !!v.ativo : true }); recarregar(u.id ? 'Acesso salvo.' : 'Pessoa cadastrada. Ela já entra com o login e a senha.'); });
    const ligarPapel = () => { const s = $('#up'); if (s) s.onchange = () => { $('#sobreP').textContent = SOBRE_PAPEL[s.value] || ''; }; };
    corpo.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Nome</th><th>Login</th><th>Acesso</th><th>Loja</th><th>Último uso</th><th>Situação</th><th></th></tr></thead><tbody>${C.usuarios.map((u) => `<tr><td>${esc(u.nome)}</td><td class="num">${esc(u.login)}</td><td>${esc(PAPEIS[u.papel] || u.papel)}</td><td>${esc(u.loja || 'As 3 lojas')}</td><td class="num">${u.visto ? dataBR(u.visto) + ' ' + u.visto.slice(11, 16) : '<span class="zero">nunca</span>'}</td><td>${ativo(u.ativo)}</td><td class="acao"><button type="button" class="btn ghost" data-ed="${u.id}">Editar</button><button type="button" class="btn ghost" data-senha="${u.id}">Trocar senha</button></td></tr>`).join('')}</tbody></table></div>`;
    corpo.onclick = (e) => {
      const b = e.target.closest('[data-ed]'), s = e.target.closest('[data-senha]');
      if (b) { form(C.usuarios.find((u) => u.id === Number(b.dataset.ed))); ligarPapel(); }
      if (s) { const u = C.usuarios.find((x) => x.id === Number(s.dataset.senha)); dialogo(`<h2 id="caixaTitulo">Nova senha de ${esc(u.nome)}</h2><p class="lead">Quem estiver usando o sistema com esse login sai e entra de novo.</p><div class="field"><label for="ns">Senha nova (8 ou mais)</label><input class="input" id="ns" name="senha" type="password" minlength="8" required autocomplete="new-password"></div>`, async (v) => { await api(`/api/cadastros/usuario/${u.id}/senha`, v); avisar('Senha trocada.'); }); }
    };
    novo.onclick = () => { form(); ligarPapel(); };
  }
  if (aba === 'entregadores') {
    const form = (x = {}) => dialogo(`<h2 id="caixaTitulo">${x.id ? 'Editar ' + esc(x.nome) : 'Novo entregador'}</h2><p class="lead">Aparece na hora de marcar "Saiu para entrega". Sem loja, ele atende as 3. Para ele ver a rota e o acerto no celular, crie também um acesso de Entregador em Equipe e acessos.</p>
      <div class="linha-form"><div class="field"><label for="en">Nome</label><input class="input" id="en" name="nome" value="${esc(x.nome || '')}" required maxlength="60"></div><div class="field"><label for="ef">Telefone</label><input class="input" id="ef" name="fone" value="${esc(x.fone || '')}" inputmode="tel"></div></div>
      <div class="field"><label for="ej">Loja</label><select class="input" id="ej" name="loja"><option value="">As 3 lojas</option>${opcoesLojas(x.loja_id)}</select></div>
      ${x.id ? `<label class="chk"><input type="checkbox" name="ativo" ${x.ativo ? 'checked' : ''}> Ativo</label>` : ''}`,
    async (v) => { await api('/api/cadastros/entregador', { ...v, id: x.id, loja: v.loja ? Number(v.loja) : null, ativo: x.id ? !!v.ativo : true }); recarregar('Entregador salvo.'); });
    corpo.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Nome</th><th>Telefone</th><th>Loja</th><th class="n">Entregas hoje</th><th>Situação</th><th></th></tr></thead><tbody>${C.entregadores.map((x) => `<tr><td>${esc(x.nome)}</td><td class="num">${esc(x.fone || '–')}</td><td>${esc(x.loja || 'As 3 lojas')}</td><td class="n">${nf.format(x.hoje)}</td><td>${ativo(x.ativo)}</td><td class="acao"><button type="button" class="btn ghost" data-ed="${x.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="6"><div class="empty">Nenhum entregador cadastrado.</div></td></tr>'}</tbody></table></div>`;
    corpo.onclick = (e) => { const b = e.target.closest('[data-ed]'); if (b) form(C.entregadores.find((x) => x.id === Number(b.dataset.ed))); };
    novo.onclick = () => form();
  }
  if (aba === 'lojas') {
    novo.hidden = true;
    corpo.innerHTML = `<p class="lead">O endereço acha o ponto da loja no mapa (o botão "Achar no mapa"). O CNPJ sai no relatório da contabilidade. Se o ponto ficar errado, no Google Maps clique com o botão direito em cima da loja e copie os números.</p><div class="grid mt">${C.lojas.map((l) => `<section class="panel s4"><header><h2>${esc(l.nome)}</h2></header><form class="form" data-loja="${l.id}">
      <div class="field"><label for="ln${l.id}">Nome</label><input class="input" id="ln${l.id}" name="nome" value="${esc(l.nome)}" required maxlength="40"></div><div class="field"><label for="lc${l.id}">Cidade</label><input class="input" id="lc${l.id}" name="cidade" value="${esc(l.cidade)}" maxlength="40"></div>
      <div class="field"><label for="le${l.id}">Endereço</label><input class="input" id="le${l.id}" name="endereco" value="${esc(l.endereco || '')}" maxlength="140" placeholder="Rua, número, bairro"></div>
      <div class="field"><label for="lj${l.id}">CNPJ</label><input class="input" id="lj${l.id}" name="cnpj" value="${esc(cnpjTxt(l.cnpj))}" inputmode="numeric" maxlength="18"></div>
      <div class="linha-form"><div class="field"><label for="la${l.id}">Latitude</label><input class="input" id="la${l.id}" name="lat" value="${l.lat ?? ''}" inputmode="decimal"></div><div class="field"><label for="lo${l.id}">Longitude</label><input class="input" id="lo${l.id}" name="lon" value="${l.lon ?? ''}" inputmode="decimal"></div></div>
      <p class="hint" data-achado></p><p class="erro" role="alert"></p><div class="linha-form"><button type="button" class="btn" data-achar>Achar no mapa</button><button class="btn primary" type="submit">Salvar</button></div></form></section>`).join('')}</div>`;
    $$('[data-achar]', corpo).forEach((b) => { b.onclick = async () => { const f = b.closest('form'); $('.erro', f).textContent = ''; b.disabled = true; try { const r = await api('/api/cadastros/loja/achar', { endereco: f.endereco.value, cidade: f.cidade.value }); f.lat.value = String(r.lat.toFixed(6)); f.lon.value = String(r.lon.toFixed(6)); $('[data-achado]', f).textContent = `Achado: ${r.achado}. Confira e clique em Salvar.`; } catch (er) { $('.erro', f).textContent = er.message; } finally { b.disabled = false; } }; });
    $$('form[data-loja]', corpo).forEach((f) => { f.onsubmit = async (e) => { e.preventDefault(); try { await api('/api/cadastros/loja', { ...Object.fromEntries(new FormData(f)), id: Number(f.dataset.loja) }); recarregar('Loja salva.'); } catch (er) { $('.erro', f).textContent = er.message; } }; });
  }
};

/* ---------- cor do sistema ---------- */
const TEMAS = [['amarelo', 'Amarelo e preto', '#ffcc00', '#111111'], ['petroleo', 'Petróleo', '#123f4b', '#1b6c80'], ['garrafa', 'Verde garrafa', '#14462c', '#1f7a4a'], ['noite', 'Azul-noite', '#1b2c52', '#2f5aa8'], ['cobre', 'Cobre', '#5a2c12', '#b05a22'], ['grafite', 'Grafite', '#1f252b', '#33658a'], ['innova', 'Innova Beer', '#141414', '#b3232e']];
const aplicarTema = (t) => { document.documentElement.dataset.tema = t || 'amarelo'; const m = $('meta[name="theme-color"]'); if (m) m.content = (TEMAS.find((x) => x[0] === (t || 'amarelo')) || TEMAS[0])[2]; };
function minhaSenha() {
  dialogo(`<h2 id="caixaTitulo">Trocar a minha senha</h2><p class="lead">Depois de trocar, o sistema pede para entrar de novo.</p><div class="field"><label for="sa">Senha atual</label><input class="input" id="sa" name="atual" type="password" required autocomplete="current-password"></div><div class="field"><label for="sn">Senha nova (8 ou mais)</label><input class="input" id="sn" name="nova" type="password" minlength="8" required autocomplete="new-password"></div>`,
  async (v) => { await api('/api/minha-senha', v); avisar('Senha trocada. Entre de novo.'); setTimeout(mostrarEntrada, 800); });
}

/* ---------- relatórios ---------- */
TELA.relatorios = async (tela) => {
  const qs = new URLSearchParams(location.hash.split('?')[1] || ''), tipo = qs.get('tipo') || 'mes';
  const X = await api(comLoja('/api/relatorio?tipo=' + tipo));
  const A = X.atual, B = X.antes, mA = A.total - A.custo, mB = B.total - B.custo;
  const tkA = A.pedidos ? A.total / A.pedidos : 0, tkB = B.pedidos ? B.total / B.pedidos : 0;
  const d = (a, b, f) => { const v = a - b; return `<span class="${v >= 0 ? 'up' : 'down'}">${sinal(v, f)}</span> que ${X.rotuloAntes}`; };
  const nomes = { dia: 'Hoje', semana: 'Esta semana', mes: 'Este mês', ano: 'Este ano' };
  const kp = [['Vendido', brl0(A.total), d(A.total, B.total, (v) => brl0(v))], ['Pedidos', nf.format(A.pedidos), d(A.pedidos, B.pedidos)], ['Ticket médio', brl(tkA), d(tkA, tkB, (v) => brl(v))], ['Margem bruta', brl0(mA), `${A.total ? pct(mA / A.total) : '–'} · ${d(mA, mB, (v) => brl0(v))}`], ['Quebras', brl0(X.quebras_cent), 'pelo custo'], ['Diferença de caixa', X.caixa.n ? `<span class="${X.caixa.v < 0 ? 'neg' : ''}">${sinal(X.caixa.v / 100, (v) => brl(v * 100))}</span>` : '<span class="zero">–</span>', `${X.caixa.n} fechamentos`]];
  tela.innerHTML = titulo(`Relatório · ${nomes[X.tipo]}`, `${esc(nomeLoja(LOJA))} · de ${dataBR(X.de)} até ${dataBR(X.ate)} ${X.ate.slice(11, 16)}, comparado com o mesmo trecho do ${X.rotuloAntes}.`, `<div class="segmented" role="group" aria-label="Período">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano']].map(([k, n]) => `<button type="button" data-t="${k}" aria-pressed="${k === X.tipo}">${n}</button>`).join('')}</div><a class="btn" href="${comLoja('/api/relatorio.csv?tipo=' + X.tipo)}">Baixar planilha</a>`) + `
    <div class="kpis">${kp.map(([l, v, s]) => `<div class="kpi"><p class="kpi-label">${l}</p><p class="kpi-value num">${v}</p><p class="delta num">${s}</p></div>`).join('')}</div>
    <section class="panel mt"><div class="chart-head"><h3>Vendido por ${X.tipo === 'dia' ? 'hora' : X.tipo === 'ano' ? 'mês' : 'dia'}</h3></div><div class="chart" id="gRel"></div></section>
    <div class="grid mt"><section class="panel s4"><header><h2>Por canal</h2></header><div class="lista">${['ze', 'balcao', 'zap', 'ifood'].map((k) => { const c = X.canais.find((x) => x.canal === k) || { pedidos: 0, total: 0, custo: 0 }; return `<div class="item"><span>${BASE.canais[k]}</span><span class="n num">${brl0(c.total)}<small>${A.total ? pct(c.total / A.total) : '–'} do total</small></span><span class="sub">${nf.format(c.pedidos)} pedidos · margem ${c.total ? pct((c.total - c.custo) / c.total) : '–'}</span></div>`; }).join('')}</div></section>
      <section class="panel s4"><header><h2>Por loja</h2></header><div class="lista">${X.porLoja.map((l) => `<div class="item"><span>${esc(l.loja)}</span><span class="n num">${brl0(l.total)}<small>${nf.format(l.pedidos)} pedidos</small></span><span class="sub">ticket ${l.pedidos ? brl(l.total / l.pedidos) : '–'} · margem ${l.total ? pct((l.total - l.custo) / l.total) : '–'}</span></div>`).join('')}</div></section>
      <section class="panel s4"><header><h2>Os 10 que mais venderam</h2></header><div class="lista">${X.top.map((t) => `<div class="item"><span>${esc(t.nome)}</span><span class="n num">${brl0(t.total)}<small>${nf.format(t.qtd)} un</small></span></div>`).join('') || '<div class="empty">Sem venda no período.</div>'}</div></section></div>`;
  $$('.segmented [data-t]', tela).forEach((b) => { b.onclick = () => { location.hash = '#/relatorios?tipo=' + b.dataset.t; }; });
  const hoje = X.serie.valores.findLastIndex((v) => v != null);
  Charts.bars($('#gRel'), { labels: X.serie.rotulos, values: X.serie.valores.map((v) => (v == null ? 0 : v / 100)), highlight: hoje, format: (v) => brl0(v * 100), height: 220 });
};

export { $, $$, esc, nf, nf1, brl, brl0, sinal, MENOS, pct, dataBR, diaSemana, diaMais, maiuscula, hojeLocal, api, avisar, comLoja, nomeLoja, prod, recarregarBase, pode, PAPEIS, centDe, reais, foneTxt, fotoComprimida, escanear, eanSvg, PAPEL, imprimir, nomeUC,
  EU, BASE, LOJA, TELA, titulo, pilula, cobre, dialogo, opcoesLojas, abrirTela, acaoCancelar, acaoDevolver, acaoQuebra, acaoCupom, campoFoto, corrida, legendaCorrida, TEMAS, aplicarTema, tocar, vigiarPedidos, novoPedidoLoja };
import('./gestao.js').catch((e) => console.error('Giro: as telas novas não carregaram.', e)).finally(() => iniciar().catch(() => mostrarEntrada()));
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
