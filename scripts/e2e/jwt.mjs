// Gera chaves JWT (anon e service_role) para o ambiente local de testes.
import { createHmac } from 'node:crypto';
const [segredo, papel] = process.argv.slice(2);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const cab = b64({ alg: 'HS256', typ: 'JWT' });
const corpo = b64({ role: papel, iss: 'supabase-local', iat: 1700000000, exp: 2000000000 });
const assinatura = createHmac('sha256', segredo).update(`${cab}.${corpo}`).digest('base64url');
process.stdout.write(`${cab}.${corpo}.${assinatura}`);
