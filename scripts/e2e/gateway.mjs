// Mini "gateway" que imita as rotas do Supabase (/rest/v1, /auth/v1, /functions/v1, /storage/v1)
// para testes locais sem Docker. Uso: node gateway.mjs <porta> <url do banco> <pasta dos arquivos>
// O /storage/v1 é um emulador simples (só para testes): grava o arquivo em disco e registra em
// storage.objects com o papel do token (as políticas RLS do banco valem como no Supabase de verdade).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const porta = Number(process.argv[2] ?? 54321);
const DB = process.argv[3];
const PASTA = process.argv[4] ?? '/tmp/frotas-e2e/storage';
const rotas = [
  ['/rest/v1', 3000], ['/auth/v1', 9999],
  ['/functions/v1/admin-usuarios', 8000], ['/functions/v1/link-foto', 8001],
];
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, prefer, range, accept-profile, content-profile, x-supabase-api-version, x-upsert, cache-control, x-codigo-link, x-codigo-envio, x-tipo-foto, x-foto-numero',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
};
const assinaturas = new Map();

function claims(req) {
  const tok = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || req.headers.apikey || '';
  try { return JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()); } catch { return { role: 'anon' }; }
}

// Executa SQL com o papel do token (RLS vale). Devolve { ok, saida }.
function sqlComo(c, sql, vars) {
  const papel = ['anon', 'authenticated', 'service_role'].includes(c.role) ? c.role : 'anon';
  const args = [DB, '-qXtA', '-v', 'ON_ERROR_STOP=1', '-v', `claims=${JSON.stringify(c)}`, '-v', `papel=${papel}`];
  for (const [k, v] of Object.entries(vars)) args.push('-v', `${k}=${v}`);
  const r = spawnSync('psql', args, {
    input: `begin;\nselect set_config('request.jwt.claims', :'claims', true) \\g /dev/null\nset local role :papel;\n${sql}\ncommit;\n`,
    encoding: 'utf8',
  });
  return { ok: r.status === 0, saida: (r.stdout ?? '').trim(), erro: r.stderr };
}

function json(res, status, corpo) {
  res.writeHead(status, { ...CORS, 'content-type': 'application/json' });
  res.end(JSON.stringify(corpo));
}

function storage(req, res, caminho) {
  const url = new URL(caminho, 'http://x');
  const partes = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  // GET /object/sign/<bucket>/<nome>?token=...
  if (req.method === 'GET' && partes[0] === 'object' && partes[1] === 'sign') {
    const chave = `${partes[2]}/${partes.slice(3).join('/')}`;
    const a = assinaturas.get(url.searchParams.get('token') ?? '');
    if (!a || a.chave !== chave || a.expira < Date.now()) return json(res, 400, { error: 'InvalidSignature' });
    const arq = path.join(PASTA, chave);
    if (!fs.existsSync(arq)) return json(res, 404, { error: 'not_found' });
    res.writeHead(200, { ...CORS, 'content-type': a.tipo });
    return fs.createReadStream(arq).pipe(res);
  }
  // POST /object/sign/<bucket>/<nome>  { expiresIn }
  if (req.method === 'POST' && partes[0] === 'object' && partes[1] === 'sign') {
    const bucket = partes[2]; const nome = partes.slice(3).join('/');
    const r = sqlComo(claims(req), `select coalesce(metadata->>'mimetype', 'application/octet-stream') from storage.objects where bucket_id = :'bucket' and name = :'nome';`, { bucket, nome });
    if (!r.ok || !r.saida) return json(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    const token = crypto.randomBytes(16).toString('hex');
    assinaturas.set(token, { chave: `${bucket}/${nome}`, expira: Date.now() + 3600_000, tipo: r.saida });
    return json(res, 200, { signedURL: `/object/sign/${bucket}/${nome}?token=${token}` });
  }
  // POST|PUT /object/<bucket>/<nome>  (corpo = bytes do arquivo)
  if ((req.method === 'POST' || req.method === 'PUT') && partes[0] === 'object') {
    const bucket = partes[1]; const nome = partes.slice(2).join('/');
    const tipo = (req.headers['content-type'] ?? 'application/octet-stream').split(';')[0];
    const upsert = req.headers['x-upsert'] === 'true' || req.method === 'PUT';
    const blocos = [];
    req.on('data', (b) => blocos.push(b));
    req.on('end', () => {
      const corpo = Buffer.concat(blocos);
      const meta = JSON.stringify({ mimetype: tipo, size: corpo.length });
      const r = sqlComo(claims(req), `insert into storage.objects (bucket_id, name, metadata) values (:'bucket', :'nome', :'meta'::jsonb)
        on conflict (bucket_id, name) do ${upsert ? "update set metadata = excluded.metadata, updated_at = now()" : 'nothing'}
        returning id;`, { bucket, nome, meta });
      if (!r.ok) return json(res, 403, { statusCode: '403', error: 'Unauthorized', message: r.erro.trim() });
      if (!r.saida) return json(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      const arq = path.join(PASTA, bucket, nome);
      fs.mkdirSync(path.dirname(arq), { recursive: true });
      fs.writeFileSync(arq, corpo);
      json(res, 200, { Key: `${bucket}/${nome}`, Id: r.saida });
    });
    return;
  }
  json(res, 404, { error: 'rota de armazenamento não emulada' });
}

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  if (req.url.startsWith('/storage/v1')) return storage(req, res, req.url.slice('/storage/v1'.length) || '/');
  const r = rotas.find(([p]) => req.url.startsWith(p));
  if (!r) { res.writeHead(404, CORS); res.end('rota desconhecida'); return; }
  const caminho = r[0].startsWith('/functions/') ? req.url.slice('/functions/v1'.length) : (req.url.slice(r[0].length) || '/');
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
