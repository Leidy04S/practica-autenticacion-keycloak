# Portal Académico

Práctica de Aplicaciones Distribuidas sobre autenticación y autorización. Keycloak identifica a las personas y el portal decide qué operaciones permite a cada rol. La clase de ejemplo tiene una estudiante, Ana Ríos, y un docente, Mateo Vega.

## Cómo levantar el portal

Necesitas Docker Desktop con contenedores Linux o Docker Engine con Compose v2, conexión a internet para la primera descarga y los puertos 3000 y 8080 libres. Si descargaste un ZIP, descomprímelo primero. Abre una terminal en la carpeta que contiene `compose.yaml`.

Compose ya tiene los valores locales para arrancar con un solo comando.

```sh
docker compose up --build
```

Si quieres personalizar el entorno, antes de arrancar copia `.env.example` a `.env` con `Copy-Item .env.example .env` en PowerShell o `cp .env.example .env` en Linux o macOS. Los valores funcionan tal como están. Si dejas vacío `SESSION_SECRET`, el portal genera una clave aleatoria en cada arranque.

1. Espera a que la terminal muestre «Portal disponible». Keycloak importa el espacio de usuarios `academia`, los roles y el cliente al iniciar. Compose espera a que el servicio indique que está listo.
2. Abre [Portal Académico](http://localhost:3000) y pulsa **Iniciar sesión**. El navegador te llevará al formulario de Keycloak en `http://localhost:8080`. No hace falta abrir la consola de administración.
3. Ingresa con una cuenta de la tabla. Al volver verás tu nombre, correo y rol.

| Usuario | Contraseña | Qué puedes hacer |
| --- | --- | --- |
| estudiante | `Aula-2026!` | Consultar tus notas |
| docente | `Clase-2026!` | Registrar notas para Ana |

**Estas contraseñas son públicas y sirven solo para demostración local.** El entorno usa HTTP en localhost, Keycloak en modo de desarrollo y sesiones en memoria. Evita usar datos reales.

## Recorrido de la práctica

- Como docente, abre [Gestión](http://localhost:3000/gestion), escribe una actividad de hasta 60 caracteres e ingresa una nota entre 0 y 20 con hasta dos decimales. Pulsa **Registrar nota**.
- Pulsa **Cerrar sesión**. El portal elimina la sesión local y redirige a Keycloak para cerrar también la sesión allí.
- Entra como estudiante y abre [Mis calificaciones](http://localhost:3000/calificaciones). La nota nueva aparece primero. Al reiniciar el portal se recuperan únicamente los datos de ejemplo.
- Con esa misma cuenta, abre directamente el enlace de gestión. Debe aparecer el error 403. El docente recibe el mismo error si intenta abrir la página de la estudiante.
- Cierra sesión y abre [Mi perfil](http://localhost:3000/perfil). Keycloak debe volver a pedirte las credenciales.

## Cómo funciona

Node.js 24 LTS ejecuta Express y EJS genera las vistas. La biblioteca `openid-client` usa OpenID Connect con código de autorización y PKCE S256. El cliente público `portal` carece de secreto. La contraseña se introduce en Keycloak.

Keycloak 26.8.2 incluye los roles en el token de identidad. El servidor comprueba la firma con las claves de Keycloak, el emisor, el destinatario, la vigencia y el valor único de la solicitud. Express limita cada ruta según los roles recibidos y comprueba un valor CSRF de la sesión antes de guardar una nota o cerrar sesión.

El emisor público es `http://localhost:8080/realms/academia`. Dentro de Docker el servidor dirige las peticiones a `http://keycloak:8080` y conserva el emisor público para validar los tokens. Usa localhost en el navegador. Si cambias la URL del portal también tendrás que ajustar las direcciones de retorno en `keycloak/academia-realm.json`.

## Pruebas y capturas

Para repetir desde cero, ejecuta en la carpeta del proyecto los siguientes comandos. La opción `-v` elimina los volúmenes de este proyecto.

```sh
docker compose down -v
docker compose up --build
```

Con el portal listo, abre otra terminal en la misma carpeta. Solo para estas pruebas necesitas Node.js 24 con npm en el equipo.

```sh
npm ci
npm test
npx playwright install chromium
npm run e2e
```

Playwright usa las dos cuentas, prueba el acceso sin sesión, verifica ambos errores de rol, envía formularios inválidos, registra una nota y comprueba su lectura en pantalla de escritorio y móvil. Después de salir vuelve a solicitar una página protegida para comprobar que reaparece el formulario de Keycloak. Cada ejecución agrega una nota de prueba en memoria.

### Evidencias del recorrido

En las capturas de gestión y consulta se puede seguir la misma actividad de práctica OIDC con una nota de 19,50 sobre 20. El error 403 corresponde a la estudiante intentando entrar al panel docente.

Para renovar las imágenes y sus enlaces, ejecuta `npm run e2e` con ambos servicios activos. El script escribe las capturas en `docs/capturas/` al terminar las comprobaciones. Para verificar los contenedores, ejecuta `docker compose ps` y comprueba que `keycloak` esté saludable (`healthy`) y `portal` esté en ejecución.

<!-- fotos -->
![Inicio](docs/capturas/Inicio.png)

![Keycloak](docs/capturas/Keycloak.png)

![Perfil](docs/capturas/Perfil.png)

![403](docs/capturas/403.png)

![Salida](docs/capturas/Salida.png)

![Docente](docs/capturas/Docente.png)

![Calificaciones](docs/capturas/Calificaciones.png)

![Movil](docs/capturas/Movil.png)
<!-- fin -->

## Detener y resolver problemas

Pulsa Ctrl+C y ejecuta `docker compose down` para retirar los contenedores y la red.

| Síntoma | Qué revisar |
| --- | --- |
| Docker indica acceso denegado | Abre Docker Desktop y ejecuta `docker ps` desde una terminal con acceso al motor Linux. |
| Un puerto está ocupado | Libera 3000 y 8080 antes de volver a levantar el proyecto. |
| El portal tarda en responder | Consulta `docker compose ps` y `docker compose logs keycloak portal`. La primera importación puede tardar. |
| Keycloak rechaza el retorno | Entra por localhost, conserva los puertos de ejemplo y revisa las URL de `.env`. |
| No se descargan imágenes o paquetes | Comprueba la conexión a Quay, Docker Hub y al registro de npm. |
| El navegador vuelve a pedir credenciales | La sesión del portal deja de autorizar el acceso al vencer el token. Vuelve a iniciar sesión. |
