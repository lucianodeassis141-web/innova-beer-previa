// Leitura de nota de compra: o XML da NF-e (o que a Ambev manda por e-mail quando fatura), a chave de acesso
// (os 44 números do DANFE, digitados ou lidos pela câmera) e o texto de um romaneio ou nota à mão (colado ou lido da foto).
// Puro, sem node:, para rodar no servidor e na prévia.

const RE = (nome, g = '') => new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, g);
const tag = (xml, nome) => { const m = RE(nome).exec(xml || ''); return m ? m[1].trim() : ''; };
const todas = (xml, nome) => [...String(xml || '').matchAll(RE(nome, 'g'))].map((m) => m[1]);
const ent = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
const num = (s) => { const n = Number(String(s ?? '').trim()); return Number.isFinite(n) ? n : 0; };

// unidades de compra: o que a loja compra (a venda é sempre na unidade do produto)
export const UNIDADES_COMPRA = { un: 'Unidade', pacote: 'Pacote', caixa: 'Caixa', fardo: 'Fardo', duzia: 'Dúzia' };
export function unidadeDe(s) {
  const u = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^(fardo|fd|fds|fdo)/.test(u)) return 'fardo';
  if (/^(caixa|cx|cxs|engr)/.test(u)) return 'caixa';
  if (/^(pacote|pct|pc|pac|emb|sc|saco)/.test(u)) return 'pacote';
  if (/^(duzia|dz|duz)/.test(u)) return 'duzia';
  return 'un';
}

// Chave de acesso: UF, ano e mês, CNPJ de quem emitiu, modelo, série, número e o dígito que confere tudo.
export function lerChave(c) {
  const d = String(c || '').replace(/\D/g, '');
  if (d.length !== 44) return null;
  let soma = 0, peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(d[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11, dv = r < 2 ? 0 : 11 - r;
  if (dv !== Number(d[43])) return null;
  return { chave: d, uf: d.slice(0, 2), mes: `20${d.slice(2, 4)}-${d.slice(4, 6)}`, cnpj: d.slice(6, 20), modelo: d.slice(20, 22), serie: String(Number(d.slice(22, 25))), numero: String(Number(d.slice(25, 34))) };
}

// XML da NF-e (modelo 55): quem vendeu, número, data, total e cada item como veio na nota.
export function lerNFe(xml) {
  const x = String(xml || '');
  const inf = /<(?:\w+:)?infNFe[^>]*\bId="NFe(\d{44})"/.exec(x);
  if (!inf) throw new Error('Esse arquivo não é o XML de uma NF-e.');
  const emit = tag(x, 'emit'), ide = tag(x, 'ide'), tot = tag(x, 'ICMSTot'), dest = tag(x, 'dest');
  const ean = (v) => (/^\d{8,14}$/.test(v) ? v : '');
  const itens = todas(x, 'det').map((d) => {
    const p = tag(d, 'prod'), g = (n) => ent(tag(p, n));
    return { codigo: g('cProd'), ean: ean(g('cEAN')), eanTrib: ean(g('cEANTrib')), descricao: g('xProd'), unidade: g('uCom'), qtd: num(g('qCom')),
      valorUnit: num(g('vUnCom')), total: num(g('vProd')), desconto: num(g('vDesc')), unidadeTrib: g('uTrib'), qtdTrib: num(g('qTrib')) };
  });
  if (!itens.length) throw new Error('A nota veio sem itens.');
  return { chave: inf[1], cnpj: tag(emit, 'CNPJ'), fornecedor: ent(tag(emit, 'xFant') || tag(emit, 'xNome')).slice(0, 60), numero: tag(ide, 'nNF'), serie: tag(ide, 'serie'),
    emitida_em: (tag(ide, 'dhEmi') || tag(ide, 'dEmi')).slice(0, 10), total_cent: Math.round(num(tag(tot, 'vNF')) * 100), destCnpj: tag(dest, 'CNPJ'), itens };
}

// Quantas unidades de venda vêm em cada unidade da nota (fardo de 12, caixa de 24, dúzia).
// Primeiro pela unidade tributável (a nota diz 2 CX = 24 UN), depois pelo nome da unidade (CX12, FD 6, DZ) e pela descrição (C/12, 12X350ML).
export function fatorDe(item) {
  const q = Number(item.qtd) || 0, qt = Number(item.qtdTrib) || 0;
  if (q > 0 && qt > q && Number.isInteger(Math.round((qt / q) * 1000) / 1000)) return Math.round(qt / q);
  const u = String(item.unidade || '').toUpperCase().replace(/\s+/g, '');
  if (/^(DZ|DUZ)/.test(u)) return 12;
  if (/^(UN|UND|UNID|LT|LATA|GF|KG|L)\b/.test(u) || u === 'UN') return 1;
  const m = /^(?:CX|FD|FDO|PC|PCT|PAC|EMB|CJ|BD|SC|PK)(\d{1,3})$/.exec(u) || /^(\d{1,3})(?:UN|X)$/.exec(u);
  if (m) return Number(m[1]);
  if (/^(CX|FD|FDO|PC|PCT|PAC|EMB|CJ|BD|SC|PK)/.test(u)) {
    const d = /(?:C\/|COM\s|CX\s?|FD\s?|PACK\s?)(\d{1,3})\b/i.exec(item.descricao || '') || /\b(\d{1,3})\s?X\s?\d{2,4}\s?ML/i.exec(item.descricao || '');
    if (d) return Number(d[1]);
  }
  return 1;
}

// Texto de romaneio ou nota à mão, uma linha por produto. Aceita o jeito que cada um escreve:
// "12 Skol lata 350 3,20", "Skol lata 350 - 2 fardos - R$ 76,80", "2 fd brahma 1L 119,80", "Gelo 5kg x 10 = 65,00".
const MONEY = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+\.\d{2}(?!\d))/g;
const real = (s) => (s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s));
export function lerTexto(texto) {
  return String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => /[a-záéíóúãõç]/i.test(l) && /\d/.test(l)).slice(0, 120).map((l) => {
    let s = ' ' + l.replace(/\t/g, ' ') + ' ';
    const valores = [...s.matchAll(MONEY)].map((m) => real(m[1]));
    s = s.replace(MONEY, ' ');
    let qtd = null, unidade = 'un';
    const emb = /\b(\d{1,4})\s*(fardos?|fds?|fdo|caixas?|cxs?|pacotes?|pcts?|pc|duzias?|dúzias?|dz|unidades?|unid|und|un)\b\.?/i.exec(s);
    if (emb) { qtd = Number(emb[1]); unidade = unidadeDe(emb[2]); s = s.replace(emb[0], ' '); }
    else {
      const m = /^\s*(\d{1,4})\s*(?:x|un\.?)?\s+(?=[a-záéíóúãõç])/i.exec(s) || /\s[x×]\s*(\d{1,4})\b/i.exec(s) || /\bqtd\.?:?\s*(\d{1,4})\b/i.exec(s);
      if (m) { qtd = Number(m[1]); s = s.replace(m[0], ' '); }
    }
    const descricao = s.replace(/[=:;|*]+/g, ' ').replace(/\s-\s/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return { linha: l.slice(0, 120), descricao, qtd: qtd || 1, unidade, valores, total: valores.length ? valores[valores.length - 1] : null };
  }).filter((x) => x.descricao.length >= 2);
}

