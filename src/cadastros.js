// Cadastros do dono: produtos, equipe (logins), entregadores e lojas. Nada se apaga: o que sai fica inativo,
// para a venda, o pedido e o relatório antigos continuarem com o nome certo.
import { Erro, centavos } from './giro.js';

const txt = (v, max, msg) => { const s = String(v ?? '').trim().slice(0, max); if (msg && !s) throw new Erro(msg); return s; };
const sim = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true';

export function criarCadastros(b, G, guardarSenha) {
  /* ---------- produtos ---------- */
  function produtos() {
    return b.todos(`select p.*, (select coalesce(sum(qtd), 0) from lotes l where l.produto_id = p.id) estoque from produtos p order by p.ativo desc, p.categoria, p.nome`);
  }
  function salvarProduto(d, u) {
    const nome = txt(d.nome, 80, 'Escreva o nome do produto.'), sku = txt(d.sku, 20, 'Escreva o código interno (SKU).').toUpperCase();
    const ean = txt(d.ean, 14) || null, categoria = txt(d.categoria, 40, 'Escolha a categoria.'), unidade = txt(d.unidade, 6) || 'un';
    if (ean && !/^\d{8,14}$/.test(ean)) throw new Erro('Código de barras: só números, de 8 a 14.');
    const fardo = Number(d.fardo || 1); if (!Number.isInteger(fardo) || fardo < 1 || fardo > 200) throw new Erro('Fardo inválido.');
    const preco = centavos(d.preco), custo = centavos(d.custo);
    if (preco <= 0) throw new Erro('Coloque o preço de venda.'); if (custo <= 0) throw new Erro('Coloque o custo.');
    if (custo >= preco) throw new Erro('O custo está igual ou acima do preço: confira antes de salvar.');
    const validade = sim(d.validade) ? 1 : 0, ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    const dup = (campo, v, id) => v && b.um(`select id from produtos where ${campo} = ? and id <> ?`, v, id || 0);
    if (dup('sku', sku, d.id)) throw new Erro('Já tem produto com esse SKU.', 409);
    if (dup('ean', ean, d.id)) throw new Erro('Já tem produto com esse código de barras.', 409);
    return b.tx(() => {
      if (!d.id) {
        const id = Number(b.faz('insert into produtos (sku, ean, nome, categoria, unidade, fardo, preco_cent, custo_cent, validade, ativo, preco_desde) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', sku, ean, nome, categoria, unidade, fardo, preco, custo, validade, ativo, G.t()).lastInsertRowid);
        b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', id, custo, G.t(), 'cadastro');
        b.faz('insert into precos (produto_id, preco_cent, desde, usuario) values (?, ?, ?, ?)', id, preco, G.t(), u);
        return { id };
      }
      const p = G.produto(d.id);
      b.faz('update produtos set sku = ?, ean = ?, nome = ?, categoria = ?, unidade = ?, fardo = ?, validade = ?, ativo = ? where id = ?', sku, ean, nome, categoria, unidade, fardo, validade, ativo, p.id);
      if (preco !== p.preco_cent) G.mudarPreco({ produto_id: p.id, preco: preco / 100 }, u);
      if (custo !== p.custo_cent) { b.faz('update produtos set custo_cent = ? where id = ?', custo, p.id); b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', p.id, custo, G.t(), 'cadastro'); }
      return { id: p.id };
    });
  }

  /* ---------- equipe ---------- */
  const usuarios = () => b.todos(`select u.id, u.nome, u.login, u.papel, u.loja_id, u.ativo, l.nome loja,
    (select max(vista_em) from sessoes s where s.usuario_id = u.id) visto from usuarios u left join lojas l on l.id = u.loja_id order by u.ativo desc, u.papel, u.nome`);
  function salvarUsuario(d, eu) {
    const nome = txt(d.nome, 60, 'Escreva o nome.'), papel = d.papel === 'dono' ? 'dono' : 'equipe';
    const loja = papel === 'equipe' ? G.loja(d.loja).id : null;
    const ativo = d.ativo === undefined ? 1 : sim(d.ativo) ? 1 : 0;
    if (!d.id) {
      const login = txt(d.login, 40, 'Escreva o login.').toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(login)) throw new Erro('Login: letras sem acento, números, ponto ou traço, de 3 a 40.');
      if (b.um('select id from usuarios where login = ?', login)) throw new Erro('Esse login já existe.', 409);
      const senha = String(d.senha ?? ''); if (senha.length < 8) throw new Erro('A senha precisa ter pelo menos 8 letras ou números.');
      return { id: Number(b.faz('insert into usuarios (nome, login, senha, papel, loja_id, ativo) values (?, ?, ?, ?, ?, 1)', nome, login, guardarSenha(senha), papel, loja).lastInsertRowid) };
    }
    const u = b.um('select * from usuarios where id = ?', Number(d.id)); if (!u) throw new Erro('Pessoa não encontrada.', 404);
    if (u.id === eu.id && (!ativo || papel !== 'dono')) throw new Erro('Você não pode tirar o seu próprio acesso de dono.');
    b.faz('update usuarios set nome = ?, papel = ?, loja_id = ?, ativo = ? where id = ?', nome, papel, loja, ativo, u.id);
    if (!ativo || papel !== u.papel || loja !== u.loja_id) b.faz('delete from sessoes where usuario_id = ?', u.id);
    return { id: u.id };
  }
  function trocarSenha(id, senha) {
    const u = b.um('select id from usuarios where id = ?', Number(id)); if (!u) throw new Erro('Pessoa não encontrada.', 404);
    if (String(senha ?? '').length < 8) throw new Erro('A senha precisa ter pelo menos 8 letras ou números.');
    b.faz('update usuarios set senha = ? where id = ?', guardarSenha(String(senha)), u.id);
    b.faz('delete from sessoes where usuario_id = ?', u.id);
    return { ok: true };
  }

  /* ---------- entregadores ---------- */
  const entregadores = () => b.todos(`select e.*, l.nome loja, (select count(*) from pedidos p where p.entregador_id = e.id and p.entregue_em >= ?) hoje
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
  const lojas = () => b.todos('select * from lojas order by id');
  function salvarLoja(d) {
    const l = G.loja(d.id), nome = txt(d.nome, 40, 'Escreva o nome da loja.'), cidade = txt(d.cidade, 40);
    const lat = d.lat === '' || d.lat == null ? null : Number(String(d.lat).replace(',', '.')), lon = d.lon === '' || d.lon == null ? null : Number(String(d.lon).replace(',', '.'));
    if ((lat != null && (!Number.isFinite(lat) || lat < -34 || lat > 6)) || (lon != null && (!Number.isFinite(lon) || lon < -74 || lon > -34))) throw new Erro('Ponto no mapa fora do Brasil: confira a latitude e a longitude.');
    b.faz('update lojas set nome = ?, cidade = ?, lat = ?, lon = ? where id = ?', nome, cidade, lat, lon, l.id);
    return { id: l.id };
  }

  return { produtos, salvarProduto, usuarios, salvarUsuario, trocarSenha, entregadores, salvarEntregador, lojas, salvarLoja };
}
