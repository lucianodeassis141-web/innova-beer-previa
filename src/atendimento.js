// Atendimento pelo WhatsApp (ideia da M7, reescrita para o Giro). Cada número de loja é uma instância da Evolution API;
// cada contato vira uma conversa, ligada ao cliente do Giro pelo telefone. Foto, figurinha, vídeo, documento, localização
// e áudio (com a transcrição) chegam e ficam guardados. Este arquivo é puro: roda no servidor e na prévia do navegador.
// O que fala com a Evolution está em whatsapp.js; na demonstração, o zapDemo daqui faz o papel do WhatsApp.
import { Erro, iso, fone as limparFone, somarDias } from './giro.js';

export const numeroDe = (jid) => String(jid || '').split('@')[0].split(':')[0];
const CAMPO = { imageMessage: 'foto', stickerMessage: 'figurinha', videoMessage: 'video', ptvMessage: 'video', audioMessage: 'audio', documentMessage: 'doc' };
export const desembrulhar = (x = {}) => x.documentWithCaptionMessage?.message || x.viewOnceMessage?.message || x.viewOnceMessageV2?.message || x.ephemeralMessage?.message || x;
export const NOME_TIPO = { texto: 'Mensagem', foto: 'Foto', figurinha: 'Figurinha', video: 'Vídeo', audio: 'Áudio', doc: 'Documento', local: 'Localização' };

export function midiaDe(m) {
  const x = desembrulhar(m?.message || {});
  const k = Object.keys(CAMPO).find((c) => x[c]); if (!k) return null;
  return { tipo: CAMPO[k], nome: x[k].fileName || null, mime: String(x[k].mimetype || '').split(';')[0] || null, legenda: x[k].caption || '', base64: m?.message?.base64 || null };
}
export function textoDe(m) {
  const x = desembrulhar(m?.message || {});
  if (x.conversation) return x.conversation;
  if (x.extendedTextMessage?.text) return x.extendedTextMessage.text;
  if (x.locationMessage) return `${x.locationMessage.degreesLatitude},${x.locationMessage.degreesLongitude}`;
  if (x.contactMessage) return 'Contato: ' + (x.contactMessage.displayName || '');
  return null; // reação, chave cifrada e o resto não viram mensagem
}

