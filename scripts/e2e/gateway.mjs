// Mini "gateway" que imita as rotas do Supabase (/rest/v1, /auth/v1, /functions/v1)
// para testes locais sem Docker. Uso: node gateway.mjs <porta>
import http from 'node:http';
const porta = Number(process.argv[2] ?? 54321);
const rotas = [
  ['/rest/v1', 3000], ['/auth/v1', 9999], ['/functions/v1', 8000],
];
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, prefer, range, accept-profile, content-profile, x-supabase-api-version',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
};
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  const r = rotas.find(([p]) => req.url.startsWith(p));
  if (!r) { res.writeHead(404, CORS); res.end('rota desconhecida'); return; }
  const caminho = req.url.slice(r[0].length) || '/';
  const cabecalhos = { ...req.headers, host: `127.0.0.1:${r[1]}` };
  // PostgREST: usa a chave apikey como Authorization quando não houver sessão
  if (!cabecalhos.authorization && cabecalhos.apikey) cabecalhos.authorization = `Bearer ${cabecalhos.apikey}`;
  const p = http.request({ host: '127.0.0.1', port: r[1], path: caminho, method: req.method, headers: cabecalhos }, (pr) => {
    res.writeHead(pr.statusCode ?? 502, { ...pr.headers, ...CORS });
    pr.pipe(res);
  });
  p.on('error', (e) => { res.writeHead(502, CORS); res.end(String(e)); });
  req.pipe(p);
}).listen(porta, '127.0.0.1', () => console.log(`gateway em http://127.0.0.1:${porta}`));
