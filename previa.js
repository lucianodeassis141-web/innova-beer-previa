// Prévia do Giro: o servidor roda aqui dentro do navegador. Dados da demonstração, novos a cada vez que a página abre.
import { abrir } from './src/banco.js';
import { criarRotas } from './src/rotas.js';
import { semear } from './src/semente.js';

const SQL = await initSqlJs({ locateFile: (f) => 'vendor/' + f });
const b = abrir(SQL);
semear(b);
const { R, quem, soDono, Erro } = criarRotas({ banco: b, nome: 'Giro', demo: true });

// Os dados de exemplo vão só até a hora em que a página abriu. Aba aberta de um dia para o outro (ou esquecida por horas,
// computador que dormiu) monta tudo de novo, para hoje ter venda (04/12: a tela mostrava R$ 0 numa aba aberta na véspera).
// O login fica guardado na aba, então recarregar não pede a senha de novo.
const montadaEm = Date.now(), diaMontado = new Date().toDateString();
const virouODia = () => new Date().toDateString() !== diaMontado;
const velha = () => virouODia() || Date.now() - montadaEm > 2 * 3600e3;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && velha()) location.reload(); });
window.addEventListener('pageshow', (e) => { if (e.persisted && velha()) location.reload(); });

// sessão: o "cookie" vive na memória; quem já entrou nesta aba volta logado depois de recarregar
let cookie = '';
try { const l = sessionStorage.getItem('giro-login'); const u = l && b.um('select id from usuarios where login = ? and ativo = 1', l);
  if (u) { cookie = 'giro=' + crypto.randomUUID().replace(/-/g, '') + 'x'.repeat(4); b.faz('insert into sessoes values (?, ?, ?, ?)', cookie.slice(5), u.id, '2000-01-01 00:00:00', new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 19).replace('T', ' ')); } } catch {}

async function atender(metodo, url, dados) {
  const u0 = new URL(url, 'http://x'), cab = {};
  const q = { headers: { cookie }, socket: { remoteAddress: 'previa' } };
  const r = { setHeader(k, v) { cab[k.toLowerCase()] = v; if (k === 'Set-Cookie') cookie = /Max-Age=0/.test(v) ? '' : v.split(';')[0]; } };
  const json = (st, o) => ({ status: st, corpo: JSON.stringify(o), tipo: 'application/json; charset=utf-8', cab });
  try {
    for (const x of R) {
      if (x.m !== metodo) continue;
      const m = x.re.exec(u0.pathname); if (!m) continue;
      const u = x.papel === 'livre' ? null : quem(q);
      if (x.papel !== 'livre' && !u) return json(401, { erro: 'Entre de novo.' });
      if (x.papel === 'dono') soDono(u);
      const o = await x.fn({ q, r, d: dados || {}, u, s: u0.searchParams, p: Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, Number(v)])) });
      if (u0.pathname === '/api/entrar') try { sessionStorage.setItem('giro-login', String(dados.login || '').trim().toLowerCase()); } catch {}
      if (u0.pathname === '/api/sair') try { sessionStorage.removeItem('giro-login'); } catch {}
      if (o && o.csv !== undefined) return { status: 200, corpo: o.csv, tipo: 'text/csv; charset=utf-8', cab };
      return json(200, o);
    }
    return json(404, { erro: 'Rota não encontrada.' });
  } catch (e) {
    if (e instanceof Erro) return json(e.status, { erro: e.message });
    console.error(e);
    return json(500, { erro: 'Algo deu errado aqui. Tente de novo.' });
  }
}

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (alvo, op = {}) => {
  if (typeof alvo !== 'string' || !alvo.startsWith('/api/')) return fetchOriginal(alvo, op);
  if (virouODia()) { location.reload(); return new Promise(() => {}); }
  const metodo = (op.method || 'GET').toUpperCase();
  let dados = {}; if (op.body) { try { dados = JSON.parse(op.body); } catch { dados = {}; } }
  const x = await atender(metodo, alvo, dados);
  return new Response(x.corpo, { status: x.status, headers: { 'Content-Type': x.tipo } });
};

// "Baixar planilha" é link direto para /api/: gera o arquivo aqui
document.addEventListener('click', async (e) => {
  const a = e.target.closest && e.target.closest('a[href^="/api/"]'); if (!a) return;
  e.preventDefault();
  const x = await atender('GET', a.getAttribute('href'));
  const nome = (/filename="([^"]+)"/.exec(x.cab['content-disposition'] || '') || [])[1] || 'giro.csv';
  const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([x.corpo], { type: x.tipo })); link.download = nome;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}, true);

document.getElementById('montando').remove();
await import('./app.js');