// O que a Evolution manda no webhook vira uma lista simples. Grupo, status e canal ficam de fora.
// Edição e apagada feitas no celular mudam a mensagem que já existe (não viram mensagem nova).
export function lerWebhook(corpo) {
  const ev = String(corpo?.event || '').toLowerCase().replace(/_/g, '.');
  const instancia = String(corpo?.instance || '');
  if (ev === 'connection.update') return { instancia, conexao: corpo?.data?.state || null, msgs: [] };
  if (ev !== 'messages.upsert') return { instancia, msgs: [] };
  const lista = Array.isArray(corpo.data) ? corpo.data : [corpo.data];
  const msgs = [];
  for (const m of lista) {
    if (!m?.key?.id) continue;
    const rj = String(m.key.remoteJid || '');
    if (rj.endsWith('@g.us')) continue;
    const alt = [m.key.remoteJidAlt, m.key.senderPn].find((x) => String(x || '').endsWith('@s.whatsapp.net'));
    const jid = alt || rj;
    if (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@lid')) continue;
    const de = m.key.fromMe ? 'nos' : 'cli';
    const em = iso(new Date((Number(m.messageTimestamp) || Date.now() / 1000) * 1000));
    const x = desembrulhar(m.message || {});
    const pm = x.protocolMessage || x.editedMessage?.message?.protocolMessage;
    if (pm?.key?.id) {
      if (pm.type === 'REVOKE' || pm.type === 0) msgs.push({ mudanca: 'apagar', alvo: pm.key.id, jid, de, em });
      else if (pm.editedMessage) msgs.push({ mudanca: 'editar', alvo: pm.key.id, txt: pm.editedMessage.conversation || pm.editedMessage.extendedTextMessage?.text || '', jid, de, em });
      continue;
    }
    const md = midiaDe(m);
    const txt = md ? md.legenda : textoDe(m);
    if (!md && !txt) continue;
    msgs.push({ jid, rj, fone: jid.endsWith('@s.whatsapp.net') ? numeroDe(jid) : null, perfil: de === 'cli' ? m.pushName || null : null, de, wa: m.key.id, em,
      tipo: md ? md.tipo : x.locationMessage ? 'local' : 'texto', txt: txt || '', md });
  }
  return { instancia, msgs };
}

export const nomeBom = (n) => { n = String(n || '').trim(); return n.length > 1 && !/^[\d\s()+.\-]*$/.test(n) && n !== 'Contato do WhatsApp'; };
export const foneBonito = (f) => (f && f.length === 11 ? `(${f.slice(0, 2)}) ${f.slice(2, 7)}-${f.slice(7)}` : f || '');
export const resumoMsg = (m) => (m.apagada_em ? 'Mensagem apagada' : m.tipo === 'texto' ? m.txt || '' : m.tipo === 'local' ? 'Localização' : NOME_TIPO[m.tipo] + (m.txt ? ': ' + m.txt : m.transcricao ? ': ' + m.transcricao : ''));

export function criarAtendimento(b, G) {
  const t = () => G.t();
  const conversa = (id) => { const c = b.um('select c.*, l.nome loja from conversas c left join lojas l on l.id = c.loja_id where c.id = ?', Number(id)); if (!c) throw new Erro('Conversa não encontrada.', 404); return c; };

  // acha ou cria a conversa do contato naquele número de loja; liga ao cliente do Giro pelo telefone
  function conversaDe({ instancia, jid, fone, perfil, loja }) {
    const f0 = fone ? limparFone(fone) : '';
    // o mesmo contato pode vir com o número escrito de outro jeito (sem o 9, ou @lid): junta pelo telefone
    const c = b.um('select * from conversas where instancia = ? and jid = ?', instancia, jid) || (f0 ? b.um('select * from conversas where instancia = ? and fone = ? order by id limit 1', instancia, f0) : null);
    if (c) {
      if (perfil && c.nome_auto && nomeBom(perfil) && c.nome !== perfil.trim() && !c.cliente_id) b.faz('update conversas set nome = ? where id = ?', perfil.trim(), c.id);
      return { c, nova: false };
    }
    const f = f0;
    const cli = f ? b.um('select id, nome from clientes where fone = ?', f) : null;
    const nome = cli && nomeBom(cli.nome) ? cli.nome : nomeBom(perfil) ? String(perfil).trim() : foneBonito(f) || 'Contato do WhatsApp';
    const id = Number(b.faz(`insert into conversas (instancia, jid, fone, nome, nome_auto, loja_id, cliente_id, ultima_em, criada_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      instancia, jid, f || null, nome, cli ? 0 : 1, loja ?? null, cli?.id ?? null, t(), t()).lastInsertRowid);
    return { c: b.um('select * from conversas where id = ?', id), nova: true };
  }
  const tocar = (cid, m) => b.faz(`update conversas set ultima_em = ?, ultima_txt = ?, nao_lidas = nao_lidas + ?, status = case when ? = 'cli' then 'aberta' else status end where id = ?`,
    m.em, resumoMsg(m).slice(0, 120), m.de === 'cli' ? 1 : 0, m.de, cid);

  // mensagem que chegou (ou que saiu pelo celular da loja): guarda uma vez só
  function receber(m, { instancia, loja }) {
    return b.tx(() => {
      if (m.wa && b.um('select id from mensagens where wa = ?', m.wa)) return { repetida: true };
      const { c, nova } = conversaDe({ instancia, jid: m.jid, fone: m.fone, perfil: m.perfil, loja });
      const em = m.em || t();
      const id = Number(b.faz(`insert into mensagens (conversa_id, wa, de, tipo, txt, midia, nome_arq, transcricao, por, em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        c.id, m.wa || null, m.de, m.tipo || 'texto', m.txt || null, m.midia || null, m.nome_arq || null, m.transcricao || null, m.de === 'nos' ? m.por || 'Celular da loja' : null, em).lastInsertRowid);
      tocar(c.id, { ...m, em });
      return { conversa_id: c.id, msg_id: id, nova, jid: c.jid };
    });
  }
  // o que saiu pela tela do Giro
  function nossa(cid, m, por) {
    const c = conversa(cid);
    return b.tx(() => {
      const id = Number(b.faz(`insert into mensagens (conversa_id, wa, de, tipo, txt, midia, nome_arq, por, em) values (?, ?, 'nos', ?, ?, ?, ?, ?, ?)`,
        c.id, m.wa || null, m.tipo || 'texto', m.txt || null, m.midia || null, m.nome_arq || null, por, t()).lastInsertRowid);
      b.faz('update conversas set atendente = coalesce(atendente, ?) where id = ?', por, c.id);
      tocar(c.id, { ...m, de: 'nos', em: t() });
      return msg(id);
    });
  }
  // nota do sistema dentro da conversa (pedido lançado, resolvida). Não vai para o cliente.
  const anotar = (cid, txt) => b.faz(`insert into mensagens (conversa_id, de, tipo, txt, por, em) values (?, 'sis', 'texto', ?, 'Giro', ?)`, Number(cid), txt, t());
  const msg = (id) => b.um('select * from mensagens where id = ?', Number(id));
  const transcrito = (id, texto) => { if (texto) b.faz('update mensagens set transcricao = ? where id = ?', String(texto).slice(0, 2000), Number(id)); };

  function listar({ loja, equipe, busca, filtro } = {}) {
    const w = [], p = [];
    if (loja) { w.push(equipe ? '(c.loja_id = ? or c.loja_id is null)' : 'c.loja_id = ?'); p.push(Number(loja)); }
    const q = String(busca || '').trim();
    if (q) { const dig = q.replace(/\D/g, ''); w.push(`(c.nome like ? ${dig.length >= 3 ? 'or c.fone like ?' : ''} or exists (select 1 from mensagens m where m.conversa_id = c.id and (m.txt like ? or m.transcricao like ?)))`); p.push(`%${q}%`, ...(dig.length >= 3 ? [`%${dig}%`] : []), `%${q}%`, `%${q}%`); }
    if (filtro === 'nao_lidas') w.push('c.nao_lidas > 0');
    else if (filtro === 'abertas') w.push("c.status = 'aberta'");
    else if (filtro === 'resolvidas') w.push("c.status = 'resolvida'");
    const conversas = b.todos(`select c.id, c.nome, c.fone, c.foto, c.loja_id, l.nome loja, c.status, c.atendente, c.ultima_em, c.ultima_txt, c.nao_lidas, c.cliente_id,
      (select de from mensagens m where m.conversa_id = c.id and m.de <> 'sis' order by m.id desc limit 1) ultima_de
      from conversas c left join lojas l on l.id = c.loja_id ${w.length ? 'where ' + w.join(' and ') : ''} order by c.ultima_em desc, c.id desc limit 200`, ...p);
    return { conversas, naoLidas: contar({ loja, equipe }) };
  }
  const contar = ({ loja, equipe } = {}) => b.um(`select count(*) n from conversas where nao_lidas > 0 ${loja ? (equipe ? 'and (loja_id = ? or loja_id is null)' : 'and loja_id = ?') : ''}`, ...(loja ? [Number(loja)] : [])).n;

  // a conversa e o cartão do cliente: o que compra, quanto gasta, o que está em andamento
  function abrir(id) {
    const c = conversa(id);
    if (!c.cliente_id && c.fone) { const cli = b.um('select id from clientes where fone = ?', c.fone); if (cli) { b.faz('update conversas set cliente_id = ? where id = ?', cli.id, c.id); c.cliente_id = cli.id; } }
    const msgs = b.todos('select * from (select * from mensagens where conversa_id = ? order by id desc limit 300) order by id', c.id);
    let cliente = null;
    if (c.cliente_id) {
      const cli = b.um('select c.*, l.nome loja from clientes c left join lojas l on l.id = c.loja_id where c.id = ?', c.cliente_id);
      const desde = iso(somarDias(G.agora(), -90));
      const tot = b.um('select count(*) n, coalesce(sum(total_cent), 0) gasto, max(criado_em) ultima from vendas where cliente_id = ? and cancelada_em is null and criado_em >= ?', c.cliente_id, desde);
      const sempre = b.um('select count(*) n, min(criado_em) primeira from vendas where cliente_id = ? and cancelada_em is null', c.cliente_id);
      const gosta = b.todos(`select p.nome, sum(i.qtd) qtd from venda_itens i join vendas v on v.id = i.venda_id join produtos p on p.id = i.produto_id
        where v.cliente_id = ? and v.cancelada_em is null group by p.id order by qtd desc limit 3`, c.cliente_id);
      const ultimas = b.todos(`select v.id, v.criado_em, v.total_cent, v.canal, l.nome loja from vendas v join lojas l on l.id = v.loja_id where v.cliente_id = ? and v.cancelada_em is null order by v.criado_em desc limit 4`, c.cliente_id)
        .map((v) => ({ ...v, itens: b.todos('select p.nome, i.qtd from venda_itens i join produtos p on p.id = i.produto_id where i.venda_id = ?', v.id) }));
      cliente = { id: cli.id, nome: cli.nome, fone: cli.fone, bairro: cli.bairro, loja: cli.loja, aceita_promo: cli.aceita_promo, desde: sempre.primeira, pedidos: sempre.n, pedidos90: tot.n, gasto90: tot.gasto, ultima: tot.ultima, gosta, ultimas };
    }
    const pedidos = c.fone ? b.todos(`select id, ref, status, total_cent, chegou_em from pedidos where cliente_fone = ? and status in ('novo','separando','pronto','saiu') order by id desc`, c.fone) : [];
    return { conversa: c, msgs, cliente, pedidos };
  }
  // abriu a conversa na tela: zera as não lidas e devolve as mensagens do cliente que o WhatsApp ainda não marcou
  function lida(id) {
    const c = conversa(id);
    const lista = c.nao_lidas ? b.todos("select wa from mensagens where conversa_id = ? and de = 'cli' and wa is not null order by id desc limit ?", c.id, Math.min(50, c.nao_lidas)).map((x) => x.wa) : [];
    b.faz('update conversas set nao_lidas = 0 where id = ?', c.id);
    return { conversa: c, lista };
  }
  function resolver(id, u, reabrir = false) {
    const c = conversa(id);
    b.faz('update conversas set status = ?, nao_lidas = 0 where id = ?', reabrir ? 'aberta' : 'resolvida', c.id);
    anotar(c.id, reabrir ? `Reaberta por ${u}` : `Resolvida por ${u}`);
    return { ok: true };
  }
  function renomear(id, nome) {
    const n = String(nome || '').trim().slice(0, 60); if (n.length < 2) throw new Erro('Escreva o nome.');
    const c = conversa(id);
    b.faz('update conversas set nome = ?, nome_auto = 0 where id = ?', n, c.id);
    if (c.cliente_id) b.faz('update clientes set nome = ? where id = ?', n, c.cliente_id);
    return { ok: true };
  }
  function mudarLoja(id, loja) { const c = conversa(id); const l = loja ? G.loja(loja) : null; b.faz('update conversas set loja_id = ? where id = ?', l?.id ?? null, c.id); return { ok: true }; }

  // editar e apagar: só mensagem nossa que saiu pelo WhatsApp. Nada some do banco: o texto antigo fica guardado.
  function msgNossa(id, acao) {
    const m = msg(id); if (!m) throw new Erro('Mensagem não encontrada.', 404);
    if (m.de !== 'nos' || !m.wa) throw new Erro('Só dá para mexer em mensagem enviada por nós.');
    if (m.apagada_em) throw new Erro('Essa mensagem já foi apagada.');
    const min = (Date.now() - new Date(m.em.replace(' ', 'T')).getTime()) / 60e3;
    if (acao === 'editar' && m.tipo !== 'texto') throw new Erro('Foto, áudio e arquivo não dá para editar.');
    if (acao === 'editar' && min > 15) throw new Erro('Passou de 15 minutos: o WhatsApp não deixa mais editar.');
    if (acao === 'apagar' && min > 48 * 60) throw new Erro('Passou de 2 dias: o WhatsApp não deixa mais apagar para todos.');
    return { m, c: conversa(m.conversa_id) };
  }
  const editada = (id, txt) => { b.faz('update mensagens set txt_antes = coalesce(txt_antes, txt), txt = ?, editada = 1 where id = ?', txt, Number(id)); return msg(id); };
  const apagada = (id, por) => { b.faz('update mensagens set apagada_por = ?, apagada_em = ? where id = ?', por, t(), Number(id)); return msg(id); };
  function mudanca(x) {
    const m = b.um('select id from mensagens where wa = ?', x.alvo); if (!m) return false;
    if (x.mudanca === 'apagar') apagada(m.id, x.de === 'nos' ? 'Celular da loja' : 'Cliente'); else if (x.txt) editada(m.id, x.txt);
    return true;
  }
  const foto = (id, f) => b.faz('update conversas set foto = ? where id = ?', f, Number(id));
  return { conversa, conversaDe, foto, receber, nossa, anotar, msg, transcrito, listar, contar, abrir, lida, resolver, renomear, mudarLoja, msgNossa, editada, apagada, mudanca };
}

