// Sobe uma Edge Function localmente numa porta escolhida (só para testes sem Docker).
// Uso: deno run --allow-net --allow-env --allow-read scripts/e2e/servir-funcao.ts <arquivo da função> <porta>
const [arquivo, porta] = Deno.args;
const servirOriginal = Deno.serve.bind(Deno);
Object.assign(Deno, {
  serve: (tratador: (req: Request) => Response | Promise<Response>) =>
    servirOriginal({ port: Number(porta), hostname: '127.0.0.1' }, tratador),
});
await import(new URL(arquivo, `file://${Deno.cwd()}/`).href);