// Nome comparável: sem acento, minúsculo, "350ml" e "350 ml" iguais.
export const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/(\d)\s*(ml|l|g|kg)\b/g, '$1$2').replace(/[^a-z0-9]+/g, ' ').trim();
const PALAVRAS_FRACAS = new Set(['de', 'da', 'do', 'com', 'c', 'cx', 'fd', 'un', 'pct', 'lt', 'gf', 'the', 'e']);
// Qual produto do cadastro é essa linha: conta as palavras em comum (tamanho e volume valem mais).
export function acharProduto(descricao, produtos) {
  const t = normal(descricao).split(' ').filter((w) => w && !PALAVRAS_FRACAS.has(w));
  if (!t.length) return null;
  let melhor = null;
  for (const p of produtos) {
    const pp = new Set(normal(p.nome).split(' ').filter((w) => w && !PALAVRAS_FRACAS.has(w)));
    let pts = 0;
    // "350" sem a unidade vale o mesmo que "350ml" (10/12: "Skol lata 350" não achava "Skol lata 350 ml")
    const bate = (w) => pp.has(w) || (/^\d+$/.test(w) && [...pp].some((x) => /^\d+(ml|l|g|kg)$/.test(x) && x.replace(/[a-z]+$/, '') === w));
    for (const w of t) if (bate(w)) pts += /\d/.test(w) ? 2 : 1;
    if (!t.some((w) => !/\d/.test(w) && pp.has(w))) continue; // só o volume batendo não basta: precisa de uma palavra do nome
    // número que não bate (350 contra 600) pesa contra
    for (const w of t) if (/^\d+(ml|l|g|kg)?$/.test(w) && w.length > 1 && !bate(w) && [...pp].some((x) => /^\d+(ml|l|g|kg)?$/.test(x))) pts -= 1.5;
    const nota = pts / Math.max(2, Math.min(pp.size, t.length + 1));
    if (pts >= 1.5 && (!melhor || nota > melhor.nota)) melhor = { p, nota };
  }
  return melhor && melhor.nota >= 0.45 ? melhor.p : null;
}