/* ---------- demonstração: o WhatsApp de mentira ---------- */
// Arquivos de exemplo em web/demo-zap (foto, figurinha, áudio, vídeo e documento), para a tela mostrar cada tipo.
const MIDIA_DEMO = '/demo-zap/';
export const ROTEIROS_DEMO = [
  { tipo: 'texto', txt: 'Boa noite! Tem Heineken long neck gelada? Queria 12' },
  { tipo: 'audio', midia: 'audio-entrega.ogg', transcricao: 'Oi, boa tarde. Queria saber se vocês entregam lá no Brasília e quanto fica duas caixas de Brahma lata, bem gelada.' },
  { tipo: 'foto', midia: 'comprovante.png', txt: 'Paguei no Pix, segue o comprovante' },
  { tipo: 'figurinha', midia: 'figurinha.webp' },
  { tipo: 'doc', midia: 'lista-festa.pdf', nome_arq: 'lista-festa.pdf', txt: 'Segue a lista da festa de sábado. Consegue me passar o orçamento?' },
  { tipo: 'video', midia: 'video-caixa.mp4', txt: 'Olha como chegou a caixa, duas latas amassadas' },
  { tipo: 'local', txt: '-20.2891,-45.5402' },
  { tipo: 'texto', txt: 'Vocês têm carvão e gelo? Vou fazer um churrasco agora' },
  { tipo: 'audio', midia: 'audio-pedido.ogg', transcricao: 'Fala, beleza? Manda pra mim um fardo de Skol lata e dois sacos de gelo, por favor. Pago na entrega no cartão.' },
];
const RESPOSTAS_DEMO = [
  [/R\$|valor|total|fica/i, 'Fechado, pode mandar. Vai ser no Pix'],
  [/endere|onde|rua/i, 'Rua Bahia, 220, Centro. Casa de portão preto'],
  [/\?/, 'Isso mesmo'],
  [/./, 'Beleza, obrigado!'],
];
export function zapDemo(A, b, G, agendar = (fn, ms) => setTimeout(fn, ms)) {
  const fora = new Set();
  const inst = () => G.lojas().map((l) => ({ instancia: 'giro-loja-' + l.id, loja_id: l.id, loja: l.nome }));
  const wa = () => 'DEMO' + Math.random().toString(36).slice(2, 12).toUpperCase();
  const lojaDaInst = (i) => inst().find((x) => x.instancia === i)?.loja_id ?? null;
  function chegar({ loja, conversa, roteiro } = {}) {
    let jid, fone, perfil, l = loja;
    if (conversa) { const c = A.conversa(conversa); jid = c.jid; fone = c.fone; l = c.loja_id; }
    else {
      // na maioria das vezes um cliente que já compra (o cartão mostra o histórico); às vezes um número novo
      const cli = Math.random() < 0.7 ? b.um(`select nome, fone, loja_id from clientes where fone is not null ${l ? 'and loja_id = ' + Number(l) : ''} order by random() limit 1`) : null;
      if (cli) { fone = cli.fone; perfil = cli.nome; l = l || cli.loja_id; }
      else { fone = '3799' + String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7); perfil = ['Rafa', 'Gustavo Lima', 'Bia', 'Tiago Henrique', 'Dani'][Math.floor(Math.random() * 5)]; }
      jid = '55' + fone + '@s.whatsapp.net';
    }
    l = l || G.lojas()[Math.floor(Math.random() * G.lojas().length)].id;
    const r = roteiro || ROTEIROS_DEMO[Math.floor(Math.random() * ROTEIROS_DEMO.length)];
    const x = A.receber({ jid, fone, perfil, de: 'cli', wa: wa(), tipo: r.tipo, txt: r.txt || '', midia: r.midia ? MIDIA_DEMO + r.midia : null, nome_arq: r.nome_arq || null, transcricao: r.transcricao || null },
      { instancia: 'giro-loja-' + l, loja: l });
    return { ...x, loja: G.loja(l).nome, tipo: r.tipo };
  }
  // o cliente de mentira responde uns segundos depois, para a conversa andar
  const responder = (c, txt) => agendar(() => { try { const r = RESPOSTAS_DEMO.find(([re]) => re.test(txt || 'arquivo'))[1]; chegar({ conversa: c.id, roteiro: { tipo: 'texto', txt: r } }); } catch {} }, 3500 + Math.random() * 3000);
  return {
    demo: true,
    estado: () => inst().map((x) => ({ ...x, estado: fora.has(x.instancia) ? 'close' : 'open', numero: `(37) 9 9${String(800 + x.loja_id * 37).padStart(3, '0')}-${String(1000 + x.loja_id * 1234).slice(-4)}` })),
    conectar: (i) => { fora.delete(i); return { estado: 'open', demo: true }; },
    desconectar: (i) => { fora.add(i); return { ok: true }; },
    enviarTexto: (c, txt) => { if (fora.has(c.instancia)) throw new Erro('O WhatsApp desta loja está desconectado. Conecte em "Números".', 503); responder(c, txt); return { wa: wa() }; },
    enviarArquivo: (c, a) => {
      if (fora.has(c.instancia)) throw new Erro('O WhatsApp desta loja está desconectado. Conecte em "Números".', 503);
      if (a.b64.length > 7e6) throw new Error('Na demonstração o arquivo vai até 5 MB.');
      responder(c, a.legenda);
      return { wa: wa(), midia: `data:${a.mime};base64,${a.b64}` };
    },
    editar: () => ({ ok: true }), apagar: () => ({ ok: true }), marcarLida: () => true,
    chegar, lojaDaInst,
  };
}

