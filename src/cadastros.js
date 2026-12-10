// Cadastros do dono: produtos, equipe (logins), entregadores e lojas. Nada se apaga: o que sai fica inativo,
// para a venda, o pedido e o relatório antigos continuarem com o nome certo.
// 10/12: acessos por função (gerente, caixa, atendente, entregador, contabilidade), unidade de compra e fornecedor
// do produto, código de barras interno para produto sem código, endereço e CNPJ da loja.
import { Erro, centavos } from './giro.js';
import { PAPEIS, codigoInterno } from './gestao.js';
import { UNIDADES_COMPRA } from './nfe.js';

const txt = (v, max, msg) => { const s = String(v ?? '').trim().slice(0, max); if (msg && !s) throw new Erro(msg); return s; };
const sim = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true';
// quantas unidades vêm em cada unidade de compra, quando é fixo
const FIXO = { un: 1, duzia: 12 };
export function cnpjValido(c) {
  const d = String(c ?? '').replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = p.reduce((a, x, i) => a + Number(d[i]) * x, 0) % 11; return s < 2 ? 0 : 11 - s; };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

export function criarCadastros(b, G, guardarSenha) {
  /* ---------- produtos ---------- */
  function produtos() {
    return b.todos(`select p.*, f.nome fornecedor, (select coalesce(sum(qtd), 0) from lotes l where l.produto_id = p.id) estoque,
      (select count(*) from ze_codigos z where z.produto_id = p.id) ze_codigos from produtos p left join fornecedores f on f.id = p.fornecedor_id order by p.ativo desc, p.categoria, p.nome`);
  }
  function salvarProduto(d, u) {
    const nome = txt(d.nome, 80, 'Escreva o nome do produto.'), sku = txt(d.sku, 20, 'Escreva o código interno (SKU).').toUpperCase();
    let ean = txt(d.ean, 14) || null;
    const categoria = txt(d.categoria, 40, 'Escolha a categoria.'), unidade = txt(d.unidade, 6) || 'un';
    if (ean && !/^\d{8,14}$/.test(ean)) throw new Erro('Código de barras: só números, de 8 a 14.');
    const uc = UNIDADES_COMPRA[d.unidade_compra] ? d.unidade_compra : 'un';
    let fardo = Number(d.fardo || 1);
    if (FIXO[uc]) fardo = FIXO[uc];
    if (!Number.isInteger(fardo) || fardo < 1 || fardo > 200) throw new Erro('Quantas unidades vêm em cada ' + UNIDADES_COMPRA[uc].toLowerCase() + '? De 1 a 200.');
    const forn = d.fornecedor_id ? b.um('select id from fornecedores where id = ?', Number(d.fornecedor_id)) : null;
    if (d.fornecedor_id && !forn) throw new Erro('Fornecedor não encontrado.', 404);
    const preco = centavos(d.preco), custo = centavos(d.custo);
    if (preco <= 0) throw new Erro('Coloque o preço de venda.'); if (custo <= 0) throw new Erro('Coloque o custo.');
    if (custo >= preco) throw new Erro('O custo está igual ou acima do preço: confira antes de salvar.');
    const validade = sim(d.validade) ? 1 : 0, ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    const dup = (campo, v, id) => v && b.um(`select id from produtos where ${campo} = ? and id <> ?`, v, id || 0);
    if (dup('sku', sku, d.id)) throw new Erro('Já tem produto com esse SKU.', 409);
    if (dup('ean', ean, d.id)) throw new Erro('Já tem produto com esse código de barras.', 409);
    const gerar = sim(d.gerarCodigo) && !ean;
    return b.tx(() => {
      let id;
      if (!d.id) {
        id = Number(b.faz('insert into produtos (sku, ean, nome, categoria, unidade, fardo, unidade_compra, fornecedor_id, preco_cent, custo_cent, validade, ativo, preco_desde) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', sku, ean, nome, categoria, unidade, fardo, uc, forn?.id ?? null, preco, custo, validade, ativo, G.t()).lastInsertRowid);
        b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', id, custo, G.t(), 'cadastro');
        b.faz('insert into precos (produto_id, preco_cent, desde, usuario) values (?, ?, ?, ?)', id, preco, G.t(), u);
      } else {
        const p = G.produto(d.id); id = p.id;
        b.faz('update produtos set sku = ?, ean = ?, nome = ?, categoria = ?, unidade = ?, fardo = ?, unidade_compra = ?, fornecedor_id = ?, validade = ?, ativo = ? where id = ?', sku, ean, nome, categoria, unidade, fardo, uc, forn?.id ?? null, validade, ativo, p.id);
        if (preco !== p.preco_cent) G.mudarPreco({ produto_id: p.id, preco: preco / 100 }, u);
        if (custo !== p.custo_cent) { b.faz('update produtos set custo_cent = ? where id = ?', custo, p.id); b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', p.id, custo, G.t(), 'cadastro'); }
      }
      // produto sem código de barras: o Giro cria um interno (começa com 2, a faixa de uso da loja) para a etiqueta
      if (gerar) { ean = codigoInterno(id); if (dup('ean', ean, id)) throw new Erro('O código interno já está em outro produto.', 409); b.faz('update produtos set ean = ? where id = ?', ean, id); }
      return { id, ean };
    });
  }
  function gerarCodigos(ids) {
    const lista = Array.isArray(ids) && ids.length ? ids.map(Number) : b.todos("select id from produtos where (ean is null or ean = '') and ativo = 1").map((x) => x.id);
    let n = 0;
    b.tx(() => { for (const id of lista) { const p = G.produto(id); if (p.ean) continue; const c = codigoInterno(p.id); if (b.um('select id from produtos where ean = ?', c)) continue; b.faz('update produtos set ean = ? where id = ?', c, p.id); n++; } });
    return { ok: true, gerados: n };
  }

  /* ---------- equipe ---------- */
  const usuarios = () => b.todos(`select u.id, u.nome, u.login, u.papel, u.loja_id, u.entregador_id, u.ativo, l.nome loja,
    (select max(vista_em) from sessoes s where s.usuario_id = u.id) visto from usuarios u left join lojas l on l.id = u.loja_id order by u.ativo desc, u.papel, u.nome`);
  function salvarUsuario(d, eu) {
    const nome = txt(d.nome, 60, 'Escreva o nome.');
    const papel = PAPEIS[d.papel] ? d.papel : d.papel === 'equipe' ? 'gerente' : '';
    if (!papel) throw new Erro('Escolha o acesso da pessoa.');
    // dono e contabilidade veem as 3 lojas; os outros trabalham numa loja só
    const loja = papel === 'dono' || papel === 'contabil' ? null : G.loja(d.loja).id;
    const ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    return b.tx(() => {
      // entregador com login: liga a um entregador da loja (cria se não tiver)
      let ent = null;
      if (papel === 'entregador') {
        if (d.entregador_id) { ent = b.um('select * from entregadores where id = ?', Number(d.entregador_id)); if (!ent) throw new Erro('Entregador não encontrado.', 404); }
        else {
          const ja = d.id ? b.um('select entregador_id from usuarios where id = ?', Number(d.id))?.entregador_id : null;
          ent = ja ? b.um('select * from entregadores where id = ?', ja) : null;
          if (!ent) ent = { id: Number(b.faz('insert into entregadores (nome, fone, loja_id, ativo) values (?, ?, ?, 1)', nome, txt(d.fone, 20) || null, loja).lastInsertRowid) };
        }
      }
      if (!d.id) {
        const login = txt(d.login, 40, 'Escreva o login.').toLowerCase();
        if (!/^[a-z0-9._-]{3,40}$/.test(login)) throw new Erro('Login: letras sem acento, números, ponto ou traço, de 3 a 40.');
        if (b.um('select id from usuarios where login = ?', login)) throw new Erro('Esse login já existe.', 409);
        const senha = String(d.senha ?? ''); if (senha.length < 8) throw new Erro('A senha precisa ter pelo menos 8 letras ou números.');
        return { id: Number(b.faz('insert into usuarios (nome, login, senha, papel, loja_id, entregador_id, ativo) values (?, ?, ?, ?, ?, ?, 1)', nome, login, guardarSenha(senha), papel, loja, ent?.id ?? null).lastInsertRowid) };
      }
      const u = b.um('select * from usuarios where id = ?', Number(d.id)); if (!u) throw new Erro('Pessoa não encontrada.', 404);
      if (u.id === eu.id && (!ativo || papel !== 'dono')) throw new Erro('Você não pode tirar o seu próprio acesso de dono.');
      b.faz('update usuarios set nome = ?, papel = ?, loja_id = ?, entregador_id = ?, ativo = ? where id = ?', nome, papel, loja, ent?.id ?? null, ativo, u.id);
      if (!ativo || papel !== u.papel || loja !== u.loja_id) b.faz('delete from sessoes where usuario_id = ?', u.id);
      return { id: u.id };
    });
  }
  function trocarSenha(id, senha) {
    const u = b.um('select id from usuarios where id = ?', Number(id)); if (!u) throw new Erro('Pessoa não encontrada.', 404);
    if (String(senha ?? '').length < 8) throw new Erro('A senha precisa ter pelo menos 8 letras ou números.');
    b.faz('update usuarios set senha = ? where id = ?', guardarSenha(String(senha)), u.id);
    b.faz('delete from sessoes where usuario_id = ?', u.id);
    return { ok: true };
  }

  /* ---------- entregadores ---------- */
  const entregadores = () => b.todos(`select e.*, l.nome loja, (select count(*) from pedidos p where p.entregador_id = e.id and p.entregue_em >= ?) hoje,
    (select login from usuarios u where u.entregador_id = e.id and u.ativo = 1 limit 1) login
    from entregadores e left join lojas l on l.id = e.loja_id order by e.ativo desc, e.loja_id, e.nome`, G.hoje() + ' 00:00:00');
  function salvarEntregador(d) {
    const nome = txt(d.nome, 60, 'Escreva o nome.'), fone = txt(d.fone, 20) || null, loja = d.loja ? G.loja(d.loja).id : null;
    const ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    if (!d.id) return { id: Number(b.faz('insert into entregadores (nome, fone, loja_id, ativo) values (?, ?, ?, 1)', nome, fone, loja).lastInsertRowid) };
    if (!b.um('select id from entregadores where id = ?', Number(d.id))) throw new Erro('Entregador não encontrado.', 404);
    b.faz('update entregadores set nome = ?, fone = ?, loja_id = ?, ativo = ? where id = ?', nome, fone, loja, ativo, Number(d.id));
    return { id: Number(d.id) };
  }

  /* ---------- lojas ---------- */
  // cada loja com a equipe dela
  function lojas() {
    const us = b.todos("select id, nome, login, papel, loja_id from usuarios where ativo = 1 and loja_id is not null order by papel, nome");
    return b.todos('select * from lojas order by id').map((l) => ({ ...l, equipe: us.filter((u) => u.loja_id === l.id) }));
  }
  function salvarLoja(d) {
    const l = G.loja(d.id), nome = txt(d.nome, 40, 'Escreva o nome da loja.'), cidade = txt(d.cidade, 40), endereco = txt(d.endereco, 140);
    const cnpj = String(d.cnpj ?? '').replace(/\D/g, '');
    if (cnpj && !cnpjValido(cnpj)) throw new Erro('CNPJ inválido: confira os números.');
    const lat = d.lat === '' || d.lat == null ? null : Number(String(d.lat).replace(',', '.')), lon = d.lon === '' || d.lon == null ? null : Number(String(d.lon).replace(',', '.'));
    if ((lat != null && (!Number.isFinite(lat) || lat < -34 || lat > 6)) || (lon != null && (!Number.isFinite(lon) || lon < -74 || lon > -34))) throw new Erro('Ponto no mapa fora do Brasil: confira o endereço.');
    b.faz('update lojas set nome = ?, cidade = ?, endereco = ?, cnpj = ?, lat = ?, lon = ? where id = ?', nome, cidade, endereco, cnpj, lat, lon, l.id);
    return { id: l.id };
  }

  return { produtos, salvarProduto, gerarCodigos, usuarios, salvarUsuario, trocarSenha, entregadores, salvarEntregador, lojas, salvarLoja };
}
