# Husheniid Studio

Sitio web y panel administrativo para el portafolio de muebles de melamina de Husheniid.

## Desarrollo

```sh
npm install
cp .env.example .env
npm run dev
```

## Comandos

- `npm run dev`: servidor local.
- `npm run lint`: validación ESLint.
- `npm run typecheck`: validación TypeScript.
- `npm run typecheck:strict`: validación estricta gradual.
- `npm run test`: pruebas unitarias.
- `npm run check`: lint, tipos, pruebas y build.
- `npm run lighthouse`: auditoría Lighthouse local.
- `npm run build`: compilación de producción.

## Servicios

- Supabase gestiona autenticación y contenido.
- El servidor valida la sesión en `/api/cloudinary-signature` y da prioridad a las firmas de Cloudinary. Si faltan claves, admite un preset sin firma configurado con `CLOUDINARY_UPLOAD_PRESET` o `VITE_CLOUDINARY_UPLOAD_PRESET`. Limita los formatos y tamaños desde Cloudinary, ya que cualquiera que conozca el preset puede usarlo directamente.
- Vercel sirve la SPA y la función de firma.

Configura las variables de `.env.example` localmente y en Vercel. `CLOUDINARY_API_SECRET` es exclusivamente server-side y nunca debe llevar el prefijo `VITE_`. En producción de Vercel con el proyecto Supabase predeterminado, la función usa la cuenta pública de Husheniid y su preset sin firma si no se configuraron claves. Para pasar a firmas, configura ambas claves y desactiva el preset sin firma en Cloudinary.

## Supabase en el plan gratuito

Vercel ejecuta diariamente `/api/supabase-keepalive` mediante la configuraci�n de `vercel.json`. La funci�n realiza consultas ligeras a Supabase para generar actividad real de base de datos y reducir la probabilidad de que un proyecto gratuito sea pausado por inactividad.

La función usa la URL y la clave publicable del proyecto como valores de respaldo. Estas variables siguen siendo opcionales y, cuando existen en **Production** de Vercel, tienen prioridad:

- `VITE_SUPABASE_URL`: URL vigente del proyecto Supabase.
- `VITE_SUPABASE_ANON_KEY`: clave publicable/anon del proyecto.
- `CRON_SECRET`: cadena aleatoria larga; Vercel la env�a automáticamente como token Bearer al cron.

Si `CRON_SECRET` no está configurado, el endpoint acepta solamente solicitudes identificadas como Vercel Cron. Configurar el secreto continúa siendo la opción recomendada.

El keep-alive no cambia el plan de Supabase ni habilita facturación. Supabase no garantiza que consultas programadas eviten siempre una pausa; para disponibilidad garantizada se necesita un plan de pago.

## Base de datos

Aplica las migraciones de `supabase/migrations` antes de publicar. Las políticas incluidas permiten lectura pública y reservan las escrituras para usuarios autenticados.

La migración `202606150001_media_metadata.sql` añade duración, dimensiones, tipo e identificador de Cloudinary. El frontend mantiene compatibilidad temporal con el esquema anterior, pero la migración debe aplicarse para guardar estos metadatos.
