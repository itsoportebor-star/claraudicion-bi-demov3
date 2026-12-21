// Protección por usuario/contraseña (HTTP Basic) para TODO el sitio.
// Defina DEMO_USER y DEMO_PASS en Vercel > Settings > Environment Variables.
export const config = { matcher: '/((?!_vercel).*)' };

export default function middleware(request) {
  const user = process.env.DEMO_USER, pass = process.env.DEMO_PASS;
  if (!user || !pass) return new Response('Acceso no configurado', { status: 503 });
  const h = request.headers.get('authorization') || '';
  if (h.startsWith('Basic ')) {
    try {
      const [u, ...p] = atob(h.slice(6)).split(':');
      if (u === user && p.join(':') === pass) return; // continúa
    } catch (e) {}
  }
  return new Response('Autenticación requerida', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="ClarAudicion demo"' } });
}
