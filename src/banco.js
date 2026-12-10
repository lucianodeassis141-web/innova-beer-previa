// Gerado por scripts/montar-previa.mjs. O banco do Giro no navegador (sql.js), mesma interface do banco.js.
const ESTRUTURA = `
create table if not exists lojas (id integer primary key, nome text not null, cidade text not null default '', endereco text not null default '', cnpj text not null default '', lat real, lon real, ativa integer not null default 1);
create table if not exists fornecedores (id integer primary key, nome text not null, cnpj text, fone text, contato text, obs text, ativo integer not null default 1);
create unique index if not exists fornecedores_cnpj on fornecedores(cnpj) where cnpj is not null;
create table if not exists produtos (
  id integer primary key, sku text not null unique, ean text unique, nome text not null, categoria text not null,
  unidade text not null default 'un', fardo integer not null default 1,
  unidade_compra text not null default 'un' check (unidade_compra in ('un','pacote','caixa','fardo','duzia')), fornecedor_id integer references fornecedores(id),
  preco_cent integer not null check (preco_cent >= 0), custo_cent integer not null check (custo_cent >= 0), validade integer not null default 1, ativo integer not null default 1,
  preco_desde text not null
);
create table if not exists custos (id integer primary key, produto_id integer not null references produtos(id), custo_cent integer not null, desde text not null, origem text not null);
create table if not exists precos (id integer primary key, produto_id integer not null references produtos(id), preco_cent integer not null, desde text not null, usuario text not null);
create table if not exists minimos (loja_id integer not null references lojas(id), produto_id integer not null references produtos(id), minimo integer not null default 0, primary key (loja_id, produto_id));
create table if not exists lotes (
  id integer primary key, loja_id integer not null references lojas(id), produto_id integer not null references produtos(id),
  validade text, qtd integer not null check (qtd >= 0), entrada_em text not null, origem text not null
);
create index if not exists lotes_lp on lotes(loja_id, produto_id, qtd);
create table if not exists clientes (
  id integer primary key, nome text not null, fone text not null unique, bairro text not null default '', endereco text, nascimento text, loja_id integer references lojas(id),
  aceita_promo integer not null default 1, lat real, lon real, criado_em text not null
);
create table if not exists vendas (
  id integer primary key, loja_id integer not null references lojas(id), canal text not null check (canal in ('balcao','zap','ze','ifood')),
  ref text, cliente_id integer references clientes(id), total_cent integer not null, custo_cent integer not null,
  taxa_cent integer not null default 0, pagamento text, bairro text, lat real, lon real, origem text not null default 'tela',
  usuario text not null, criado_em text not null, cancelada_em text, cancelada_por text
);
create unique index if not exists vendas_ref on vendas(canal, ref) where ref is not null;
create index if not exists vendas_dia on vendas(criado_em, loja_id);
create table if not exists venda_itens (
  venda_id integer not null references vendas(id), produto_id integer not null references produtos(id),
  qtd integer not null check (qtd > 0), preco_cent integer not null, custo_cent integer not null, promo_id integer
);
create index if not exists vi_prod on venda_itens(produto_id, venda_id);
create table if not exists venda_pagamentos (
  venda_id integer not null references vendas(id), forma text not null check (forma in ('dinheiro','pix','debito','credito','app','cashback')), valor_cent integer not null
);
create index if not exists vp_venda on venda_pagamentos(venda_id);
create table if not exists estornos (
  id integer primary key, venda_id integer not null references vendas(id), loja_id integer not null references lojas(id), canal text not null,
  tipo text not null check (tipo in ('cancelamento','devolucao')), valor_cent integer not null, custo_cent integer not null, forma text,
  itens text not null, motivo text not null, usuario text not null, criado_em text not null
);
create index if not exists estornos_dia on estornos(criado_em, loja_id);
create table if not exists consumos (ref text not null, lote_id integer not null references lotes(id), qtd integer not null);
create index if not exists consumos_ref on consumos(ref);
create table if not exists movimentos (
  id integer primary key, loja_id integer not null references lojas(id), produto_id integer not null references produtos(id),
  tipo text not null, qtd integer not null, custo_cent integer not null, motivo text, ref text, usuario text not null, criado_em text not null
);
create index if not exists mov_tipo on movimentos(tipo, criado_em);
create trigger if not exists mov_fixo_u before update on movimentos begin select raise(abort, 'movimento não muda'); end;
create trigger if not exists mov_fixo_d before delete on movimentos begin select raise(abort, 'movimento não se apaga'); end;
create table if not exists quebra_fotos (ref text primary key, mime text not null, b64 text not null, em text not null);
create table if not exists fornecedor_itens (
  fornecedor_id integer not null references fornecedores(id), codigo text not null, produto_id integer not null references produtos(id),
  fator integer not null default 1 check (fator between 1 and 1000), atualizado_em text not null, primary key (fornecedor_id, codigo)
);
create table if not exists ordens (
  id integer primary key, loja_id integer not null references lojas(id), fornecedor_id integer not null references fornecedores(id),
  status text not null default 'aberta' check (status in ('aberta','enviada','recebida','cancelada')), obs text, usuario text not null, criado_em text not null,
  enviada_em text, compra_id integer
);
create table if not exists ordem_itens (
  ordem_id integer not null references ordens(id), produto_id integer not null references produtos(id),
  qtd integer not null check (qtd > 0), preco_cent integer not null check (preco_cent > 0), primary key (ordem_id, produto_id)
);
create table if not exists compras (
  id integer primary key, loja_id integer not null references lojas(id), fornecedor text not null, fornecedor_id integer references fornecedores(id), nota text, chave text,
  ordem_id integer references ordens(id), total_cent integer not null, divergencias text, usuario text not null, criado_em text not null
);
create table if not exists notas (
  id integer primary key, chave text unique, cnpj text, fornecedor text, numero text, emitida_em text, total_cent integer, itens text not null, xml text,
  origem text not null, loja_id integer references lojas(id), recebida_em text not null, compra_id integer references compras(id)
);
create table if not exists promocoes (
  id integer primary key, produto_id integer not null references produtos(id), loja_id integer references lojas(id),
  preco_cent integer not null, inicio text not null, fim text not null, motivo text, usuario text not null, criado_em text not null, encerrada_em text
);
create table if not exists inventarios (
  id integer primary key, loja_id integer not null references lojas(id), aberto_em text not null, aberto_por text not null,
  fechado_em text, fechado_por text
);
create table if not exists contagens (
  inventario_id integer not null references inventarios(id), produto_id integer not null references produtos(id),
  sistema integer not null, contado integer, primary key (inventario_id, produto_id)
);
create table if not exists caixas (
  id integer primary key, loja_id integer not null references lojas(id), dia text not null, canal text not null,
  sistema_cent integer not null, informado_cent integer not null, obs text, usuario text not null, fechado_em text not null,
  unique (loja_id, dia, canal)
);
create table if not exists gavetas (
  id integer primary key, loja_id integer not null references lojas(id), dia text not null, troco_cent integer not null check (troco_cent >= 0),
  aberto_por text not null, aberto_em text not null, fechado_por text, fechado_em text, obs text, unique (loja_id, dia)
);
create table if not exists gaveta_movs (
  id integer primary key, gaveta_id integer not null references gavetas(id), tipo text not null check (tipo in ('sangria','despesa','suprimento')),
  valor_cent integer not null check (valor_cent > 0), motivo text not null, usuario text not null, em text not null
);
create table if not exists gaveta_formas (gaveta_id integer not null references gavetas(id), forma text not null, sistema_cent integer not null, informado_cent integer not null, primary key (gaveta_id, forma));
create table if not exists acertos (
  id integer primary key, loja_id integer not null references lojas(id), entregador_id integer not null references entregadores(id), dia text not null,
  troco_cent integer not null, dinheiro_cent integer not null, maquina_cent integer not null, esperado_cent integer not null, informado_cent integer not null,
  voltou text, obs text, usuario text not null, em text not null, unique (entregador_id, dia)
);
create table if not exists custos_fixos (id integer primary key, loja_id integer not null references lojas(id), nome text not null, valor_cent integer not null check (valor_cent >= 0), ativo integer not null default 1);
create table if not exists cupons (
  id integer primary key, venda_id integer not null unique references vendas(id), loja_id integer not null references lojas(id), cpf text,
  pedido_por text not null, pedido_em text not null, emitido_por text, emitido_em text, numero text
);
create table if not exists cashback (id integer primary key, cliente_id integer not null references clientes(id), venda_id integer references vendas(id), valor_cent integer not null, obs text, em text not null);
create index if not exists cashback_cli on cashback(cliente_id);
create table if not exists ze_codigos (
  id integer primary key, codigo text not null, loja_id integer not null default 0, produto_id integer not null references produtos(id),
  preco_cent integer, promo integer not null default 0, ativo integer not null default 1, visto_em text, unique (codigo, loja_id)
);
create table if not exists indicadores (loja_id integer not null references lojas(id), dia text not null, disponibilidade real, portfolio real, amostras integer not null default 0, primary key (loja_id, dia));
create table if not exists avisos (id integer primary key, loja_id integer references lojas(id), tipo text not null, txt text not null, ref text, criado_em text not null, visto_em text, visto_por text);
create unique index if not exists avisos_ref on avisos(tipo, ref) where ref is not null;
create table if not exists envios (chave text primary key, tipo text not null, em text not null, ok integer not null default 1, obs text);
create table if not exists registro (id integer primary key, em text not null, usuario text not null, nome text, papel text, loja_id integer, acao text not null, detalhe text);
create index if not exists registro_em on registro(em);
create trigger if not exists registro_fixo_u before update on registro begin select raise(abort, 'registro não muda'); end;
create trigger if not exists registro_fixo_d before delete on registro begin select raise(abort, 'registro não se apaga'); end;
create table if not exists config (chave text primary key, valor text not null);
create table if not exists entregadores (id integer primary key, nome text not null, fone text, loja_id integer references lojas(id), ativo integer not null default 1);
create table if not exists usuarios (
  id integer primary key, nome text not null, login text not null unique, senha text not null,
  papel text not null check (papel in ('dono','gerente','caixa','atendente','entregador','contabil')), loja_id integer references lojas(id),
  entregador_id integer references entregadores(id), ativo integer not null default 1
);
create table if not exists pedidos (
  id integer primary key, canal text not null check (canal in ('zap','ze','ifood')), ref text not null, loja_id integer not null references lojas(id),
  status text not null check (status in ('novo','separando','pronto','saiu','entregue','recusado','cancelado')),
  cliente_nome text, cliente_fone text, cliente_id integer references clientes(id), endereco text, bairro text, lat real, lon real,
  pagamento text not null default 'online', troco_cent integer, obs text, itens text not null, total_cent integer not null,
  prazo_aceite text, venda_id integer references vendas(id), entregador_id integer references entregadores(id), motivo text,
  chegou_em text not null, aceito_em text, pronto_em text, saiu_em text, entregue_em text, fechado_em text, por text,
  unique (canal, ref)
);
create index if not exists pedidos_st on pedidos(status, chegou_em);
create index if not exists pedidos_ent on pedidos(entregador_id, saiu_em);
create table if not exists pedido_eventos (pedido_id integer not null references pedidos(id), evento text not null, usuario text not null, em text not null);
create table if not exists conversas (
  id integer primary key, instancia text not null, jid text not null, fone text, nome text not null, nome_auto integer not null default 1,
  loja_id integer references lojas(id), cliente_id integer references clientes(id), foto text,
  status text not null default 'aberta' check (status in ('aberta','resolvida')), atendente text,
  ultima_em text not null, ultima_txt text, nao_lidas integer not null default 0, criada_em text not null, unique (instancia, jid)
);
create index if not exists conversas_ult on conversas(ultima_em);
create table if not exists mensagens (
  id integer primary key, conversa_id integer not null references conversas(id), wa text, de text not null check (de in ('cli','nos','sis')),
  tipo text not null default 'texto' check (tipo in ('texto','foto','figurinha','video','audio','doc','local')), txt text, midia text, nome_arq text,
  transcricao text, por text, em text not null, editada integer not null default 0, txt_antes text, apagada_por text, apagada_em text
);
create unique index if not exists mensagens_wa on mensagens(wa) where wa is not null;
create index if not exists mensagens_conv on mensagens(conversa_id, id);
create table if not exists ver_como(sessao_id text primary key, usuario_id integer not null references usuarios(id));
create table if not exists sessoes (id text primary key, usuario_id integer not null references usuarios(id), criada_em text not null, vista_em text not null);
`;
const conv = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : typeof v === 'bigint' ? Number(v) : v));
export function abrir(SQL) {
  const db = new SQL.Database();
  db.exec('pragma foreign_keys = on;'); db.exec(ESTRUTURA);
  const prep = new Map();
  const st = (sql) => { let s = prep.get(sql); if (!s) { s = db.prepare(sql); prep.set(sql, s); } return s; };
  const get = (sql, p) => { const s = st(sql); try { s.bind(conv(p)); return s.step() ? s.getAsObject() : undefined; } finally { s.reset(); } };
  const all = (sql, p) => { const s = st(sql), o = []; try { s.bind(conv(p)); while (s.step()) o.push(s.getAsObject()); return o; } finally { s.reset(); } };
  const run = (sql, p) => { const s = st(sql); try { s.bind(conv(p)); s.step(); } finally { s.reset(); } return { changes: db.getRowsModified(), lastInsertRowid: get('select last_insert_rowid() id', []).id }; };
  let dentro = 0;
  return {
    db: { prepare: (sql) => ({ run: (...p) => run(sql, p), get: (...p) => get(sql, p), all: (...p) => all(sql, p) }), exec: (s) => db.exec(s) },
    um: (sql, ...p) => get(sql, p),
    todos: (sql, ...p) => all(sql, p),
    faz: (sql, ...p) => run(sql, p),
    tx(fn) {
      if (dentro) return fn();
      db.exec('begin immediate'); dentro = 1;
      try { const r = fn(); db.exec('commit'); return r; } catch (e) { db.exec('rollback'); throw e; } finally { dentro = 0; }
    },
    config(chave, padrao) { const r = get('select valor from config where chave = ?', [chave]); return r ? JSON.parse(r.valor) : padrao; },
    gravarConfig(chave, v) { run('insert into config (chave, valor) values (?, ?) on conflict (chave) do update set valor = excluded.valor', [chave, JSON.stringify(v)]); },
    fechar() { db.close(); },
  };
}