// Conversas de exemplo para a demonstração abrir com o Atendimento já em uso.
export function semearAtendimento(b, G) {
  const A = criarAtendimento(b, G);
  const agora = G.agora(), min = (m) => iso(new Date(agora.getTime() - m * 60e3));
  const clis = b.todos("select c.id, c.nome, c.fone, c.loja_id from clientes c where c.fone is not null and exists (select 1 from vendas v where v.cliente_id = c.id) order by (select count(*) from vendas v where v.cliente_id = c.id) desc limit 12");
  const n = (i) => clis[i % clis.length];
  let k = 0; const w = () => 'SEED' + String(++k).padStart(6, '0');
  const conv = (c, loja, msgs, extra = {}) => {
    const jid = '55' + c.fone + '@s.whatsapp.net', instancia = 'giro-loja-' + loja;
    let cid = null;
    for (const [m, de, tipo, txt, x = {}] of msgs) {
      if (de === 'sis') { A.anotar(cid, txt); b.faz('update mensagens set em = ? where id = (select max(id) from mensagens)', min(m)); continue; }
      const r = A.receber({ jid, fone: c.fone, perfil: c.nome, de, wa: w(), tipo, txt, em: min(m), por: de === 'nos' ? x.por || 'Gestor' : null, midia: x.midia ? MIDIA_DEMO + x.midia : null, nome_arq: x.nome_arq || null, transcricao: x.transcricao || null }, { instancia, loja });
      cid = r.conversa_id;
    }
    b.faz("update conversas set nao_lidas = ?, status = ?, atendente = ? where id = ?", extra.nao_lidas ?? 0, extra.status || 'aberta', extra.atendente ?? null, cid);
    return cid;
  };
  if (!clis.length) return;
  conv(n(0), n(0).loja_id || 1, [
    [9, 'cli', 'audio', '', { midia: 'audio-pedido.ogg', transcricao: ROTEIROS_DEMO[8].transcricao }],
    [8, 'cli', 'texto', 'Rua Bahia, 220, Centro'],
  ], { nao_lidas: 2 });
  conv(n(1), n(1).loja_id || 1, [
    [52, 'cli', 'texto', 'Boa tarde, vocês têm Spaten 350 trincando?'],
    [50, 'nos', 'texto', 'Boa tarde! Temos sim, R$ 5,29 a lata. Quer quantas?', { por: 'Gestor Innova' }],
    [47, 'cli', 'texto', 'Manda 24 e um saco de gelo'],
    [46, 'nos', 'texto', 'Fechado. Fica R$ 141,95 com o gelo. Em 30 minutos está aí', { por: 'Gestor Innova' }],
    [45, 'sis', 'texto', 'Pedido lançado em Pedidos pelo Atendimento'],
    [12, 'cli', 'foto', 'Paguei no Pix, segue o comprovante', { midia: 'comprovante.png' }],
  ], { nao_lidas: 1, atendente: 'Gestor Innova' });
  conv(n(2), 2, [
    [130, 'cli', 'doc', 'Segue a lista da festa de sábado. Consegue me passar o orçamento?', { midia: 'lista-festa.pdf', nome_arq: 'lista-festa.pdf' }],
    [118, 'nos', 'texto', 'Consigo sim. Te mando o valor em seguida', { por: 'Gestor Lagoa' }],
  ], { atendente: 'Gestor Lagoa' });
  conv(n(3), 3, [
    [300, 'cli', 'video', 'Olha como chegou a caixa, duas latas amassadas', { midia: 'video-caixa.mp4' }],
    [290, 'nos', 'texto', 'Poxa, desculpa. Na próxima entrega o motoboy leva duas latas no lugar, sem custo', { por: 'Gestor Formiga' }],
    [288, 'cli', 'figurinha', '', { midia: 'figurinha.webp' }],
    [280, 'sis', 'texto', 'Resolvida por Gestor Formiga'],
  ], { status: 'resolvida', atendente: 'Gestor Formiga' });
  conv(n(4), n(4).loja_id || 1, [
    [3, 'cli', 'texto', 'Vocês têm carvão e gelo? Vou fazer um churrasco agora'],
  ], { nao_lidas: 1 });
  conv(n(5), 2, [
    [1500, 'cli', 'local', '-20.0759,-45.2742'],
    [1499, 'cli', 'texto', 'Estou aqui, dá pra entregar?'],
    [1490, 'nos', 'texto', 'Dá sim, chega em 40 minutos', { por: 'Gestor Lagoa' }],
  ], { status: 'resolvida', atendente: 'Gestor Lagoa' });
}
