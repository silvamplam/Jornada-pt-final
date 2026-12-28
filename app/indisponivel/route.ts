import { publicPath } from "@/lib/public-edition.server";

export const dynamic = "force-dynamic";
export function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("voltar") || "/";
  const retry = publicPath(path) ? path : "/";
  return new Response(`<!doctype html><html lang="pt-PT"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
    <meta http-equiv="refresh" content="60;url=${retry}"><title>Jornada.pt | Atualização interrompida</title>
    <style>body{margin:0;text-align:center;background:#f5f2ec;color:#112336;font:17px/1.6 system-ui}
    header{background:#052243;color:white;padding:2rem;font:italic 3rem Georgia}main{margin:8vh auto;padding:1rem}
    h1{font: bold 2rem Georgia}a{color:#164d74;margin:0 12px}</style></head>
    <body><header>Jornada.pt</header><main><h1>Atualização interrompida</h1>
    <p>Estamos a recuperar esta página. Voltaremos a tentar dentro de um minuto.</p>
    <a href="${retry}">Tentar agora</a>${retry === "/" ? "" : '<a href="/">Ver a capa</a>'}
    </main></body></html>`, { status: 503, headers: {
      "Retry-After": "60", "Cache-Control": "private, no-store", "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    } });
}
