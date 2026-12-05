// Gerado por scripts/montar-previa.mjs a partir do src/servidor.js. Não editar aqui.
import { criarGiro, Erro, CANAIS, MOTIVOS_QUEBRA, diaDe, somarDias } from './giro.js';
import { criarPedidos, NOME_CANAL_PEDIDO } from './pedidos.js';
import { criarCadastros } from './cadastros.js';
import { BAIRROS } from './bairros.js';
import { criarAtendimento, zapDemo } from './atendimento.js';
// na prévia o WhatsApp é sempre o de mentira (zapDemo): o de verdade só existe no servidor
const criarZap = () => { throw new Error('Só no servidor.'); }, DADOS = '';
export const TEMAS = ['petroleo', 'garrafa', 'noite', 'cobre', 'grafite', 'innova'];
// na prévia a senha é a da demonstração, aberta na tela: sem hash
const aleatorio = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const crypto = { randomBytes: (n) => ({ toString: () => aleatorio(n) }) };
const sha = (s) => String(s);
export const guardarSenha = (s) => 'demo:' + s;
const senhaConfere = async (s, g) => g === 'demo:' + s;
const FALSA = 'demo:\u0000';
export function criarRotas({ banco, agora, nome = 'Giro', demo = true } = {}) {
  const b = banco;
  const G = criarGiro(b, agora);
  const P = criarPedidos(b, G);
  const C = criarCadastros(b, G, guardarSenha);
  const A = criarAtendimento(b, G);
  const Z = demo ? zapDemo(A, b, G) : criarZap(A, { dados: DADOS });
  const tema = () => { const x = b.config('tema', 'petroleo'); return TEMAS.includes(x) ? x : 'petroleo'; };

  /* ---------- acesso ---------- */
  const tent = new Map();
  const errou = (k) => { const a = Date.now(), x = tent.get(k); if (!x || x.ate < a) tent.set(k, { n: 1, ate: a + 15 * 60e3 }); else x.n++; };
  const travado = (k, max) => { const x = tent.get(k); return x && x.ate > Date.now() && x.n >= max; };
  const biscoito = (q) => (/(?:^|;\s*)giro=([\w-]{20,})/.exec(q.headers.cookie || '') || [])[1];
  function quem(q) {
    const c = biscoito(q); if (!c) return null;
    const s = b.um('select s.*, u.nome, u.login, u.papel, u.loja_id, u.ativo from sessoes s join usuarios u on u.id = s.usuario_id where s.id = ?', sha(c));
    if (!s || !s.ativo || Date.now() - new Date(s.vista_em.replace(' ', 'T')) > 14 * 3600e3) return null;
    b.faz('update sessoes set vista_em = ? where id = ?', G.t(), s.id);
    const eu = { id: s.usuario_id, nome: s.nome, login: s.login, papel: s.papel, loja_id: s.loja_id, sessao: s.id };
    // "Ver como" (ideia da M7): o dono enxerga e mexe no sistema como um gestor de loja, até clicar em Voltar
    if (s.papel === 'dono') {
      const v = b.um('select u.id, u.nome, u.login, u.papel, u.loja_id from ver_como c join usuarios u on u.id = c.usuario_id where c.sessao_id = ? and u.ativo = 1', s.id);
      if (v) return { ...v, login: `${eu.login} como ${v.login}`, sessao: s.id, como: { id: eu.id, nome: eu.nome, login: eu.login } };
    }
    return eu;
  }
  // equipe só enxerga e mexe na própria loja; o dono vê as 3
  const lojaDe = (u, pedida) => (u.papel === 'dono' ? (pedida ? Number(pedida) : null) : u.loja_id);
  const soDono = (u) => { if (u.papel !== 'dono') throw new Erro('Só o dono mexe nisso.', 403); };

  const R = [];
  const rota = (m, c, papel, fn) => R.push({ m, re: new RegExp('^' + c.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$'), papel, fn });

  rota('GET', '/api/eu', 'livre', ({ q }) => { const e = quem(q); if (e) delete e.sessao; return { eu: e, nome, demo, tema: tema() }; });
  rota('POST', '/api/entrar', 'livre', async ({ q, r, d }) => {
    const l = String(d.login ?? '').trim().toLowerCase().slice(0, 40), ip = q.socket.remoteAddress || '';
    if (travado('l:' + l, 8) || travado('i:' + ip, 40)) throw new Erro('Muitas tentativas. Espere 15 minutos.', 429);
    const u = b.um('select * from usuarios where login = ? and ativo = 1', l);
    const ok = await senhaConfere(d.senha, u ? u.senha : FALSA);
    if (!u || !ok) { errou('l:' + l); errou('i:' + ip); throw new Erro('Login ou senha não confere.', 401); }
    const c = crypto.randomBytes(32).toString('base64url');
    b.faz('insert into sessoes values (?, ?, ?, ?)', sha(c), u.id, G.t(), G.t());
    r.setHeader('Set-Cookie', `giro=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=50400`);
    return { ok: true };
  });
  rota('GET', '/api/ver-como', 'equipe', ({ u }) => { if (u.papel !== 'dono' && !u.como) throw new Erro('Só o dono.', 403);
    return b.todos("select u.id, u.nome, u.login, l.nome loja from usuarios u left join lojas l on l.id = u.loja_id where u.ativo = 1 and u.papel = 'equipe' order by u.loja_id, u.nome"); });
  rota('POST', '/api/ver-como', 'equipe', ({ d, u }) => {
    if (u.papel !== 'dono' && !u.como) throw new Erro('Só o dono usa o Ver como.', 403);
    if (!d.usuario_id) { b.faz('delete from ver_como where sessao_id = ?', u.sessao); return { ok: true, voltou: true }; }
    const alvo = b.um("select id, nome from usuarios where id = ? and ativo = 1 and papel = 'equipe'", Number(d.usuario_id)); if (!alvo) throw new Erro('Pessoa não encontrada.', 404);
    b.faz('insert into ver_como (sessao_id, usuario_id) values (?, ?) on conflict (sessao_id) do update set usuario_id = excluded.usuario_id', u.sessao, alvo.id);
    return { ok: true, nome: alvo.nome };
  });
  rota('POST', '/api/sair', 'equipe', ({ q, r }) => { b.faz('delete from sessoes where id = ?', sha(biscoito(q))); r.setHeader('Set-Cookie', 'giro=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'); return { ok: true }; });

  rota('GET', '/api/base', 'equipe', ({ u }) => ({
    lojas: G.lojas(), canais: CANAIS, canaisPedido: NOME_CANAL_PEDIDO, bairros: BAIRROS.map((x) => x.nome).sort((x, z) => x.localeCompare(z, 'pt-BR')), motivos: MOTIVOS_QUEBRA, taxas: G.taxas(), regras: G.cfg(), hoje: G.hoje(), agora: G.t(),
    produtos: G.produtos().map((p) => { const pr = G.precoAgora(p, u.loja_id || G.lojas()[0].id); return { ...p, preco_agora: pr.preco, promo: !!pr.promo }; }),
  }));
  rota('GET', '/api/hoje', 'dono', ({ u, s }) => {
    const val = G.validade(), est = G.estoque(), cx = G.caixa(diaAntes()), mg = G.margens().filter((m) => m.subiu).sort((a, z) => z.perdaSemana_cent - a.perdaSemana_cent), qb = G.quebras(30);
    return { resumo: G.hojeResumo(s.get('de'), s.get('ate')), validade: { emRisco_cent: val.emRisco_cent, lotes: val.lotes.filter((l) => l.risco !== 'ok').slice(0, 6), total: val.lotes.filter((l) => l.risco !== 'ok').length },
      comprar: est.linhas.filter((l) => ['ruptura', 'abaixo', 'comprar'].includes(l.situacao)).sort((a, z) => (z.situacao === 'ruptura') - (a.situacao === 'ruptura') || z.semana - a.semana || (a.cobertura ?? 999) - (z.cobertura ?? 999)), alvoDias: est.alvoDias,
      caixaOntem: cx, margem: mg, quebras: { total_cent: qb.total_cent, porMotivo: qb.porMotivo, porLoja: qb.porLoja }, u: u.nome };
  });
  const diaAntes = () => diaDe(somarDias(G.agora(), -1));

  rota('POST', '/api/vendas', 'equipe', ({ d, u }) => G.vender({ ...d, loja: lojaDe(u, d.loja) || d.loja }, u.login));
  rota('GET', '/api/vendas', 'equipe', ({ s, u }) => {
    const l = lojaDe(u, s.get('loja'));
    return b.todos(`select v.*, l.nome loja, c.nome cliente, c.fone from vendas v join lojas l on l.id = v.loja_id left join clientes c on c.id = v.cliente_id
      where v.criado_em >= ? ${l ? 'and v.loja_id = ' + l : ''} order by v.criado_em desc, v.id desc limit 15`, G.hoje() + ' 00:00:00');
  });
  const vendaDaLoja = (id, u) => { const v = b.um('select loja_id from vendas where id = ?', id); if (v && u.papel !== 'dono' && v.loja_id !== u.loja_id) throw new Erro('Venda de outra loja.', 403); };
  rota('GET', '/api/vendas/lista', 'equipe', ({ s, u }) => G.listarVendas({ loja: lojaDe(u, s.get('loja')), dia: s.get('dia'), busca: s.get('busca') }));
  rota('POST', '/api/vendas/:id/cancelar', 'equipe', ({ p, d, u }) => { vendaDaLoja(p.id, u); return G.cancelarVenda(p.id, u.login, d.motivo); });
  rota('POST', '/api/vendas/:id/devolver', 'equipe', ({ p, d, u }) => { vendaDaLoja(p.id, u); return G.devolver(p.id, d, u.login); });
  rota('GET', '/api/clientes/achar', 'equipe', ({ s }) => G.acharClientes(s.get('q')));

  rota('GET', '/api/estoque', 'equipe', ({ s, u }) => G.estoque(lojaDe(u, s.get('loja'))));
  rota('GET', '/api/validade', 'equipe', ({ s, u }) => G.validade(lojaDe(u, s.get('loja'))));
  rota('GET', '/api/lotes', 'equipe', ({ s, u }) => b.todos('select * from lotes where loja_id = ? and produto_id = ? and qtd > 0 order by validade is null, validade', lojaDe(u, s.get('loja')) || Number(s.get('loja')), Number(s.get('produto'))));
  rota('POST', '/api/compras', 'equipe', ({ d, u }) => G.comprar({ ...d, loja: lojaDe(u, d.loja) || d.loja }, u.login));
  rota('GET', '/api/compras', 'equipe', ({ u }) => b.todos(`select c.*, l.nome loja from compras c join lojas l on l.id = c.loja_id ${u.papel === 'dono' ? '' : 'where c.loja_id = ' + u.loja_id} order by c.id desc limit 12`));
  rota('POST', '/api/transferencias', 'dono', ({ d, u }) => G.transferir(d, u.login));
  rota('POST', '/api/quebras', 'equipe', ({ d, u }) => G.quebrar({ ...d, loja: lojaDe(u, d.loja) || d.loja }, u.login));
  rota('GET', '/api/quebras', 'dono', ({ s }) => G.quebras(Math.min(365, Number(s.get('dias')) || 30)));
  rota('POST', '/api/promocoes', 'dono', ({ d, u }) => G.promover(d, u.login));
  rota('GET', '/api/promocoes', 'equipe', () => b.todos(`select pr.*, p.nome, p.preco_cent normal_cent, l.nome loja from promocoes pr join produtos p on p.id = pr.produto_id left join lojas l on l.id = pr.loja_id
    where pr.encerrada_em is null and pr.fim >= ? order by pr.fim`, G.t()));
  rota('POST', '/api/promocoes/:id/encerrar', 'dono', ({ p, u }) => G.encerrarPromo(p.id, u.login));
  rota('GET', '/api/margens', 'dono', () => G.margens());
  rota('POST', '/api/precos', 'dono', ({ d, u }) => G.mudarPreco(d, u.login));
  rota('POST', '/api/minimos', 'dono', ({ d }) => G.mudarMinimo(d));
  rota('GET', '/api/caixa', 'equipe', ({ s, u }) => G.caixa(s.get('dia'), lojaDe(u, s.get('loja'))));
  rota('POST', '/api/caixa', 'equipe', ({ d, u }) => G.fecharCaixa({ ...d, loja: lojaDe(u, d.loja) || d.loja }, u.login));
  rota('GET', '/api/inventarios', 'equipe', ({ u }) => b.todos(`select i.*, l.nome loja, (select count(*) from contagens c where c.inventario_id = i.id and c.contado is not null) contados,
    (select count(*) from contagens c where c.inventario_id = i.id) itens from inventarios i join lojas l on l.id = i.loja_id ${u.papel === 'dono' ? '' : 'where i.loja_id = ' + u.loja_id} order by i.id desc limit 10`));
  rota('POST', '/api/inventarios', 'equipe', ({ d, u }) => G.abrirInventario(lojaDe(u, d.loja) || d.loja, u.login));
  rota('GET', '/api/inventarios/:id', 'equipe', ({ p }) => G.inventario(p.id));
  rota('POST', '/api/inventarios/:id/contar', 'equipe', ({ p, d }) => G.contar(p.id, d));
  rota('POST', '/api/inventarios/:id/fechar', 'equipe', ({ p, u }) => G.fecharInventario(p.id, u.login));
  rota('GET', '/api/clientes', 'dono', ({ s }) => G.clientes({ busca: s.get('busca'), produto_id: s.get('produto'), sumidos: s.get('sumidos') === '1', loja: s.get('loja') }));
  rota('GET', '/api/financeiro', 'dono', ({ s }) => G.financeiro(s.get('tipo') || 'mes', s.get('loja')));
  rota('GET', '/api/ajustes', 'dono', () => G.ajustes());
  rota('POST', '/api/ajustes', 'dono', ({ d }) => G.gravarAjustes(d));
  rota('GET', '/api/crm', 'dono', ({ s }) => G.crm(s.get('loja')));
  rota('GET', '/api/clientes/:id', 'dono', ({ p }) => G.ficha(p.id));
  rota('GET', '/api/mapa', 'dono', ({ s }) => G.mapa({ dias: s.get('dias'), canal: s.get('canal'), loja: s.get('loja'), medida: s.get('medida') }));
  /* ---------- pedidos de entrega ---------- */
  const pedidoDaLoja = (id, u) => { const x = b.um('select loja_id from pedidos where id = ?', id); if (!x) throw new Erro('Pedido não encontrado.', 404); if (u.papel !== 'dono' && x.loja_id !== u.loja_id) throw new Erro('Pedido de outra loja.', 403); };
  rota('GET', '/api/pedidos', 'equipe', ({ s, u }) => ({ ...P.listar(lojaDe(u, s.get('loja'))), demo, chegadaAuto: demo && SIM.ligada }));
  rota('GET', '/api/pedidos/contar', 'equipe', ({ s, u }) => { const l = lojaDe(u, s.get('loja')); return { n: P.contar(l), wa: A.contar({ loja: l, equipe: u.papel !== 'dono' }) }; });
  rota('GET', '/api/pedidos/:id', 'equipe', ({ p, u }) => { pedidoDaLoja(p.id, u); return P.ficha(p.id); });
  // pedido que a loja recebe por telefone ou WhatsApp e entrega com o motoboy dela
  rota('POST', '/api/pedidos', 'equipe', ({ d, u }) => {
    if (d.conversa) conversaDaLoja(Number(d.conversa), u);
    const r = P.chegar({ ...d, canal: 'balcao', ref: null, loja: lojaDe(u, d.loja) || d.loja }, u.login);
    if (d.conversa) A.anotar(Number(d.conversa), `Pedido ${r.ref} lançado por ${u.nome}: ${(r.total_cent / 100).toFixed(2).replace('.', ',')} reais`);
    return r;
  });
  rota('POST', '/api/pedidos/:id/aceitar', 'equipe', ({ p, u }) => { pedidoDaLoja(p.id, u); return P.aceitar(p.id, u.login); });
  rota('POST', '/api/pedidos/:id/avancar', 'equipe', ({ p, d, u }) => { pedidoDaLoja(p.id, u); return P.avancar(p.id, d, u.login); });
  rota('POST', '/api/pedidos/:id/recusar', 'equipe', ({ p, d, u }) => { pedidoDaLoja(p.id, u); return P.recusar(p.id, d, u.login); });

  // Na demonstração: pedidos inventados chegam pelo mesmo caminho que o conector do Zé e o do iFood vão usar.
  const SIM = { ligada: false, proxima: 0 };
  const NOMES_SIM = ['Ana Paula', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Fábio', 'Gabriela', 'Henrique', 'Isabela', 'João Pedro', 'Juliana', 'Leandro', 'Mariana', 'Mateus', 'Natália', 'Rafael', 'Renata', 'Thiago', 'Vanessa', 'Wesley', 'Camila', 'Felipe'];
  const RUAS_SIM = ['Rua Bahia', 'Rua Goiás', 'Rua Pernambuco', 'Rua Rio de Janeiro', 'Rua São Paulo', 'Rua Espírito Santo', 'Rua Paraná', 'Rua Santa Catarina', 'Rua Sergipe', 'Rua Amazonas'];
  const OBS_SIM = ['Bem gelada, por favor', 'Interfone estragado, ligar quando chegar', 'Casa de muro verde', 'Pode deixar com o porteiro', 'Mandar copo', null, null, null, null, null];
  const sorte = (xs) => xs[Math.floor(Math.random() * xs.length)];
  function simular({ canal, loja } = {}) {
    const ls = G.lojas(), l = loja ? G.loja(loja) : sorte(ls);
    const c = CANAIS[canal] ? canal : (() => { const r = Math.random(); return r < 0.5 ? 'ze' : r < 0.8 ? 'ifood' : 'balcao'; })();
    const km = (x) => Math.hypot((x.lat - l.lat) * 111, (x.lon - l.lon) * 104);
    // loja fora de Arcos (sem ponto no mapa): o pedido chega sem bairro de Arcos
    const bb = l.lat == null ? null : sorte([...BAIRROS].sort((x, z) => km(x) - km(z)).slice(0, 8));
    const temVal = (p) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', l.id, p.id, G.hoje()).q;
    const ps = G.produtos().filter((p) => ['Cerveja', 'Gelo e carvão', 'Refrigerante', 'Petisco', 'Energético', 'Água'].includes(p.categoria) && temVal(p) > 30);
    const n = 1 + Math.floor(Math.random() * 3), escolhidos = [];
    while (escolhidos.length < n && escolhidos.length < ps.length) { const p = sorte(ps); if (!escolhidos.includes(p)) escolhidos.push(p); }
    // de vez em quando um item que a loja não tem, para mostrar o aviso de falta antes de aceitar
    if (Math.random() < 0.1) { const sem = G.produtos().find((p) => temVal(p) === 0); if (sem) escolhidos.push(sem); }
    const itens = escolhidos.map((p) => ({ sku: p.sku, qtd: p.categoria === 'Cerveja' && p.fardo === 12 ? (Math.random() < 0.5 ? 12 : 6) : p.categoria === 'Cerveja' ? 6 : 1 + Math.floor(Math.random() * 2) }));
    const total = itens.reduce((s2, i) => { const p = G.produtos().find((x) => x.sku === i.sku); return s2 + G.precoAgora(p, l.id).preco * i.qtd; }, 0);
    const pg = c === 'balcao' ? sorte(['dinheiro', 'pix', 'cartao']) : Math.random() < 0.8 ? 'online' : 'dinheiro';
    const troco = pg === 'dinheiro' && Math.random() < 0.7 ? Math.ceil(total / 5000) * 50 + (Math.random() < 0.5 ? 50 : 0) : null;
    const nome = `${sorte(NOMES_SIM)} ${String.fromCharCode(65 + Math.floor(Math.random() * 20))}.`;
    const ref = c === 'ze' ? 'ZE-' + Date.now().toString().slice(-7) : c === 'ifood' ? 'IF-' + Date.now().toString().slice(-6) : null;
    return P.chegar({ canal: c, ref, loja: l.id, cliente: nome, fone: c === 'balcao' ? '3799' + String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7) : null,
      endereco: `${sorte(RUAS_SIM)}, ${10 + Math.floor(Math.random() * 990)}`, bairro: bb?.nome ?? null, lat: bb ? bb.lat + (Math.random() - 0.5) * 0.004 : null, lon: bb ? bb.lon + (Math.random() - 0.5) * 0.004 : null,
      pagamento: pg, troco, obs: sorte(OBS_SIM), itens }, 'demonstração');
  }
  if (demo) setInterval(() => { if (!SIM.ligada || Date.now() < SIM.proxima) return; try { simular(); } catch {} SIM.proxima = Date.now() + (40 + Math.random() * 50) * 1000; }, 3000);
  rota('POST', '/api/integracoes/simular', 'equipe', ({ d, u }) => {
    if (!demo) throw new Erro('Só na demonstração.', 403);
    return simular({ canal: d.canal, loja: lojaDe(u, d.loja) || d.loja });
  });
  rota('POST', '/api/demo/chegada', 'dono', ({ d }) => {
    if (!demo) throw new Erro('Só na demonstração.', 403);
    SIM.ligada = !!d.ligada; SIM.proxima = Date.now() + 15e3;
    return { ligada: SIM.ligada };
  });

  /* ---------- atendimento pelo WhatsApp ---------- */
  // equipe vê as conversas do número da loja dela e as que ainda não têm loja
  // respondeu: o que o cliente mandou fica lido, aqui e no WhatsApp dele
  const lerAntes = async (c) => { const x = A.lida(c.id); await Z.marcarLida(x.conversa, x.lista); };
  const conversaDaLoja = (id, u) => { const c = A.conversa(id); if (u.papel !== 'dono' && c.loja_id && c.loja_id !== u.loja_id) throw new Erro('Conversa de outra loja.', 403); return c; };
  rota('GET', '/api/atendimento', 'equipe', ({ s, u }) => ({ ...A.listar({ loja: lojaDe(u, s.get('loja')), equipe: u.papel !== 'dono', busca: s.get('busca'), filtro: s.get('filtro') }), demo }));
  rota('GET', '/api/atendimento/:id', 'equipe', ({ p, u }) => { conversaDaLoja(p.id, u); return A.abrir(p.id); });
  rota('POST', '/api/atendimento/:id/lida', 'equipe', async ({ p, u }) => { conversaDaLoja(p.id, u); const x = A.lida(p.id); await Z.marcarLida(x.conversa, x.lista); return { ok: true }; });
  rota('POST', '/api/atendimento/:id/enviar', 'equipe', async ({ p, d, u }) => {
    const c = conversaDaLoja(p.id, u), txt = String(d.texto || '').trim().slice(0, 4000);
    if (!txt) throw new Erro('Escreva a mensagem.');
    await lerAntes(c);
    const e = await Z.enviarTexto(c, txt);
    return { ok: true, msg: A.nossa(c.id, { wa: e.wa, tipo: 'texto', txt }, u.nome) };
  });
  // foto, vídeo, documento ou áudio gravado na tela: vem em base64 (até uns 25 MB)
  rota('POST', '/api/atendimento/:id/arquivo', 'equipe', async ({ p, d, u }) => {
    const c = conversaDaLoja(p.id, u), tipo = String(d.tipo || ''), mime = String(d.mime || '').split(';')[0].trim().toLowerCase(), b64 = String(d.b64 || '').replace(/^data:[^,]+,/, '');
    if (!['foto', 'video', 'audio', 'doc'].includes(tipo)) throw new Erro('Tipo de arquivo desconhecido.');
    if (!b64) throw new Erro('Arquivo vazio.');
    if (tipo === 'foto' && !mime.startsWith('image/')) throw new Erro('Isso não é uma foto.');
    const nome = String(d.nome || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 120), legenda = String(d.legenda || '').slice(0, 1000);
    await lerAntes(c);
    const e = await Z.enviarArquivo(c, { tipo, mime, b64, nome, legenda });
    return { ok: true, msg: A.nossa(c.id, { wa: e.wa, tipo, txt: tipo === 'audio' ? null : legenda, midia: e.midia, nome_arq: tipo === 'doc' ? nome || 'arquivo' : null }, u.nome) };
  });
  rota('POST', '/api/atendimento/msg/:id/editar', 'equipe', async ({ p, d, u }) => {
    const txt = String(d.texto || '').trim().slice(0, 4000); if (!txt) throw new Erro('Escreva o texto.');
    const { m, c } = A.msgNossa(p.id, 'editar'); conversaDaLoja(c.id, u);
    await Z.editar(c, m, txt); return { ok: true, msg: A.editada(m.id, txt) };
  });
  rota('POST', '/api/atendimento/msg/:id/apagar', 'equipe', async ({ p, u }) => {
    const { m, c } = A.msgNossa(p.id, 'apagar'); conversaDaLoja(c.id, u);
    await Z.apagar(c, m); return { ok: true, msg: A.apagada(m.id, u.nome) };
  });
  rota('POST', '/api/atendimento/:id/resolver', 'equipe', ({ p, d, u }) => { conversaDaLoja(p.id, u); return A.resolver(p.id, u.nome, !!d.reabrir); });
  rota('POST', '/api/atendimento/:id/nome', 'equipe', ({ p, d, u }) => { conversaDaLoja(p.id, u); return A.renomear(p.id, d.nome); });
  rota('POST', '/api/atendimento/:id/loja', 'dono', ({ p, d }) => A.mudarLoja(p.id, d.loja));
  rota('GET', '/api/whatsapp/estado', 'equipe', async () => ({ numeros: await Z.estado(), demo, configurado: demo || !!Z.cfg?.() }));
  rota('POST', '/api/whatsapp/conectar', 'dono', ({ d }) => Z.conectar(String(d.instancia || '')));
  rota('POST', '/api/whatsapp/desconectar', 'dono', ({ d }) => Z.desconectar(String(d.instancia || '')));
  rota('POST', '/api/whatsapp/simular', 'equipe', ({ d, u }) => {
    if (!demo) throw new Erro('Só na demonstração.', 403);
    return Z.chegar({ loja: lojaDe(u, d.loja) || d.loja || null, conversa: d.conversa ? conversaDaLoja(Number(d.conversa), u).id : null });
  });

  /* ---------- cadastros ---------- */
  rota('GET', '/api/cadastros', 'dono', () => ({ produtos: C.produtos(), usuarios: C.usuarios(), entregadores: C.entregadores(), lojas: C.lojas() }));
  rota('POST', '/api/cadastros/produto', 'dono', ({ d, u }) => C.salvarProduto(d, u.login));
  rota('POST', '/api/cadastros/usuario', 'dono', ({ d, u }) => C.salvarUsuario(d, u));
  rota('POST', '/api/cadastros/usuario/:id/senha', 'dono', ({ p, d }) => C.trocarSenha(p.id, d.senha));
  rota('POST', '/api/cadastros/entregador', 'dono', ({ d }) => C.salvarEntregador(d));
  rota('POST', '/api/cadastros/loja', 'dono', ({ d }) => C.salvarLoja(d));
  rota('POST', '/api/minha-senha', 'equipe', async ({ d, u }) => {
    if (u.como) throw new Erro('No Ver como não dá para trocar a senha de outra pessoa. Volte para o dono.', 403);
    const x = b.um('select senha from usuarios where id = ?', u.id);
    if (!(await senhaConfere(d.atual, x.senha))) throw new Erro('A senha atual não confere.', 400);
    C.trocarSenha(u.id, d.nova);
    return { ok: true };
  });
  rota('POST', '/api/tema', 'dono', ({ d }) => { if (!TEMAS.includes(d.tema)) throw new Erro('Cor inválida.'); b.gravarConfig('tema', d.tema); return { tema: d.tema }; });
  rota('POST', '/api/aceite', 'dono', ({ d }) => { if (!['seu_ze', 'giro'].includes(d.ze)) throw new Erro('Escolha onde aceitar.'); b.gravarConfig('aceite', { ...b.config('aceite', {}), ze: d.ze }); return { ok: true }; });
  rota('GET', '/api/relatorio', 'dono', ({ s }) => G.relatorio(s.get('tipo') || 'mes', s.get('loja')));
  rota('GET', '/api/relatorio.csv', 'dono', ({ s, r }) => {
    const x = G.relatorio(s.get('tipo') || 'mes', s.get('loja')), reais = (c) => (c / 100).toFixed(2).replace('.', ',');
    const L = [['Produto', 'Unidades', 'Venda (R$)', 'Margem (R$)'], ...x.top.map((t) => [t.nome, t.qtd, reais(t.total), reais(t.margem)])];
    r.setHeader('Content-Disposition', `attachment; filename="giro-${x.tipo}-${x.de.slice(0, 10)}.csv"`);
    return { csv: '﻿' + L.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n') };
  });


  return { R, quem, soDono, Erro };
}
