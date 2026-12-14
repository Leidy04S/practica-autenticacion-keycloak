import express from 'express'
import session from 'express-session'
import * as oidc from 'openid-client'
import { randomBytes } from 'node:crypto'
import { permiso, csrfValido, notaValida } from './reglas.mjs'

const { PORTAL_URL, KEYCLOAK_URL, KEYCLOAK_INTERNAL, SESSION_SECRET } = process.env
const issuer = new URL('/realms/academia', KEYCLOAK_URL)
const redirect_uri = PORTAL_URL + '/callback'
// Solo cambia el transporte de las peticiones del servidor. El issuer sigue siendo público.
function transporte(url, options) {
  const destino = new URL(url)
  if (destino.origin !== issuer.origin) throw new Error('Origen OIDC inesperado')
  destino.host = new URL(KEYCLOAK_INTERNAL).host
  return fetch(destino, options)
}
const config = await oidc.discovery(issuer, 'portal', undefined, oidc.None(), {
  [oidc.customFetch]: transporte,
  execute: [oidc.allowInsecureRequests, oidc.enableNonRepudiationChecks]
})
config[oidc.customFetch] = transporte

const app = express()
const notas = [{ actividad: 'Taller de servicios web', nota: 18 }]
const aleatorio = () => randomBytes(32).toString('hex')
app.disable('x-powered-by')
app.set('view engine', 'ejs')
app.use(express.static('public'))
app.use(express.urlencoded({ extended: false, limit: '4kb' }))
app.use(session({
  name: 'academia.sid', secret: SESSION_SECRET || aleatorio(),
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1800000 }
}))
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  res.set('Referrer-Policy', 'no-referrer')
  res.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  if (req.session.usuario?.exp <= Date.now()/1000) delete req.session.usuario
  Object.assign(res.locals, { usuario: req.session.usuario, csrf: req.session.csrf, mensaje: '' })
  next()
})
function pagina(res, titulo, vista, mensaje = '', estado = 200) {
  res.status(estado).render('portal', { titulo, vista, mensaje, notas })
}
async function iniciar(req, res, retorno = '/perfil') {
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  const nonce = oidc.randomNonce()
  req.session.flujo = { verifier, state, nonce, retorno }
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri, scope: 'openid profile email', state, nonce,
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier)
  })
  res.redirect(303, url.href)
}
function requiere(rol) {
  return (req, res, next) => {
    const estado = permiso(req.session.usuario, rol)
    if (estado === 401) return iniciar(req, res, req.path)
    if (estado === 403) return pagina(res, '403 · Acceso denegado', 'error',
      'Esta sección requiere el rol de ' + rol + '.', 403)
    next()
  }
}
function verificarCsrf(req, res, next) {
  if (!csrfValido(req.session.csrf, req.body?.csrf))
    return pagina(res, '403 · Solicitud rechazada', 'error', 'Actualiza la página y vuelve a intentarlo.', 403)
  next()
}
app.get('/', (req, res) => pagina(res, 'Portal Académico', 'inicio'))
app.get('/login', (req, res) => iniciar(req, res))
app.get('/callback', async (req, res) => {
  const flujo = req.session.flujo
  delete req.session.flujo
  if (!flujo) return pagina(res, 'Acceso caducado', 'error', 'Inicia sesión nuevamente.', 400)
  const tokens = await oidc.authorizationCodeGrant(config, new URL(req.originalUrl, PORTAL_URL), {
    pkceCodeVerifier: flujo.verifier, expectedState: flujo.state,
    expectedNonce: flujo.nonce, idTokenExpected: true
  })
  const claims = tokens.claims()
  const roles = ['estudiante', 'docente'].filter(r => Array.isArray(claims.roles) && claims.roles.includes(r))
  await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()))
  req.session.usuario = { nombre: claims.name, correo: claims.email, roles, exp: claims.exp }
  req.session.idToken = tokens.id_token
  req.session.csrf = aleatorio()
  res.redirect(303, flujo.retorno)
})
app.get('/perfil', requiere(), (req, res) => pagina(res, 'Mi perfil', 'perfil'))
app.get('/calificaciones', requiere('estudiante'), (req, res) => pagina(res, 'Mis calificaciones', 'notas'))
app.get('/gestion', requiere('docente'), (req, res) => {
  const aviso = req.session.aviso
  delete req.session.aviso
  pagina(res, 'Gestión de calificaciones', 'gestion', aviso)
})
app.post('/gestion', requiere('docente'), verificarCsrf, (req, res) => {
  const { actividad, nota } = req.body
  if (typeof actividad !== 'string' || !actividad.trim() || actividad.length > 60 || !notaValida(nota))
    return pagina(res, 'Gestión de calificaciones', 'gestion',
      'Escribe una actividad de hasta 60 caracteres y una nota de 0 a 20 con máximo dos decimales.', 422)
  notas.unshift({ actividad: actividad.trim(), nota: Number(nota) })
  req.session.aviso = 'Nota registrada para Ana Ríos.'
  res.redirect(303, '/gestion')
})
app.post('/logout', requiere(), verificarCsrf, (req, res, next) => {
  const url = oidc.buildEndSessionUrl(config, {
    id_token_hint: req.session.idToken, post_logout_redirect_uri: PORTAL_URL + '/salida'
  })
  req.session.destroy(err => {
    if (err) return next(err)
    res.clearCookie('academia.sid')
    res.redirect(303, url.href)
  })
})
app.get('/salida', (req, res) => req.session.usuario ? res.redirect('/perfil') :
  pagina(res, 'Sesión cerrada', 'salida', 'Puedes volver a ingresar con otra cuenta.'))
app.use((err, req, res, next) => {
  console.error(err.code || err.name)
  pagina(res, 'No se pudo completar la solicitud', 'error', 'Vuelve al inicio e inténtalo de nuevo.', err.status || 500)
})
app.listen(3000, () => console.log('Portal disponible en', PORTAL_URL))
