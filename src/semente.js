// Gerado por scripts/montar-previa.mjs a partir do scripts/demo.js. Não editar aqui.
import { guardarSenha } from './rotas.js';
import { iso, diaDe, somarDias, inicioDoDia, TAXAS_PADRAO, criarGiro } from './giro.js';
import { criarPedidos } from './pedidos.js';
import { BAIRROS as MAPA } from './bairros.js';
import { semearAtendimento } from './atendimento.js';
import { criarGestao } from './gestao.js';
// Demonstração do Giro: banco novo com 3 lojas, produtos de depósito de bebidas e 4 meses de vendas inventadas.
// Tudo aqui é exemplo (lojas, clientes, números). Some ao fechar. Uso: node scripts/demo.js [porta]

// sorteio repetível: a mesma demonstração toda vez
let semente = 20261203;
const rnd = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
const entre = (a, z) => a + Math.floor(rnd() * (z - a + 1));
const escolher = (pesos) => { let s = 0; const tot = pesos.reduce((a, x) => a + x[1], 0), r = rnd() * tot; for (const [v, p] of pesos) { s += p; if (r < s) return v; } return pesos[0][0]; };

// sku, nome, categoria, unidade, fardo, preço, custo, peso de venda, vida (dias; 0 = sem validade)
const PRODUTOS = [
  ['BR350', 'Brahma Duplo Malte lata 350 ml', 'Cerveja', 'un', 12, 4.49, 3.05, 30, 180],
  ['SK350', 'Skol lata 350 ml', 'Cerveja', 'un', 12, 3.99, 2.69, 34, 180],
  ['BC350', 'Brahma Chopp lata 350 ml', 'Cerveja', 'un', 12, 3.99, 2.72, 22, 180],
  ['AO350', 'Antarctica Original lata 350 ml', 'Cerveja', 'un', 12, 4.79, 3.29, 14, 180],
  ['SP350', 'Spaten lata 350 ml', 'Cerveja', 'un', 12, 5.29, 3.69, 18, 180],
  ['BW473', 'Budweiser latão 473 ml', 'Cerveja', 'un', 12, 6.49, 4.39, 12, 180],
  ['ST330', 'Stella Artois long neck 330 ml', 'Cerveja', 'un', 24, 7.49, 5.19, 12, 210],
  ['CR330', 'Corona long neck 330 ml', 'Cerveja', 'un', 24, 7.99, 5.59, 10, 210],
  ['BK330', 'Beck\'s long neck 330 ml', 'Cerveja', 'un', 24, 6.99, 4.79, 6, 210],
  ['MU350', 'Michelob Ultra lata 350 ml', 'Cerveja', 'un', 12, 5.49, 3.89, 4, 180],
  ['OR600', 'Original garrafa 600 ml', 'Cerveja', 'un', 24, 10.99, 7.49, 9, 180],
  ['BR1L', 'Brahma litrão 1 L', 'Cerveja', 'un', 12, 9.99, 6.79, 11, 180],
  ['SB269', 'Skol Beats Senses 269 ml', 'Drinks prontos', 'un', 8, 7.99, 5.49, 6, 150],
  ['SMI275', 'Smirnoff Ice long neck 275 ml', 'Drinks prontos', 'un', 24, 8.99, 6.19, 4, 210],
  ['GU2L', 'Guaraná Antarctica 2 L', 'Refrigerante', 'un', 6, 9.49, 6.39, 12, 150],
  ['GU350', 'Guaraná Antarctica lata 350 ml', 'Refrigerante', 'un', 12, 4.29, 2.89, 8, 150],
  ['PP2L', 'Pepsi 2 L', 'Refrigerante', 'un', 6, 8.99, 6.09, 6, 150],
  ['CC2L', 'Coca-Cola 2 L', 'Refrigerante', 'un', 6, 12.99, 9.29, 11, 150],
  ['CC350', 'Coca-Cola lata 350 ml', 'Refrigerante', 'un', 12, 5.49, 3.79, 7, 150],
  ['H2O500', 'H2OH! limão 500 ml', 'Refrigerante', 'un', 12, 5.99, 3.99, 3, 120],
  ['AG500', 'Água mineral sem gás 500 ml', 'Água', 'un', 12, 2.99, 1.39, 9, 300],
  ['AGC500', 'Água mineral com gás 500 ml', 'Água', 'un', 12, 3.49, 1.69, 3, 300],
  ['RB250', 'Red Bull 250 ml', 'Energético', 'un', 24, 10.99, 7.69, 7, 300],
  ['MO473', 'Monster Energy 473 ml', 'Energético', 'un', 6, 10.49, 7.29, 5, 300],
  ['GT500', 'Gatorade laranja 500 ml', 'Isotônico', 'un', 6, 6.99, 4.69, 3, 200],
  ['SM998', 'Vodka Smirnoff 998 ml', 'Destilado', 'un', 12, 44.90, 31.50, 3, 0],
  ['AB1L', 'Vodka Absolut 1 L', 'Destilado', 'un', 12, 99.90, 72.40, 1, 0],
  ['JD1L', 'Whisky Jack Daniel\'s 1 L', 'Destilado', 'un', 6, 169.90, 128.00, 1, 0],
  ['RD1L', 'Whisky Red Label 1 L', 'Destilado', 'un', 6, 119.90, 86.50, 1, 0],
  ['YP1L', 'Cachaça Ypióca Prata 965 ml', 'Destilado', 'un', 12, 21.90, 14.20, 2, 0],
  ['GL5', 'Gelo em cubo 5 kg', 'Gelo e carvão', 'pct', 1, 14.90, 6.50, 10, 0],
  ['GL2', 'Gelo em cubo 2 kg', 'Gelo e carvão', 'pct', 1, 7.90, 3.20, 6, 0],
  ['CV3', 'Carvão 3 kg', 'Gelo e carvão', 'pct', 10, 19.90, 11.90, 4, 0],
  ['AM3', 'Amendoim japonês 150 g', 'Petisco', 'un', 20, 6.49, 3.90, 3, 120],
  ['BT80', 'Batata Ruffles 76 g', 'Petisco', 'un', 20, 10.99, 7.10, 3, 120],
  ['CP300', 'Copo descartável 300 ml (50 un)', 'Descartável', 'pct', 20, 6.99, 3.80, 2, 0],
];
// lojas: a Innova Beer é a loja de verdade do Warley (Av. José de Souza Borges Jr, 359, ponto do Google Maps); as outras ficam em Lagoa da Prata e Formiga (03/12, o Luciano).
// O endereço das lojas de Lagoa da Prata e de Formiga ainda não veio: na demonstração o ponto delas é o centro da cidade (só exemplo).
// Essas duas cidades não têm lista de bairros: os pedidos delas aparecem como pontos no mapa, sem bairro.
const LOJAS = [['Innova Beer', 'Arcos', -20.29480, -45.53078, 'Av. José de Souza Borges Jr, 359'], ['Lagoa da Prata', 'Lagoa da Prata', -20.0225, -45.5436, ''], ['Formiga', 'Formiga', -20.4645, -45.4263, '']];
const GERENTES = ['gestor.innova', 'gestor.lagoa', 'gestor.formiga'];
const temBairros = (l) => l.cidade === 'Arcos';
const pontoSemBairro = (l) => [null, l.lat + (rnd() - 0.5) * 0.03, l.lon + (rnd() - 0.5) * 0.03];
// forma de pagamento de cada venda de exemplo
const FORMAS_DEMO = { balcao: [['dinheiro', 35], ['pix', 30], ['debito', 20], ['credito', 15]], zap: [['dinheiro', 40], ['pix', 45], ['credito', 15]], ze: [['app', 82], ['dinheiro', 18]], ifood: [['app', 90], ['dinheiro', 10]] };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 104);
// tamanho de cada bairro na demonstração (mais gente, mais pedido)
const PESO_BAIRRO = { Centro: 9, Floresta: 7, 'Esperança': 6, 'Esperança 2': 4, 'São Judas': 6, Lourdes: 5, 'Santo Antônio': 6, Castelo: 4, Cruzeiro: 5, 'São José': 5, Mangabeiras: 4, 'Jardim Bela Vista': 4, Buritis: 3, Olaria: 3, 'Novo Olaria': 3, 'Vila Boa Vista': 3, Sion: 3, 'Sol Nascente': 2, 'Vila Calcita': 2, 'Nossa Senhora Aparecida': 2, 'Jardim Canadá': 2, 'Novo Eldorado': 2, Eldorado: 2, 'Grajaú': 3, Gameleira: 2, 'Nova Morada II': 1 };
const bairroPerto = (loja) => escolher(MAPA.map((bb) => [bb, (PESO_BAIRRO[bb.nome] || 2) / (0.5 + km(bb, loja)) ** 1.6]));
const espalhar = (bb) => [bb.lat + (rnd() - 0.5) * 0.0045, bb.lon + (rnd() - 0.5) * 0.0045];
const PESO_LOJA = [1.25, 0.95, 0.8];
const NOMES = ['Ana Paula', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Fábio', 'Gabriela', 'Henrique', 'Isabela', 'João Pedro', 'Juliana', 'Leandro', 'Mariana', 'Mateus', 'Natália', 'Otávio', 'Paula', 'Rafael', 'Renata', 'Rodrigo', 'Sabrina', 'Thiago', 'Vanessa', 'Vinícius', 'Wesley', 'Yasmin', 'Igor', 'Letícia', 'Marcelo', 'Priscila', 'Gustavo', 'Camila', 'Felipe', 'Aline', 'Lucas', 'Bianca', 'Daniel', 'Fernanda', 'Pedro', 'Larissa'];
const SOBRENOMES = ['Silva', 'Souza', 'Oliveira', 'Costa', 'Pereira', 'Rodrigues', 'Almeida', 'Lima', 'Carvalho', 'Ferreira', 'Ribeiro', 'Martins', 'Rocha', 'Teixeira', 'Mendes'];
const BAIRROS = ['Centro', 'Brasília', 'São Judas', 'Planalto', 'Jardim Bela Vista', 'Niterói', 'Floresta', 'Santo Antônio', 'Novo Horizonte', 'São Geraldo'];

export function semear(b, agora = new Date()) {
  const ini = inicioDoDia(somarDias(agora, -120)), t0 = iso(ini);
  b.tx(() => {
    LOJAS.forEach(([n, c, lat, lon, end]) => b.faz('insert into lojas (nome, cidade, endereco, lat, lon) values (?, ?, ?, ?, ?)', n, c, end, lat, lon));
    // fornecedores de exemplo (sem CNPJ: o CNPJ entra quando chegar a primeira nota de verdade)
    for (const [n, f] of [['Ambev (revenda)', null], ['Distribuidora Coca-Cola', null], ['Atacadão', null], ['Gelo Cristal', null]]) b.faz('insert into fornecedores (nome, fone) values (?, ?)', n, f);
    PRODUTOS.forEach(([sku, nome, cat, un, fardo, preco, custo, , vida], i) => {
      // custo de 4 meses atrás um pouco menor; alguns subiram há poucos dias e o preço ficou igual
      const subiu = ['SP350', 'CC2L', 'RB250', 'ST330', 'BR350'].includes(sku);
      const custoAntigo = Math.round(custo * (subiu ? 0.9 : 0.97) * 100), custoHoje = Math.round(custo * 100);
      const ean = '789' + String(1000000000 + i * 7919).slice(0, 10);
      // de quem compra e em que embalagem: cerveja da Ambev em fardo (long neck em caixa), Coca e Pepsi da distribuidora, gelo da fábrica, o resto do atacado
      const forn = /Coca-Cola|Pepsi/.test(nome) ? 2 : cat === 'Gelo e carvão' && sku.startsWith('GL') ? 4 : ['Cerveja', 'Refrigerante', 'Água', 'Drinks prontos'].includes(cat) || /H2OH|Guaraná/.test(nome) ? 1 : 3;
      const uc = fardo === 1 ? 'un' : /long neck/.test(nome) ? 'caixa' : 'fardo';
      // dois produtos sem código de barras na demonstração (o Giro cria o interno na tela Cadastros)
      const semEan = ['CV3', 'GL2'].includes(sku);
      const id = Number(b.faz('insert into produtos (sku, ean, nome, categoria, unidade, fardo, unidade_compra, fornecedor_id, preco_cent, custo_cent, validade, preco_desde) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        sku, semEan ? null : ean, nome, cat, un, fardo, uc, forn, Math.round(preco * 100), custoHoje, vida ? 1 : 0, t0).lastInsertRowid);
      b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', id, custoAntigo, t0, 'cadastro');
      if (custoAntigo !== custoHoje) b.faz('insert into custos (produto_id, custo_cent, desde, origem) values (?, ?, ?, ?)', id, custoHoje, iso(somarDias(agora, subiu ? -entre(4, 12) : -45)), 'compra');
    });
  });
  const prods = b.todos('select * from produtos order by id'), pesos = prods.map((p, i) => [p, PRODUTOS[i][7]]);
  const lojas = b.todos('select * from lojas order by id');

  // clientes: o Zé e o iFood não passam o telefone; a base nasce no balcão e no WhatsApp da loja
  const clientes = [];
  b.tx(() => { for (let i = 0; i < 260; i++) {
    const nome = `${NOMES[entre(0, NOMES.length - 1)]} ${SOBRENOMES[entre(0, SOBRENOMES.length - 1)]}`, f = `379${entre(8, 9)}${String(entre(0, 9999999)).padStart(7, '0')}`;
    const lj = lojas[entre(0, 2)], bb = temBairros(lj) ? bairroPerto(lj) : { nome: '' }, [la, lo] = temBairros(lj) ? espalhar(bb) : pontoSemBairro(lj).slice(1);
    // cada cliente começa num dia e uma parte para de comprar (é daí que saem os novos, os em risco e os sumidos)
    const comeca = rnd() < 0.12 ? entre(96, 118) : entre(0, 80), para = rnd() < 0.22 ? entre(comeca + 15, 112) : 999;
    // aniversário de exemplo em parte dos clientes (dois fazem aniversário hoje)
    const nasc = i < 2 ? diaDe(agora).slice(5) : rnd() < 0.35 ? `${String(entre(1, 12)).padStart(2, '0')}-${String(entre(1, 28)).padStart(2, '0')}` : null;
    try { const id = Number(b.faz('insert into clientes (nome, fone, bairro, endereco, nascimento, loja_id, aceita_promo, lat, lon, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', nome, f, bb.nome, `Rua ${['Bahia', 'Goiás', 'Pernambuco', 'Paraná', 'Sergipe', 'Amazonas', 'Minas Gerais', 'Ceará'][entre(0, 7)]}, ${entre(10, 990)}`, nasc, lj.id, rnd() < 0.82 ? 1 : 0, la, lo, iso(somarDias(ini, comeca))).lastInsertRowid); clientes.push({ id, fiel: rnd() < 0.3, loja: lj.id, bairro: bb.nome, lat: la, lon: lo, comeca, para }); } catch {}
  } });
  const porLoja = new Map(lojas.map((l) => [l.id, clientes.filter((c) => c.loja === l.id).map((c) => [c, c.fiel ? 6 : 1])]));

  // vendas dos 120 dias até agora
  const vendidos = new Map();
  const insV = b.db.prepare("insert into vendas (loja_id, canal, ref, cliente_id, total_cent, custo_cent, taxa_cent, pagamento, bairro, lat, lon, origem, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insI = b.db.prepare('insert into venda_itens (venda_id, produto_id, qtd, preco_cent, custo_cent) values (?, ?, ?, ?, ?)');
  const insP = b.db.prepare('insert into venda_pagamentos (venda_id, forma, valor_cent) values (?, ?, ?)');
  let refZe = 48210000, refIf = 7731000;
  b.tx(() => {
    for (let d = new Date(ini); d <= agora; d = somarDias(d, 1)) {
      const dow = d.getDay(), fator = [1.35, 0.55, 0.6, 0.7, 0.85, 1.3, 1.6][dow] * (1 + Math.sin(d.getDate() / 5) * 0.06) * (d.getMonth() === 11 ? 1.15 : 1);
      lojas.forEach((l, li) => {
        const n = Math.round((34 + entre(-4, 4)) * fator * PESO_LOJA[li]);
        for (let k = 0; k < n; k++) {
          const hora = escolher([[9, 1], [10, 2], [11, 4], [12, 4], [13, 3], [14, 2], [15, 2], [16, 3], [17, 5], [18, 8], [19, 10], [20, 10], [21, 8], [22, 5], [23, 2]]);
          const quando = new Date(d); quando.setHours(hora, entre(0, 59), entre(0, 59));
          const futuro = quando > agora;
          // o pedido do WhatsApp e do telefone (zap) é canal próprio desde 10/12; antes entrava no balcão
          const canal = escolher([['ze', 46], ['balcao', 26], ['zap', 10], ['ifood', 18]]);
          const diaN = Math.round((d - ini) / 86400e3);
          let cli = (canal === 'balcao' && rnd() < 0.5) || canal === 'zap' ? escolher(porLoja.get(l.id)) : null;
          if (cli && (diaN < cli.comeca || diaN > cli.para)) cli = null;
          const nItens = escolher([[1, 4], [2, 4], [3, 2], [4, 1]]), itens = new Map();
          for (let j = 0; j < nItens; j++) {
            const p = escolher(pesos);
            const q = p.categoria === 'Cerveja' && p.fardo === 12 ? escolher([[6, 3], [12, 4], [24, 1], [3, 1]]) : p.categoria === 'Cerveja' ? escolher([[6, 3], [12, 2], [2, 2]]) : p.categoria === 'Destilado' ? 1 : escolher([[1, 5], [2, 3], [3, 1]]);
            itens.set(p.id, (itens.get(p.id) || 0) + q);
          }
          // entrega do app: bairro perto da loja; balcão: o bairro do cliente, se ele deu o telefone
          let ond = null;
          if (cli && (canal === 'balcao' || canal === 'zap')) ond = [cli.bairro || null, cli.lat + (rnd() - 0.5) * 0.0006, cli.lon + (rnd() - 0.5) * 0.0006];
          else if (canal === 'balcao') ond = null;
          else if (temBairros(l)) { const bb = bairroPerto(l), [la, lo] = espalhar(bb); ond = [bb.nome, la, lo]; }
          else ond = pontoSemBairro(l);
          if (futuro) continue;
          let tot = 0, cus = 0; const linhas = [];
          for (const [pid, q] of itens) { const p = prods.find((x) => x.id === pid); tot += p.preco_cent * q; cus += p.custo_cent * q; linhas.push([pid, q, p.preco_cent, p.custo_cent]); const kk = `${l.id}:${pid}:${diaDe(d) >= diaDe(somarDias(agora, -28)) ? 1 : 0}`; vendidos.set(kk, (vendidos.get(kk) || 0) + q); }
          const ref = canal === 'ze' ? String(refZe++) : canal === 'ifood' ? String(refIf++) : null;
          const forma = escolher(FORMAS_DEMO[canal]);
          const vid = Number(insV.run(l.id, canal, ref, cli?.id ?? null, tot, cus, Math.round(tot * TAXAS_PADRAO[canal] / 100), forma, ond?.[0] ?? null, ond?.[1] ?? null, ond?.[2] ?? null, canal === 'balcao' || canal === 'zap' ? 'tela' : 'integracao', GERENTES[li], iso(quando)).lastInsertRowid);
          for (const x of linhas) insI.run(vid, ...x);
          insP.run(vid, forma, tot);
        }
      });
    }
  });

  // estoque de hoje em lotes: cobertura variada, alguns lotes perto de vencer e algumas rupturas
  b.tx(() => {
    for (const l of lojas) for (const p of prods) {
      const v28 = vendidos.get(`${l.id}:${p.id}:1`) || 0, porDia = v28 / 28, i = p.id + l.id * 3;
      let cobre = [2, 5, 8, 11, 14, 18, 25, 4, 9, 30][i % 10];
      if (i % 17 === 0) cobre = 0;
      const total = Math.max(0, Math.round(porDia * cobre) + (porDia < 0.3 ? entre(2, 8) : 0));
      b.faz('insert into minimos (loja_id, produto_id, minimo) values (?, ?, ?)', l.id, p.id, Math.max(2, Math.ceil(porDia * 3)));
      if (!total) continue;
      if (!p.validade) { b.faz('insert into lotes (loja_id, produto_id, validade, qtd, entrada_em, origem) values (?, ?, null, ?, ?, ?)', l.id, p.id, total, iso(somarDias(agora, -entre(2, 20))), 'demo'); continue; }
      // lote antigo, perto de vencer, em alguns produtos que andam devagar nesta loja
      const perto = ['MU350', 'SB269', 'BK330', 'SMI275', 'H2O500', 'GT500', 'AM3', 'CR330'].includes(p.sku) && (l.id + p.id) % 2 === 0;
      if (perto) {
        const q1 = Math.max(p.fardo, Math.round(total * 0.6) + entre(24, 60)), venceEm = entre(-2, 26);
        b.faz('insert into lotes (loja_id, produto_id, validade, qtd, entrada_em, origem) values (?, ?, ?, ?, ?, ?)', l.id, p.id, diaDe(somarDias(agora, venceEm)), q1, iso(somarDias(agora, -150)), 'demo');
        b.faz('insert into lotes (loja_id, produto_id, validade, qtd, entrada_em, origem) values (?, ?, ?, ?, ?, ?)', l.id, p.id, diaDe(somarDias(agora, entre(120, 170))), Math.max(0, total - Math.round(total * 0.6)) + p.fardo, iso(somarDias(agora, -entre(3, 15))), 'demo');
      } else {
        b.faz('insert into lotes (loja_id, produto_id, validade, qtd, entrada_em, origem) values (?, ?, ?, ?, ?, ?)', l.id, p.id, diaDe(somarDias(agora, entre(70, 170))), total, iso(somarDias(agora, -entre(3, 30))), 'demo');
      }
    }
  });

  // compras dos últimos dias, quebras do mês e caixas fechados até ontem
  b.tx(() => {
    const forn = ['Ambev (revenda)', 'Distribuidora Coca-Cola', 'Atacadão', 'Gelo Cristal'];
    for (let k = 0; k < 9; k++) { const l = lojas[k % 3]; b.faz('insert into compras (loja_id, fornecedor, fornecedor_id, nota, total_cent, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?)', l.id, forn[k % 4], (k % 4) + 1, String(102300 + k * 17), entre(900, 6800) * 100, 'warley', iso(somarDias(agora, -k - 1))); }
    const motivos = [['Garrafa quebrada', 5], ['Vencido', 3], ['Lata amassada', 3], ['Consumo interno', 1], ['Sumiu na contagem', 2]];
    for (let k = 0; k < 34; k++) {
      const l = lojas[entre(0, 2)], mot = escolher(motivos);
      const cand = prods.filter((p) => mot === 'Garrafa quebrada' ? /garrafa|long neck|litrão|Vodka|Whisky/.test(p.nome) : mot === 'Lata amassada' ? /lata|latão/.test(p.nome) : mot === 'Vencido' ? p.validade : true);
      const p = cand[entre(0, cand.length - 1)], q = mot === 'Sumiu na contagem' ? entre(2, 12) : mot === 'Lata amassada' ? entre(1, 6) : entre(1, 3);
      b.faz('insert into movimentos (loja_id, produto_id, tipo, qtd, custo_cent, motivo, ref, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', l.id, p.id, 'quebra', -q, p.custo_cent, mot, 'demo', 'gerente', iso(new Date(somarDias(agora, -entre(0, 29)).setHours(entre(10, 22)))));
    }
    const ontem = diaDe(somarDias(agora, -1));
    for (let d = somarDias(inicioDoDia(agora), -60); diaDe(d) <= ontem; d = somarDias(d, 1)) {
      const dia = diaDe(d), ate = iso(somarDias(d, 1));
      for (const l of lojas) for (const c of ['balcao', 'zap', 'ze', 'ifood']) {
        const s = b.um('select coalesce(sum(total_cent), 0) v from vendas where loja_id = ? and canal = ? and cancelada_em is null and criado_em >= ? and criado_em < ?', l.id, c, dia + ' 00:00:00', ate).v;
        if (dia === ontem && l.id === 2) continue; // a loja de Lagoa da Prata ainda não fechou o caixa de ontem
        let dif = 0, obs = null;
        if (c === 'balcao' && rnd() < 0.18) { dif = -entre(2, 60) * 100 - entre(0, 99); obs = 'Faltou no dinheiro, conferir troco'; }
        if (c === 'ze' && rnd() < 0.06) { dif = -entre(20, 90) * 100; obs = 'Pedido cancelado no app depois de lançado'; }
        if (dia === ontem && l.id === 3 && c === 'balcao') { dif = -3740; obs = 'Faltou no dinheiro, conferir troco'; }
        b.faz('insert into caixas (loja_id, dia, canal, sistema_cent, informado_cent, obs, usuario, fechado_em) values (?, ?, ?, ?, ?, ?, ?, ?)', l.id, dia, c, s, s + dif, obs, 'gerente', dia + ' 23:40:00');
      }
    }
    // uma promoção já rodando
    const mu = prods.find((p) => p.sku === 'SB269');
    b.faz('insert into promocoes (produto_id, loja_id, preco_cent, inicio, fim, motivo, usuario, criado_em) values (?, ?, ?, ?, ?, ?, ?, ?)', mu.id, null, 649, iso(somarDias(agora, -2)), iso(somarDias(inicioDoDia(agora), 5)), 'Lote perto de vencer', 'warley', iso(somarDias(agora, -2)));
  });

  // custos fixos por mês de exemplo, item a item (valores de exemplo), para a tela de lucro
  const CUSTOS = [[['Aluguel', 6500], ['Equipe', 7200], ['Energia', 1600], ['Internet e sistema', 250], ['Contador', 450]], [['Aluguel', 4800], ['Equipe', 5900], ['Energia', 1300], ['Internet e sistema', 250], ['Contador', 250]], [['Aluguel', 4200], ['Equipe', 5200], ['Energia', 1150], ['Internet e sistema', 200], ['Contador', 250]]];
  lojas.forEach((l, i) => CUSTOS[i].forEach(([n, v]) => b.faz('insert into custos_fixos (loja_id, nome, valor_cent, ativo) values (?, ?, ?, 1)', l.id, n, v * 100)));
  b.faz("insert into usuarios (nome, login, senha, papel, loja_id) values ('Warley', 'warley', ?, 'dono', null)", guardarSenha('giro-demo'));
  lojas.forEach((l, i) => b.faz("insert into usuarios (nome, login, senha, papel, loja_id) values (?, ?, ?, 'gerente', ?)", `Gestor ${l.nome}`, GERENTES[i], guardarSenha('giro-demo'), l.id));
  semearPedidos(b, agora, lojas);
  // um login de cada acesso, na Innova Beer (mesma senha da demonstração)
  const ent1 = b.um('select id from entregadores where loja_id = 1 order by id limit 1').id;
  for (const [n, lg, papel, lj, ent] of [['Caixa Innova', 'caixa.innova', 'caixa', 1, null], ['Atendente Innova', 'atendente.innova', 'atendente', 1, null], ['Jefferson', 'entregador.innova', 'entregador', 1, ent1], ['Contabilidade', 'contabilidade', 'contabil', null, null]])
    b.faz('insert into usuarios (nome, login, senha, papel, loja_id, entregador_id) values (?, ?, ?, ?, ?, ?)', n, lg, guardarSenha('giro-demo'), papel, lj, ent);
  semearGestao(b, agora, lojas, prods);
  semearAtendimento(b, criarGiro(b, () => new Date())); // conversas de WhatsApp de exemplo, com foto, áudio, vídeo e documento
  b.gravarConfig('tema', 'amarelo'); // amarelo e preto, a cara do Giro (10/12)
  // na demonstração as mensagens automáticas ficam ligadas (no Giro de verdade vêm desligadas: o dono liga em Ajustes)
  b.gravarConfig('atendimento', { boasVindas: { ligada: true }, aniversario: { ligado: true } });
}

// Zé (códigos e preço do Zé), indicadores da Ambev, ordens de compra, caixa aberto hoje, cupons a emitir e um começo de registro
function semearGestao(b, agora, lojas, prods) {
  const G = criarGiro(b, () => new Date()), GE = criarGestao(b, G);
  const sku = (s) => prods.find((p) => p.sku === s);
  b.tx(() => {
    // códigos do Zé: um por produto; alguns com um segundo código, de promoção (é o caso que confundia o atendimento)
    const noZe = prods.filter((p) => ['Cerveja', 'Refrigerante', 'Água', 'Energético', 'Gelo e carvão', 'Drinks prontos', 'Petisco'].includes(p.categoria));
    noZe.forEach((p, i) => {
      // o Zé põe o preço dele: na demonstração, perto do preço da loja; Coca 2 L e Guaraná 2 L com o Zé vendendo barato (margem ruim)
      const fator = p.sku === 'CC2L' ? 0.8 : p.sku === 'GU2L' ? 0.78 : 1 + ((i % 5) - 1) * 0.03;
      b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo, visto_em) values (?, 0, ?, ?, 0, 1, ?)', 'ZE' + (10400 + p.id * 7), p.id, Math.round(p.preco_cent * fator / 10) * 10 - 1, iso(somarDias(agora, -entre(0, 6))));
      if (['SK350', 'BR350', 'SP350'].includes(p.sku)) b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo, visto_em) values (?, 0, ?, ?, 1, 1, ?)', 'ZE' + (90400 + p.id * 7), p.id, Math.round(p.preco_cent * 0.88 / 10) * 10 - 1, iso(somarDias(agora, -entre(0, 3))));
    });
    // em Formiga a Michelob está desligada no Zé
    const mu = sku('MU350'); b.faz('insert into ze_codigos (codigo, loja_id, produto_id, preco_cent, promo, ativo) values (?, 3, ?, ?, 0, 0)', 'ZE' + (10400 + mu.id * 7), mu.id, mu.preco_cent);
    // o portfólio ideal da Ambev é configurável; a demonstração usa as cervejas principais
    b.gravarConfig('ze', { portfolio: ['SK350', 'BR350', 'BC350', 'AO350', 'SP350', 'BW473', 'BR1L', 'GU2L'].map((x) => sku(x).id) });
    // indicadores de disponibilidade e portfólio das últimas 6 semanas (de hora em hora no Giro de verdade)
    for (let d = 42; d >= 1; d--) for (const l of lojas) b.faz('insert into indicadores (loja_id, dia, disponibilidade, portfolio, amostras) values (?, ?, ?, ?, 14)', l.id, diaDe(somarDias(agora, -d)), 0.9 + rnd() * 0.095, 0.82 + rnd() * 0.17);
    // ordens de compra: uma já mandada para a Ambev, com o preço combinado, e uma em aberto
    const o1 = Number(b.faz("insert into ordens (loja_id, fornecedor_id, status, obs, usuario, criado_em, enviada_em) values (1, 1, 'enviada', 'Entrega até quinta', 'gestor.innova', ?, ?)", iso(somarDias(agora, -1)), iso(somarDias(agora, -1))).lastInsertRowid);
    for (const [s2, q] of [['SK350', 120], ['BR350', 96], ['SP350', 48], ['BR1L', 24]]) { const p = sku(s2); b.faz('insert into ordem_itens (ordem_id, produto_id, qtd, preco_cent) values (?, ?, ?, ?)', o1, p.id, q, p.custo_cent - 4); }
    const o2 = Number(b.faz("insert into ordens (loja_id, fornecedor_id, status, usuario, criado_em) values (2, 2, 'aberta', 'gestor.lagoa', ?)", iso(agora)).lastInsertRowid);
    for (const [s2, q] of [['CC2L', 36], ['CC350', 48]]) { const p = sku(s2); b.faz('insert into ordem_itens (ordem_id, produto_id, qtd, preco_cent) values (?, ?, ?, ?)', o2, p.id, q, p.custo_cent); }
    // caixa da loja: a Innova abriu com troco e já tirou uma sangria; Formiga abriu; Lagoa ainda não
    const hj = diaDe(agora), cedo = iso(new Date(new Date(agora).setHours(8, 2, 0, 0)));
    if (iso(agora) > cedo) {
      const g1 = Number(b.faz("insert into gavetas (loja_id, dia, troco_cent, aberto_por, aberto_em) values (1, ?, 15000, 'gestor.innova', ?)", hj, cedo).lastInsertRowid);
      b.faz("insert into gaveta_movs (gaveta_id, tipo, valor_cent, motivo, usuario, em) values (?, 'despesa', 3500, 'Gelo de emergência', 'gestor.innova', ?)", g1, iso(new Date(Math.max(new Date(cedo).getTime() + 60e3, Math.min(new Date(agora).setHours(9, 40, 0, 0), agora.getTime() - 5 * 60e3)))));
      b.faz("insert into gavetas (loja_id, dia, troco_cent, aberto_por, aberto_em) values (3, ?, 10000, 'gestor.formiga', ?)", hj, cedo);
    }
    // cupons fiscais pedidos no balcão: alguns ainda para emitir
    const vs = b.todos("select id, loja_id, criado_em from vendas where canal = 'balcao' and cancelada_em is null and criado_em >= ? order by id desc limit 8", iso(somarDias(inicioDoDia(agora), -1)));
    vs.forEach((v, i) => b.faz('insert into cupons (venda_id, loja_id, cpf, pedido_por, pedido_em, emitido_por, emitido_em, numero) values (?, ?, null, ?, ?, ?, ?, ?)', v.id, v.loja_id, GERENTES[v.loja_id - 1], v.criado_em,
      i < 3 ? 'contabilidade' : null, i < 3 ? v.criado_em : null, i < 3 ? String(4410 + i) : null));
    // começo do registro de quem fez o quê (o resto vai entrando com o uso)
    const R = [['gestor.innova', 'Gestor Innova Beer', 'gerente', 1, 'Entrou no Giro', null, 8, 1], ['gestor.innova', 'Gestor Innova Beer', 'gerente', 1, 'Abriu o caixa', 'Troco R$ 150,00', 8, 2],
      ['gestor.formiga', 'Gestor Formiga', 'gerente', 3, 'Entrou no Giro', null, 8, 5], ['gestor.formiga', 'Gestor Formiga', 'gerente', 3, 'Abriu o caixa', 'Troco R$ 100,00', 8, 6],
      ['gestor.innova', 'Gestor Innova Beer', 'gerente', 1, 'Mexeu no caixa', 'Despesa R$ 35,00: Gelo de emergência', 9, 40], ['gestor.lagoa', 'Gestor Lagoa da Prata', 'gerente', 2, 'Fez ordem de compra', 'Ordem para a Distribuidora Coca-Cola', 9, 55]];
    for (const [u, n, p, l, a, d2, h, m] of R) { const em = new Date(agora); em.setHours(h, m, 0, 0); if (em <= agora) b.faz('insert into registro (em, usuario, nome, papel, loja_id, acao, detalhe) values (?, ?, ?, ?, ?, ?, ?)', iso(em), u, n, p, l, a, d2); }
  });
  for (const p of prods) GE.zeChecar(p.id);
}

// Pedidos de entrega de hoje: os do Zé e do iFood que já viraram venda aparecem como entregues,
// e alguns estão no meio do caminho (chegando, separando, pronto, na rua) para a tela de Pedidos abrir viva.
const MOTOBOYS = [['Jefferson', 'Kaique'], ['Wellington', 'Davi'], ['Ronaldo', 'Ítalo']];
function semearPedidos(b, agora, lojas) {
  const G = criarGiro(b, () => new Date()), P = criarPedidos(b, G);
  const ents = lojas.map((l, i) => MOTOBOYS[i].map((n) => Number(b.faz('insert into entregadores (nome, fone, loja_id) values (?, ?, ?)', n, '3799' + String(entre(1000000, 9999999)), l.id).lastInsertRowid)));
  const mais = (d, min) => iso(new Date(new Date(d.replace(' ', 'T')).getTime() + min * 60e3));
  const hoje0 = iso(inicioDoDia(agora));
  // os pedidos do Zé e do iFood das últimas 6 semanas: entram nos indicadores da Ambev (liberação em 10 min, entrega em 35 min)
  const desde = iso(somarDias(inicioDoDia(agora), -42));
  const vendas = b.todos(`select v.*, c.nome cliente from vendas v left join clientes c on c.id = v.cliente_id where v.canal in ('ze', 'ifood') and v.cancelada_em is null and v.criado_em >= ? order by v.id`, desde);
  const insPed = b.db.prepare(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, endereco, bairro, lat, lon, pagamento, itens, total_cent, venda_id, entregador_id, chegou_em, aceito_em, pronto_em, saiu_em, entregue_em, fechado_em, por)
      values (?, ?, ?, 'entregue', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  b.tx(() => { for (const v of vendas) {
    const itens = b.todos('select produto_id, qtd, preco_cent from venda_itens where venda_id = ?', v.id);
    // a Formiga demora mais para liberar (para a demonstração mostrar um indicador perdido)
    const li = lojas.findIndex((l) => l.id === v.loja_id), lento = li === 2 ? 0.3 : 0.1;
    const ac = v.criado_em, ch = mais(ac, -(entre(20, 150) / 60)), sai = mais(ac, rnd() < lento ? entre(11, 19) : entre(4, 10)), fim = mais(sai, rnd() < 0.08 ? entre(25, 38) : entre(8, 22));
    if (fim > iso(agora)) continue;
    const pg = v.pagamento === 'app' ? 'online' : v.pagamento || 'online';
    const id = Number(insPed.run(v.canal, v.ref, v.loja_id, v.cliente || `${NOMES[entre(0, NOMES.length - 1)]} ${SOBRENOMES[entre(0, SOBRENOMES.length - 1)][0]}.`,
      `Rua ${['Bahia', 'Goiás', 'Pernambuco', 'Paraná', 'Sergipe', 'Amazonas'][entre(0, 5)]}, ${entre(10, 990)}`, v.bairro, v.lat, v.lon, pg, JSON.stringify(itens), v.total_cent, v.id, ents[li][entre(0, 1)], ch, ac, mais(ac, entre(3, 8)), sai, fim, fim, 'gerente').lastInsertRowid);
    if (ac >= hoje0) b.faz('insert into pedido_eventos (pedido_id, evento, usuario, em) values (?, ?, ?, ?)', id, 'entregue', 'gerente', fim);
  } });
  // alguns pedidos do Zé recusados nas semanas passadas (a aceitação não fica em 100%)
  for (let k = 0; k < 9; k++) { const d0 = iso(new Date(somarDias(inicioDoDia(agora), -entre(1, 40)).setHours(entre(11, 22), entre(0, 59)))); b.faz(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, pagamento, itens, total_cent, motivo, chegou_em, fechado_em, por) values ('ze', ?, ?, 'recusado', 'Cliente do Zé', 'online', '[]', ?, 'Item em falta', ?, ?, 'gerente')`, 'ZE-R' + (100 + k), (k % 3) + 1, entre(30, 120) * 100, d0, mais(d0, 2)); }
  // os do momento
  const temVal = (l, sku) => { const p = b.um('select id from produtos where sku = ?', sku); return b.um('select coalesce(sum(qtd), 0) q from lotes where loja_id = ? and produto_id = ? and (validade is null or validade >= ?)', l, p.id, diaDe(agora)).q; };
  const itens = (l, lista) => lista.filter(([sku, q]) => temVal(l, sku) >= q + 6).map(([sku, qtd]) => ({ sku, qtd }));
  const A = (n) => iso(new Date(Date.now() - n * 60e3));
  const casos = [
    { canal: 'ifood', loja: 1, cliente: 'Renata M.', bairro: 'Centro', endereco: 'Rua Bahia, 214', pagamento: 'online', obs: 'Bem gelada, por favor', itens: [['SK350', 12], ['GL5', 1], ['BT80', 2]], chegou: 3 },
    { canal: 'ze', loja: 2, cliente: 'Diego F.', bairro: null, endereco: 'Rua Paraná, 88', pagamento: 'dinheiro', troco: 150, itens: [['BR350', 12], ['CC2L', 1], ['GL2', 1]], chegou: 2 },
    { canal: 'ze', loja: 1, cliente: 'Thiago R.', bairro: 'São Judas', endereco: 'Rua Goiás, 530', pagamento: 'online', itens: [['SP350', 12], ['AM3', 2]], chegou: 9, aceito: 7 },
    { canal: 'zap', loja: 3, cliente: 'Dona Cida', fone: '37998123456', bairro: null, endereco: 'Rua Sergipe, 41, casa de muro verde', pagamento: 'pix', itens: [['GU2L', 2], ['AG500', 6]], chegou: 6, aceito: 5 },
    { canal: 'ifood', loja: 3, cliente: 'Larissa C.', bairro: null, endereco: 'Rua Amazonas, 12, ap 201', pagamento: 'online', itens: [['ST330', 6], ['GL5', 1]], chegou: 16, aceito: 15, pronto: 6 },
    { canal: 'ze', loja: 1, cliente: 'Wesley A.', bairro: 'Esperança', endereco: 'Rua Pernambuco, 905', pagamento: 'dinheiro', troco: 100, itens: [['BR1L', 6], ['CV3', 1]], chegou: 27, aceito: 26, pronto: 17, saiu: 12, ent: [0, 0] },
    { canal: 'ifood', loja: 2, cliente: 'Camila S.', bairro: null, endereco: 'Rua Espírito Santo, 77', pagamento: 'online', itens: [['CR330', 6], ['RB250', 2]], chegou: 18, aceito: 17, pronto: 9, saiu: 6, ent: [1, 1] },
  ];
  for (const c of casos) {
    const ii = itens(c.loja, c.itens); if (!ii.length) continue;
    const r = P.chegar({ ...c, aceito: false, itens: ii, ref: c.canal === 'ze' ? 'ZE-' + entre(1000000, 9999999) : c.canal === 'ifood' ? 'IF-' + entre(100000, 999999) : null }, 'demonstração');
    const prazo = { ze: 11, ifood: 8 }[c.canal];
    const v = c.aceito ? P.aceitar(r.id, GERENTES[c.loja - 1]) : null;
    b.faz('update pedidos set chegou_em = ?, prazo_aceite = ? where id = ?', A(c.chegou), prazo ? A(c.chegou - prazo) : null, r.id);
    if (!v) continue;
    b.faz('update pedidos set aceito_em = ? where id = ?', A(c.aceito), r.id); b.faz('update vendas set criado_em = ? where id = ?', A(c.aceito), v.venda_id);
    if (c.pronto) b.faz("update pedidos set status = 'pronto', pronto_em = ? where id = ?", A(c.pronto), r.id);
    if (c.saiu) b.faz("update pedidos set status = 'saiu', saiu_em = ?, entregador_id = ? where id = ?", A(c.saiu), ents[c.ent[0]][c.ent[1]], r.id);
  }
  // um que ninguém aceitou a tempo e um recusado, mais cedo
  const cedo = iso(new Date(Math.max(inicioDoDia(agora).getTime() + 10 * 3600e3, Date.now() - 3 * 3600e3)));
  if (cedo < iso(agora)) {
    b.faz(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, endereco, bairro, pagamento, itens, total_cent, motivo, chegou_em, prazo_aceite, fechado_em, por)
      values ('ifood', ?, 3, 'cancelado', 'Paulo H.', 'Rua Bahia, 300', 'Cruzeiro', 'online', ?, 8970, 'Não foi aceito a tempo', ?, ?, ?, 'sistema')`, 'IF-' + entre(100000, 999999), JSON.stringify([{ produto_id: 2, qtd: 12, preco_cent: 399 }, { produto_id: 31, qtd: 1, preco_cent: 1490 }]), cedo, mais(cedo, 8), mais(cedo, 8));
    b.faz(`insert into pedidos (canal, ref, loja_id, status, cliente_nome, endereco, bairro, pagamento, itens, total_cent, motivo, chegou_em, fechado_em, por)
      values ('ze', ?, 2, 'recusado', 'Mariana T.', 'Rua Goiás, 61', null, 'online', ?, 33980, 'Item em falta', ?, ?, 'gestor.lagoa')`, 'ZE-' + entre(1000000, 9999999), JSON.stringify([{ produto_id: 28, qtd: 2, preco_cent: 16990 }]), mais(cedo, 40), mais(cedo, 42));
  }
}
