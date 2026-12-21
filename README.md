# ClarAudición · Business Intelligence & Expansion (demo)

Demo funcional con datos 100 % simulados (escenario nov–dic 2026). Sitio estático: HTML + CSS + JS, sin build.

## Estructura
- `index.html` – maqueta y navegación
- `src/styles.css` – estilos (claro/oscuro)
- `src/app.js` – datos sintéticos, reglas, vistas y exportaciones
- `middleware.js` – acceso con usuario/contraseña (Vercel Edge Middleware)
- `vercel.json` – cabeceras (noindex, anti-iframe)

## Probar en local
`npx serve .` (el middleware solo actúa en Vercel).

## Desplegar
1. Cree un repositorio en GitHub y suba esta carpeta (`git init && git add . && git commit -m "demo" && git push`).
2. En Vercel: *Add New → Project* → importe el repo. Framework: *Other*; sin build command; output en la raíz.
3. En *Settings → Environment Variables* añada `DEMO_USER` y `DEMO_PASS` y redespliegue.

## Control de acceso
- `middleware.js`: una credencial compartida; vale para una demo. Cambie la contraseña cuando alguien deje de necesitar acceso.
- Acceso por persona: *Vercel Authentication / Password Protection* (planes de pago), Cloudflare Access (gratis hasta 50 usuarios) o poner el sitio detrás de su SSO.
- Mantenga el repositorio **privado**.

## Notas
- Las acciones de Prioridades, umbrales y lotes importados se guardan en `localStorage` del navegador de cada persona.
- Carga SheetJS (importador .xlsx) desde cdnjs; si su política lo impide, sírvalo desde `src/`.
