// Gerado por scripts/montar-previa.mjs a partir do src/servidor.js. Não editar aqui.
import { criarGiro, Erro, CANAIS, FORMAS, MOTIVOS_QUEBRA, diaDe, somarDias, centavos, fone as limparFone } from './giro.js';
import { criarPedidos, NOME_CANAL_PEDIDO, PAGAMENTOS } from './pedidos.js';
import { criarCadastros } from './cadastros.js';
import { bairrosDa } from './bairros.js';
import { criarAtendimento, zapDemo } from './atendimento.js';
import { criarGestao, PAPEIS, SOBRE_PAPEL, TELAS_DE } from './gestao.js';
import { UNIDADES_COMPRA } from './nfe.js';
// na prévia o WhatsApp é sempre o de mentira (zapDemo): o de verdade só existe no servidor
const criarZap = () => { throw new Error('Só no servidor.'); }, DADOS = '';
// leitura da foto da nota, e-mail das notas e ponto no mapa: só no servidor
const soNoServidor = async () => { throw new Erro('Na demonstração isso fica desligado. No Giro instalado funciona.', 503); };
const lerFotoNota = soNoServidor, acharEndereco = soNoServidor, fotoConfigurada = () => false, emailResumo = () => ({ configurado: false }), buscarXmlEmail = async () => ({ configurado: false, lidas: 0, notas: 0 });
export const TEMAS = ['amarelo', 'petroleo', 'garrafa', 'noite', 'cobre', 'grafite', 'innova'];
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
  const GE = criarGestao(b, G);
  const P = criarPedidos(b, G, GE);
  const C = criarCadastros(b, G, guardarSenha);
  const A = criarAtendimento(b, G);
  const Z = demo ? zapDemo(A, b, G) : criarZap(A, { dados: DADOS });
  const tema = () => { const x = b.config('tema', 'amarelo'); return TEMAS.includes(x) ? x : 'amarelo'; };
  const logErro = (...x) => console.error(new Date().toISOString(), ...x);

  /* ---------- acesso ---------- */
  const tent = new Map();
  const errou = (k) => { const a = Date.now(), x = tent.get(k); if (!x || x.ate < a) tent.set(k, { n: 1, ate: a + 15 * 60e3 }); else x.n++; };
  const travado = (k, max) => { const x = tent.get(k); return x && x.ate > Date.now() && x.n >= max; };
  const biscoito = (q) => (/(?:^|;\s*)giro=([\w-]{20,})/.exec(q.headers.cookie || '') || [])[1];
  function quem(q) {
    const c = biscoito(q); if (!c) return null;
    const s = b.um('select s.*, u.nome, u.login, u.papel, u.loja_id, u.entregador_id, u.ativo from sessoes s join usuarios u on u.id = s.usuario_id where s.id = ?', sha(c));
    if (!s || !s.ativo || Date.now() - new Date(s.vista_em.replace(' ', 'T')) > 14 * 3600e3) return null;
    b.faz('update sessoes set vista_em = ? where id = ?', G.t(), s.id);
    const eu = { id: s.usuario_id, nome: s.nome, login: s.login, papel: s.papel, loja_id: s.loja_id, entregador_id: s.entregador_id, sessao: s.id };
    // "Ver como" (ideia da M7): o dono enxerga e mexe no sistema como outra pessoa da equipe, até clicar em Voltar
    if (s.papel === 'dono') {
      const v = b.um('select u.id, u.nome, u.login, u.papel, u.loja_id, u.entregador_id from ver_como c join usuarios u on u.id = c.usuario_id where c.sessao_id = ? and u.ativo = 1', s.id);
      if (v) return { ...v, login: `${eu.login} como ${v.login}`, sessao: s.id, como: { id: eu.id, nome: eu.nome, login: eu.login } };
    }
    return eu;
  }
  // dono e contabilidade escolhem a loja; o resto da equipe só enxerga e mexe na própria loja
  const veTodas = (u) => u.papel === 'dono' || u.papel === 'contabil';
  const lojaDe = (u, pedida) => (veTodas(u) ? (pedida ? Number(pedida) : null) : u.loja_id);
  const lojaObrig = (u, pedida) => lojaDe(u, pedida) || Number(pedida) || null;
  const soDono = (u) => { if (u.papel !== 'dono') throw new Erro('Só o dono mexe nisso.', 403); };
  const telasDe = (papel) => (papel === 'dono' ? 'todas' : TELAS_DE[papel] || []);

  // Quem pode cada rota: 'livre' (sem login), 'todos' (qualquer login), 'dono', ou a lista de acessos (o dono sempre pode).
  const LOJA = ['gerente', 'caixa', 'atendente'], VENDE = ['gerente', 'caixa'], GERE = ['gerente'], CONT = ['contabil'];
  const R = [];
  // acao: o que fica no registro quando a rota grava (POST). detalhe: o texto do registro (padrão: os dados, sem senha nem arquivo).
  const rota = (m, c, papel, fn, acao = null, detalhe = null) => R.push({ m, re: new RegExp('^' + c.replace(/:(\w+)/g, '(?<$1>\\d+)') + '$'), papel, fn, acao, detalhe });
  const pode = (x, u) => x.papel === 'livre' || (!!u && (u.papel === 'dono' || (x.papel === 'todos') || (Array.isArray(x.papel) && x.papel.includes(u.papel))));
  const FORA_DO_REGISTRO = new Set(['senha', 'nova', 'atual', 'b64', 'xml', 'foto', 'csv']);
  const resumo = (d) => { try { return JSON.stringify(d, (k, v) => (FORA_DO_REGISTRO.has(k) ? undefined : typeof v === 'string' && v.length > 160 ? v.slice(0, 160) + '...' : v)); } catch { return ''; } };
  // Executa uma rota: confere o acesso, roda e registra quem fez. O servidor e a prévia usam esta mesma função.
  async function executar(x, m, { q, r, d, s, metodo }) {
    const u = x.papel === 'livre' ? null : quem(q);
    if (x.papel !== 'livre' && !u) throw new Erro('Entre de novo.', 401);
    if (!pode(x, u)) throw new Erro(u.papel === 'contabil' ? 'A contabilidade só consulta.' : 'Seu acesso não abre isso.', 403);
    const p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, Number(v)]));
    const o = await x.fn({ q, r, d, u, s, p });
    if (metodo === 'POST' && u && x.acao) {
      try { const det = x.detalhe ? x.detalhe({ d, p, o, u }) : resumo({ ...(p.id ? { id: p.id } : {}), ...d }); GE.registrar(u, x.acao, det, d?.loja ?? null); } catch (e) { logErro('registro', e); }
    }
    return o;
  }

  rota('GET', '/api/eu', 'livre', ({ q }) => { const e = quem(q); if (e) delete e.sessao; return { eu: e, nome, demo, tema: tema(), telas: e ? telasDe(e.papel) : [], papeis: PAPEIS, sobrePapel: SOBRE_PAPEL }; });
  rota('POST', '/api/entrar', 'livre', async ({ q, r, d }) => {
    const l = String(d.login ?? '').trim().toLowerCase().slice(0, 40), ip = q.socket.remoteAddress || '';
    if (travado('l:' + l, 8) || travado('i:' + ip, 40)) throw new Erro('Muitas tentativas. Espere 15 minutos.', 429);
    const u = b.um('select * from usuarios where login = ? and ativo = 1', l);
    const ok = await senhaConfere(d.senha, u ? u.senha : FALSA);
    if (!u || !ok) { errou('l:' + l); errou('i:' + ip); if (u) GE.registrar({ login: u.login, nome: u.nome, papel: u.papel, loja_id: u.loja_id }, 'Errou a senha ao entrar', null); throw new Erro('Login ou senha não confere.', 401); }
    const c = crypto.randomBytes(32).toString('base64url');
    b.faz('insert into sessoes values (?, ?, ?, ?)', sha(c), u.id, G.t(), G.t());
    r.setHeader('Set-Cookie', `giro=${c}; Path=/; HttpOnly; SameSite=Strict; Max-Age=50400`);
    GE.registrar({ login: u.login, nome: u.nome, papel: u.papel, loja_id: u.loja_id }, 'Entrou no Giro', null);
    return { ok: true };
  });
  rota('GET', '/api/ver-como', 'todos', ({ u }) => { if (u.papel !== 'dono' && !u.como) throw new Erro('Só o dono.', 403);
    return b.todos("select u.id, u.nome, u.login, u.papel, l.nome loja from usuarios u left join lojas l on l.id = u.loja_id where u.ativo = 1 and u.papel <> 'dono' order by u.loja_id, u.papel, u.nome").map((x) => ({ ...x, nomePapel: PAPEIS[x.papel] })); });
  rota('POST', '/api/ver-como', 'todos', ({ d, u }) => {
    if (u.papel !== 'dono' && !u.como) throw new Erro('Só o dono usa o Ver como.', 403);
    if (!d.usuario_id) { b.faz('delete from ver_como where sessao_id = ?', u.sessao); return { ok: true, voltou: true }; }
    const alvo = b.um("select id, nome from usuarios where id = ? and ativo = 1 and papel <> 'dono'", Number(d.usuario_id)); if (!alvo) throw new Erro('Pessoa não encontrada.', 404);
    b.faz('insert into ver_como (sessao_id, usuario_id) values (?, ?) on conflict (sessao_id) do update set usuario_id = excluded.usuario_id', u.sessao, alvo.id);
    return { ok: true, nome: alvo.nome };
  });
  rota('POST', '/api/sair', 'todos', ({ q, r }) => { b.faz('delete from sessoes where id = ?', sha(biscoito(q))); r.setHeader('Set-Cookie', 'giro=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'); return { ok: true }; });

  rota('GET', '/api/base', 'todos', ({ u }) => {
    const ls = G.lojas(), cidades = {};
    for (const l of ls) cidades[l.cidade || ''] = bairrosDa(l.cidade).map((x) => x.nome).sort((x, z) => x.localeCompare(z, 'pt-BR'));
    const minha = ls.find((l) => l.id === u.loja_id) || ls[0];
    const base = { lojas: ls, canais: CANAIS, formas: FORMAS, pagamentos: PAGAMENTOS, canaisPedido: NOME_CANAL_PEDIDO, bairros: cidades[minha?.cidade || ''] || [], bairrosPorCidade: cidades, motivos: MOTIVOS_QUEBRA,
      hoje: G.hoje(), agora: G.t(), papeis: PAPEIS, unidades: UNIDADES_COMPRA, quebraComFoto: GE.regrasCfg().quebraComFoto && u.papel !== 'dono', cashback: GE.cashCfg().pct, seuZe: GE.zeCfg().seuZeUrl };
    // o entregador vê só as entregas: sem custo, sem preço
    if (u.papel === 'entregador') return { ...base, produtos: [] };
    return { ...base, taxas: G.taxas(), regras: G.cfg(),
      produtos: G.produtos().map((p) => { const pr = G.precoAgora(p, u.loja_id || ls[0].id); const x = { ...p, preco_agora: pr.preco, promo: !!pr.promo }; if (!['dono', 'gerente', 'contabil'].includes(u.papel)) delete x.custo_cent; return x; }) };
  });
  rota('GET', '/api/hoje', 'dono', ({ u, s }) => {
    const val = G.validade(), est = G.estoque(), cx = G.caixa(diaAntes()), mg = G.margens().filter((m) => m.subiu).sort((a, z) => z.perdaSemana_cent - a.perdaSemana_cent), qb = G.quebras(30);
    return { resumo: G.hojeResumo(s.get('de'), s.get('ate')), validade: { emRisco_cent: val.emRisco_cent, lotes: val.lotes.filter((l) => l.risco !== 'ok').slice(0, 6), total: val.lotes.filter((l) => l.risco !== 'ok').length },
      comprar: est.linhas.filter((l) => ['ruptura', 'abaixo', 'comprar'].includes(l.situacao)).sort((a, z) => (z.situacao === 'ruptura') - (a.situacao === 'ruptura') || z.semana - a.semana || (a.cobertura ?? 999) - (z.cobertura ?? 999)), alvoDias: est.alvoDias,
      parado: { acima_cent: est.acima_cent, linhas: est.linhas.filter((l) => l.acima > 0).sort((a, z) => z.acima_cent - a.acima_cent).slice(0, 8) },
      caixaOntem: cx, margem: mg, quebras: { total_cent: qb.total_cent, porMotivo: qb.porMotivo, porLoja: qb.porLoja, comFoto: qb.comFoto, total: qb.total }, avisos: GE.avisos(), u: u.nome };
  });
  const diaAntes = () => diaDe(somarDias(G.agora(), -1));

  /* ---------- venda no balcão (a tela Vender é o caixa do balcão) ---------- */
  rota('POST', '/api/vendas', VENDE, ({ d, u }) => G.vender({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Vendeu',
    ({ d, o }) => `Venda #${o.id} ${CANAIS[d.canal] || d.canal}, R$ ${(o.total_cent / 100).toFixed(2).replace('.', ',')}${o.faltou?.length ? ', faltou no sistema' : ''}`);
  rota('GET', '/api/vendas', VENDE, ({ s, u }) => {
    const l = lojaDe(u, s.get('loja'));
    return b.todos(`select v.*, l.nome loja, c.nome cliente, c.fone from vendas v join lojas l on l.id = v.loja_id left join clientes c on c.id = v.cliente_id
      where v.criado_em >= ? ${l ? 'and v.loja_id = ' + l : ''} order by v.criado_em desc, v.id desc limit 15`, G.hoje() + ' 00:00:00');
  });
  const vendaDaLoja = (id, u) => { const v = b.um('select loja_id from vendas where id = ?', id); if (!v) throw new Erro('Venda não encontrada.', 404); if (!veTodas(u) && v.loja_id !== u.loja_id) throw new Erro('Venda de outra loja.', 403); };
  rota('GET', '/api/vendas/lista', [...VENDE, ...CONT], ({ s, u }) => G.listarVendas({ loja: lojaDe(u, s.get('loja')), dia: s.get('dia'), busca: s.get('busca'), canal: s.get('canal'), de: s.get('de'), ate: s.get('ate') }));
  rota('POST', '/api/vendas/:id/cancelar', VENDE, ({ p, d, u }) => { vendaDaLoja(p.id, u); return G.cancelarVenda(p.id, u.login, d.motivo); }, 'Cancelou venda');
  rota('POST', '/api/vendas/:id/devolver', VENDE, ({ p, d, u }) => { vendaDaLoja(p.id, u); return G.devolver(p.id, d, u.login); }, 'Lançou troca ou devolução');
  // o cliente pediu o cupom fiscal: vai para a lista "cupons a emitir" (o CPF só fica até a emissão)
  rota('POST', '/api/vendas/:id/cupom', VENDE, ({ p, d, u }) => { vendaDaLoja(p.id, u); return GE.pedirCupom(p.id, d, u.login); }, 'Pediu cupom fiscal', ({ p }) => `Venda #${p.id}`);
  rota('GET', '/api/cupons', [...VENDE, ...CONT], ({ s, u }) => GE.cupons({ loja: lojaDe(u, s.get('loja')), status: s.get('status') === 'emitidos' ? 'emitidos' : 'pendentes' }));
  rota('POST', '/api/cupons/:id/emitido', [...VENDE, ...CONT], ({ p, d, u }) => {
    const c = b.um('select loja_id from cupons where id = ?', p.id); if (!c) throw new Erro('Pedido de cupom não encontrado.', 404);
    if (!veTodas(u) && c.loja_id !== u.loja_id) throw new Erro('Cupom de outra loja.', 403);
    return GE.emitirCupom(p.id, d, u.login);
  }, 'Marcou cupom como emitido', ({ p, d }) => `Cupom #${p.id}, número ${String(d.numero || '').slice(0, 30)}`);
  rota('GET', '/api/clientes/achar', LOJA, ({ s }) => G.acharClientes(s.get('q')));
  // F3 no balcão: acha pelo telefone (com o saldo de cashback) e cadastra rápido, com aniversário
  rota('GET', '/api/clientes/fone', LOJA, ({ s }) => ({ cliente: GE.clientePorFone(s.get('fone')) }));
  rota('POST', '/api/clientes/rapido', LOJA, ({ d, u }) => GE.salvarCliente(d, lojaObrig(u, d.loja)), 'Cadastrou cliente no balcão', ({ d }) => String(d.nome || '').slice(0, 60));

  /* ---------- estoque, compra e nota ---------- */
  rota('GET', '/api/estoque', LOJA, ({ s, u }) => G.estoque(lojaDe(u, s.get('loja'))));
  rota('GET', '/api/validade', LOJA, ({ s, u }) => G.validade(lojaDe(u, s.get('loja'))));
  rota('GET', '/api/lotes', LOJA, ({ s, u }) => b.todos('select * from lotes where loja_id = ? and produto_id = ? and qtd > 0 order by validade is null, validade', lojaObrig(u, s.get('loja')), Number(s.get('produto'))));
  rota('POST', '/api/compras', GERE, ({ d, u }) => G.comprar({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Deu entrada em compra');
  rota('GET', '/api/compras', GERE, ({ u }) => b.todos(`select c.*, l.nome loja, f.nome fornecedor_nome from compras c join lojas l on l.id = c.loja_id left join fornecedores f on f.id = c.fornecedor_id ${veTodas(u) ? '' : 'where c.loja_id = ' + u.loja_id} order by c.id desc limit 15`));
  rota('GET', '/api/notas', GERE, ({ s, u }) => ({ notas: GE.notasPendentes(lojaDe(u, s.get('loja'))), email: emailResumo(DADOS), foto: fotoConfigurada(DADOS) }));
  rota('GET', '/api/notas/:id', GERE, ({ p }) => GE.abrirNota(p.id));
  rota('POST', '/api/notas/xml', GERE, ({ d, u }) => { const r = GE.receberXml(String(d.xml || ''), 'arquivo', lojaDe(u, d.loja)); return r.lancada ? r : { ...r, ...GE.abrirNota(r.id) }; }, 'Leu XML de nota', ({ o }) => `Nota ${o.numero || ''} de ${o.fornecedor || ''}`);
  rota('POST', '/api/notas/chave', GERE, ({ d }) => GE.porChave(d.chave));
  rota('POST', '/api/notas/texto', GERE, ({ d }) => GE.lerTextoNota(d));
  rota('POST', '/api/notas/foto', GERE, async ({ d }) => {
    const x = await lerFotoNota({ b64: d.b64, mime: d.mime }, { dados: DADOS });
    const f = d.fornecedor_id ? GE.fornecedor(d.fornecedor_id) : x.cnpj.length === 14 ? GE.fornecedorPorCnpj(x.cnpj, x.fornecedor) : null;
    return { lido: { fornecedor: x.fornecedor, numero: x.numero, cnpj: x.cnpj }, fornecedor: f, linhas: GE.linhasDaFoto(x.itens, f?.id) };
  }, 'Leu foto de nota');
  rota('POST', '/api/notas/lancar', GERE, ({ d, u }) => GE.lancarNota({ ...d, loja: lojaObrig(u, d.loja) }, u), 'Deu entrada em nota',
    ({ d, o }) => `Compra #${o.id}${d.nota ? ', nota ' + String(d.nota).slice(0, 20) : ''}, R$ ${(o.total_cent / 100).toFixed(2).replace('.', ',')}${o.conferencia?.problemas ? `, ${o.conferencia.problemas} divergência(s) com a ordem` : ''}`);
  rota('POST', '/api/notas/email', GERE, () => lerEmail(), 'Buscou notas no e-mail', ({ o }) => `${o.lidas || 0} e-mail(s), ${o.notas || 0} nota(s) nova(s)`);
  rota('GET', '/api/fornecedores', GERE, () => GE.fornecedores());
  rota('POST', '/api/fornecedores', GERE, ({ d }) => GE.salvarFornecedor(d), 'Salvou fornecedor', ({ d }) => String(d.nome || '').slice(0, 60));
  rota('GET', '/api/ordens', GERE, ({ s, u }) => GE.ordens({ loja: lojaDe(u, s.get('loja')), status: s.get('status') }));
  rota('GET', '/api/ordens/:id', GERE, ({ p }) => GE.ordemFicha(p.id));
  rota('POST', '/api/ordens', GERE, ({ d, u }) => GE.criarOrdem({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Fez ordem de compra');
  rota('POST', '/api/ordens/:id/enviar', GERE, ({ p, u }) => GE.enviarOrdem(p.id, u.login), 'Mandou ordem de compra ao fornecedor');
  rota('POST', '/api/ordens/:id/cancelar', GERE, ({ p }) => GE.cancelarOrdem(p.id), 'Cancelou ordem de compra');
  rota('POST', '/api/ordens/:id/conferir', GERE, ({ p, d }) => GE.conferirOrdem(p.id, d.linhas));
  rota('POST', '/api/transferencias', 'dono', ({ d, u }) => G.transferir(d, u.login), 'Transferiu entre lojas');

  /* ---------- quebra com foto na hora ---------- */
  rota('POST', '/api/quebras', LOJA, ({ d, u }) => {
    if (GE.regrasCfg().quebraComFoto && u.papel !== 'dono' && !d.foto) throw new Erro('Tire a foto da quebra antes de lançar.');
    return G.quebrar({ ...d, loja: lojaObrig(u, d.loja) }, u.login);
  }, 'Lançou quebra', ({ d, o }) => `${d.qtd} un, ${d.motivo}, R$ ${(o.valor_cent / 100).toFixed(2).replace('.', ',')}${o.foto ? ', com foto' : ', sem foto'}`);
  rota('GET', '/api/quebras', LOJA, ({ s, u }) => G.quebras(Math.min(365, Number(s.get('dias')) || 30), lojaDe(u, s.get('loja'))));
  rota('GET', '/api/quebras/foto', LOJA, ({ s, u }) => {
    const ref = String(s.get('ref') || ''), m = b.um("select loja_id from movimentos where ref = ? and tipo = 'quebra' limit 1", ref);
    if (!m) throw new Erro('Quebra não encontrada.', 404);
    if (!veTodas(u) && m.loja_id !== u.loja_id) throw new Erro('Quebra de outra loja.', 403);
    const f = G.fotoQuebra(ref); if (!f) throw new Erro('Essa quebra não tem foto.', 404);
    return { src: `data:${f.mime};base64,${f.b64}` };
  });
  rota('POST', '/api/promocoes', 'dono', ({ d, u }) => G.promover(d, u.login), 'Criou promoção');
  rota('GET', '/api/promocoes', LOJA, () => b.todos(`select pr.*, p.nome, p.preco_cent normal_cent, l.nome loja from promocoes pr join produtos p on p.id = pr.produto_id left join lojas l on l.id = pr.loja_id
    where pr.encerrada_em is null and pr.fim >= ? order by pr.fim`, G.t()));
  rota('POST', '/api/promocoes/:id/encerrar', 'dono', ({ p, u }) => G.encerrarPromo(p.id, u.login), 'Encerrou promoção');
  rota('GET', '/api/margens', 'dono', () => G.margens());
  rota('POST', '/api/precos', 'dono', ({ d, u }) => G.mudarPreco(d, u.login), 'Mudou preço');
  rota('POST', '/api/minimos', GERE, ({ d, u }) => G.mudarMinimo({ ...d, loja: lojaObrig(u, d.loja) }), 'Mudou estoque mínimo');

  /* ---------- caixa: conferência por canal, gaveta da loja e acerto do entregador ---------- */
  rota('GET', '/api/caixa', [...VENDE, ...CONT], ({ s, u }) => G.caixa(s.get('dia'), lojaDe(u, s.get('loja'))));
  rota('POST', '/api/caixa', VENDE, ({ d, u }) => G.fecharCaixa({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Fechou caixa do canal');
  rota('GET', '/api/gaveta', [...VENDE, ...CONT], ({ s, u }) => GE.gaveta(lojaObrig(u, s.get('loja')) || G.lojas()[0].id, s.get('dia')));
  rota('POST', '/api/gaveta/abrir', VENDE, ({ d, u }) => GE.abrirGaveta({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Abriu o caixa', ({ d }) => `Troco R$ ${String(d.troco ?? '0')}`);
  rota('POST', '/api/gaveta/mov', VENDE, ({ d, u }) => GE.movGaveta({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Mexeu no caixa', ({ o }) => `${o.nome} R$ ${(o.valor_cent / 100).toFixed(2).replace('.', ',')}: ${o.motivo}`);
  rota('POST', '/api/gaveta/fechar', VENDE, ({ d, u }) => GE.fecharGaveta({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Fechou o caixa',
    ({ o }) => `Diferença R$ ${(o.diferenca_cent / 100).toFixed(2).replace('.', ',')}`);
  rota('GET', '/api/acertos', [...VENDE, ...CONT], ({ s, u }) => GE.acertos(lojaObrig(u, s.get('loja')) || G.lojas()[0].id, s.get('dia')));
  rota('POST', '/api/acertos', VENDE, ({ d, u }) => GE.fecharAcerto({ ...d, loja: lojaObrig(u, d.loja) }, u.login), 'Fez o acerto do entregador');
  // entregas: o entregador vê só as dele (mapa, rota e acerto); a loja vê todas as dela
  rota('GET', '/api/entregas', [...LOJA, 'entregador'], ({ s, u }) => {
    if (u.papel === 'entregador') { if (!u.entregador_id) throw new Erro('Seu login não está ligado a um entregador. Peça ao dono.', 403); return GE.entregas({ entregador: u.entregador_id }); }
    return GE.entregas({ loja: lojaDe(u, s.get('loja')), entregador: s.get('entregador') ? Number(s.get('entregador')) : null });
  });
  rota('POST', '/api/entregas/:id/entregue', [...LOJA, 'entregador'], ({ p, u }) => {
    const x = b.um('select loja_id, entregador_id from pedidos where id = ?', p.id); if (!x) throw new Erro('Pedido não encontrado.', 404);
    if (u.papel === 'entregador' ? x.entregador_id !== u.entregador_id : !veTodas(u) && x.loja_id !== u.loja_id) throw new Erro('Esse pedido não é seu.', 403);
    return P.avancar(p.id, { para: 'entregue' }, u.login);
  }, 'Marcou entrega feita', ({ p }) => `Pedido #${p.id}`);

  /* ---------- contagem ---------- */
  rota('GET', '/api/inventarios', GERE, ({ u }) => b.todos(`select i.*, l.nome loja, (select count(*) from contagens c where c.inventario_id = i.id and c.contado is not null) contados,
    (select count(*) from contagens c where c.inventario_id = i.id) itens from inventarios i join lojas l on l.id = i.loja_id ${veTodas(u) ? '' : 'where i.loja_id = ' + u.loja_id} order by i.id desc limit 10`));
  rota('POST', '/api/inventarios', GERE, ({ d, u }) => G.abrirInventario(lojaObrig(u, d.loja), u.login), 'Abriu contagem');
  rota('GET', '/api/inventarios/:id', GERE, ({ p }) => G.inventario(p.id));
  rota('POST', '/api/inventarios/:id/contar', GERE, ({ p, d }) => G.contar(p.id, d));
  rota('POST', '/api/inventarios/:id/fechar', GERE, ({ p, u }) => G.fecharInventario(p.id, u.login), 'Fechou contagem');

  /* ---------- dono: clientes, lucro, mapa, ajustes ---------- */
  rota('GET', '/api/clientes', 'dono', ({ s }) => G.clientes({ busca: s.get('busca'), produto_id: s.get('produto'), sumidos: s.get('sumidos') === '1', loja: s.get('loja') }));
  rota('GET', '/api/financeiro', CONT, ({ s }) => G.financeiro(s.get('tipo') || 'mes', s.get('loja')));
  rota('GET', '/api/ajustes', 'dono', () => G.ajustes());
  rota('POST', '/api/ajustes', 'dono', ({ d }) => G.gravarAjustes(d), 'Mudou taxas ou dias de estoque');
  rota('GET', '/api/crm', 'dono', ({ s }) => G.crm(s.get('loja')));
  rota('GET', '/api/clientes/:id', 'dono', ({ p }) => G.ficha(p.id));
  rota('GET', '/api/mapa', 'dono', ({ s }) => G.mapa({ dias: s.get('dias'), canal: s.get('canal'), loja: s.get('loja'), medida: s.get('medida'), cidade: s.get('cidade') }));
  rota('GET', '/api/registro', 'dono', ({ s }) => GE.registros({ usuario: s.get('usuario'), loja: s.get('loja'), dia: s.get('dia'), busca: s.get('busca') }));
  rota('GET', '/api/avisos', [...GERE, 'caixa'], ({ u }) => GE.avisos({ loja: lojaDe(u, null) }));
  rota('POST', '/api/avisos/:id/visto', [...GERE, 'caixa'], ({ p, u }) => GE.visto(p.id, u.login));

  /* ---------- Zé Delivery: margem com o preço do Zé, códigos, indicadores da Ambev ---------- */
  rota('GET', '/api/ze', GERE, ({ s, u }) => { const l = lojaObrig(u, s.get('loja')) || G.lojas()[0].id; const c = GE.zeCfg();
    return { loja: l, cfg: { margemMin: c.margemMin, seuZeUrl: c.seuZeUrl, faturarSozinho: c.faturarSozinho, valorIndicador_cent: c.valorIndicador_cent }, aceite: P.aceite(), margem: GE.margemZe(l), codigos: GE.zeCodigos() }; });
  rota('POST', '/api/ze/codigo', GERE, ({ d, u }) => GE.zeSalvarCodigo({ ...d, loja: d.loja === 0 || d.loja === '0' || d.loja === '' ? 0 : veTodas(u) ? d.loja : u.loja_id }), 'Ligou código do Zé', ({ d }) => `Código ${String(d.codigo || '').slice(0, 40)}`);
  rota('POST', '/api/ze/ativar', GERE, ({ d, u }) => GE.zeAtivar({ ...d, loja: lojaObrig(u, d.loja) }), 'Ligou ou desligou produto no Zé');
  rota('GET', '/api/ze/indicadores', GERE, ({ s, u }) => GE.indicadores(lojaDe(u, s.get('loja')), s.get('semana')));

  /* ---------- contabilidade ---------- */
  rota('GET', '/api/contabil', CONT, ({ s }) => ({ ...GE.contabil({ de: s.get('de'), ate: s.get('ate'), loja: s.get('loja') }), contador: GE.contadorCfg() }));
  rota('GET', '/api/contabil.csv', CONT, ({ s, r }) => {
    const x = GE.contabil({ de: s.get('de'), ate: s.get('ate'), loja: s.get('loja') });
    r.setHeader('Content-Disposition', `attachment; filename="giro-contabil-${x.de}-a-${x.ate}.csv"`);
    return { csv: GE.csvContabil(x) };
  });
  rota('POST', '/api/contabil/enviar', 'dono', async () => enviarContador(true), 'Mandou o relatório ao contador');

  /* ---------- ajustes do dono: Zé, atendimento automático, aniversário, cashback, contador, custos fixos ---------- */
  const sim = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true';
  const inteiro = (v, a, z, msg) => { const n = Number(v); if (!Number.isInteger(n) || n < a || n > z) throw new Erro(msg); return n; };
  const pct = (v, msg) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 100) throw new Erro(msg); return n; };
  const texto = (v, max, msg) => { const s2 = String(v ?? '').trim().slice(0, max); if (!s2) throw new Erro(msg); return s2; };
  rota('GET', '/api/config', 'dono', () => ({ ze: GE.zeCfg(), atendimento: GE.atendCfg(), contador: GE.contadorCfg(), cashback: GE.cashCfg(), regras: GE.regrasCfg(), custos: GE.custosFixos(),
    email: emailResumo(DADOS), foto: fotoConfigurada(DADOS), aceite: P.aceite(), produtos: G.produtos().map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria })) }));
  rota('POST', '/api/config/ze', 'dono', ({ d }) => {
    const url = String(d.seuZeUrl ?? '').trim();
    if (url && !/^https:\/\/[^\s"'<>]{3,200}$/.test(url)) throw new Erro('O endereço do Seu Zé precisa começar com https://');
    const portfolio = Array.isArray(d.portfolio) ? [...new Set(d.portfolio.map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, 200) : GE.zeCfg().portfolio;
    const m = d.metas || {};
    b.gravarConfig('ze', { margemMin: pct(d.margemMin, 'Margem mínima: de 0 a 100.') ?? 0, seuZeUrl: url, valorIndicador_cent: d.valorIndicador != null && d.valorIndicador !== '' ? centavos(d.valorIndicador) : GE.zeCfg().valorIndicador_cent,
      faturarSozinho: sim(d.faturarSozinho), portfolio, horario: { de: inteiro(d.horario?.de ?? 10, 0, 23, 'Horário inválido.'), ate: inteiro(d.horario?.ate ?? 23, 0, 23, 'Horário inválido.') },
      metas: { disponibilidade: pct(m.disponibilidade, 'Meta inválida.'), aceitacao: pct(m.aceitacao, 'Meta inválida.') ?? 95, portfolio: pct(m.portfolio, 'Meta inválida.'), liberacao: pct(m.liberacao, 'Meta inválida.') ?? 85, entrega: pct(m.entrega, 'Meta inválida.') ?? 85 } });
    if (d.aceite && ['seu_ze', 'giro'].includes(d.aceite)) b.gravarConfig('aceite', { ...b.config('aceite', {}), ze: d.aceite });
    return GE.zeCfg();
  }, 'Mudou os ajustes do Zé');
  rota('POST', '/api/config/atendimento', 'dono', ({ d }) => {
    const a = GE.atendCfg(), bv = d.boasVindas || {}, ma = d.movimentoAlto || {}, an = d.aniversario || {};
    b.gravarConfig('atendimento', {
      boasVindas: { ligada: sim(bv.ligada), texto: texto(bv.texto ?? a.boasVindas.texto, 400, 'Escreva a mensagem de boas-vindas.') },
      movimentoAlto: { ligado: false, minutos: inteiro(ma.minutos ?? a.movimentoAlto.minutos, 10, 240, 'Tempo de entrega: de 10 a 240 minutos.'), texto: texto(ma.texto ?? a.movimentoAlto.texto, 300, 'Escreva o aviso de demora.') },
      aniversario: { ligado: sim(an.ligado), hora: inteiro(an.hora ?? a.aniversario.hora, 6, 21, 'Hora do aniversário: de 6 a 21.'), texto: texto(an.texto ?? a.aniversario.texto, 400, 'Escreva a mensagem de aniversário.') },
    });
    return GE.atendCfg();
  }, 'Mudou as mensagens automáticas');
  rota('POST', '/api/config/contador', 'dono', ({ d }) => {
    const quando = ['desligado', 'diario', 'semanal'].includes(d.quando) ? d.quando : 'desligado';
    const f = d.fone ? limparFone(d.fone) : ''; if (d.fone && !f) throw new Erro('WhatsApp do contador: DDD e número.');
    if (quando !== 'desligado' && !f) throw new Erro('Coloque o WhatsApp do contador para o relatório ir sozinho.');
    b.gravarConfig('contador', { nome: String(d.nome ?? '').trim().slice(0, 60), fone: f, quando, hora: inteiro(d.hora ?? 9, 6, 21, 'Hora: de 6 a 21.') });
    return GE.contadorCfg();
  }, 'Mudou o relatório do contador');
  rota('POST', '/api/config/cashback', 'dono', ({ d }) => {
    const v = Number(String(d.pct ?? 0).replace(',', '.')); if (!Number.isFinite(v) || v < 0 || v > 5) throw new Erro('Cashback: de 0 a 5%.');
    b.gravarConfig('cashback', { pct: Math.round(v * 100) / 100 }); return GE.cashCfg();
  }, 'Mudou o cashback', ({ d }) => `${d.pct}%`);
  rota('POST', '/api/config/regras', 'dono', ({ d }) => { b.gravarConfig('regras_extra', { ...b.config('regras_extra', {}), quebraComFoto: sim(d.quebraComFoto) }); return GE.regrasCfg(); }, 'Mudou a regra da foto na quebra');
  rota('POST', '/api/custos-fixos', 'dono', ({ d }) => GE.salvarCustosFixos(d), 'Mudou os custos fixos');

  /* ---------- pedidos de entrega ---------- */
  const pedidoDaLoja = (id, u) => { const x = b.um('select loja_id from pedidos where id = ?', id); if (!x) throw new Erro('Pedido não encontrado.', 404); if (!veTodas(u) && x.loja_id !== u.loja_id) throw new Erro('Pedido de outra loja.', 403); };
  rota('GET', '/api/pedidos', LOJA, ({ s, u }) => { const l = lojaDe(u, s.get('loja')); return { ...P.listar(l), demo, chegadaAuto: demo && SIM.ligada, movimento: l ? movimento(l) : null }; });
  rota('GET', '/api/pedidos/contar', 'todos', ({ s, u }) => {
    if (u.papel === 'entregador') return { n: 0, wa: 0, entregas: b.um("select count(*) n from pedidos where status = 'saiu' and entregador_id = ?", u.entregador_id || 0).n };
    if (u.papel === 'contabil') return { n: 0, wa: 0, cupons: GE.cupons({}).pendentes };
    const l = lojaDe(u, s.get('loja')); return { n: P.contar(l), wa: A.contar({ loja: l, equipe: !veTodas(u) }), avisos: GE.avisos({ loja: l }).length };
  });
  rota('GET', '/api/pedidos/:id', LOJA, ({ p, u }) => { pedidoDaLoja(p.id, u); return P.ficha(p.id); });
  // pedido que a loja recebe por telefone ou WhatsApp e entrega com o motoboy dela (canal próprio desde 10/12)
  rota('POST', '/api/pedidos', LOJA, ({ d, u }) => {
    if (d.conversa) conversaDaLoja(Number(d.conversa), u);
    const r = P.chegar({ ...d, canal: 'zap', ref: null, loja: lojaObrig(u, d.loja) }, u.login);
    if (d.conversa) A.anotar(Number(d.conversa), `Pedido ${r.ref} lançado por ${u.nome}: ${(r.total_cent / 100).toFixed(2).replace('.', ',')} reais`);
    return r;
  }, 'Lançou pedido do WhatsApp ou telefone', ({ o }) => `Pedido ${o.ref}`);
  rota('POST', '/api/pedidos/:id/aceitar', LOJA, ({ p, d, u }) => { pedidoDaLoja(p.id, u); return P.aceitar(p.id, u.login, d); }, 'Aceitou pedido', ({ p }) => `Pedido #${p.id}`);
  rota('POST', '/api/pedidos/:id/avancar', LOJA, ({ p, d, u }) => { pedidoDaLoja(p.id, u); return P.avancar(p.id, d, u.login); }, 'Mudou pedido de etapa', ({ p, d }) => `Pedido #${p.id}: ${d.para}`);
  rota('POST', '/api/pedidos/:id/recusar', LOJA, ({ p, d, u }) => { pedidoDaLoja(p.id, u); return P.recusar(p.id, d, u.login); }, 'Recusou ou cancelou pedido');

  // Na demonstração: pedidos inventados chegam pelo mesmo caminho que o conector do Zé e o do iFood vão usar.
  const SIM = { ligada: false, proxima: 0 };
  const NOMES_SIM = ['Ana Paula', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Fábio', 'Gabriela', 'Henrique', 'Isabela', 'João Pedro', 'Juliana', 'Leandro', 'Mariana', 'Mateus', 'Natália', 'Rafael', 'Renata', 'Thiago', 'Vanessa', 'Wesley', 'Camila', 'Felipe'];
  const RUAS_SIM = ['Rua Bahia', 'Rua Goiás', 'Rua Pernambuco', 'Rua Rio de Janeiro', 'Rua São Paulo', 'Rua Espírito Santo', 'Rua Paraná', 'Rua Santa Catarina', 'Rua Sergipe', 'Rua Amazonas'];
  const OBS_SIM = ['Bem gelada, por favor', 'Interfone estragado, ligar quando chegar', 'Casa de muro verde', 'Pode deixar com o porteiro', 'Mandar copo', null, null, null, null, null];
  const sorte = (xs) => xs[Math.floor(Math.random() * xs.length)];
  function simular({ canal, loja, aceito } = {}) {
    const ls = G.lojas(), l = loja ? G.loja(loja) : sorte(ls);
    const c = canal === 'balcao' ? 'zap' : CANAIS[canal] && canal !== 'balcao' ? canal : (() => { const r = Math.random(); return r < 0.5 ? 'ze' : r < 0.8 ? 'ifood' : 'zap'; })();
    const bs = bairrosDa(l.cidade), km = (x) => Math.hypot((x.lat - l.lat) * 111, (x.lon - l.lon) * 104);
    // loja sem ponto no mapa ou cidade sem lista de bairros: o pedido chega sem bairro
    const bb = l.lat == null || !bs.length ? null : sorte([...bs].sort((x, z) => km(x) - km(z)).slice(0, 8));
    const temVal = (p) => b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', l.id, p.id, G.hoje()).q;
    const ps = G.produtos().filter((p) => ['Cerveja', 'Gelo e carvão', 'Refrigerante', 'Petisco', 'Energético', 'Água'].includes(p.categoria) && temVal(p) > 30);
    const n = 1 + Math.floor(Math.random() * 3), escolhidos = [];
    while (escolhidos.length < n && escolhidos.length < ps.length) { const p = sorte(ps); if (!escolhidos.includes(p)) escolhidos.push(p); }
    // de vez em quando um item que a loja não tem, para mostrar o aviso de falta antes de aceitar
    if (Math.random() < 0.1) { const sem = G.produtos().find((p) => temVal(p) === 0); if (sem) escolhidos.push(sem); }
    const itens = escolhidos.map((p) => {
      const qtd = p.categoria === 'Cerveja' && p.fardo === 12 ? (Math.random() < 0.5 ? 12 : 6) : p.categoria === 'Cerveja' ? 6 : 1 + Math.floor(Math.random() * 2);
      // no Zé o produto vem pelo código dele e com o preço do Zé
      if (c === 'ze') { const z = b.um('select * from ze_codigos where produto_id = ? and ativo = 1 order by promo, id limit 1', p.id); if (z) return { codigo: z.codigo, nome: p.nome, qtd, preco_cent: z.preco_cent || G.precoAgora(p, l.id).preco, promo: !!z.promo }; }
      return { sku: p.sku, qtd };
    });
    if (c === 'ze' && Math.random() < 0.06) itens.push({ codigo: 'ZE' + String(Date.now()).slice(-6), nome: 'Produto novo no Zé (código sem ligação)', qtd: 1, preco_cent: 990 });
    const total = itens.reduce((s2, i) => { if (i.preco_cent) return s2 + i.preco_cent * i.qtd; const p = G.produtos().find((x) => x.sku === i.sku); return s2 + G.precoAgora(p, l.id).preco * i.qtd; }, 0);
    const pg = c === 'zap' ? sorte(['dinheiro', 'pix', 'debito', 'credito']) : Math.random() < 0.8 ? 'online' : 'dinheiro';
    const troco = pg === 'dinheiro' && Math.random() < 0.7 ? Math.ceil(total / 5000) * 50 + (Math.random() < 0.5 ? 50 : 0) : null;
    const nomeC = `${sorte(NOMES_SIM)} ${String.fromCharCode(65 + Math.floor(Math.random() * 20))}.`;
    const ref = c === 'ze' ? 'ZE-' + Date.now().toString().slice(-7) : c === 'ifood' ? 'IF-' + Date.now().toString().slice(-6) : null;
    // pedido do Zé aceito no Seu Zé: chega aceito e fatura sozinho
    const aceitoNoApp = c === 'ze' && P.aceite().ze === 'seu_ze' && (aceito ?? Math.random() < 0.5);
    return P.chegar({ canal: c, ref, loja: l.id, cliente: nomeC, fone: '3799' + String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7),
      endereco: `${sorte(RUAS_SIM)}, ${10 + Math.floor(Math.random() * 990)}`, bairro: bb?.nome ?? null, lat: bb ? bb.lat + (Math.random() - 0.5) * 0.004 : null, lon: bb ? bb.lon + (Math.random() - 0.5) * 0.004 : null,
      pagamento: pg, troco, obs: sorte(OBS_SIM), itens, aceito: aceitoNoApp }, 'demonstração');
  }
  if (demo) setInterval(() => { if (!SIM.ligada || Date.now() < SIM.proxima) return; try { simular(); } catch {} SIM.proxima = Date.now() + (40 + Math.random() * 50) * 1000; }, 3000);
  rota('POST', '/api/integracoes/simular', LOJA, ({ d, u }) => {
    if (!demo) throw new Erro('Só na demonstração.', 403);
    return simular({ canal: d.canal, loja: lojaObrig(u, d.loja), aceito: d.aceito });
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
  const conversaDaLoja = (id, u) => { const c = A.conversa(id); if (!veTodas(u) && c.loja_id && c.loja_id !== u.loja_id) throw new Erro('Conversa de outra loja.', 403); return c; };
  const movimento = (lojaId) => { const m = b.config('movimento_lojas', {})[lojaId]; return m && m.ligado && m.dia === G.hoje() ? m : { ligado: false, minutos: GE.atendCfg().movimentoAlto.minutos }; };
  rota('GET', '/api/atendimento', LOJA, ({ s, u }) => { const l = lojaDe(u, s.get('loja')); return { ...A.listar({ loja: l, equipe: !veTodas(u), busca: s.get('busca'), filtro: s.get('filtro') }), demo, movimento: l ? movimento(l) : null }; });
  rota('GET', '/api/atendimento/:id', LOJA, ({ p, u }) => { conversaDaLoja(p.id, u); return A.abrir(p.id); });
  rota('POST', '/api/atendimento/:id/lida', LOJA, async ({ p, u }) => { conversaDaLoja(p.id, u); const x = A.lida(p.id); await Z.marcarLida(x.conversa, x.lista); return { ok: true }; });
  rota('POST', '/api/atendimento/:id/enviar', LOJA, async ({ p, d, u }) => {
    const c = conversaDaLoja(p.id, u), txt = String(d.texto || '').trim().slice(0, 4000);
    if (!txt) throw new Erro('Escreva a mensagem.');
    await lerAntes(c);
    const e = await Z.enviarTexto(c, txt);
    return { ok: true, msg: A.nossa(c.id, { wa: e.wa, tipo: 'texto', txt }, u.nome), para: c.nome };
  }, 'Mandou mensagem no WhatsApp', ({ d, o }) => `Para ${o.para}: ${String(d.texto || '').slice(0, 160)}`);
  // foto, vídeo, documento ou áudio gravado na tela: vem em base64 (até uns 25 MB)
  rota('POST', '/api/atendimento/:id/arquivo', LOJA, async ({ p, d, u }) => {
    const c = conversaDaLoja(p.id, u), tipo = String(d.tipo || ''), mime = String(d.mime || '').split(';')[0].trim().toLowerCase(), b64 = String(d.b64 || '').replace(/^data:[^,]+,/, '');
    if (!['foto', 'video', 'audio', 'doc'].includes(tipo)) throw new Erro('Tipo de arquivo desconhecido.');
    if (!b64) throw new Erro('Arquivo vazio.');
    if (tipo === 'foto' && !mime.startsWith('image/')) throw new Erro('Isso não é uma foto.');
    const nomeArq = String(d.nome || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 120), legenda = String(d.legenda || '').slice(0, 1000);
    await lerAntes(c);
    const e = await Z.enviarArquivo(c, { tipo, mime, b64, nome: nomeArq, legenda });
    return { ok: true, msg: A.nossa(c.id, { wa: e.wa, tipo, txt: tipo === 'audio' ? null : legenda, midia: e.midia, nome_arq: tipo === 'doc' ? nomeArq || 'arquivo' : null }, u.nome), para: c.nome };
  }, 'Mandou arquivo no WhatsApp', ({ d, o }) => `Para ${o.para}: ${d.tipo}${d.legenda ? ', ' + String(d.legenda).slice(0, 120) : ''}`);
  rota('POST', '/api/atendimento/msg/:id/editar', LOJA, async ({ p, d, u }) => {
    const txt = String(d.texto || '').trim().slice(0, 4000); if (!txt) throw new Erro('Escreva o texto.');
    const { m, c } = A.msgNossa(p.id, 'editar'); conversaDaLoja(c.id, u);
    await Z.editar(c, m, txt); return { ok: true, msg: A.editada(m.id, txt) };
  }, 'Editou mensagem no WhatsApp');
  rota('POST', '/api/atendimento/msg/:id/apagar', LOJA, async ({ p, u }) => {
    const { m, c } = A.msgNossa(p.id, 'apagar'); conversaDaLoja(c.id, u);
    await Z.apagar(c, m); return { ok: true, msg: A.apagada(m.id, u.nome) };
  }, 'Apagou mensagem no WhatsApp');
  rota('POST', '/api/atendimento/:id/resolver', LOJA, ({ p, d, u }) => { conversaDaLoja(p.id, u); return A.resolver(p.id, u.nome, !!d.reabrir); });
  rota('POST', '/api/atendimento/:id/nome', LOJA, ({ p, d, u }) => { conversaDaLoja(p.id, u); return A.renomear(p.id, d.nome); });
  rota('POST', '/api/atendimento/:id/loja', 'dono', ({ p, d }) => A.mudarLoja(p.id, d.loja));
  // movimento alto: a loja liga e o cliente que escrever recebe o aviso de demora (vale até o fim do dia)
  rota('POST', '/api/atendimento/movimento', LOJA, ({ d, u }) => {
    const l = lojaObrig(u, d.loja); if (!l) throw new Erro('Escolha a loja.');
    const todos = b.config('movimento_lojas', {});
    todos[l] = { ligado: sim(d.ligado), minutos: inteiro(d.minutos ?? GE.atendCfg().movimentoAlto.minutos, 10, 240, 'Tempo de entrega: de 10 a 240 minutos.'), dia: G.hoje(), por: u.nome };
    b.gravarConfig('movimento_lojas', todos); return movimento(l);
  }, 'Mudou o aviso de movimento alto', ({ d }) => (sim(d.ligado) ? `Ligou: ${d.minutos} min` : 'Desligou'));
  rota('GET', '/api/whatsapp/estado', LOJA, async () => ({ numeros: await Z.estado(), demo, configurado: demo || !!Z.cfg?.() }));
  rota('POST', '/api/whatsapp/conectar', 'dono', ({ d }) => Z.conectar(String(d.instancia || '')), 'Conectou número do WhatsApp');
  rota('POST', '/api/whatsapp/desconectar', 'dono', ({ d }) => Z.desconectar(String(d.instancia || '')), 'Desconectou número do WhatsApp');
  rota('POST', '/api/whatsapp/simular', LOJA, ({ d, u }) => {
    if (!demo) throw new Erro('Só na demonstração.', 403);
    return Z.chegar({ loja: lojaDe(u, d.loja) || d.loja || null, conversa: d.conversa ? conversaDaLoja(Number(d.conversa), u).id : null });
  });

  /* ---------- mensagens que o Giro manda sozinho ---------- */
  const enviado = (ch) => !!b.um('select 1 x from envios where chave = ?', ch);
  const marcar = (ch, tipo, ok = 1, obs = null) => b.faz('insert into envios (chave, tipo, em, ok, obs) values (?, ?, ?, ?, ?) on conflict (chave) do update set ok = excluded.ok, obs = excluded.obs', ch, tipo, G.t(), ok, obs);
  // notas que chegam no e-mail: o Giro guarda quais e-mails já leu e não mexe na caixa de ninguém
  const lerEmail = () => buscarXmlEmail(DADOS, (xml) => GE.receberXml(xml, 'email'), { visto: enviado, marcar: (k) => marcar(k, 'email'), agora: G.agora() });
  const instanciaDa = (lojaId) => (demo ? 'giro-loja-' + lojaId : Object.entries(Z.cfg?.()?.instancias || {}).find(([, v]) => Number(v) === Number(lojaId))?.[0]);
  const SISTEMA = { login: 'sistema', nome: 'Giro (automática)', papel: null };
  async function enviarPara(f, lojaId, txt, nomeC, anexo) {
    const fn = limparFone(f); if (!fn) throw new Erro('Telefone inválido.');
    const inst = instanciaDa(lojaId); if (!inst) throw new Erro('O WhatsApp dessa loja não está ligado ao Giro.', 503);
    const { c } = A.conversaDe({ instancia: inst, jid: '55' + fn + '@s.whatsapp.net', fone: fn, perfil: nomeC, loja: lojaId });
    const conv = A.conversa(c.id);
    const e = await Z.enviarTexto(conv, txt);
    A.nossa(conv.id, { wa: e.wa, tipo: 'texto', txt }, SISTEMA.nome);
    if (anexo) { const e2 = await Z.enviarArquivo(conv, { tipo: 'doc', mime: anexo.mime, b64: anexo.b64, nome: anexo.nome, legenda: '' }); A.nossa(conv.id, { wa: e2.wa, tipo: 'doc', txt: null, midia: e2.midia, nome_arq: anexo.nome }, SISTEMA.nome); }
    return conv;
  }
  const b64utf8 = (s2) => { const by = new TextEncoder().encode(s2); let bin = ''; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(bin); };
  // primeira mensagem do dia de cada cliente: boas-vindas e, se a loja ligou, o aviso de movimento alto
  async function automatica(cid) {
    const cfg = GE.atendCfg(), c = A.conversa(cid), dia = G.hoje(), partes = [];
    if (!c.loja_id) return;
    const equipeFalou = b.um("select 1 x from mensagens where conversa_id = ? and de = 'nos' and em >= ?", cid, diaDe(G.agora()) + ' 00:00:00');
    const chBv = `bv:${cid}:${dia}`, chMa = `ma:${cid}:${dia}`, mov = movimento(c.loja_id);
    if (cfg.boasVindas.ligada && !equipeFalou && !enviado(chBv)) partes.push([chBv, cfg.boasVindas.texto]);
    if (mov.ligado && !enviado(chMa)) partes.push([chMa, cfg.movimentoAlto.texto.replaceAll('{minutos}', String(mov.minutos))]);
    if (!partes.length) return;
    for (const [ch] of partes) marcar(ch, 'automatica');
    const txt = partes.map((x) => x[1]).join('\n\n').replaceAll('{loja}', c.loja || 'loja');
    try {
      const e = await Z.enviarTexto(c, txt);
      A.nossa(c.id, { wa: e.wa, tipo: 'texto', txt }, SISTEMA.nome);
      GE.registrar(SISTEMA, 'Mensagem automática no WhatsApp', `Para ${c.nome}: ${txt.slice(0, 120)}`, c.loja_id);
    } catch (e) { for (const [ch] of partes) marcar(ch, 'automatica', 0, String(e.message || e).slice(0, 120)); logErro('mensagem automática', e.message || e); }
  }
  const receber0 = A.receber;
  A.receber = (m, o) => { const r = receber0(m, o); if (r && !r.repetida && r.conversa_id && m.de === 'cli') Promise.resolve().then(() => automatica(r.conversa_id)).catch((e) => logErro('automática', e)); return r; };
  async function aniversarios() {
    const cfg = GE.atendCfg().aniversario; if (!cfg.ligado || G.agora().getHours() < cfg.hora) return 0;
    let n = 0;
    for (const c of GE.aniversariantes()) {
      const ch = `aniv:${c.id}:${G.hoje()}`; if (enviado(ch) || !c.fone) continue;
      marcar(ch, 'aniversario');
      const lojaId = c.loja_id || G.lojas()[0].id, primeiro = String(c.nome || '').trim().split(/\s+/)[0] || '';
      const txt = cfg.texto.replaceAll('{nome}', primeiro).replaceAll('{loja}', G.loja(lojaId).nome).replace(/\s+,/g, ',').replace(/,\s*!/g, '!');
      try { await enviarPara(c.fone, lojaId, txt, c.nome); n++; GE.registrar(SISTEMA, 'Mensagem de aniversário', `Para ${c.nome}`, lojaId); }
      catch (e) { marcar(ch, 'aniversario', 0, String(e.message || e).slice(0, 120)); }
    }
    return n;
  }
  // relatório do contador: texto e planilha pelo WhatsApp da primeira loja (todo dia ou toda segunda, na hora escolhida)
  async function enviarContador(agoraMesmo = false) {
    const cfg = GE.contadorCfg();
    if (!agoraMesmo && (cfg.quando === 'desligado' || !cfg.fone || G.agora().getHours() < cfg.hora || (cfg.quando === 'semanal' && G.agora().getDay() !== 1))) return { ok: true, nada: true };
    if (!cfg.fone) throw new Erro('Coloque o WhatsApp do contador nos ajustes.');
    const [de, ate] = GE.periodoContador(agoraMesmo && cfg.quando === 'desligado' ? 'diario' : cfg.quando), ch = `cont:${de}:${ate}`;
    if (!agoraMesmo && enviado(ch)) return { ok: true, nada: true };
    marcar(ch, 'contador');
    const x = GE.contabil({ de, ate });
    try {
      await enviarPara(cfg.fone, G.lojas()[0].id, GE.textoContabil(x), cfg.nome || 'Contador', { mime: 'text/csv', b64: b64utf8(GE.csvContabil(x)), nome: `vendas-${de}-a-${ate}.csv` });
      if (!agoraMesmo) GE.registrar(SISTEMA, 'Mandou o relatório ao contador', `${de} a ${ate}`);
      return { ok: true, de, ate };
    } catch (e) { marcar(ch, 'contador', 0, String(e.message || e).slice(0, 120)); throw e; }
  }
  let ultimoEmail = 0;
  async function tarefas() {
    try { P.expirar(); } catch (e) { logErro('expirar', e); }
    try { GE.fotografarIndicadores(); } catch (e) { logErro('indicadores', e); }
    try { await aniversarios(); } catch (e) { logErro('aniversário', e); }
    try { await enviarContador(false); } catch (e) { logErro('contador', e.message || e); }
    if (Date.now() - ultimoEmail > 10 * 60e3) { ultimoEmail = Date.now(); try { await lerEmail(); } catch (e) { logErro('e-mail das notas', e.message || e); } }
  }
  setInterval(() => { tarefas(); }, 60e3);

  /* ---------- cadastros ---------- */
  rota('GET', '/api/cadastros', 'dono', () => ({ produtos: C.produtos(), usuarios: C.usuarios(), entregadores: C.entregadores(), lojas: C.lojas(), fornecedores: GE.fornecedores(), papeis: PAPEIS, sobrePapel: SOBRE_PAPEL }));
  rota('POST', '/api/cadastros/produto', 'dono', ({ d, u }) => C.salvarProduto(d, u.login), 'Salvou produto', ({ d }) => String(d.nome || '').slice(0, 80));
  rota('POST', '/api/cadastros/codigos', 'dono', ({ d }) => C.gerarCodigos(d.ids), 'Criou códigos de barras internos');
  rota('POST', '/api/cadastros/usuario', 'dono', ({ d, u }) => C.salvarUsuario(d, u), 'Salvou acesso da equipe', ({ d }) => `${String(d.nome || '').slice(0, 60)} (${PAPEIS[d.papel] || d.papel})`);
  rota('POST', '/api/cadastros/usuario/:id/senha', 'dono', ({ p, d }) => C.trocarSenha(p.id, d.senha), 'Trocou senha de alguém da equipe', ({ p }) => `Pessoa #${p.id}`);
  rota('POST', '/api/cadastros/entregador', 'dono', ({ d }) => C.salvarEntregador(d), 'Salvou entregador');
  rota('POST', '/api/cadastros/loja', 'dono', ({ d }) => C.salvarLoja(d), 'Salvou loja');
  rota('POST', '/api/cadastros/loja/achar', 'dono', ({ d }) => acharEndereco(String(d.endereco || '').slice(0, 140), String(d.cidade || '').slice(0, 40)));
  rota('GET', '/api/etiquetas', GERE, () => G.produtos().map((p) => ({ id: p.id, nome: p.nome, sku: p.sku, ean: p.ean, preco_cent: p.preco_cent, categoria: p.categoria })));
  rota('POST', '/api/minha-senha', 'todos', async ({ d, u }) => {
    if (u.como) throw new Erro('No Ver como não dá para trocar a senha de outra pessoa. Volte para o dono.', 403);
    const x = b.um('select senha from usuarios where id = ?', u.id);
    if (!(await senhaConfere(d.atual, x.senha))) throw new Erro('A senha atual não confere.', 400);
    C.trocarSenha(u.id, d.nova);
    return { ok: true };
  }, 'Trocou a própria senha', () => null);
  rota('POST', '/api/tema', 'dono', ({ d }) => { if (!TEMAS.includes(d.tema)) throw new Erro('Cor inválida.'); b.gravarConfig('tema', d.tema); return { tema: d.tema }; });
  rota('POST', '/api/aceite', 'dono', ({ d }) => { if (!['seu_ze', 'giro'].includes(d.ze)) throw new Erro('Escolha onde aceitar.'); b.gravarConfig('aceite', { ...b.config('aceite', {}), ze: d.ze }); return { ok: true }; }, 'Mudou onde aceitar o Zé');
  rota('GET', '/api/relatorio', CONT, ({ s }) => G.relatorio(s.get('tipo') || 'mes', s.get('loja')));
  rota('GET', '/api/relatorio.csv', CONT, ({ s, r }) => {
    const x = G.relatorio(s.get('tipo') || 'mes', s.get('loja')), reais = (c) => (c / 100).toFixed(2).replace('.', ',');
    const L = [['Produto', 'Unidades', 'Venda (R$)', 'Margem (R$)'], ...x.top.map((t) => [t.nome, t.qtd, reais(t.total), reais(t.margem)])];
    r.setHeader('Content-Disposition', `attachment; filename="giro-${x.tipo}-${x.de.slice(0, 10)}.csv"`);
    return { csv: '﻿' + L.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n') };
  });


  return { R, quem, soDono, Erro, executar };
}
